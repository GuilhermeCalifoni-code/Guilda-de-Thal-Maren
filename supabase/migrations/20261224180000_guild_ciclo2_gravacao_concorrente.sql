-- Ciclo 2: gravação concorrente de créditos e estoque, e nome de conta suspensa.
-- Só acrescenta: assinatura, dono e permissões continuam os mesmos.
-- A transação é controlada pelo executor da migração.

-- Cópia da definição da Rodada 4 (20261221213550); mudam só os blocos dos campos
-- opcionais expected_* em credit_set e item_offer. Sem esses campos, nada muda.
CREATE OR REPLACE FUNCTION private.guild_action(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); c public.guild_characters%rowtype; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; w public.guild_credits%rowtype; i public.guild_items%rowtype; cycle_date date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date; target uuid; spent_credit boolean:=false; amount bigint; p int; rewards jsonb; rr jsonb; attrs integer[]; thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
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
      plan=excluded.plan,status=excluded.status,current_period_end=excluded.current_period_end,updated_at=excluded.updated_at;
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
      if p is null or p not between 0 and m.difficulty or amount not between 0 and 100000000 or (p=0 and amount<>0) then raise exception 'Recompensa inválida';end if;
      update public.guild_characters set peg=peg+p,gold_cp=gold_cp+amount where id=r.character_id;
      update public.guild_reservations set status=case when p>0 then 'attended' else 'absent' end,peg_awarded=p,gold_awarded_cp=amount where id=r.id;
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

-- Antes, conta suspensa ou com o segundo fator pendente ainda mudava o próprio nome.
-- guild_role() é nulo nesses casos; é security definer, então não reavalia esta política.
-- Nome só com espaços é recusado apenas na edição pelo próprio membro: não é uma
-- restrição da tabela, então perfis já gravados e o provisionamento não são afetados.
alter policy profiles_update_own on public.profiles
  using ((select auth.uid())=id and (select private.guild_role()) is not null)
  with check ((select auth.uid())=id and (select private.guild_role()) is not null and display_name ~ '\S');
