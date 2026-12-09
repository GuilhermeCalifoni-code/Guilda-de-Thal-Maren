create or replace function private.guild_extra(a text,b jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
   if not found or (rn='gm' and not exists(select 1 from public.guild_reservations r join public.guild_missions assigned_mission on assigned_mission.id=r.mission_id where r.character_id=c.id and assigned_mission.gm_id=u and r.status in ('reserved','attended'))) then raise exception 'Ficha não disponível para revisão';end if;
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
