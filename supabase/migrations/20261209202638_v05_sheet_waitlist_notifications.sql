alter table public.guild_characters add column if not exists sheet_details jsonb not null default '{}'::jsonb check(jsonb_typeof(sheet_details)='object' and octet_length(sheet_details::text)<=32000), add column if not exists sheet_review text not null default 'pending' check(sheet_review in ('pending','approved','changes_requested'));
create table public.guild_waitlist(id uuid primary key default gen_random_uuid(),mission_id uuid not null references public.guild_missions(id),owner_id uuid not null references public.profiles(id),character_id uuid not null references public.guild_characters(id),status text not null default 'waiting' check(status in ('waiting','left','fulfilled')),created_at timestamptz not null default now());
create unique index guild_waitlist_active on public.guild_waitlist(mission_id,owner_id) where status='waiting';
create index guild_waitlist_owner on public.guild_waitlist(owner_id);
alter table public.guild_waitlist enable row level security;
revoke all on public.guild_waitlist from anon,authenticated;
grant select on public.guild_waitlist to authenticated;
create policy waitlist_read on public.guild_waitlist for select to authenticated using ((select private.guild_role()) is not null and (owner_id=(select auth.uid()) or (select private.guild_role()) in ('admin','super_admin') or ((select private.guild_role())='gm' and exists(select 1 from public.guild_missions m where m.id=mission_id and m.gm_id=(select auth.uid())))));
create table public.guild_notifications(id uuid primary key default gen_random_uuid(),owner_id uuid not null references public.profiles(id),kind text not null check(kind in ('reservation','cancellation','vacancy','reward','level','purchase','sheet')),message text not null check(length(message) between 1 and 300),target_id uuid,read_at timestamptz,created_at timestamptz not null default now());
create index guild_notifications_owner on public.guild_notifications(owner_id,created_at desc);
alter table public.guild_notifications enable row level security;
revoke all on public.guild_notifications from anon,authenticated;
grant select on public.guild_notifications to authenticated;
create policy notification_read on public.guild_notifications for select to authenticated using ((select private.guild_role()) is not null and owner_id=(select auth.uid()));
create function private.guild_extra(a text,b jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
   if not found or (rn='gm' and not exists(select 1 from public.guild_reservations r join public.guild_missions m on m.id=r.mission_id where r.character_id=c.id and m.gm_id=u and r.status in ('reserved','attended'))) then raise exception 'Ficha não disponível para revisão';end if;
   if b->>'status' not in ('approved','changes_requested') then raise exception 'Revisão inválida';end if;
   update public.guild_characters set sheet_review=b->>'status' where id=c.id;
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(c.owner_id,'sheet',case when b->>'status'='approved' then 'Seu registro de ficha foi aprovado.' else 'Seu mestre solicitou uma revisão da ficha.' end,c.id);
   target:=c.id;
 elsif a='wait_join' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for update;
   if not found or m.status<>'open' or m.starts_at<=now() or m.booked<m.capacity then raise exception 'A lista de espera só está disponível para mesas lotadas';end if;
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
end $$;
revoke all on function private.guild_extra(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_extra(text,jsonb) to authenticated;
create function public.guild_extra(a text,b jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.guild_extra(a,b)$$;
revoke all on function public.guild_extra(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_extra(text,jsonb) to authenticated;
create function private.guild_reservation_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare title text;
begin
 select m.title into title from public.guild_missions m where m.id=new.mission_id;
 if tg_op='INSERT' then
  update public.guild_waitlist set status='fulfilled' where mission_id=new.mission_id and owner_id=new.owner_id and status='waiting';
  insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reservation',left('Seu nome foi inscrito em '||title||'.',300),new.mission_id);
 elsif new.status is distinct from old.status then
  if new.status='canceled' then insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('Sua reserva em '||title||' foi cancelada.',300),new.mission_id);
  elsif new.status='attended' then insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reward',left('Recompensas registradas: '||new.peg_awarded||' PEG e '||new.gold_awarded_cp::numeric/100||' PO em '||title||'.',300),new.character_id);
  end if;
 end if;
 return new;
end $$;
revoke all on function private.guild_reservation_notice() from public,anon,authenticated;
create trigger guild_reservation_notice after insert or update of status on public.guild_reservations for each row execute function private.guild_reservation_notice();
create function private.guild_mission_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='open' and new.starts_at>now() and old.booked=old.capacity and new.booked<new.capacity then
  insert into public.guild_notifications(owner_id,kind,message,target_id) select w.owner_id,'vacancy',left('Uma vaga abriu em '||new.title||'. Consulte o mural para reservar.',300),new.id from public.guild_waitlist w where w.mission_id=new.id and w.status='waiting';
 elsif new.status in ('canceled','closed') and new.status<>old.status then
  update public.guild_waitlist set status='left' where mission_id=new.id and status='waiting';
 end if;
 return new;
end $$;
revoke all on function private.guild_mission_notice() from public,anon,authenticated;
create trigger guild_mission_notice after update of booked,status on public.guild_missions for each row execute function private.guild_mission_notice();
create function private.guild_level_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
begin
 if new.level<20 and new.peg>=thresholds[new.level+1] and (old.peg<thresholds[new.level+1] or new.level<>old.level) then
  insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'level',left(new.name||' pode evoluir para o nível '||(new.level+1)||'.',300),new.id);
 end if;
 if new.level<>old.level then new.sheet_review:='pending';end if;
 return new;
end $$;
revoke all on function private.guild_level_notice() from public,anon,authenticated;
create trigger guild_level_notice before update of peg,level on public.guild_characters for each row execute function private.guild_level_notice();
create function private.guild_purchase_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare item_name text;
begin select name into item_name from public.guild_items where id=new.item_id;
 insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'purchase',left('O comerciante entregou '||item_name||' ao seu aventureiro.',300),new.character_id);return new;
end $$;
revoke all on function private.guild_purchase_notice() from public,anon,authenticated;
create trigger guild_purchase_notice after insert on public.guild_purchases for each row execute function private.guild_purchase_notice();
