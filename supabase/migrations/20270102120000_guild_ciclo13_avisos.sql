-- Ciclo 13, avisos e limites diários. Vale assim que aplicada, sem interruptor:
--   1. O aviso de vaga não se repete enquanto o anterior, do mesmo contrato, não foi lido.
--   2. Cada conta cria até 10 boatos e 10 personagens em 24 horas. O que já existe não muda.
--   3. O cancelamento do contrato antes da sessão avisa o motivo e o que houve com o crédito.
--   4. Quem esperava vaga num contrato cancelado ou encerrado recebe um aviso.
--   5. Ajuste de crédito e mudança de plano ou situação pela administração avisam o jogador.
--      O crédito automático do mês não avisa.
--
-- Compatível com o front em produção: mesmas ações, campos e tipos de mensagem. Independe das
-- migrações 20261225120000 (MFA) e 20270101120000 (ciclo 11). A transação é do executor.
-- Reversão: reaplicar guild_action do ciclo 10, guild_reservation_notice do ciclo 8, e
-- guild_edit e guild_mission_notice do ciclo 5.

-- Se uma tabela estiver ocupada, desiste logo em vez de parar o site; é só aplicar de novo.
set local lock_timeout='3s';

do $$
begin
 if to_regprocedure('private.guild_promotion_percent(uuid,timestamptz)') is null
    or position('guild_promotion_percent' in pg_get_functiondef('private.guild_action(text,jsonb)'::regprocedure))=0 then
   raise exception 'Ciclo 13 não aplicado: falta a migração do ciclo 10 (20261225152412). Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_daily_limit(text,uuid)') is not null then
   raise exception 'Ciclo 13 não aplicado: as funções do ciclo 13 já existem neste banco. Nada foi alterado.';
 end if;
end $$;

create index guild_rumors_author on public.guild_rumors(author_id,created_at);

-- 1. Regras internas ---------------------------------------------------------
-- A trava da conta põe em fila duas criações juntas, para as duas não passarem do limite.
create function private.guild_daily_limit(kind text,account uuid) returns void
 language plpgsql security definer set search_path='' as $$
declare total int; since timestamptz:=now()-interval '24 hours';
begin
 perform 1 from public.profiles where id=account for no key update;
 if kind='guild_rumors' then
   select count(*) into total from public.guild_rumors where author_id=account and created_at>since;
   if total>=10 then raise exception 'Você já contou 10 boatos nas últimas 24 horas. Volte a contar amanhã.';end if;
 else
   select count(*) into total from public.guild_characters where owner_id=account and created_at>since;
   if total>=10 then raise exception 'Você já criou 10 personagens nas últimas 24 horas. Volte a criar amanhã.';end if;
 end if;
end $$;
create function private.guild_credit_text(balance int,unlimited boolean) returns text
 language sql immutable security definer set search_path='' as
 $$select case when unlimited then 'créditos ilimitados' when coalesce(balance,0)=0 then 'nenhum crédito' when balance=1 then '1 crédito' else balance||' créditos' end$$;
-- Só a assinatura ativa promete crédito.
create function private.guild_plan_text(plan text,status text) returns text
 language sql immutable security definer set search_path='' as $$
 select case when p.name is null then 'Você está sem plano.'
   when status='active' then 'Plano '||p.name||' ativo, com '||p.credits||'.'
   when status='past_due' then 'Plano '||p.name||' em atraso: regularize para receber créditos e fazer novas reservas.'
   else 'Plano '||p.name||' cancelado: você não recebe novos créditos nem faz novas reservas.' end
 from (select case plan when 'aventureiro' then 'Aventureiro' when 'explorador' then 'Explorador' when 'veterano' then 'Veterano' when 'lendario' then 'Lendário' end as name,
   case plan when 'aventureiro' then '2 créditos por mês' when 'explorador' then '4 créditos por mês' when 'veterano' then '6 créditos por mês' else 'créditos ilimitados' end as credits) p
$$;
-- Só para jogador: a staff tem cortesia e não depende de plano nem de crédito.
create function private.guild_account_notice(account uuid,note text) returns void
 language sql security definer set search_path='' as $$
 insert into public.guild_notifications(owner_id,kind,message) select p.id,'notice',private.guild_clip(note) from public.profiles p where p.id=account and p.role='player'
$$;
revoke all on function private.guild_daily_limit(text,uuid) from public,anon,authenticated;
revoke all on function private.guild_credit_text(int,boolean) from public,anon,authenticated;
revoke all on function private.guild_plan_text(text,text) from public,anon,authenticated;
revoke all on function private.guild_account_notice(uuid,text) from public,anon,authenticated;

-- 2. Ações -------------------------------------------------------------------
-- Cópia da definição do ciclo 10 (20261225152412); muda "character_create" e "rumor_create"
-- (limite), "credit_set" e "subscription_set" (aviso).
CREATE OR REPLACE FUNCTION private.guild_action(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); c public.guild_characters%rowtype; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; w public.guild_credits%rowtype; i public.guild_items%rowtype; bought public.guild_purchases%rowtype; signed public.guild_subscriptions%rowtype; cycle_date date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date; target uuid; spent_credit boolean:=false; amount bigint; p int; present boolean; rewards jsonb; rr jsonb; lvl int; missing text; note text; attrs integer[]; bonus integer[]; source text; thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
begin
 if u is null or role_name is null then raise exception 'Acesso não autorizado';end if;
 if a='character_create' then
   perform private.guild_daily_limit('guild_characters',u);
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
   select * into w from public.guild_credits where owner_id=target and cycle=cycle_date for update;
   -- Opcional: chave presente com null significa "vi que não havia lançamento neste ciclo".
   if b ?| array['expected_balance','expected_unlimited'] then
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
   -- Compara o que o jogador vê: sem lançamento é o mesmo que nenhum crédito.
   if private.guild_credit_text(w.balance,w.unlimited)<>private.guild_credit_text(amount::int,(b->>'unlimited')::boolean) then
     perform private.guild_account_notice(target,'A administração ajustou seus créditos deste mês. Agora você tem '||private.guild_credit_text(amount::int,(b->>'unlimited')::boolean)||'.');
   end if;
 elsif a='subscription_set' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   target:=(b->>'owner_id')::uuid;
   select * into signed from public.guild_subscriptions where owner_id=target for update;
   insert into public.guild_subscriptions(owner_id,plan,status,current_period_end,updated_at)
   values(target,b->>'plan',b->>'status',(b->>'current_period_end')::timestamptz,now())
   on conflict(owner_id) do update set
      plan=excluded.plan,status=excluded.status,current_period_end=excluded.current_period_end,updated_at=excluded.updated_at,
      -- Quem deixou a staff e recebe um plano da administração não está mais na cortesia.
      provider=case when guild_subscriptions.provider='staff' and exists(select 1 from public.profiles pr where pr.id=excluded.owner_id and pr.role='player')
                    then null else guild_subscriptions.provider end;
   -- Renovar só o vencimento não avisa.
   if (signed.plan,signed.status) is distinct from (b->>'plan',b->>'status') then
     perform private.guild_account_notice(target,'A administração atualizou sua assinatura. '||private.guild_plan_text(b->>'plan',b->>'status'));
   end if;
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
   perform private.guild_daily_limit('guild_rumors',u);
   insert into public.guild_rumors(author_id,title,body) values(u,trim(b->>'title'),trim(b->>'body')) returning id into target;
 elsif a='rumor_review' then
   if role_name<>'super_admin' then raise exception 'Somente Super ADM pode validar o cânone';end if;
   update public.guild_rumors set status=b->>'status' where id=(b->>'id')::uuid returning id into target;
   if target is null then raise exception 'Boato não encontrado';end if;
 else raise exception 'Operação desconhecida';end if;
 insert into public.guild_events(actor_id,action,target_id,detail) values(u,a,target,note);
 return jsonb_build_object('ok',true,'id',target);
end $function$;

-- Cópia da definição do ciclo 5 (20261225002948); muda só a ordem em que "mission_cancel"
-- grava o motivo.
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
   -- Gravado antes das reservas: o aviso de cada uma lê o motivo daqui.
   update public.guild_missions set cancel_reason=trim(b->>'reason') where id=m.id;
   for r in select * from public.guild_reservations where mission_id=m.id and status='reserved' order by owner_id for update loop
    if r.spent and r.cycle=current_cycle then update public.guild_credits set balance=balance+1 where owner_id=r.owner_id and cycle=r.cycle;end if;
    update public.guild_reservations set status='canceled' where id=r.id;
   end loop;
   update public.guild_missions set booked=0,status='canceled' where id=m.id returning id into target;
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

-- 3. Mensagens ---------------------------------------------------------------
-- Cópia da definição do ciclo 5 (20261225002948); muda o aviso de vaga repetido e o fim da fila.
create or replace function private.guild_mission_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='open' and new.starts_at>now() and old.booked=old.capacity and new.booked<new.capacity then
  insert into public.guild_notifications(owner_id,kind,message,target_id) select w.owner_id,'vacancy',left('Uma vaga abriu em '||new.title||'. '||case
    when private.guild_absence_count(w.owner_id)>=private.guild_absence_limit() then 'Pelas faltas deste mês, você só volta a reservar a partir de '||to_char(private.guild_absence_release(),'DD/MM/YYYY')||'.'
    when not private.guild_level_fits(new.session_level,new.band,c.level) then c.name||' já não se encaixa nos níveis '||private.guild_level_range(new.session_level,new.band)||'; reserve com outro personagem.'
    when private.guild_sheet_missing(c.sheet_details) is not null then 'Antes de reservar, preencha na ficha de '||c.name||': '||private.guild_sheet_missing(c.sheet_details)||'.'
    else 'Consulte o mural para reservar.' end,300),new.id
   from public.guild_waitlist w join public.guild_characters c on c.id=w.character_id where w.mission_id=new.id and w.status='waiting'
    and not exists(select 1 from public.guild_notifications n where n.owner_id=w.owner_id and n.kind='vacancy' and n.target_id=new.id and n.read_at is null);
 elsif new.status in ('canceled','closed') and new.status<>old.status then
  with gone as (update public.guild_waitlist set status='left' where mission_id=new.id and status='waiting' returning owner_id)
  insert into public.guild_notifications(owner_id,kind,message,target_id) select g.owner_id,'notice',private.guild_clip(case new.status
    when 'canceled' then 'O contrato '||new.title||', em que você esperava uma vaga, foi cancelado.'||coalesce(' Motivo: '||new.cancel_reason,'')
    else 'O contrato '||new.title||' foi encerrado, e a lista de espera em que você estava terminou.' end),new.id from gone g;
 end if;
 return new;
end $$;

-- Cópia da definição do ciclo 8 (20261225134935); acrescenta o cancelamento do contrato.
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
    ||case when new.spent and new.cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date then ' Seu crédito foi devolvido.' else '' end,300),new.mission_id);
  elsif new.status='canceled' and new.withdrawn_at is not null then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('Você desistiu de '||title||' e a vaga foi liberada.'||case when new.spent then ' O crédito desta reserva não volta.' else '' end,300),new.mission_id);
  -- O contrato só tem motivo quando é ele que foi cancelado, e não a reserva de uma pessoa.
  elsif new.status='canceled' and reason is not null then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',private.guild_clip('O contrato '||title||' foi cancelado.'
    ||case when not new.spent then '' when new.cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date then ' Seu crédito foi devolvido.' else ' O crédito desta reserva era de outro mês e não volta.' end||' Motivo: '||reason),new.mission_id);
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

notify pgrst,'reload schema';
