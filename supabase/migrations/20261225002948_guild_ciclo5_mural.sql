-- Ciclo 5, mural: nível da sessão (aceita de 1 abaixo a 1 acima), ficha pronta para
-- reservar, correção de falta e bloqueio por faltas no mês, que entra DESLIGADO.
-- Compatível com o front em produção: contrato sem nível segue a regra de faixa, e as
-- chamadas antigas continuam aceitas. A ficha pronta passa a valer para toda
-- reserva e entrada na fila novas, assim que a migração for aplicada.
-- Reservas e filas existentes não mudam. Independe da migração 20261225120000 (MFA).
-- A transação é controlada pelo executor da migração.
--
-- Reversão: reaplicar as definições anteriores das cinco funções copiadas abaixo e manter
-- as colunas e a restrição ampliada. As mensagens "notice" já gravadas podem ficar: a tela
-- as mostra como "Aviso da Guilda", e as funções antigas não criam outras. Só se for preciso
-- voltar à restrição de sete tipos, converta antes, senão ela é recusada:
--   update public.guild_notifications set kind='cancellation' where kind='notice';

-- As funções abaixo são cópias completas. Aplicar fora de ordem reverteria regras dos
-- ciclos anteriores; por isso a migração se recusa.
do $$
begin
 if to_regprocedure('private.guild_credit_grant(uuid)') is null
    or position('guild_credit_grant' in pg_get_functiondef('private.guild_action(text,jsonb)'::regprocedure))=0
    or position('ainda pode estar em andamento' in pg_get_functiondef('private.guild_edit(text,jsonb)'::regprocedure))=0 then
   raise exception 'Ciclo 5 não aplicado: falta a migração do ciclo 4 (20261224234214). Nada foi alterado.';
 end if;
 if exists(select 1 from pg_attribute where attrelid='public.guild_missions'::regclass and attname='session_level' and not attisdropped) then
   raise exception 'Ciclo 5 não aplicado: o nível da sessão já existe neste banco. Nada foi alterado.';
 end if;
 -- A troca abaixo recria a lista inteira: só segue se ela for exatamente a da V0.5.
 if (select array_agg(t.v order by t.v) from pg_constraint k,
       lateral (select x[1] as v from regexp_matches(pg_get_constraintdef(k.oid),'''([^'']*)''','g') x) t
     where k.conrelid='public.guild_notifications'::regclass and k.contype='c' and k.conname='guild_notifications_kind_check')
    is distinct from array['cancellation','level','purchase','reservation','reward','sheet','vacancy'] then
   raise exception 'Ciclo 5 não aplicado: a restrição guild_notifications_kind_check não é a esperada (sete tipos de mensagem). Nada foi alterado.';
 end if;
end $$;

-- Nulo significa contrato sem nível: vale a faixa (band a band+3).
alter table public.guild_missions add column session_level int check(session_level between 1 and 20);
-- Motivo de uma correção; as outras operações deixam nulo. Só a administração lê os eventos.
alter table public.guild_events add column detail text check(length(detail) between 1 and 500);
-- Quando a falta foi registrada. As anteriores à migração ficam nulas e não contam para o
-- bloqueio: ninguém é punido por uma regra que não existia nem recebeu aviso.
alter table public.guild_reservations add column absent_at timestamptz;
-- "notice": aviso geral (falta e saída da fila), que não é reserva cancelada.
alter table public.guild_notifications drop constraint guild_notifications_kind_check;
alter table public.guild_notifications add constraint guild_notifications_kind_check
 check(kind in ('reservation','cancellation','vacancy','reward','level','purchase','sheet','notice'));

-- 1. Regras ------------------------------------------------------------------
-- Funções internas: só as funções do servidor chamam.
create function private.guild_session_level(b jsonb) returns int
 language plpgsql immutable security definer set search_path='' as $$
declare v jsonb:=b->'session_level';
begin
 if v is null or v='null'::jsonb then return null;end if;
 if jsonb_typeof(v)='number' then
   if v::numeric between 1 and 20 and v::numeric=trunc(v::numeric) then return v::int;end if;
 end if;
 raise exception 'O nível da sessão vai de 1 a 20';
end $$;
create function private.guild_level_fits(session_level int,band int,character_level int) returns boolean
 language sql immutable security definer set search_path='' as
 $$select case when session_level is null then character_level between band and band+3 else character_level between session_level-1 and session_level+1 end$$;
create function private.guild_level_range(session_level int,band int) returns text
 language sql immutable security definer set search_path='' as
 $$select case when session_level is null then band||' a '||(band+3) else greatest(1,session_level-1)||' a '||least(20,session_level+1) end$$;
-- Com nível, a faixa é só o rótulo e sai dele: 1-4, 5-8, 9-12, 13-16 e 17-20.
create function private.guild_level_band(session_level int) returns int
 language sql immutable security definer set search_path='' as $$select (session_level-1)/4*4+1$$;
-- Ficha pronta: o critério que a mesa já usa para liberar os PV (private.guild_vtt,
-- "Configure os PV primeiro"): máximos de 1 a 9999 e atuais de 0 até os máximos.
-- Devolve o que falta, ou nulo se está pronta. A revisão da staff não conta.
create function private.guild_sheet_missing(details jsonb) returns text
 language sql immutable security definer set search_path='' as $$
 select nullif(concat_ws(' e ',
   case when hp_max is null or hp_max<1 then 'PV máximos' end,
   case when hp is null then 'PV atuais' when hp>hp_max and hp_max>0 then 'PV atuais (no máximo '||hp_max||')' end),'')
 from (select case when details->>'hp_max' ~ '^[0-9]{1,4}$' then (details->>'hp_max')::int end as hp_max,
              case when details->>'hp_current' ~ '^[0-9]{1,4}$' then (details->>'hp_current')::int end as hp) s
$$;
create function private.guild_month(at timestamptz) returns date
 language sql stable security definer set search_path='' as $$select date_trunc('month',at at time zone 'America/Sao_Paulo')::date$$;
-- Faltas no mês da sessão, não no do encerramento. Calculado na hora: o bloqueio acaba
-- sozinho na virada do mês, sem estado guardado. Staff não é bloqueada.
create function private.guild_absence_count(target uuid) returns int
 language sql stable security definer set search_path='' as $$
 select count(*)::int from public.guild_reservations r
 join public.guild_missions m on m.id=r.mission_id
 join public.profiles p on p.id=r.owner_id
 where r.owner_id=target and p.role='player' and r.status='absent' and r.absent_at is not null
   and private.guild_month(m.starts_at)=private.guild_month(now())
$$;
-- INTERRUPTOR do bloqueio por faltas: quantas no mês bloqueiam novas reservas; nulo desliga
-- recusas e avisos. As faltas continuam registradas e podem ser contadas.
-- Para religar, redefina só esta função, valendo do primeiro dia de um mês FUTURO: como só
-- contam sessões do mês corrente, nenhuma falta anterior à religação pune. Exemplo:
--   create or replace function private.guild_absence_limit() returns int language sql stable security definer set search_path='' as $$select case when now()>='2027-02-01 00:00-03' then 3 end$$;
create function private.guild_absence_limit() returns int
 language sql stable security definer set search_path='' as $$select null::int$$;
create function private.guild_absence_release() returns date
 language sql stable security definer set search_path='' as $$select (private.guild_month(now())+interval '1 month')::date$$;
revoke all on function private.guild_session_level(jsonb) from public,anon,authenticated;
revoke all on function private.guild_level_fits(int,int,int) from public,anon,authenticated;
revoke all on function private.guild_level_range(int,int) from public,anon,authenticated;
revoke all on function private.guild_level_band(int) from public,anon,authenticated;
revoke all on function private.guild_sheet_missing(jsonb) from public,anon,authenticated;
revoke all on function private.guild_month(timestamptz) from public,anon,authenticated;
revoke all on function private.guild_absence_count(uuid) from public,anon,authenticated;
revoke all on function private.guild_absence_limit() from public,anon,authenticated;
revoke all on function private.guild_absence_release() from public,anon,authenticated;

-- Para a tela: as faltas de quem chama no mês e, se bloqueado, quando volta a reservar.
-- Com o bloqueio desligado, limit e blocked_until são nulos.
create function private.guild_absences() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); n int; lim int:=private.guild_absence_limit();
begin
 if u is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 n:=private.guild_absence_count(u);
 return jsonb_build_object('count',n,'limit',lim,'blocked_until',case when n>=lim then private.guild_absence_release() end);
end $$;
revoke all on function private.guild_absences() from public,anon,authenticated;
grant execute on function private.guild_absences() to authenticated;
create function public.guild_absences() returns jsonb
 language sql stable security invoker set search_path='' as $$select private.guild_absences()$$;
revoke all on function public.guild_absences() from public,anon,authenticated;
grant execute on function public.guild_absences() to authenticated;

-- 2. Criar contrato, reservar e encerrar -------------------------------------
-- Cópia da definição do ciclo 4 (20261224234214); muda só "mission_create", "reserve" e,
-- em "mission_close", a trava dos jogadores e a hora da falta. Acrescenta "absence_fix".
CREATE OR REPLACE FUNCTION private.guild_action(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); c public.guild_characters%rowtype; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; w public.guild_credits%rowtype; i public.guild_items%rowtype; cycle_date date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date; target uuid; spent_credit boolean:=false; amount bigint; p int; present boolean; rewards jsonb; rr jsonb; lvl int; missing text; note text; attrs integer[]; thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
begin
 if u is null or role_name is null then raise exception 'Acesso não autorizado';end if;
 if a='character_create' then
   select array_agg(value::int order by ord) into attrs from jsonb_array_elements_text(b->'abilities') with ordinality x(value,ord);
   if attrs is null or (select array_agg(x order by x) from unnest(attrs) x)<>array[8,10,12,13,14,15] then raise exception 'Use os valores da matriz padrão 15,14,13,12,10,8';end if;
   insert into public.guild_characters(owner_id,name,ancestry,class_name,bio,abilities) values(u,trim(b->>'name'),trim(b->>'ancestry'),trim(b->>'class_name'),left(coalesce(b->>'bio',''),5000),attrs) returning id into target;
 elsif a='mission_create' then
   if role_name not in ('gm','admin','super_admin') then raise exception 'Acesso restrito aos mestres';end if;
   if (b->>'starts_at')::timestamptz<=now() then raise exception 'Escolha uma data futura';end if;
   lvl:=private.guild_session_level(b);
   insert into public.guild_missions(gm_id,title,description,starts_at,duration_minutes,capacity,band,session_level,difficulty,theme,hotmart_url,art) values(u,trim(b->>'title'),trim(b->>'description'),(b->>'starts_at')::timestamptz,(b->>'duration_minutes')::int,(b->>'capacity')::int,coalesce(private.guild_level_band(lvl),(b->>'band')::int),lvl,(b->>'difficulty')::int,left(coalesce(b->>'theme','Exploração'),80),nullif(trim(coalesce(b->>'hotmart_url','')),''),coalesce((b->>'art')::int,1)) returning id into target;
 elsif a='credit_set' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   target:=(b->>'owner_id')::uuid; amount:=(b->>'balance')::int;
   if amount not between 0 and 100 then raise exception 'Saldo inválido';end if;
   -- Opcional: chave presente com null significa "vi que não havia lançamento neste ciclo".
   if b ?| array['expected_balance','expected_unlimited'] then
     select * into w from public.guild_credits where owner_id=target and cycle=cycle_date for update;
     if (b ? 'expected_balance' and w.balance is distinct from (b->>'expected_balance')::int)
        or (b ? 'expected_unlimited' and w.unlimited is distinct from (b->>'expected_unlimited')::boolean) then
       raise exception 'O saldo mudou enquanto você editava. Confira o valor atual e tente de novo.';
     end if;
     if w.owner_id is null then
       -- Sem linha não há o que travar: a chave primária faz a segunda gravação esperar e ser recusada.
       insert into public.guild_credits(owner_id,cycle,balance,unlimited) values(target,cycle_date,amount,coalesce((b->>'unlimited')::boolean,false)) on conflict(owner_id,cycle) do nothing;
       if not found then raise exception 'O saldo mudou enquanto você editava. Confira o valor atual e tente de novo.';end if;
     end if;
   end if;
   insert into public.guild_credits(owner_id,cycle,balance,unlimited) values(target,cycle_date,amount,coalesce((b->>'unlimited')::boolean,false)) on conflict(owner_id,cycle) do update set balance=excluded.balance,unlimited=excluded.unlimited;
 elsif a='subscription_set' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   target:=(b->>'owner_id')::uuid;
   insert into public.guild_subscriptions(owner_id,plan,status,current_period_end,updated_at)
   values(target,b->>'plan',b->>'status',(b->>'current_period_end')::timestamptz,now())
   on conflict(owner_id) do update set
      plan=excluded.plan,status=excluded.status,current_period_end=excluded.current_period_end,updated_at=excluded.updated_at,
      -- Quem deixou a staff e recebe um plano da administração não está mais na cortesia.
      provider=case when guild_subscriptions.provider='staff' and exists(select 1 from public.profiles pr where pr.id=excluded.owner_id and pr.role='player')
                    then null else guild_subscriptions.provider end;
 elsif a='reserve' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for update;
   if found and m.gm_id=u then raise exception 'Você mestra este contrato';end if;
   if not found or m.status<>'open' or m.starts_at<=now() or m.booked>=m.capacity then raise exception 'Missão indisponível';end if;
   if role_name not in ('gm','admin','super_admin') then
     -- Um encerramento simultâneo que registre uma falta entra antes ou depois, nunca no meio.
     perform 1 from public.profiles where id=u for no key update;
     perform 1 from public.guild_subscriptions where owner_id=u and status='active' for share;
     if not found then raise exception 'Assinatura inativa: regularize para fazer novas reservas';end if;
     if private.guild_absence_count(u)>=private.guild_absence_limit() then raise exception 'Você teve % ou mais faltas neste mês. Novas reservas voltam a partir de %.',private.guild_absence_limit(),to_char(private.guild_absence_release(),'DD/MM/YYYY');end if;
   end if;
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found or not private.guild_level_fits(m.session_level,m.band,c.level) then
     if c.id is null or m.session_level is null then raise exception 'Personagem incompatível com a faixa de nível';end if;
     raise exception 'Este contrato aceita personagens de nível %',private.guild_level_range(m.session_level,m.band);
   end if;
   if exists(select 1 from public.guild_reservations where mission_id=m.id and owner_id=u and status<>'canceled') then raise exception 'Você já possui uma reserva';end if;
   missing:=private.guild_sheet_missing(c.sheet_details);
   if missing is not null then raise exception 'A ficha de % ainda não está pronta para jogar. Falta preencher: %.',c.name,missing;end if;
   -- A cortesia é determinada pelo cargo autorizado nesta ação, não pela assinatura.
   if role_name not in ('gm','admin','super_admin') then
     perform private.guild_credit_grant(u);
     select * into w from public.guild_credits where owner_id=u and cycle=cycle_date for update;
     if not found or (not w.unlimited and w.balance<1) then raise exception 'Sem créditos no ciclo atual';end if;
     spent_credit:=not w.unlimited;
     if spent_credit then update public.guild_credits set balance=balance-1 where owner_id=u and cycle=cycle_date;end if;
   end if;
   insert into public.guild_reservations(mission_id,owner_id,character_id,cycle,spent) values(m.id,u,c.id,cycle_date,spent_credit) returning id into target;
   update public.guild_missions set booked=booked+1 where id=m.id;
 elsif a='cancel' then
   select * into r from public.guild_reservations where id=(b->>'reservation_id')::uuid and owner_id=u;
   if not found then raise exception 'Reserva não encontrada';end if;
   select * into m from public.guild_missions where id=r.mission_id for update;
   select * into r from public.guild_reservations where id=r.id for update;
   if r.status<>'reserved' or m.status<>'open' or m.starts_at<now()+interval '48 hours' then raise exception 'Cancelamento permitido até 48 horas antes da missão';end if;
   update public.guild_reservations set status='canceled' where id=r.id;
   update public.guild_missions set booked=booked-1 where id=m.id;
   if r.spent and r.cycle=cycle_date then update public.guild_credits set balance=balance+1 where owner_id=u and cycle=r.cycle;end if;
   target:=r.id;
 elsif a='mission_close' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for update;
   if not found or m.status<>'open' or m.starts_at>now() or (m.gm_id<>u and role_name not in ('admin','super_admin')) or role_name not in ('gm','admin','super_admin') then raise exception 'Missão não pode ser encerrada';end if;
   if exists(select 1 from public.guild_reservations where mission_id=m.id and status='reserved' and owner_id=u) then
      raise exception 'Você não pode registrar recompensa do próprio personagem';
   end if;
   rewards:=b->'rewards';
   if jsonb_typeof(rewards) is distinct from 'object' then raise exception 'Informe as recompensas';end if;
   -- Mesma trava de "reserve" e "wait_join", em ordem fixa: a contagem de faltas não se perde.
   perform 1 from public.profiles pr where pr.id in (select res.owner_id from public.guild_reservations res where res.mission_id=m.id and res.status='reserved') order by pr.id for no key update;
   for r in select * from public.guild_reservations where mission_id=m.id and status='reserved' order by character_id for update loop
      rr:=rewards->r.id::text;
      if rr is null then raise exception 'Informe presença e recompensa de todos';end if;
      p:=(rr->>'peg')::int;amount:=coalesce((rr->>'gold_cp')::bigint,0);
      if p is null or p not between 0 and m.difficulty or amount not between 0 and 100000000 then raise exception 'Recompensa inválida';end if;
      -- Opcional: sem "present", 0 PEG continua significando ausência.
      if rr ? 'present' and jsonb_typeof(rr->'present')<>'boolean' then raise exception 'Recompensa inválida';end if;
      present:=coalesce((rr->>'present')::boolean,p>0);
      if not present and (p<>0 or amount<>0) then raise exception 'Recompensa inválida';end if;
      update public.guild_characters set peg=peg+p,gold_cp=gold_cp+amount where id=r.character_id;
      update public.guild_reservations set status=case when present then 'attended' else 'absent' end,absent_at=case when present then null else now() end,peg_awarded=p,gold_awarded_cp=amount where id=r.id;
   end loop;
   insert into public.guild_reports(mission_id,result,narrative,author_id) values(m.id,b->>'result',trim(b->>'narrative'),u);
   update public.guild_missions set status='closed' where id=m.id;target:=m.id;
 elsif a='absence_fix' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   note:=trim(coalesce(b->>'reason',''));
   if length(note) not between 1 and 500 then raise exception 'Informe o motivo da correção, com até 500 caracteres';end if;
   select * into r from public.guild_reservations where id=(b->>'reservation_id')::uuid;
   if not found then raise exception 'Reserva não encontrada';end if;
   if r.owner_id=u then raise exception 'Você não pode corrigir a própria falta';end if;
   -- Mesma ordem de travas do encerramento: contrato, jogador, reserva.
   perform 1 from public.guild_missions where id=r.mission_id for update;
   perform 1 from public.profiles where id=r.owner_id for no key update;
   select * into r from public.guild_reservations where id=r.id for update;
   if r.status<>'absent' then raise exception 'Esta reserva não tem falta para corrigir';end if;
   update public.guild_reservations set status='attended',peg_awarded=0,gold_awarded_cp=0,absent_at=null where id=r.id;
   target:=r.id;
 elsif a='level_up' then
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found or c.level>=20 or c.peg<thresholds[c.level+1] then raise exception 'Evolução indisponível';end if;
   update public.guild_characters set level=level+1 where id=c.id;target:=c.id;
 elsif a='item_create' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   insert into public.guild_items(name,description,category,price_cp,stock,discount) values(trim(b->>'name'),left(coalesce(b->>'description',''),5000),b->>'category',(b->>'price_cp')::bigint,(b->>'stock')::int,coalesce((b->>'discount')::int,0)) returning id into target;
 elsif a='item_offer' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   -- Opcional: estoque que a tela mostrou. A linha travada impede uma compra entre a conferência e a gravação.
   if b ? 'expected_stock' then
     select * into i from public.guild_items where id=(b->>'item_id')::uuid for update;
     if found and i.stock is distinct from (b->>'expected_stock')::int then raise exception 'O estoque mudou enquanto você editava. Confira o valor atual e tente de novo.';end if;
   end if;
   update public.guild_items set discount=(b->>'discount')::int,stock=(b->>'stock')::int where id=(b->>'item_id')::uuid returning id into target;
   if target is null then raise exception 'Item não encontrado';end if;
 elsif a='buy' then
   select * into i from public.guild_items where id=(b->>'item_id')::uuid for update;
   if not found or i.stock<1 then raise exception 'Item indisponível';end if;
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found then raise exception 'Personagem inválido';end if;
   amount:=(i.price_cp*(100-i.discount)+99)/100;
   if c.gold_cp<amount then raise exception 'Ouro insuficiente';end if;
   if (b->>'expected_price_cp')::bigint is distinct from amount then raise exception 'Preço alterado; atualize o mercado';end if;
   update public.guild_characters set gold_cp=gold_cp-amount where id=c.id;
   update public.guild_items set stock=stock-1 where id=i.id;
   insert into public.guild_inventory(character_id,item_id,quantity) values(c.id,i.id,1) on conflict(character_id,item_id) do update set quantity=guild_inventory.quantity+1;
   insert into public.guild_purchases(owner_id,character_id,item_id,price_cp) values(u,c.id,i.id,amount) returning id into target;
 elsif a='lore_create' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   insert into public.guild_lore(author_id,title,category,body,art) values(u,trim(b->>'title'),b->>'category',trim(b->>'body'),coalesce((b->>'art')::int,3)) returning id into target;
 elsif a='rumor_create' then
   insert into public.guild_rumors(author_id,title,body) values(u,trim(b->>'title'),trim(b->>'body')) returning id into target;
 elsif a='rumor_review' then
   if role_name<>'super_admin' then raise exception 'Somente Super ADM pode validar o cânone';end if;
   update public.guild_rumors set status=b->>'status' where id=(b->>'id')::uuid returning id into target;
   if target is null then raise exception 'Boato não encontrado';end if;
 else raise exception 'Operação desconhecida';end if;
 insert into public.guild_events(actor_id,action,target_id,detail) values(u,a,target,note);
 return jsonb_build_object('ok',true,'id',target);
end $function$;

-- 3. Editar contrato ---------------------------------------------------------
-- Cópia da definição do ciclo 4 (20261224234214); muda só "mission_edit". O contrato
-- fica travado desde o início, como em "reserve" e "wait_join": quem entra na fila
-- durante a mudança é avaliado pela regra nova.
create or replace function private.guild_edit(a text,b jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); target uuid; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; lvl int; bnd int; current_cycle date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date;
begin
 if u is null or role_name is null then raise exception 'Acesso não autorizado';end if;
 if a='character_edit' then
  update public.guild_characters set name=trim(b->>'name'),bio=left(coalesce(b->>'bio',''),5000),background=left(trim(coalesce(b->>'background','')),120),subclass=left(trim(coalesce(b->>'subclass','')),120),sheet_notes=left(coalesce(b->>'sheet_notes',''),12000) where id=(b->>'id')::uuid and owner_id=u returning id into target;
 elsif a in ('mission_edit','mission_cancel') then
  select * into m from public.guild_missions where id=(b->>'id')::uuid for update;
  if not found or role_name not in ('gm','admin','super_admin') or (role_name='gm' and m.gm_id<>u) or m.status<>'open'
     or (m.starts_at<=now() and (a<>'mission_cancel' or role_name='gm')) then raise exception 'Contrato indisponível para alteração';end if;
  -- Sessão que não aconteceu: só a administração, e nunca durante o horário previsto.
  if m.starts_at<=now() and m.starts_at+make_interval(mins=>m.duration_minutes)>now() then
   raise exception 'A sessão ainda pode estar em andamento. Cancele só depois do fim da duração prevista.';
  end if;
  if a='mission_edit' then
   if m.booked>0 then raise exception 'Não é possível editar um contrato com reservas ativas';end if;
   if (b->>'starts_at')::timestamptz<=now() then raise exception 'Escolha uma data futura';end if;
   -- Sem o campo (front anterior), o nível fica; mas trocar a faixa ali é pedir a regra de faixa.
   bnd:=(b->>'band')::int;
   lvl:=case when b ? 'session_level' then private.guild_session_level(b) when bnd=m.band then m.session_level end;
   bnd:=coalesce(private.guild_level_band(lvl),bnd);
   update public.guild_missions set title=trim(b->>'title'),description=trim(b->>'description'),starts_at=(b->>'starts_at')::timestamptz,duration_minutes=(b->>'duration_minutes')::int,capacity=(b->>'capacity')::int,band=bnd,session_level=lvl,difficulty=(b->>'difficulty')::int,theme=left(coalesce(b->>'theme','Exploração'),80),hotmart_url=nullif(trim(coalesce(b->>'hotmart_url','')),''),art=(b->>'art')::int where id=m.id returning id into target;
   -- Só quando a regra de nível muda: quem evoluiu esperando não sai por uma troca de título.
   if (lvl,bnd) is distinct from (m.session_level,m.band) then
    with gone as (
     update public.guild_waitlist w set status='left' from public.guild_characters c
     where w.mission_id=m.id and w.status='waiting' and c.id=w.character_id and not private.guild_level_fits(lvl,bnd,c.level)
     returning w.owner_id,c.name)
    insert into public.guild_notifications(owner_id,kind,message,target_id)
    select g.owner_id,'notice',left('Você saiu da lista de espera de '||trim(b->>'title')||': o contrato agora aceita níveis '||private.guild_level_range(lvl,bnd)||', e '||g.name||' não se encaixa.',300),m.id from gone g;
   end if;
  else
   if length(trim(coalesce(b->>'reason',''))) not between 1 and 500 then raise exception 'Informe o motivo do cancelamento';end if;
   for r in select * from public.guild_reservations where mission_id=m.id and status='reserved' order by owner_id for update loop
    if r.spent and r.cycle=current_cycle then update public.guild_credits set balance=balance+1 where owner_id=r.owner_id and cycle=r.cycle;end if;
    update public.guild_reservations set status='canceled' where id=r.id;
   end loop;
   update public.guild_missions set booked=0,status='canceled',cancel_reason=trim(b->>'reason') where id=m.id returning id into target;
  end if;
 elsif a='lore_edit' then
  if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
  update public.guild_lore set title=trim(b->>'title'),category=b->>'category',body=trim(b->>'body'),art=(b->>'art')::int where id=(b->>'id')::uuid returning id into target;
 elsif a='rumor_edit' then
  update public.guild_rumors set title=trim(b->>'title'),body=trim(b->>'body') where id=(b->>'id')::uuid and status='Rumor' and (author_id=u or role_name='super_admin') returning id into target;
 else raise exception 'Operação desconhecida';end if;
 if target is null then raise exception 'Registro não encontrado ou acesso não autorizado';end if;
 insert into public.guild_events(actor_id,action,target_id) values(u,a,target);
 return jsonb_build_object('ok',true,'id',target);
end $$;

-- 4. Fila de espera ----------------------------------------------------------
-- Cópia da definição da Rodada 4 (20261221213550); muda só "wait_join".
CREATE OR REPLACE FUNCTION private.guild_extra(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); target uuid; c public.guild_characters%rowtype; m public.guild_missions%rowtype; details jsonb; k text; v text; missing text;
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 if a='sheet_save' then
   select * into c from public.guild_characters where id=(b->>'id')::uuid and owner_id=u for update;
   if not found then raise exception 'Personagem não encontrado';end if;
   details:=b->'details';
   if jsonb_typeof(details) is distinct from 'object' or octet_length(details::text)>32000 then raise exception 'Ficha inválida';end if;
   for k,v in select key,value from jsonb_each_text(details) loop
    if k not in ('hp_current','hp_max','armor_class','initiative','speed','saving_throws','skills','proficiencies','languages','features','feats','spells','spell_slots','equipment','alignment','appearance','personality','ideals','bonds','flaws') or length(v)>4000 then raise exception 'Campo de ficha inválido';end if;
   end loop;
   update public.guild_characters set sheet_details=details,sheet_review='pending' where id=c.id;target:=c.id;
 elsif a='sheet_review' then
   if rn not in ('admin','super_admin','gm') then raise exception 'Acesso restrito';end if;
   select * into c from public.guild_characters where id=(b->>'id')::uuid for update;
   if found and c.owner_id=u then raise exception 'Você não pode revisar a ficha do próprio personagem';end if;
   if not found or (rn='gm' and not exists(select 1 from public.guild_reservations r join public.guild_missions assigned_mission on assigned_mission.id=r.mission_id where r.character_id=c.id and assigned_mission.gm_id=u and r.status in ('reserved','attended'))) then raise exception 'Ficha não disponível para revisão';end if;
   if b->>'status' not in ('approved','changes_requested') then raise exception 'Revisão inválida';end if;
   update public.guild_characters set sheet_review=b->>'status' where id=c.id;
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(c.owner_id,'sheet',case when b->>'status'='approved' then 'Seu registro de ficha foi aprovado.' else 'Seu mestre solicitou uma revisão da ficha.' end,c.id);
   target:=c.id;
 elsif a='wait_join' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for update;
   if found and m.gm_id=u then raise exception 'Você mestra este contrato';end if;
   if not found or m.status<>'open' or m.starts_at<=now() or m.booked<m.capacity then raise exception 'A lista de espera só está disponível para mesas lotadas';end if;
   if rn not in ('gm','admin','super_admin') then
     -- Um encerramento simultâneo que registre uma falta entra antes ou depois, nunca no meio.
     perform 1 from public.profiles where id=u for no key update;
     perform 1 from public.guild_subscriptions where owner_id=u and status='active' for share;
     if not found then raise exception 'Assinatura inativa: regularize para fazer novas reservas';end if;
     if private.guild_absence_count(u)>=private.guild_absence_limit() then raise exception 'Você teve % ou mais faltas neste mês. Novas reservas voltam a partir de %.',private.guild_absence_limit(),to_char(private.guild_absence_release(),'DD/MM/YYYY');end if;
   end if;
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u;
   if not found or not private.guild_level_fits(m.session_level,m.band,c.level) then
     if c.id is null or m.session_level is null then raise exception 'Personagem incompatível';end if;
     raise exception 'Este contrato aceita personagens de nível %',private.guild_level_range(m.session_level,m.band);
   end if;
   if exists(select 1 from public.guild_reservations where mission_id=m.id and owner_id=u and status<>'canceled') then raise exception 'Você já possui uma reserva';end if;
   if exists(select 1 from public.guild_waitlist where mission_id=m.id and owner_id=u and status='waiting') then raise exception 'Você já está na lista de espera';end if;
   missing:=private.guild_sheet_missing(c.sheet_details);
   if missing is not null then raise exception 'A ficha de % ainda não está pronta para jogar. Falta preencher: %.',c.name,missing;end if;
   insert into public.guild_waitlist(mission_id,owner_id,character_id) values(m.id,u,c.id) returning id into target;
 elsif a='wait_leave' then
   update public.guild_waitlist set status='left' where id=(b->>'id')::uuid and owner_id=u and status='waiting' returning id into target;
   if target is null then raise exception 'Inscrição não encontrada';end if;
 elsif a='notifications_read' then
   update public.guild_notifications set read_at=now() where owner_id=u and read_at is null;
   return jsonb_build_object('ok',true);
 else raise exception 'Operação desconhecida';end if;
 insert into public.guild_events(actor_id,action,target_id) values(u,a,target);
 return jsonb_build_object('ok',true,'id',target);
end $function$;

-- Cópia da definição da V0.5 (20261209202638); a mensagem de vaga avisa quem ainda não
-- pode reservar.
create or replace function private.guild_mission_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='open' and new.starts_at>now() and old.booked=old.capacity and new.booked<new.capacity then
  insert into public.guild_notifications(owner_id,kind,message,target_id) select w.owner_id,'vacancy',left('Uma vaga abriu em '||new.title||'. '||case
    when private.guild_absence_count(w.owner_id)>=private.guild_absence_limit() then 'Pelas faltas deste mês, você só volta a reservar a partir de '||to_char(private.guild_absence_release(),'DD/MM/YYYY')||'.'
    when not private.guild_level_fits(new.session_level,new.band,c.level) then c.name||' já não se encaixa nos níveis '||private.guild_level_range(new.session_level,new.band)||'; reserve com outro personagem.'
    when private.guild_sheet_missing(c.sheet_details) is not null then 'Antes de reservar, preencha na ficha de '||c.name||': '||private.guild_sheet_missing(c.sheet_details)||'.'
    else 'Consulte o mural para reservar.' end,300),new.id
   from public.guild_waitlist w join public.guild_characters c on c.id=w.character_id where w.mission_id=new.id and w.status='waiting';
 elsif new.status in ('canceled','closed') and new.status<>old.status then
  update public.guild_waitlist set status='left' where mission_id=new.id and status='waiting';
 end if;
 return new;
end $$;

-- 5. Aviso de falta ----------------------------------------------------------
-- Cópia da definição do ciclo 4 (20261224234214); acrescenta a correção de falta e, com o
-- bloqueio ligado, o aviso da falta anterior ao limite e o da que bloqueia.
create or replace function private.guild_reservation_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare title text; gold text; started boolean; this_month boolean; absences int; lim int:=private.guild_absence_limit();
begin
 select m.title,m.starts_at<=now(),private.guild_month(m.starts_at)=private.guild_month(now()) into title,started,this_month from public.guild_missions m where m.id=new.mission_id;
 if tg_op='INSERT' then
  update public.guild_waitlist set status='fulfilled' where mission_id=new.mission_id and owner_id=new.owner_id and status='waiting';
  insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reservation',left('Seu nome foi inscrito em '||title||'.',300),new.mission_id);
 elsif new.status is distinct from old.status then
  -- O jogador não cancela depois do início: aqui só chega a sessão que não aconteceu.
  if new.status='canceled' and started then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('A sessão de '||title||' não aconteceu e foi cancelada.'
    ||case when new.spent and new.cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date then ' Seu crédito foi devolvido.' else '' end,300),new.mission_id);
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
  -- Sessão de outro mês, encerrada com atraso, não muda a contagem deste mês.
  elsif new.status='absent' and this_month then
   absences:=private.guild_absence_count(new.owner_id);
   if absences=lim-1 then
    insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'notice',left('Falta registrada em '||title||'. É a '||absences||'ª neste mês: com mais uma, novas reservas ficam bloqueadas até '||to_char(private.guild_absence_release(),'DD/MM/YYYY')||'.',300),new.mission_id);
   elsif absences=lim then
    insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'notice',left('Falta registrada em '||title||'. É a '||absences||'ª neste mês: novas reservas voltam a partir de '||to_char(private.guild_absence_release(),'DD/MM/YYYY')||'. As que você já tem continuam valendo.',300),new.mission_id);
   end if;
  end if;
 end if;
 return new;
end $$;

notify pgrst,'reload schema';
