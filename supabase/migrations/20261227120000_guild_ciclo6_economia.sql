-- Ciclo 6, economia: extrato de ouro e PEG, ativo; interruptores de funções; e devolução de
-- compra em até 24 horas, que entra DESLIGADA.
-- Para ligar, só com o ok do Guilherme (compra feita antes de ligar nunca devolve):
--   update private.guild_features set enabled=true,enabled_at=now() where name='purchase_refund';
-- Para desligar de novo:
--   update private.guild_features set enabled=false where name='purchase_refund';
--
-- Compatível com o front em produção: só acrescenta tabela, colunas e a ação
-- "purchase_refund". Independe da migração 20261225120000 (MFA).
-- A transação é controlada pelo executor da migração.
--
-- Reversão: reaplicar private.guild_action do ciclo 5 (20261226120000). O extrato continua
-- correto, mas os lançamentos novos passam a sair como "ajuste". Para parar também o extrato:
--   drop trigger guild_ledger_insert on public.guild_characters;
--   drop trigger guild_ledger_update on public.guild_characters;
-- Tabela e colunas podem ficar. Religar depois exige novo lançamento "inicial" da diferença.

-- private.guild_action é copiada inteira abaixo: fora de ordem, reverteria outro ciclo.
do $$
begin
 if to_regprocedure('private.guild_sheet_missing(jsonb)') is null
    or position('absence_fix' in pg_get_functiondef('private.guild_action(text,jsonb)'::regprocedure))=0 then
   raise exception 'Ciclo 6 não aplicado: falta a migração do ciclo 5 (20261226120000). Nada foi alterado.';
 end if;
 if to_regclass('public.guild_ledger') is not null or to_regclass('private.guild_features') is not null
    or exists(select 1 from pg_attribute where attrelid='public.guild_purchases'::regclass and attname in ('refunded_at','refund_until') and not attisdropped) then
   raise exception 'Ciclo 6 não aplicado: o extrato, os interruptores ou a devolução já existem neste banco. Nada foi alterado.';
 end if;
end $$;

-- Ninguém muda saldo nem compra até o fim da transação: o saldo inicial não perde nada.
lock table public.guild_characters in share row exclusive mode;
lock table public.guild_purchases in access exclusive mode;

-- 1. Extrato -----------------------------------------------------------------
-- reference_id: contrato em "recompensa"; compra em "compra" e "devolucao"; nulo no resto.
-- Sem chave estrangeira, porque aponta para tabelas diferentes. Apagar o personagem ou o
-- perfil leva o extrato junto e não é impedido por ele.
create table public.guild_ledger(
 id bigint generated always as identity primary key,
 character_id uuid not null references public.guild_characters(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check(kind in ('inicial','recompensa','compra','devolucao','ajuste')),
 gold_delta_cp bigint not null,
 gold_balance_cp bigint not null check(gold_balance_cp>=0),
 peg_delta int not null,
 peg_balance int not null check(peg_balance>=0),
 reference_id uuid,
 created_at timestamptz not null default now(),
 check(gold_delta_cp<>0 or peg_delta<>0)
);
create index guild_ledger_character on public.guild_ledger(character_id,id desc);
create index guild_ledger_owner on public.guild_ledger(owner_id,id desc);
alter table public.guild_ledger enable row level security;
revoke all on public.guild_ledger from public,anon,authenticated,service_role;
grant select on public.guild_ledger to authenticated;
create policy ledger_read on public.guild_ledger for select to authenticated using ((select private.guild_role()) is not null and (owner_id=(select auth.uid()) or (select private.guild_role()) in ('admin','super_admin')));

-- Diz ao gatilho o motivo da próxima mudança de saldo. Vale só nesta transação; quem chama
-- limpa com (null,null) logo depois do update, para o motivo não vazar para outra mudança.
create function private.guild_ledger_reason(kind text,reference uuid) returns void
 language plpgsql security definer set search_path='' as $$
begin
 perform set_config('guild.ledger_kind',coalesce(kind,''),true),set_config('guild.ledger_reference',coalesce(reference::text,''),true);
end $$;
revoke all on function private.guild_ledger_reason(text,uuid) from public,anon,authenticated;

create function private.guild_ledger_write() returns trigger
 language plpgsql security definer set search_path='' as $$
declare gold bigint:=new.gold_cp; points int:=new.peg;
begin
 if tg_op='UPDATE' then gold:=gold-old.gold_cp;points:=points-old.peg;end if;
 insert into public.guild_ledger(character_id,owner_id,kind,gold_delta_cp,gold_balance_cp,peg_delta,peg_balance,reference_id)
 values(new.id,new.owner_id,coalesce(nullif(current_setting('guild.ledger_kind',true),''),'ajuste'),gold,new.gold_cp,points,new.peg,nullif(current_setting('guild.ledger_reference',true),'')::uuid);
 return null;
end $$;
revoke all on function private.guild_ledger_write() from public,anon,authenticated;
create trigger guild_ledger_insert after insert on public.guild_characters for each row
 when (new.gold_cp<>0 or new.peg<>0) execute function private.guild_ledger_write();
-- Sem "of gold_cp,peg": assim também pega a mudança feita por outro gatilho.
create trigger guild_ledger_update after update on public.guild_characters for each row
 when (new.gold_cp<>old.gold_cp or new.peg<>old.peg) execute function private.guild_ledger_write();

-- Ponto de partida: o saldo de hoje. O passado não é reconstruído.
insert into public.guild_ledger(character_id,owner_id,kind,gold_delta_cp,gold_balance_cp,peg_delta,peg_balance)
select id,owner_id,'inicial',gold_cp,gold_cp,peg,peg from public.guild_characters where gold_cp<>0 or peg<>0 order by created_at,id;

-- 2. Interruptores -----------------------------------------------------------
-- Um por função pronta que espera aprovação. Nenhuma tela liga: só um update no banco.
-- Função nova: acrescente a linha na migração dela e confira private.guild_feature('nome').
create table private.guild_features(
 name text primary key,
 enabled boolean not null default false,
 enabled_at timestamptz,
 check(not enabled or enabled_at is not null)
);
alter table private.guild_features enable row level security;
revoke all on private.guild_features from public,anon,authenticated,service_role;
insert into private.guild_features(name) values('purchase_refund');

-- Interna. Nome desconhecido conta como desligado.
create function private.guild_feature(feature text) returns boolean
 language sql stable security definer set search_path='' as
 $$select coalesce((select f.enabled from private.guild_features f where f.name=feature),false)$$;
revoke all on function private.guild_feature(text) from public,anon,authenticated;

-- Para a tela: {"purchase_refund": false}.
create function private.guild_features() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 return (select coalesce(jsonb_object_agg(f.name,f.enabled),'{}'::jsonb) from private.guild_features f);
end $$;
revoke all on function private.guild_features() from public,anon,authenticated;
grant execute on function private.guild_features() to authenticated;
create function public.guild_features() returns jsonb
 language sql stable security invoker set search_path='' as $$select private.guild_features()$$;
revoke all on function public.guild_features() from public,anon,authenticated;
grant execute on function public.guild_features() to authenticated;

-- 3. Devolução ---------------------------------------------------------------
-- refund_until nulo: compra feita com a devolução desligada, que não devolve.
alter table public.guild_purchases add column refund_until timestamptz,add column refunded_at timestamptz;

-- Cópia da definição do ciclo 5 (20261226120000); muda só "mission_close" e "buy" (motivo do
-- lançamento e prazo da devolução) e acrescenta "purchase_refund".
CREATE OR REPLACE FUNCTION private.guild_action(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); c public.guild_characters%rowtype; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; w public.guild_credits%rowtype; i public.guild_items%rowtype; bought public.guild_purchases%rowtype; cycle_date date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date; target uuid; spent_credit boolean:=false; amount bigint; p int; present boolean; rewards jsonb; rr jsonb; lvl int; missing text; note text; attrs integer[]; thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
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
      perform private.guild_ledger_reason('recompensa',m.id);
      update public.guild_characters set peg=peg+p,gold_cp=gold_cp+amount where id=r.character_id;
      perform private.guild_ledger_reason(null,null);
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
   target:=gen_random_uuid();
   perform private.guild_ledger_reason('compra',target);
   update public.guild_characters set gold_cp=gold_cp-amount where id=c.id;
   perform private.guild_ledger_reason(null,null);
   update public.guild_items set stock=stock-1 where id=i.id;
   insert into public.guild_inventory(character_id,item_id,quantity) values(c.id,i.id,1) on conflict(character_id,item_id) do update set quantity=guild_inventory.quantity+1;
   insert into public.guild_purchases(id,owner_id,character_id,item_id,price_cp,refund_until) values(target,u,c.id,i.id,amount,case when private.guild_feature('purchase_refund') then now()+interval '24 hours' end);
 elsif a='purchase_refund' then
   if not private.guild_feature('purchase_refund') then raise exception 'A devolução de compras ainda não está disponível';end if;
   select * into bought from public.guild_purchases where id=(b->>'purchase_id')::uuid and owner_id=u;
   if not found then raise exception 'Compra não encontrada';end if;
   -- Mesma ordem de travas de "buy": item, personagem, compra.
   select * into i from public.guild_items where id=bought.item_id for update;
   select * into c from public.guild_characters where id=bought.character_id and owner_id=u for update;
   if not found then raise exception 'Personagem inválido';end if;
   select * into bought from public.guild_purchases where id=bought.id for update;
   if bought.refunded_at is not null then raise exception 'Esta compra já foi devolvida';end if;
   if bought.refund_until is null then raise exception 'Esta compra é anterior à regra de devolução';end if;
   if bought.refund_until<now() then raise exception 'O prazo de 24 horas para devolver esta compra terminou';end if;
   -- Sessão já iniciada cujo fim previsto passa da hora da compra: cobre a que começou depois
   -- e a que estava em andamento. Falta também conta; só reserva cancelada não.
   if exists(select 1 from public.guild_reservations res join public.guild_missions mis on mis.id=res.mission_id
      where res.character_id=c.id and res.status<>'canceled' and mis.starts_at<=now() and mis.starts_at+make_interval(mins=>mis.duration_minutes)>bought.created_at) then
     raise exception 'Esta compra não pode ser devolvida: % teve uma sessão durante ou depois dela',c.name;
   end if;
   delete from public.guild_inventory where character_id=c.id and item_id=i.id and quantity=1;
   if not found then
     update public.guild_inventory set quantity=quantity-1 where character_id=c.id and item_id=i.id;
     if not found then raise exception 'O item não está mais na mochila de %',c.name;end if;
   end if;
   perform private.guild_ledger_reason('devolucao',bought.id);
   update public.guild_characters set gold_cp=gold_cp+bought.price_cp where id=c.id;
   perform private.guild_ledger_reason(null,null);
   -- No limite de estoque da tabela, a devolução vale e o estoque fica no limite.
   update public.guild_items set stock=least(stock+1,1000000) where id=i.id;
   update public.guild_purchases set refunded_at=now() where id=bought.id;
   target:=bought.id;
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

notify pgrst,'reload schema';
