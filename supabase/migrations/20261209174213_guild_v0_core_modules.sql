
create function private.guild_role() returns text language sql stable security definer set search_path='' as $$ select p.role from public.profiles p join auth.users u on u.id=p.id where p.id=auth.uid() and u.email_confirmed_at is not null $$;
revoke all on function private.guild_role() from public,anon,authenticated;
grant usage on schema private to authenticated;
grant execute on function private.guild_role() to authenticated;
create table public.guild_characters(id uuid primary key default gen_random_uuid(),owner_id uuid not null references public.profiles(id),name text not null check(length(name) between 1 and 80),ancestry text not null check(length(ancestry) between 1 and 80),class_name text not null check(length(class_name) between 1 and 80),bio text not null default '',abilities integer[] not null default array[15,14,13,12,10,8] check(cardinality(abilities)=6 and array_position(abilities,null) is null and 3<=all(abilities) and 20>=all(abilities)),level integer not null default 1 check(level between 1 and 20),peg integer not null default 0 check(peg>=0),gold_cp bigint not null default 0 check(gold_cp>=0),created_at timestamptz not null default now());
create table public.guild_missions(id uuid primary key default gen_random_uuid(),gm_id uuid not null references public.profiles(id),title text not null check(length(title) between 1 and 120),description text not null check(length(description) between 1 and 5000),starts_at timestamptz not null,duration_minutes int not null check(duration_minutes between 30 and 720),capacity int not null check(capacity between 1 and 6),booked int not null default 0 check(booked>=0 and booked<=capacity),band int not null check(band in(1,5,9,13,17)),difficulty int not null check(difficulty between 1 and 4),theme text not null default 'Exploração',hotmart_url text check(hotmart_url is null or hotmart_url ~ '^https://(pay|go|hotmart)\.hotmart\.com/'),art int not null default 1 check(art between 0 and 7),status text not null default 'open' check(status in ('open','closed')),created_at timestamptz not null default now());
create table public.guild_credits(owner_id uuid references public.profiles(id),cycle date not null,balance int not null check(balance>=0),unlimited boolean not null default false,primary key(owner_id,cycle));
create table public.guild_reservations(id uuid primary key default gen_random_uuid(),mission_id uuid not null references public.guild_missions(id),owner_id uuid not null references public.profiles(id),character_id uuid not null references public.guild_characters(id),cycle date not null,spent boolean not null,status text not null default 'reserved' check(status in('reserved','canceled','attended','absent')),peg_awarded int not null default 0,gold_awarded_cp bigint not null default 0,created_at timestamptz not null default now());
create unique index guild_reservation_active on public.guild_reservations(mission_id,owner_id) where status<>'canceled';
create table public.guild_reports(mission_id uuid primary key references public.guild_missions(id),result text not null check(result in ('Sucesso','Sucesso parcial','Fracasso','Interrompida')),narrative text not null check(length(narrative) between 1 and 10000),author_id uuid not null references public.profiles(id),created_at timestamptz not null default now());
create table public.guild_items(id uuid primary key default gen_random_uuid(),name text not null check(length(name) between 1 and 100),description text not null default '',category text not null check(category in ('Armas','Armaduras','Consumíveis','Equipamentos','Itens mágicos','Materiais')),price_cp bigint not null check(price_cp between 1 and 100000000),stock int not null check(stock between 0 and 1000000),discount int not null default 0 check(discount between 0 and 10),art int not null default 6 check(art between 0 and 7),created_at timestamptz not null default now());
create table public.guild_inventory(character_id uuid references public.guild_characters(id),item_id uuid references public.guild_items(id),quantity int not null check(quantity>0),primary key(character_id,item_id));
create table public.guild_purchases(id uuid primary key default gen_random_uuid(),owner_id uuid not null references public.profiles(id),character_id uuid not null references public.guild_characters(id),item_id uuid not null references public.guild_items(id),price_cp bigint not null,created_at timestamptz not null default now());
create table public.guild_lore(id uuid primary key default gen_random_uuid(),author_id uuid not null references public.profiles(id),title text not null check(length(title) between 1 and 120),category text not null check(category in ('Locais','NPCs','Facções','Bestiário','História')),body text not null check(length(body) between 1 and 12000),art int not null default 3 check(art between 0 and 7),created_at timestamptz not null default now());
create table public.guild_rumors(id uuid primary key default gen_random_uuid(),author_id uuid not null references public.profiles(id),title text not null check(length(title) between 1 and 120),body text not null check(length(body) between 1 and 5000),status text not null default 'Rumor' check(status in ('Rumor','Confirmado','Contestado')),created_at timestamptz not null default now());
create table public.guild_events(id bigint generated always as identity primary key,actor_id uuid not null references public.profiles(id),action text not null,target_id uuid,created_at timestamptz not null default now());
do $$ declare t text; begin foreach t in array array['guild_characters','guild_missions','guild_credits','guild_reservations','guild_reports','guild_items','guild_inventory','guild_purchases','guild_lore','guild_rumors','guild_events'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from anon,authenticated',t);execute format('grant select on public.%I to authenticated',t);end loop;end $$;
create policy characters_read on public.guild_characters for select to authenticated using ((select private.guild_role()) is not null and (owner_id=(select auth.uid()) or (select private.guild_role()) in ('admin','super_admin') or exists(select 1 from public.guild_reservations r join public.guild_missions m on m.id=r.mission_id where r.character_id=guild_characters.id and m.gm_id=(select auth.uid()))));
create policy credits_read on public.guild_credits for select to authenticated using ((select private.guild_role()) is not null and (owner_id=(select auth.uid()) or (select private.guild_role()) in ('admin','super_admin')));
create policy reservations_read on public.guild_reservations for select to authenticated using ((select private.guild_role()) is not null and (owner_id=(select auth.uid()) or (select private.guild_role()) in ('admin','super_admin') or exists(select 1 from public.guild_missions m where m.id=mission_id and m.gm_id=(select auth.uid()))));
create policy inventory_read on public.guild_inventory for select to authenticated using ((select private.guild_role()) is not null and exists(select 1 from public.guild_characters c where c.id=character_id and c.owner_id=(select auth.uid())));
create policy purchases_read on public.guild_purchases for select to authenticated using ((select private.guild_role()) is not null and owner_id=(select auth.uid()));
create policy events_read on public.guild_events for select to authenticated using ((select private.guild_role()) in ('admin','super_admin'));
do $$ declare t text; begin foreach t in array array['guild_missions','guild_reports','guild_items','guild_lore','guild_rumors'] loop execute format('create policy member_read on public.%I for select to authenticated using ((select private.guild_role()) is not null)',t);end loop;end $$;
create index guild_characters_owner on public.guild_characters(owner_id);
create index guild_missions_gm on public.guild_missions(gm_id);
create index guild_reservations_character on public.guild_reservations(character_id);
create index guild_reservations_owner on public.guild_reservations(owner_id);
create index guild_missions_starts on public.guild_missions(starts_at);
create function private.guild_action(a text,b jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); c public.guild_characters%rowtype; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; w public.guild_credits%rowtype; i public.guild_items%rowtype; cycle_date date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date; target uuid; amount bigint; p int; rewards jsonb; rr jsonb; attrs integer[]; thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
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
 elsif a='reserve' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for update;
   if not found or m.status<>'open' or m.starts_at<=now() or m.booked>=m.capacity then raise exception 'Missão indisponível';end if;
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found or c.level not between m.band and m.band+3 then raise exception 'Personagem incompatível com a faixa de nível';end if;
   if exists(select 1 from public.guild_reservations where mission_id=m.id and owner_id=u and status<>'canceled') then raise exception 'Você já possui uma reserva';end if;
   select * into w from public.guild_credits where owner_id=u and cycle=cycle_date for update;
   if not found or (not w.unlimited and w.balance<1) then raise exception 'Sem créditos no ciclo atual';end if;
   if not w.unlimited then update public.guild_credits set balance=balance-1 where owner_id=u and cycle=cycle_date;end if;
   insert into public.guild_reservations(mission_id,owner_id,character_id,cycle,spent) values(m.id,u,c.id,cycle_date,not w.unlimited) returning id into target;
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
end $$;
revoke all on function private.guild_action(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_action(text,jsonb) to authenticated;
create function public.guild_action(a text,b jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.guild_action(a,b) $$;
revoke all on function public.guild_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_action(text,jsonb) to authenticated;
