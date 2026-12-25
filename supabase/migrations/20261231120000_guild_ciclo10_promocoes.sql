-- Ciclo 10, promoções do mercado com prazo: função pronta e DESLIGADA.
--   promotions  a administração dá a um item um desconto de 1 a 90 % entre duas datas
-- Para ligar, só com o ok do Guilherme e com as telas do ciclo 10 já no ar (a tela antiga
-- mostra só o desconto permanente, e a compra de um item em promoção seria recusada nela):
--   update private.guild_features set enabled=true,enabled_at=now() where name='promotions';
-- Para desligar (todo preço volta na hora ao permanente; ao religar, a promoção que ainda
-- estiver no prazo volta a valer):
--   update private.guild_features set enabled=false where name='promotions';
--
-- Compatível com o front em produção: só acrescenta. Independe das migrações 20261225120000
-- (MFA) e 20261230120000 (ciclo 9). A transação é controlada pelo executor.
-- Sem tarefa agendada: a promoção começa e termina pela hora do servidor.
--
-- Reversão: basta deixar desligado. Para voltar o código, reaplicar private.guild_action do
-- ciclo 8 (20261225134935). A tabela pode ficar.

-- private.guild_action é copiada inteira abaixo: fora de ordem, reverteria outro ciclo.
do $$
begin
 if to_regclass('public.guild_terms') is null
    or position('guild_item_uses' in pg_get_functiondef('private.guild_action(text,jsonb)'::regprocedure))=0 then
   raise exception 'Ciclo 10 não aplicado: falta a migração do ciclo 8 (20261225134935). Nada foi alterado.';
 end if;
 if to_regclass('public.guild_promotions') is not null or to_regprocedure('private.guild_promotion(text,jsonb)') is not null then
   raise exception 'Ciclo 10 não aplicado: as promoções já existem neste banco. Nada foi alterado.';
 end if;
end $$;

insert into private.guild_features(name) values('promotions');

-- 1. Tabela ------------------------------------------------------------------
-- Vale de starts_at (inclusive) até closes_at (exclusive). Quem criou e quem encerrou ficam em
-- guild_events. Uma por item em cada período: quem garante é a trava do item em guild_promotion.
create table public.guild_promotions(
 id uuid primary key default gen_random_uuid(),
 item_id uuid not null references public.guild_items(id) on delete cascade,
 percent int not null check(percent between 1 and 90),
 starts_at timestamptz not null check(isfinite(starts_at)),
 ends_at timestamptz not null check(isfinite(ends_at)),
 -- Encerrada antes do prazo. Se nem tinha começado, fica antes de starts_at e nunca vale.
 ended_at timestamptz check(ended_at<ends_at),
 closes_at timestamptz not null generated always as (coalesce(ended_at,ends_at)) stored,
 created_at timestamptz not null default clock_timestamp(),
 check(ends_at>starts_at)
);
create index guild_promotions_item on public.guild_promotions(item_id,starts_at);
create index guild_promotions_closes on public.guild_promotions(closes_at desc,id desc);
alter table public.guild_promotions enable row level security;
revoke all on public.guild_promotions from public,anon,authenticated,service_role;

-- 2. Preço -------------------------------------------------------------------
-- Desconto da promoção do item naquela hora; 0 sem promoção ou com a função desligada.
create function private.guild_promotion_percent(item uuid,moment timestamptz) returns int
 language sql stable security definer set search_path='' as $$
 select coalesce((select p.percent from public.guild_promotions p
   where private.guild_feature('promotions') and p.item_id=item and p.starts_at<=moment and p.closes_at>moment),0)
$$;
revoke all on function private.guild_promotion_percent(uuid,timestamptz) from public,anon,authenticated;

-- Cópia da definição do ciclo 8 (20261225134935); muda só o preço em "buy".
CREATE OR REPLACE FUNCTION private.guild_action(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); c public.guild_characters%rowtype; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; w public.guild_credits%rowtype; i public.guild_items%rowtype; bought public.guild_purchases%rowtype; cycle_date date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date; target uuid; spent_credit boolean:=false; amount bigint; p int; present boolean; rewards jsonb; rr jsonb; lvl int; missing text; note text; attrs integer[]; bonus integer[]; source text; thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
begin
 if u is null or role_name is null then raise exception 'Acesso não autorizado';end if;
 if a='character_create' then
   select array_agg(value::int order by ord) into attrs from jsonb_array_elements_text(b->'abilities') with ordinality x(value,ord);
   if attrs is null or (select array_agg(x order by x) from unnest(attrs) x)<>array[8,10,12,13,14,15] then raise exception 'Use os valores da matriz padrão 15,14,13,12,10,8';end if;
   -- Opcionais: sem "bonus" e "details", a criação é a de sempre.
   if coalesce(b->'bonus','null')<>'null' then bonus:=private.guild_ability_bonus('race',b->'bonus');end if;
   if coalesce(b->'details','null')<>'null' then perform private.guild_sheet_check(b->'details');end if;
   insert into public.guild_characters(owner_id,name,ancestry,class_name,bio,abilities,ability_increases,sheet_details) values(u,trim(b->>'name'),trim(b->>'ancestry'),trim(b->>'class_name'),left(coalesce(b->>'bio',''),5000),private.guild_ability_sum(attrs,bonus),case when bonus is null then '{}' else jsonb_build_object('race',bonus) end,coalesce(nullif(b->'details','null'),'{}')) returning id into target;
 elsif a='ability_apply' then
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found then raise exception 'Personagem não encontrado';end if;
   source:=b->>'source';
   -- Níveis em que alguma classe do SRD 5.1 ganha aumento. Se a classe é a certa, a revisão confere.
   if source is null or source not in ('race','4','6','8','10','12','14','16','19') then raise exception 'Origem do aumento inválida';end if;
   if c.ability_increases ? source then
     if source='race' then raise exception 'O bônus de raça de % já foi aplicado',c.name;end if;
     raise exception 'O aumento do nível % de % já foi aplicado',source,c.name;
   end if;
   if source<>'race' and source::int>c.level then raise exception '% ainda não chegou ao nível %',c.name,source;end if;
   bonus:=private.guild_ability_bonus(source,b->'bonus');
   attrs:=private.guild_ability_sum(c.abilities,bonus);
   if 20<any(attrs) then raise exception 'Nenhum atributo pode passar de 20';end if;
   update public.guild_characters set abilities=attrs,ability_increases=ability_increases||jsonb_build_object(source,bonus),sheet_review='pending' where id=c.id;
   target:=c.id;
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
     if private.guild_terms_missing(u) then raise exception 'Aceite as regras da Guilda e a política de privacidade antes de reservar';end if;
     -- Um encerramento simultâneo que registre uma falta entra antes ou depois, nunca no meio.
     perform 1 from public.profiles where id=u for no key update;
     perform 1 from public.guild_subscriptions where owner_id=u and status='active' for share;
     if not found then raise exception 'Assinatura inativa: regularize para fazer novas reservas';end if;
     if private.guild_absence_count(u)>=private.guild_absence_limit() then raise exception 'Você teve % ou mais faltas neste mês. Novas reservas voltam a partir de %.',private.guild_absence_limit(),to_char(private.guild_absence_release(),'DD/MM/YYYY');end if;
   end if;
   if private.guild_feature('no_overlap') then
     -- Duas reservas simultâneas da mesma conta, também da staff, entram uma depois da outra.
     perform 1 from public.profiles where id=u for no key update;
     note:=private.guild_overlap(u,m.id);
     if note is not null then raise exception '%',note;end if;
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
   if r.status<>'reserved' or m.status<>'open' or m.starts_at<now()+make_interval(hours=>private.guild_cancel_hours()) then raise exception 'Cancelamento permitido até % horas antes da missão',private.guild_cancel_hours();end if;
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
   -- A hora é lida depois da trava do item: quem esperou na fila paga o preço de agora.
   amount:=(i.price_cp*(100-greatest(i.discount,private.guild_promotion_percent(i.id,clock_timestamp())))+99)/100;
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
     if not found then
       if exists(select 1 from public.guild_item_uses s where s.character_id=c.id and s.item_id=i.id and s.created_at>=bought.created_at) then raise exception 'Este item já foi usado e não pode ser devolvido';end if;
       raise exception 'O item não está mais na mochila de %',c.name;
     end if;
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

-- 3. Leitura -----------------------------------------------------------------
-- state: 'active' para todo membro; 'scheduled' e 'ended' só para a administração. As
-- encerradas vêm em páginas de 30, da mais recente para a mais antiga: "next" é o "before"
-- da página seguinte. discount e price_cp já trazem o maior desconto, sem somar.
create function private.guild_promotions(state text,before uuid) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare t timestamptz:=clock_timestamp(); list jsonb; more boolean;
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 if not private.guild_feature('promotions') then raise exception 'Esta função ainda não está disponível';end if;
 if state is null or state not in ('active','scheduled','ended') then raise exception 'Situação inválida';end if;
 if state<>'active' and private.guild_role() not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'item_id',x.item_id,'item',x.name,'percent',x.percent,'starts_at',x.starts_at,'ends_at',x.closes_at,'ended_early',x.ended_at is not null,
     'full_price_cp',x.price_cp,'discount',x.best,'price_cp',(x.price_cp*(100-x.best)+99)/100,'applies',x.percent>x.permanent) order by x.n) filter(where state<>'ended' or x.n<=30),'[]'),
   state='ended' and count(*)>30 into list,more
 from (select p.*,i.name,i.price_cp,i.discount permanent,greatest(i.discount,p.percent) best,
     row_number() over(order by case state when 'active' then p.closes_at when 'scheduled' then p.starts_at end,p.closes_at desc,p.id desc) n
   from public.guild_promotions p join public.guild_items i on i.id=p.item_id
   where case state when 'active' then p.starts_at<=t and p.closes_at>t when 'scheduled' then p.starts_at>t and p.closes_at>t
     else p.closes_at<=t and (before is null or (p.closes_at,p.id)<(select q.closes_at,q.id from public.guild_promotions q where q.id=before)) end
   order by n limit case when state='ended' then 31 end) x;
 return jsonb_build_object('now',t,'promotions',list,'next',case when more then list->-1->'id' end);
end $$;
revoke all on function private.guild_promotions(text,uuid) from public,anon,authenticated;
grant execute on function private.guild_promotions(text,uuid) to authenticated;

-- 4. Ações -------------------------------------------------------------------
-- As duas travam o item antes de ler a hora, como "buy": uma compra e um encerramento
-- simultâneos entram um depois do outro, e duas promoções do mesmo item não se cruzam.
create function private.guild_promotion(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); i public.guild_items%rowtype; p public.guild_promotions%rowtype; t timestamptz; off int; from_at timestamptz; to_at timestamptz;
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 if a is null or a not in ('promotion_create','promotion_end') then raise exception 'Operação desconhecida';end if;
 if not private.guild_feature('promotions') then raise exception 'Esta função ainda não está disponível';end if;
 if rn not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
 if a='promotion_create' then
   off:=(b->>'percent')::int; from_at:=(b->>'starts_at')::timestamptz; to_at:=(b->>'ends_at')::timestamptz;
   if off is null or off not between 1 and 90 then raise exception 'O desconto vai de 1 a 90 por cento';end if;
   if to_at is null or not isfinite(to_at) then raise exception 'Informe quando a promoção termina';end if;
   select * into i from public.guild_items where id=(b->>'item_id')::uuid for update;
   if not found then raise exception 'Item não encontrado';end if;
   t:=clock_timestamp();
   if from_at<t then raise exception 'O início já passou. Escolha outro ou deixe em branco para começar agora.';end if;
   from_at:=coalesce(from_at,t);
   if to_at<=from_at then raise exception 'O fim precisa ser depois do início';end if;
   if exists(select 1 from public.guild_promotions x where x.item_id=i.id and x.closes_at>x.starts_at and x.starts_at<to_at and x.closes_at>from_at) then raise exception 'Este item já tem promoção nesse período';end if;
   insert into public.guild_promotions(item_id,percent,starts_at,ends_at) values(i.id,off,from_at,to_at) returning * into p;
 else
   select * into p from public.guild_promotions where id=(b->>'promotion_id')::uuid;
   if not found then raise exception 'Promoção não encontrada';end if;
   select * into i from public.guild_items where id=p.item_id for update;
   select * into p from public.guild_promotions where id=p.id for update;
   t:=clock_timestamp();
   -- Clique duplo: já encerrada antes do prazo não é erro nem gera outro registro.
   if p.ended_at is not null then return jsonb_build_object('ok',true,'id',p.id);end if;
   if p.closes_at<=t then raise exception 'Esta promoção já terminou';end if;
   update public.guild_promotions set ended_at=t where id=p.id;
 end if;
 insert into public.guild_events(actor_id,action,target_id,detail) values(u,a,p.id,i.name||', '||p.percent||'%');
 return jsonb_build_object('ok',true,'id',p.id);
end $$;
revoke all on function private.guild_promotion(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_promotion(text,jsonb) to authenticated;

-- 5. Versões públicas --------------------------------------------------------
create function public.guild_promotions(state text default 'active',before uuid default null) returns jsonb
 language sql stable security invoker set search_path='' as $$select private.guild_promotions(state,before)$$;
create function public.guild_promotion(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_promotion(a,b)$$;
revoke all on function public.guild_promotions(text,uuid) from public,anon,authenticated;
revoke all on function public.guild_promotion(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_promotions(text,uuid) to authenticated;
grant execute on function public.guild_promotion(text,jsonb) to authenticated;

notify pgrst,'reload schema';
