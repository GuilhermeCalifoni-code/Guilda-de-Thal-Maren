-- Ciclo 7, personagem: bônus de raça e aumentos de atributo, ficha completa na criação,
-- comentário na revisão da ficha e aviso de falta.
-- Compatível com o front em produção: só acrescenta colunas, campos opcionais e a ação
-- "ability_apply". Independe da migração 20261225120000 (MFA).
-- Aplique ANTES do front do ciclo 7: o servidor antigo ignora "bonus" e "details" sem avisar.
-- A transação é controlada pelo executor da migração.
--
-- Reversão: reaplicar private.guild_action do ciclo 6 (20261225124603) e private.guild_extra e
-- private.guild_reservation_notice do ciclo 5 (20261225002948). Colunas, gatilho e funções
-- auxiliares podem ficar; os atributos já aumentados continuam válidos.

-- As três funções são copiadas inteiras abaixo: fora de ordem, reverteriam outro ciclo.
do $$
begin
 if to_regprocedure('private.guild_feature(text)') is null
    or position('purchase_refund' in pg_get_functiondef('private.guild_action(text,jsonb)'::regprocedure))=0 then
   raise exception 'Ciclo 7 não aplicado: falta a migração do ciclo 6 (20261225124603). Nada foi alterado.';
 end if;
 if exists(select 1 from pg_attribute where attrelid='public.guild_characters'::regclass and attname in ('ability_increases','review_comment') and not attisdropped) then
   raise exception 'Ciclo 7 não aplicado: os aumentos de atributo já existem neste banco. Nada foi alterado.';
 end if;
end $$;

-- 1. Colunas -----------------------------------------------------------------
-- abilities guarda o valor final. ability_increases diz de onde veio cada aumento, para não
-- repetir: {"race":[2,0,1,0,0,0],"4":[0,2,0,0,0,0]}, na ordem de abilities.
alter table public.guild_characters
 add column ability_increases jsonb not null default '{}' check(jsonb_typeof(ability_increases)='object'),
 add column review_comment text check(length(review_comment) between 1 and 500);

-- O comentário só existe enquanto a ficha espera ajustes: reenvio, aprovação, evolução e PV
-- configurados na mesa o limpam. O nome vem depois de guild_level_notice, que também muda a
-- revisão: gatilhos do mesmo momento rodam em ordem alfabética.
create function private.guild_sheet_comment() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.sheet_review<>'changes_requested' then new.review_comment:=null;end if;
 return new;
end $$;
revoke all on function private.guild_sheet_comment() from public,anon,authenticated;
create trigger guild_sheet_comment before update on public.guild_characters for each row execute function private.guild_sheet_comment();

-- 2. Regras ------------------------------------------------------------------
-- Funções internas: só as funções do servidor chamam.
-- Seis inteiros de 0 a 2. Raça: até 4 pontos no total (meio-elfo, +2/+1/+1) ou +1 em todos
-- (humano). Nível: exatamente 2. Se o bônus é o da raça escolhida, a revisão da ficha confere.
create function private.guild_ability_bonus(source text,v jsonb) returns integer[]
 language plpgsql immutable security definer set search_path='' as $$
declare r integer[]; total int; e jsonb;
begin
 if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v)<>6 then raise exception 'Informe o bônus dos seis atributos, de 0 a 2 em cada um';end if;
 for e in select value from jsonb_array_elements(v) loop
   if e not in ('0','1','2') then raise exception 'Informe o bônus dos seis atributos, de 0 a 2 em cada um';end if;
   r:=r||e::int;total:=coalesce(total,0)+e::int;
 end loop;
 if source='race' and r<>array[1,1,1,1,1,1] and total not between 1 and 4 then raise exception 'O bônus de raça soma até 4 pontos, ou 1 em cada atributo';end if;
 if source<>'race' and total<>2 then raise exception 'O aumento de nível soma exatamente 2 pontos';end if;
 return r;
end $$;
create function private.guild_ability_sum(base integer[],bonus integer[]) returns integer[]
 language sql immutable security definer set search_path='' as
 $$select array_agg(x.a+coalesce(x.b,0) order by x.ord) from unnest(base,bonus) with ordinality x(a,b,ord)$$;
-- As regras de "sheet_save", agora também na criação.
create function private.guild_sheet_check(details jsonb) returns void
 language plpgsql immutable security definer set search_path='' as $$
declare k text; v text;
begin
   if jsonb_typeof(details) is distinct from 'object' or octet_length(details::text)>32000 then raise exception 'Ficha inválida';end if;
   for k,v in select key,value from jsonb_each_text(details) loop
    if k not in ('hp_current','hp_max','armor_class','initiative','speed','saving_throws','skills','proficiencies','languages','features','feats','spells','spell_slots','equipment','alignment','appearance','personality','ideals','bonds','flaws') or length(v)>4000 then raise exception 'Campo de ficha inválido';end if;
   end loop;
end $$;
-- Mensagem de até 300 caracteres, com reticências quando corta.
create function private.guild_clip(message text) returns text
 language sql immutable security definer set search_path='' as
 $$select case when length(message)>300 then left(message,299)||'…' else message end$$;
revoke all on function private.guild_ability_bonus(text,jsonb) from public,anon,authenticated;
revoke all on function private.guild_ability_sum(integer[],integer[]) from public,anon,authenticated;
revoke all on function private.guild_sheet_check(jsonb) from public,anon,authenticated;
revoke all on function private.guild_clip(text) from public,anon,authenticated;

-- 3. Criar personagem e aumentar atributos -----------------------------------
-- Cópia da definição do ciclo 6 (20261225124603); muda só "character_create" e acrescenta
-- "ability_apply".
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

-- 4. Revisão da ficha --------------------------------------------------------
-- Cópia da definição do ciclo 5 (20261225002948); em "sheet_save" as regras saíram para
-- guild_sheet_check, e "sheet_review" aceita "comment".
CREATE OR REPLACE FUNCTION private.guild_extra(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); target uuid; c public.guild_characters%rowtype; m public.guild_missions%rowtype; details jsonb; note text; missing text;
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 if a='sheet_save' then
   select * into c from public.guild_characters where id=(b->>'id')::uuid and owner_id=u for update;
   if not found then raise exception 'Personagem não encontrado';end if;
   details:=b->'details';
   perform private.guild_sheet_check(details);
   update public.guild_characters set sheet_details=details,sheet_review='pending' where id=c.id;target:=c.id;
 elsif a='sheet_review' then
   if rn not in ('admin','super_admin','gm') then raise exception 'Acesso restrito';end if;
   select * into c from public.guild_characters where id=(b->>'id')::uuid for update;
   if found and c.owner_id=u then raise exception 'Você não pode revisar a ficha do próprio personagem';end if;
   if not found or (rn='gm' and not exists(select 1 from public.guild_reservations r join public.guild_missions assigned_mission on assigned_mission.id=r.mission_id where r.character_id=c.id and assigned_mission.gm_id=u and r.status in ('reserved','attended'))) then raise exception 'Ficha não disponível para revisão';end if;
   if b->>'status' not in ('approved','changes_requested') then raise exception 'Revisão inválida';end if;
   -- Opcional. Pedido de ajuste guarda o comentário na ficha; aprovação só o leva na mensagem.
   note:=nullif(btrim(b->>'comment',E' \t\r\n'),'');
   if length(note)>500 then raise exception 'O comentário da revisão vai até 500 caracteres';end if;
   update public.guild_characters set sheet_review=b->>'status',review_comment=case when b->>'status'='changes_requested' then note end where id=c.id;
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(c.owner_id,'sheet',private.guild_clip(case when b->>'status'='approved' then 'Seu registro de ficha foi aprovado.' else 'Seu mestre solicitou uma revisão da ficha.' end||coalesce(' Comentário: '||note,'')),c.id);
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

-- 5. Aviso de falta ----------------------------------------------------------
-- Cópia da definição do ciclo 5 (20261225002948); toda falta agora avisa o jogador.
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
