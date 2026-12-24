-- Lanterna / Rodada 4, Etapa A. Revisar antes de aplicar.
-- Compatível com o front V0.12.0; as assinaturas das RPCs existentes não mudam.
-- As três funções privadas abaixo são versões das definições vigentes,
-- com apenas as alterações descritas nesta migração.
-- A transação é controlada pelo executor da migração.

create table public.guild_subscriptions (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  plan text check (plan in ('aventureiro','explorador','veterano','lendario')),
  status text not null default 'active' check (status in ('active','past_due','canceled')),
  current_period_end timestamptz,
  provider text,
  provider_ref text,
  updated_at timestamptz default now()
);

alter table public.guild_subscriptions enable row level security;
revoke all on table public.guild_subscriptions from public, anon, authenticated;
grant select on table public.guild_subscriptions to authenticated;

create policy subscriptions_read on public.guild_subscriptions
  for select to authenticated
  using (
    (select private.guild_role()) is not null
    and (owner_id = (select auth.uid()) or (select private.guild_role()) in ('admin','super_admin'))
  );

-- Preserve o trigger de provisionamento original e seu ACL restrito a postgres.
CREATE OR REPLACE FUNCTION private.create_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare account auth.users%rowtype; assigned_role text;
begin
 select * into account from auth.users where id=new.id;
 if not found then return null; end if;
 if account.raw_app_meta_data->>'guild_managed' is distinct from 'true' then
   raise exception 'Guild access is by administrator provisioning only' using errcode='42501';
 end if;
 assigned_role := coalesce(account.raw_app_meta_data->>'guild_role','player');
 if assigned_role not in ('player','gm','admin','super_admin') then raise exception 'Invalid guild role'; end if;
 insert into public.profiles(id,display_name,role) values(account.id,coalesce(nullif(left(trim(account.raw_user_meta_data->>'display_name'),80),''),'Aventureiro'),assigned_role);
 insert into public.guild_subscriptions(owner_id,plan,status,provider)
 values(account.id,case when assigned_role in ('gm','admin','super_admin') then 'lendario' end,
        'active',case when assigned_role in ('gm','admin','super_admin') then 'staff' end)
 on conflict(owner_id) do nothing;
 return null;
end;
$function$;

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

CREATE OR REPLACE FUNCTION private.guild_extra(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); target uuid; c public.guild_characters%rowtype; m public.guild_missions%rowtype; details jsonb; k text; v text;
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
     perform 1 from public.guild_subscriptions where owner_id=u and status='active' for share;
     if not found then raise exception 'Assinatura inativa: regularize para fazer novas reservas';end if;
   end if;
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u;
   if not found or c.level not between m.band and m.band+3 then raise exception 'Personagem incompatível';end if;
   if exists(select 1 from public.guild_reservations where mission_id=m.id and owner_id=u and status<>'canceled') then raise exception 'Você já possui uma reserva';end if;
   if exists(select 1 from public.guild_waitlist where mission_id=m.id and owner_id=u and status='waiting') then raise exception 'Você já está na lista de espera';end if;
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


-- Backfill: staff recebe o plano de cortesia; jogadores começam ativos, sem plano.
insert into public.guild_subscriptions(owner_id,plan,status,provider)
select id,case when role in ('gm','admin','super_admin') then 'lendario' end,
       'active',case when role in ('gm','admin','super_admin') then 'staff' end
from public.profiles
on conflict(owner_id) do nothing;

-- A consulta expõe exclusivamente o identificador e nome dos responsáveis
-- por contratos existentes, independentemente do papel atual do perfil.
create function private.guild_master_names()
returns table(id uuid, display_name text)
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if private.guild_role() is null then
    raise exception 'Acesso não autorizado' using errcode='42501';
  end if;
  return query
    select p.id, p.display_name
    from public.profiles p
    where exists (select 1 from public.guild_missions m where m.gm_id=p.id);
end;
$function$;
revoke all on function private.guild_master_names() from public, anon, authenticated;
grant execute on function private.guild_master_names() to authenticated;

create function public.guild_master_names()
returns table(id uuid, display_name text)
language sql
stable security invoker
set search_path to ''
as $function$
  select * from private.guild_master_names();
$function$;
revoke all on function public.guild_master_names() from public, anon, authenticated;
grant execute on function public.guild_master_names() to authenticated;
