-- Ciclo 17, regras do mestre e da administração: prontas e DESLIGADAS, cada uma com o seu interruptor.
--   reschedule     remarcar contrato que já tem inscritos ou fila, com motivo e aviso
--   reward_fix     ADM e Super ADM corrigem o PEG e o ouro de quem esteve presente
--   gm_no_overlap  o mestre não abre duas mesas no mesmo horário
--   item_edit      ADM e Super ADM mudam nome e preço de um item do mercado
-- Para ligar uma, só com o ok do Guilherme e com as telas do ciclo 17 no ar:
--   update private.guild_features set enabled=true,enabled_at=now() where name='reschedule';
-- Para desligar:
--   update private.guild_features set enabled=false where name='reschedule';
-- Quem teve o contrato remarcado continua podendo cancelar até o início, mesmo se desligar.
--
-- Compatível com o front em produção: só acrescenta. Exige o ciclo 14 (20261226004539) e
-- independe da migração 20261225120000 (MFA). Não recopia guild_action, guild_edit, guild_extra
-- nem guild_mission_notice: o que precisa valer dentro delas entra por gatilhos próprios.
-- Funções existentes que mudam: private.guild_credit_grant (ciclo 4) e
-- private.guild_reservation_notice (ciclo 13), as duas só para quem teve o contrato remarcado.
-- A transação é controlada pelo executor.
-- Reversão: basta deixar desligado. As colunas novas e as duas funções devem ficar, porque
-- guardam créditos devolvidos e direitos já dados.

-- Se uma tabela estiver ocupada, desiste logo em vez de parar o site; é só aplicar de novo.
set local lock_timeout='3s';

do $$
begin
 if not exists(select 1 from pg_attribute where attrelid='public.guild_purchases'::regclass and attname='client_key' and not attisdropped)
    or position('client_key' in pg_get_functiondef('private.guild_action(text,jsonb)'::regprocedure))=0 then
   raise exception 'Ciclo 17 não aplicado: falta a migração do ciclo 14 (20261226004539). Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_manage(text,jsonb)') is not null
    or exists(select 1 from private.guild_features where name in ('reschedule','reward_fix','gm_no_overlap','item_edit')) then
   raise exception 'Ciclo 17 não aplicado: as funções do ciclo 17 já existem neste banco. Nada foi alterado.';
 end if;
 -- Esta função é substituída abaixo: se não for a do ciclo 4, outra mudança se perderia.
 if position('on conflict(owner_id,cycle) do nothing' in pg_get_functiondef('private.guild_credit_grant(uuid)'::regprocedure))=0 then
   raise exception 'Ciclo 17 não aplicado: o crédito do mês não é o do ciclo 4 (20261224234214). Nada foi alterado.';
 end if;
 -- O mesmo para o aviso de reserva, também substituído. Compara o texto sem os espaços.
 if (select md5(regexp_replace(p.prosrc,'\s+','','g')) from pg_proc p where p.oid='private.guild_reservation_notice()'::regprocedure)<>'8d4dd32c96a1f4cb87265271527b517e' then
   raise exception 'Ciclo 17 não aplicado: o aviso de reserva não é o do ciclo 13 (20261225183703). Nada foi alterado.';
 end if;
end $$;

insert into private.guild_features(name) values('reschedule'),('reward_fix'),('gm_no_overlap'),('item_edit');

-- 1. Colunas -----------------------------------------------------------------
-- A última remarcação, para a tela mostrar o motivo inteiro: a mensagem tem 300 caracteres.
alter table public.guild_missions add column rescheduled_at timestamptz, add column rescheduled_from timestamptz, add column reschedule_reason text;
-- Preenchida em quem já estava inscrito: pode cancelar até o início, com o crédito de volta.
alter table public.guild_reservations add column rescheduled_at timestamptz;
-- O lançamento do mês nasceu de uma devolução: o crédito do plano ainda não entrou.
alter table public.guild_credits add column refund_only boolean not null default false;
alter table public.guild_ledger add column note text check(length(note) between 1 and 500);
-- Nome da época. As compras antigas ficam com o nome de hoje.
alter table public.guild_purchases add column item_name text;
update public.guild_purchases p set item_name=i.name from public.guild_items i where i.id=p.item_id;

-- 2. Textos ------------------------------------------------------------------
create function private.guild_short_title(title text) returns text
 language sql immutable security definer set search_path='' as
 $$select case when length(title)>60 then left(title,59)||'…' else title end$$;
create function private.guild_when_text(at timestamptz) returns text
 language sql stable security definer set search_path='' as
 $$select to_char(at at time zone 'America/Sao_Paulo','DD/MM/YYYY "às" HH24:MI')$$;
create function private.guild_gold_text(cp bigint) returns text
 language sql immutable security definer set search_path='' as $$
 select replace(to_char(cp/100,'FM999,999,999,999,999,990'),',','.')||case when cp%100=0 then '' else ','||rtrim(to_char(cp%100,'FM00'),'0') end||' PO'
$$;

-- 3. Horário do contrato -----------------------------------------------------
-- Vale para criar, duplicar, editar e remarcar, por qualquer caminho.
create function private.guild_mission_schedule() returns trigger
 language plpgsql security definer set search_path='' as $$
declare o public.guild_missions%rowtype;
begin
 if new.status<>'open' then return new;end if;
 -- Só a remarcação mexe em "rescheduled_at"; a edição comum mudaria a data sem avisar a fila.
 if tg_op='UPDATE' then
  if new.starts_at<>old.starts_at and new.rescheduled_at is not distinct from old.rescheduled_at and private.guild_feature('reschedule')
     and (exists(select 1 from public.guild_reservations r where r.mission_id=new.id and r.status='reserved')
       or exists(select 1 from public.guild_waitlist w where w.mission_id=new.id and w.status='waiting')) then
   raise exception 'Este contrato tem inscritos ou gente na fila. Para mudar a data, use a remarcação, que avisa a todos.';
  end if;
 end if;
 if not private.guild_feature('gm_no_overlap') then return new;end if;
 -- Horário contido no anterior não cria choque: o que já existia continua valendo.
 if tg_op='UPDATE' then
  if new.starts_at>=old.starts_at
     and new.starts_at+make_interval(mins=>new.duration_minutes)<=old.starts_at+make_interval(mins=>old.duration_minutes) then return new;end if;
 end if;
 -- Dois envios do mesmo mestre entram um depois do outro; o segundo já vê o primeiro.
 perform 1 from public.profiles where id=new.gm_id for no key update;
 select * into o from public.guild_missions x where x.gm_id=new.gm_id and x.id<>new.id and x.status='open'
   and x.starts_at<new.starts_at+make_interval(mins=>new.duration_minutes)
   and new.starts_at<x.starts_at+make_interval(mins=>x.duration_minutes)
 order by x.starts_at,x.id limit 1;
 if found then
   raise exception '% já mestra % nesse horário (%). Escolha outra data ou hora.',
     case when new.gm_id is not distinct from auth.uid() then 'Você' else 'O mestre deste contrato' end,o.title,private.guild_when_text(o.starts_at);
 end if;
 return new;
end $$;
create trigger guild_mission_schedule_insert before insert on public.guild_missions for each row execute function private.guild_mission_schedule();
create trigger guild_mission_schedule_update before update of starts_at,duration_minutes on public.guild_missions
 for each row when (new.starts_at<>old.starts_at or new.duration_minutes<>old.duration_minutes) execute function private.guild_mission_schedule();

-- 4. Crédito de quem teve o contrato remarcado -------------------------------
-- Cópia da definição do ciclo 4 (20261224234214). Muda só isto: um lançamento que nasceu de
-- devolução não impede o crédito do plano, que entra somado a ele.
create or replace function private.guild_credit_grant(target uuid) returns void
 language sql security definer set search_path='' as $$
 insert into public.guild_credits(owner_id,cycle,balance,unlimited)
 select s.owner_id,g.cycle,case s.plan when 'aventureiro' then 2 when 'explorador' then 4 when 'veterano' then 6 else 0 end,s.plan='lendario'
 from public.guild_subscriptions s
 join public.profiles p on p.id=s.owner_id
 cross join (select date_trunc('month',now() at time zone 'America/Sao_Paulo')::date as cycle) g
 where (target is null or s.owner_id=target)
   and p.role='player' and s.status='active' and s.plan is not null
   and (s.current_period_end is null or s.current_period_end>now())
   -- Cortesia que sobrou de quem deixou a staff não é plano pago.
   and not (s.plan='lendario' and s.provider is not distinct from 'staff')
   and not exists(select 1 from public.guild_credits c where c.owner_id=s.owner_id and c.cycle=g.cycle and not c.refund_only)
 order by s.owner_id
 on conflict(owner_id,cycle) do update set balance=guild_credits.balance+excluded.balance,unlimited=excluded.unlimited,refund_only=false
   where guild_credits.refund_only
$$;
-- "credit_set" é o único outro caminho que grava "unlimited": lançamento manual nunca é alterado
-- depois. Reservar e cancelar gravam só o saldo e não passam por aqui.
create function private.guild_credit_manual() returns trigger
 language plpgsql security definer set search_path='' as $$begin new.refund_only:=false;return new;end $$;
create trigger guild_credit_manual before update of unlimited on public.guild_credits
 for each row when (old.refund_only) execute function private.guild_credit_manual();

-- A devolução do mês corrente já é feita por quem cancela. Aqui entra só a de crédito gasto em
-- outro mês, por qualquer caminho: a pessoa cancela, o contrato é cancelado ou a sessão não
-- aconteceu. A reserva só sai de "reserved" uma vez, então o crédito não volta em dobro.
create function private.guild_reservation_rescheduled() returns trigger
 language plpgsql security definer set search_path='' as $$
declare this_month date:=private.guild_month(now());
begin
 if new.withdrawn_at is not null then raise exception 'Este contrato foi remarcado: cancele a reserva, e o crédito volta';end if;
 if new.spent and new.cycle<>this_month then
   perform private.guild_credit_grant(new.owner_id);
   insert into public.guild_credits(owner_id,cycle,balance,unlimited,refund_only) values(new.owner_id,this_month,1,false,true)
   on conflict(owner_id,cycle) do update set balance=guild_credits.balance+1 where not guild_credits.unlimited;
 end if;
 return null;
end $$;
create trigger guild_reservation_rescheduled after update of status on public.guild_reservations
 for each row when (old.status='reserved' and new.status='canceled' and old.rescheduled_at is not null) execute function private.guild_reservation_rescheduled();

-- Cópia da definição do ciclo 13 (20261225183703). Muda só o texto do crédito quando o contrato
-- é cancelado ou a sessão não aconteceu: na reserva remarcada, ele volta também de outro mês.
create or replace function private.guild_reservation_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare title text; reason text; gold text; started boolean; this_month boolean; absences int; lim int:=private.guild_absence_limit();
begin
 select m.title,m.starts_at<=now(),private.guild_month(m.starts_at)=private.guild_month(now()),m.cancel_reason into title,started,this_month,reason from public.guild_missions m where m.id=new.mission_id;
 if tg_op='INSERT' then
  update public.guild_waitlist set status='fulfilled' where mission_id=new.mission_id and owner_id=new.owner_id and status='waiting';
  insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reservation',left('Seu nome foi inscrito em '||title||'.',300),new.mission_id);
 elsif new.status is distinct from old.status then
  -- O jogador não cancela depois do início: aqui só chega a sessão que não aconteceu.
  if new.status='canceled' and started then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('A sessão de '||title||' não aconteceu e foi cancelada.'
    ||case when new.spent and (new.rescheduled_at is not null or new.cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date) then ' Seu crédito foi devolvido.' else '' end,300),new.mission_id);
  elsif new.status='canceled' and new.withdrawn_at is not null then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('Você desistiu de '||title||' e a vaga foi liberada.'||case when new.spent then ' O crédito desta reserva não volta.' else '' end,300),new.mission_id);
  -- O contrato só tem motivo quando é ele que foi cancelado, e não a reserva de uma pessoa.
  elsif new.status='canceled' and reason is not null then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',private.guild_clip('O contrato '||title||' foi cancelado.'
    ||case when not new.spent then '' when new.rescheduled_at is not null or new.cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date then ' Seu crédito foi devolvido.' else ' O crédito desta reserva era de outro mês e não volta.' end||' Motivo: '||reason),new.mission_id);
  elsif new.status='canceled' then insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('Sua reserva em '||title||' foi cancelada.',300),new.mission_id);
  -- Só a correção ("absence_fix") leva de ausente a presente: não é recompensa.
  elsif old.status='absent' and new.status='attended' then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'notice',left('Sua falta em '||title||' foi corrigida: a presença está registrada.',300),new.mission_id);
  elsif new.status='attended' and new.peg_awarded=0 and new.gold_awarded_cp=0 then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reward',left('Presença registrada em '||title||', sem recompensas.',300),new.character_id);
  elsif new.status='attended' then
   gold:=replace(to_char(new.gold_awarded_cp/100,'FM999,999,999,999,999,990'),',','.')
    ||case when new.gold_awarded_cp%100=0 then '' else ','||rtrim(to_char(new.gold_awarded_cp%100,'FM00'),'0') end;
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reward',left('Recompensas registradas: '||new.peg_awarded||' PEG e '||gold||' PO em '||title||'.',300),new.character_id);
  elsif new.status='absent' then
   -- Sessão de outro mês, encerrada com atraso, não muda a contagem deste mês.
   if this_month then absences:=private.guild_absence_count(new.owner_id);end if;
   if absences=lim-1 then
    insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'notice',left('Falta registrada em '||title||'. É a '||absences||'ª neste mês: com mais uma, novas reservas ficam bloqueadas até '||to_char(private.guild_absence_release(),'DD/MM/YYYY')||'.',300),new.mission_id);
   elsif absences=lim then
    insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'notice',left('Falta registrada em '||title||'. É a '||absences||'ª neste mês: novas reservas voltam a partir de '||to_char(private.guild_absence_release(),'DD/MM/YYYY')||'. As que você já tem continuam valendo.',300),new.mission_id);
   -- Um aviso só por falta: este sai quando nenhum dos dois acima se aplica.
   else
    insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'notice',left('Falta registrada em '||title||'.'||case when new.spent then ' O crédito desta reserva não volta.' else '' end||' Se foi engano, fale com a administração da Guilda.',300),new.mission_id);
   end if;
  end if;
 end if;
 return new;
end $$;

-- 5. Nome do item na compra --------------------------------------------------
create function private.guild_purchase_name() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 select i.name into new.item_name from public.guild_items i where i.id=new.item_id;
 return new;
end $$;
create trigger guild_purchase_name before insert on public.guild_purchases for each row execute function private.guild_purchase_name();

-- 6. Ações -------------------------------------------------------------------
create function private.guild_manage(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); feature text; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; c public.guild_characters%rowtype; i public.guild_items%rowtype;
 target uuid; why text; detail text; new_at timestamptz; points int; gold bigint; dp int; dg bigint; new_name text; price bigint; back boolean:=false;
 thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 feature:=case a when 'mission_reschedule' then 'reschedule' when 'reward_fix' then 'reward_fix' when 'item_edit' then 'item_edit' end;
 if feature is null and a is distinct from 'reschedule_cancel' then raise exception 'Operação desconhecida';end if;
 -- "reschedule_cancel" não tem interruptor: o direito nasce da remarcação e continua valendo.
 if feature is not null and not private.guild_feature(feature) then raise exception 'Esta função ainda não está disponível';end if;
 if a in ('reward_fix','item_edit') and rn not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
 if a in ('mission_reschedule','reward_fix') then
   why:=btrim(coalesce(b->>'reason',''),E' \t\r\n');
   if length(why) not between 1 and 300 then raise exception 'Informe o motivo, com até 300 caracteres';end if;
 end if;

 if a='mission_reschedule' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for update;
   if not found or not (rn in ('admin','super_admin') or (rn='gm' and m.gm_id=u)) then raise exception 'Só o mestre do contrato e a administração remarcam';end if;
   if m.status<>'open' then raise exception 'Este contrato já foi encerrado ou cancelado';end if;
   if m.starts_at<=clock_timestamp() then raise exception 'A sessão já começou: não dá mais para remarcar';end if;
   if (b->>'expected_starts_at')::timestamptz is distinct from m.starts_at then raise exception 'A data mudou enquanto você editava. Confira a atual e tente de novo.';end if;
   new_at:=(b->>'starts_at')::timestamptz;
   if new_at is null or not isfinite(new_at) then raise exception 'Informe a nova data';end if;
   if new_at=m.starts_at then raise exception 'O contrato já está marcado para essa data';end if;
   if new_at<clock_timestamp()+interval '24 hours' then raise exception 'A nova data precisa ser daqui a pelo menos 24 horas';end if;
   if new_at>clock_timestamp()+interval '1 year' then raise exception 'A nova data pode ser no máximo daqui a 1 ano';end if;
   update public.guild_missions set starts_at=new_at,rescheduled_at=clock_timestamp(),rescheduled_from=m.starts_at,reschedule_reason=why where id=m.id;
   update public.guild_reservations set rescheduled_at=clock_timestamp() where mission_id=m.id and status='reserved';
   detail:=' foi remarcado de '||private.guild_when_text(m.starts_at)||' para '||private.guild_when_text(new_at)||'.';
   insert into public.guild_notifications(owner_id,kind,message,target_id)
   select x.owner_id,'notice',private.guild_clip('O contrato '||private.guild_short_title(m.title)||case when x.waiting then ', em que você espera vaga,' else '' end||detail
      ||case when x.waiting then '' when x.spent then ' Você pode cancelar até o início, e o crédito volta.' else ' Você pode cancelar até o início.' end||' Motivo: '||why),m.id
   from (select res.owner_id,false as waiting,res.spent from public.guild_reservations res where res.mission_id=m.id and res.status='reserved'
     union all select w.owner_id,true,false from public.guild_waitlist w where w.mission_id=m.id and w.status='waiting') x;
   -- O choque de horário não impede a remarcação; quem tem outra mesa fica sabendo.
   insert into public.guild_notifications(owner_id,kind,message,target_id)
   select x.owner_id,'notice',private.guild_clip('Atenção: a nova data de '||private.guild_short_title(m.title)||' bate com outra mesa sua. '||x.clash||'.'),m.id
   from (select y.owner_id,private.guild_overlap(y.owner_id,m.id) as clash from (
       select res.owner_id from public.guild_reservations res where res.mission_id=m.id and res.status='reserved'
       union select w.owner_id from public.guild_waitlist w where w.mission_id=m.id and w.status='waiting') y) x where x.clash is not null;
   if m.gm_id<>u then
     insert into public.guild_notifications(owner_id,kind,message,target_id) values(m.gm_id,'notice',private.guild_clip('O seu contrato '||private.guild_short_title(m.title)||detail||' A mudança foi feita pela administração. Motivo: '||why),m.id);
   end if;
   detail:='De '||private.guild_when_text(m.starts_at)||' para '||private.guild_when_text(new_at)||'. Motivo: '||why;
   target:=m.id;

 elsif a='reschedule_cancel' then
   select * into r from public.guild_reservations where id=(b->>'reservation_id')::uuid and owner_id=u;
   if not found then raise exception 'Reserva não encontrada';end if;
   -- Mesma ordem de travas de "cancel": contrato, reserva.
   select * into m from public.guild_missions where id=r.mission_id for update;
   select * into r from public.guild_reservations where id=r.id for update;
   if r.status<>'reserved' or m.status<>'open' then raise exception 'Esta reserva não está mais ativa';end if;
   if r.rescheduled_at is null then raise exception 'Este contrato não foi remarcado depois da sua reserva: vale o prazo normal de cancelamento';end if;
   if m.starts_at<=clock_timestamp() then raise exception 'A sessão já começou: não dá mais para cancelar';end if;
   -- O crédito de outro mês volta pelo gatilho guild_reservation_rescheduled.
   update public.guild_reservations set status='canceled' where id=r.id;
   update public.guild_missions set booked=booked-1 where id=m.id;
   if r.spent and r.cycle=private.guild_month(now()) then update public.guild_credits set balance=balance+1 where owner_id=u and cycle=r.cycle;end if;
   back:=r.spent;
   target:=r.id;

 elsif a='reward_fix' then
   select * into r from public.guild_reservations where id=(b->>'reservation_id')::uuid;
   if not found then raise exception 'Reserva não encontrada';end if;
   if r.owner_id=u then raise exception 'Você não pode corrigir a recompensa do próprio personagem';end if;
   -- Mesma ordem de travas do encerramento: contrato, jogador, reserva, personagem.
   select * into m from public.guild_missions where id=r.mission_id for update;
   perform 1 from public.profiles where id=r.owner_id for no key update;
   select * into r from public.guild_reservations where id=r.id for update;
   if m.status<>'closed' then raise exception 'Só dá para corrigir a recompensa de contrato encerrado';end if;
   if r.status<>'attended' then raise exception 'Só quem esteve presente tem recompensa para corrigir';end if;
   if (b->>'expected_peg')::int is distinct from r.peg_awarded or (b->>'expected_gold_cp')::bigint is distinct from r.gold_awarded_cp then
     raise exception 'A recompensa mudou enquanto você editava. Confira o valor atual e tente de novo.';
   end if;
   points:=(b->>'peg')::int;gold:=(b->>'gold_cp')::bigint;
   if points is null or points not between 0 and m.difficulty then raise exception 'O PEG deste contrato vai de 0 a %',m.difficulty;end if;
   if gold is null or gold not between 0 and 100000000 then raise exception 'O ouro vai de 0 a 1.000.000 PO';end if;
   dp:=points-r.peg_awarded;dg:=gold-r.gold_awarded_cp;
   if dp=0 and dg=0 then raise exception 'A recompensa já é essa';end if;
   select * into c from public.guild_characters where id=r.character_id for update;
   if c.gold_cp+dg<0 then raise exception '% já gastou parte desse ouro: tem %, e a correção tiraria %',c.name,private.guild_gold_text(c.gold_cp),private.guild_gold_text(-dg);end if;
   if c.peg+dp<0 then raise exception 'A correção deixaria % com PEG negativo',c.name;end if;
   if dp<0 and c.peg+dp<thresholds[c.level] then
     raise exception '% já está no nível %, que pede % PEG, e ficaria com %. O nível não desce, então esta correção não pode ser feita.',c.name,c.level,thresholds[c.level],c.peg+dp;
   end if;
   perform private.guild_ledger_reason('ajuste',m.id);
   update public.guild_characters set peg=peg+dp,gold_cp=gold_cp+dg where id=c.id;
   perform private.guild_ledger_reason(null,null);
   -- O personagem está travado: a última linha do extrato dele é a que o gatilho acabou de gravar.
   update public.guild_ledger l set note=why where l.id=(select max(x.id) from public.guild_ledger x where x.character_id=c.id);
   update public.guild_reservations set peg_awarded=points,gold_awarded_cp=gold where id=r.id;
   detail:='de '||r.peg_awarded||' PEG e '||private.guild_gold_text(r.gold_awarded_cp)||' para '||points||' PEG e '||private.guild_gold_text(gold)||'. Motivo: '||why;
   insert into public.guild_notifications(owner_id,kind,message,target_id)
   values(r.owner_id,'reward',private.guild_clip('A recompensa de '||private.guild_short_title(m.title)||' foi corrigida '||detail),c.id);
   detail:='Recompensa de '||c.name||' '||detail;
   target:=r.id;

 else
   select * into i from public.guild_items where id=(b->>'item_id')::uuid for update;
   if not found then raise exception 'Item não encontrado';end if;
   if b->>'expected_name' is distinct from i.name or (b->>'expected_price_cp')::bigint is distinct from i.price_cp then
     raise exception 'O item mudou enquanto você editava. Confira os valores atuais e tente de novo.';
   end if;
   new_name:=trim(b->>'name');price:=(b->>'price_cp')::bigint;
   if new_name=i.name and price=i.price_cp then raise exception 'O item já tem esse nome e esse preço';end if;
   -- Limites de nome e preço: os da tabela, iguais aos da criação.
   update public.guild_items set name=new_name,price_cp=price where id=i.id;
   detail:=i.name||', '||private.guild_gold_text(i.price_cp)||' → '||new_name||', '||private.guild_gold_text(price);
   target:=i.id;
 end if;
 insert into public.guild_events(actor_id,action,target_id,detail) values(u,a,target,detail);
 return jsonb_build_object('ok',true,'id',target)||case when a='reschedule_cancel' then jsonb_build_object('refunded',back) else '{}'::jsonb end;
end $$;

-- 7. Permissões --------------------------------------------------------------
revoke all on function private.guild_short_title(text) from public,anon,authenticated;
revoke all on function private.guild_when_text(timestamptz) from public,anon,authenticated;
revoke all on function private.guild_gold_text(bigint) from public,anon,authenticated;
revoke all on function private.guild_mission_schedule() from public,anon,authenticated;
revoke all on function private.guild_credit_grant(uuid) from public,anon,authenticated;
revoke all on function private.guild_credit_manual() from public,anon,authenticated;
revoke all on function private.guild_reservation_rescheduled() from public,anon,authenticated;
revoke all on function private.guild_reservation_notice() from public,anon,authenticated;
revoke all on function private.guild_purchase_name() from public,anon,authenticated;
revoke all on function private.guild_manage(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_manage(text,jsonb) to authenticated;
create function public.guild_manage(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_manage(a,b)$$;
revoke all on function public.guild_manage(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_manage(text,jsonb) to authenticated;

notify pgrst,'reload schema';
