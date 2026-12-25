-- Ciclo 4: crédito mensal automático, presença com 0 PEG e sessão que não aconteceu.
-- Compatível com o front em produção: assinaturas e permissões não mudam, e as
-- chamadas antigas continuam com o mesmo significado.
-- A transação é controlada pelo executor da migração.

-- As funções abaixo são cópias completas. Aplicar fora de ordem apagaria ou
-- reverteria regras dos ciclos anteriores; por isso a migração se recusa.
do $$
begin
 if to_regclass('public.guild_purchases_owner') is null then
   raise exception 'Ciclo 4 não aplicado: falta a migração do ciclo 1 (20261224163140). Nada foi alterado.';
 end if;
 if position('expected_stock' in pg_get_functiondef('private.guild_action(text,jsonb)'::regprocedure))=0 then
   raise exception 'Ciclo 4 não aplicado: falta a migração do ciclo 2 (20261224180000). Nada foi alterado.';
 end if;
end $$;

-- 1. Crédito mensal ----------------------------------------------------------
-- Cria o lançamento do mês a partir do plano; "target" nulo significa todos.
-- Um lançamento por mês, e o que existe nunca muda. Consequências:
--  * lançamento manual vale, inclusive com saldo 0;
--  * trocar de plano, cancelar e reativar no mesmo mês não dá crédito novo: o plano
--    novo vale no mês seguinte, e a administração ajusta à mão se quiser;
--  * quem só fica ativo ou recebe plano no meio do mês ganha o valor cheio, uma vez.
-- Vencimento passado não gera, mesmo com a situação "active": nada marca o atraso
-- sozinho, e o erro seguro é não dar crédito. Sem data, não há vencimento.
create function private.guild_credit_grant(target uuid) returns void
 language sql volatile security definer set search_path='' as $$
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
   and not exists(select 1 from public.guild_credits c where c.owner_id=s.owner_id and c.cycle=g.cycle)
 order by s.owner_id
 on conflict(owner_id,cycle) do nothing
$$;
revoke all on function private.guild_credit_grant(uuid) from public,anon,authenticated;

-- O front chama antes de ler guild_credits. O jogador garante o próprio crédito; a
-- administração, que vê o saldo de todos, garante o de todos. Repetir não muda nada.
create function private.guild_credits_ensure() returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); role_name text:=private.guild_role();
begin
 if u is null or role_name is null then raise exception 'Acesso não autorizado';end if;
 if role_name in ('admin','super_admin') then perform private.guild_credit_grant(null);
 elsif role_name='player' then perform private.guild_credit_grant(u);
 end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function private.guild_credits_ensure() from public,anon,authenticated;
grant execute on function private.guild_credits_ensure() to authenticated;
create function public.guild_credits_ensure() returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_credits_ensure()$$;
revoke all on function public.guild_credits_ensure() from public,anon,authenticated;
grant execute on function public.guild_credits_ensure() to authenticated;

-- 2. guild_action ------------------------------------------------------------
-- Cópia da definição do ciclo 2 (20261224180000). Muda só: o crédito do mês em
-- "reserve", o campo opcional "present" em "mission_close" e o fim da cortesia em
-- "subscription_set".
CREATE OR REPLACE FUNCTION private.guild_action(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); c public.guild_characters%rowtype; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; w public.guild_credits%rowtype; i public.guild_items%rowtype; cycle_date date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date; target uuid; spent_credit boolean:=false; amount bigint; p int; present boolean; rewards jsonb; rr jsonb; attrs integer[]; thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
begin
 if u is null or role_name is null then raise exception 'Acesso não autorizado';end if;
 if a='character_create' then
   select array_agg(value::int order by ord) into attrs from jsonb_array_elements_text(b->'abilities') with ordinality x(value,ord);
   if attrs is null or (select array_agg(x order by x) from unnest(attrs) x)<>array[8,10,12,13,14,15] then raise exception 'Use os valores da matriz padrão 15,14,13,12,10,8';end if;
   insert into public.guild_characters(owner_id,name,ancestry,class_name,bio,abilities) values(u,trim(b->>'name'),trim(b->>'ancestry'),trim(b->>'class_name'),left(coalesce(b->>'bio',''),5000),attrs) returning id into target;
 elsif a='mission_create' then
   if role_name not in ('gm','admin','super_admin') then raise exception 'Acesso restrito aos mestres';end if;
   if (b->>'starts_at')::timestamptz<=now() then raise exception 'Escolha uma data futura';end if;
   insert into public.guild_missions(gm_id,title,description,starts_at,duration_minutes,capacity,band,difficulty,theme,hotmart_url,art) values(u,trim(b->>'title'),trim(b->>'description'),(b->>'starts_at')::timestamptz,(b->>'duration_minutes')::int,(b->>'capacity')::int,(b->>'band')::int,(b->>'difficulty')::int,left(coalesce(b->>'theme','Exploração'),80),nullif(trim(coalesce(b->>'hotmart_url','')),''),coalesce((b->>'art')::int,1)) returning id into target;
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
     perform 1 from public.guild_subscriptions where owner_id=u and status='active' for share;
     if not found then raise exception 'Assinatura inativa: regularize para fazer novas reservas';end if;
   end if;
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found or c.level not between m.band and m.band+3 then raise exception 'Personagem incompatível com a faixa de nível';end if;
   if exists(select 1 from public.guild_reservations where mission_id=m.id and owner_id=u and status<>'canceled') then raise exception 'Você já possui uma reserva';end if;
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
      update public.guild_reservations set status=case when present then 'attended' else 'absent' end,peg_awarded=p,gold_awarded_cp=amount where id=r.id;
   end loop;
   insert into public.guild_reports(mission_id,result,narrative,author_id) values(m.id,b->>'result',trim(b->>'narrative'),u);
   update public.guild_missions set status='closed' where id=m.id;target:=m.id;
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
 insert into public.guild_events(actor_id,action,target_id) values(u,a,target);
 return jsonb_build_object('ok',true,'id',target);
end $function$;

-- 3. Sessão que não aconteceu ------------------------------------------------
-- Cópia da definição da V0.4 (20261209202215); muda só a conferência de horário.
-- A devolução segue a regra que já existia: só o crédito gasto no mês corrente volta.
create or replace function private.guild_edit(a text,b jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); target uuid; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; current_cycle date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date;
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
   update public.guild_missions set title=trim(b->>'title'),description=trim(b->>'description'),starts_at=(b->>'starts_at')::timestamptz,duration_minutes=(b->>'duration_minutes')::int,capacity=(b->>'capacity')::int,band=(b->>'band')::int,difficulty=(b->>'difficulty')::int,theme=left(coalesce(b->>'theme','Exploração'),80),hotmart_url=nullif(trim(coalesce(b->>'hotmart_url','')),''),art=(b->>'art')::int where id=m.id returning id into target;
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

-- Cópia da definição do ciclo 1 (20261224163140); acrescenta a mensagem da sessão
-- que não aconteceu e a da presença sem recompensa.
create or replace function private.guild_reservation_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare title text; gold text; started boolean;
begin
 select m.title,m.starts_at<=now() into title,started from public.guild_missions m where m.id=new.mission_id;
 if tg_op='INSERT' then
  update public.guild_waitlist set status='fulfilled' where mission_id=new.mission_id and owner_id=new.owner_id and status='waiting';
  insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reservation',left('Seu nome foi inscrito em '||title||'.',300),new.mission_id);
 elsif new.status is distinct from old.status then
  -- O jogador não cancela depois do início: aqui só chega a sessão que não aconteceu.
  if new.status='canceled' and started then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('A sessão de '||title||' não aconteceu e foi cancelada.'
    ||case when new.spent and new.cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date then ' Seu crédito foi devolvido.' else '' end,300),new.mission_id);
  elsif new.status='canceled' then insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('Sua reserva em '||title||' foi cancelada.',300),new.mission_id);
  elsif new.status='attended' and new.peg_awarded=0 and new.gold_awarded_cp=0 then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reward',left('Presença registrada em '||title||', sem recompensas.',300),new.character_id);
  elsif new.status='attended' then
   gold:=replace(to_char(new.gold_awarded_cp/100,'FM999,999,999,999,999,990'),',','.')
    ||case when new.gold_awarded_cp%100=0 then '' else ','||rtrim(to_char(new.gold_awarded_cp%100,'FM00'),'0') end;
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reward',left('Recompensas registradas: '||new.peg_awarded||' PEG e '||gold||' PO em '||title||'.',300),new.character_id);
  end if;
 end if;
 return new;
end $$;

notify pgrst,'reload schema';
