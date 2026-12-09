alter table public.guild_characters add column if not exists background text not null default '' check(length(background)<=120),add column if not exists subclass text not null default '' check(length(subclass)<=120),add column if not exists sheet_notes text not null default '' check(length(sheet_notes)<=12000);
alter table public.guild_missions drop constraint guild_missions_status_check;
alter table public.guild_missions add constraint guild_missions_status_check check(status in ('open','closed','canceled'));
alter table public.guild_missions add column if not exists cancel_reason text;
drop policy characters_read on public.guild_characters;
create policy characters_read on public.guild_characters for select to authenticated using ((select private.guild_role()) is not null and (owner_id=(select auth.uid()) or (select private.guild_role()) in ('admin','super_admin') or ((select private.guild_role())='gm' and exists(select 1 from public.guild_reservations r join public.guild_missions m on m.id=r.mission_id where r.character_id=guild_characters.id and m.gm_id=(select auth.uid())))));
drop policy reservations_read on public.guild_reservations;
create policy reservations_read on public.guild_reservations for select to authenticated using ((select private.guild_role()) is not null and (owner_id=(select auth.uid()) or (select private.guild_role()) in ('admin','super_admin') or ((select private.guild_role())='gm' and exists(select 1 from public.guild_missions m where m.id=mission_id and m.gm_id=(select auth.uid())))));
create function private.guild_edit(a text,b jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); target uuid; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; current_cycle date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date;
begin
 if u is null or role_name is null then raise exception 'Acesso não autorizado';end if;
 if a='character_edit' then
  update public.guild_characters set name=trim(b->>'name'),bio=left(coalesce(b->>'bio',''),5000),background=left(trim(coalesce(b->>'background','')),120),subclass=left(trim(coalesce(b->>'subclass','')),120),sheet_notes=left(coalesce(b->>'sheet_notes',''),12000) where id=(b->>'id')::uuid and owner_id=u returning id into target;
 elsif a in ('mission_edit','mission_cancel') then
  select * into m from public.guild_missions where id=(b->>'id')::uuid for update;
  if not found or role_name not in ('gm','admin','super_admin') or (role_name='gm' and m.gm_id<>u) or m.status<>'open' or m.starts_at<=now() then raise exception 'Contrato indisponível para alteração';end if;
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
revoke all on function private.guild_edit(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_edit(text,jsonb) to authenticated;
create function public.guild_edit(a text,b jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.guild_edit(a,b)$$;
revoke all on function public.guild_edit(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_edit(text,jsonb) to authenticated;
grant select on public.account_admin_audit to authenticated;
create policy audit_super_admin_read on public.account_admin_audit for select to authenticated using ((select private.guild_role())='super_admin');
