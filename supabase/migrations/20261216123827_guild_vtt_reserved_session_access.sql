
create table public.guild_vtt_rooms (
 mission_id uuid primary key references public.guild_missions(id) on delete cascade,
 is_open boolean not null default false,
 positions jsonb not null default '{}'::jsonb check(jsonb_typeof(positions)='object' and octet_length(positions::text)<=8192),
 rolls jsonb not null default '[]'::jsonb check(jsonb_typeof(rolls)='array' and jsonb_array_length(rolls)<=20),
 updated_at timestamptz not null default now()
);
alter table public.guild_vtt_rooms enable row level security;
revoke all on public.guild_vtt_rooms from public,anon,authenticated;
create function private.guild_vtt(a text,b jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); mid uuid:=(b->>'mission_id')::uuid; m public.guild_missions%rowtype; room public.guild_vtt_rooms%rowtype; res public.guild_reservations%rowtype; manager boolean; gm_mode boolean:=coalesce(b->>'mode','player')='gm'; tid uuid; px int; py int; sides int; result int; label text; tokens jsonb; logs jsonb; pos jsonb;
begin
 if u is null or role_name is null then raise exception 'Acesso não autorizado'; end if;
 select * into m from public.guild_missions where id=mid;
 if not found or m.status<>'open' then raise exception 'Contrato indisponível'; end if;
 manager:=role_name in ('admin','super_admin') or (role_name='gm' and m.gm_id=u);
 select * into res from public.guild_reservations where mission_id=mid and owner_id=u and status='reserved';
 if (gm_mode and not manager) or (not gm_mode and res.id is null) then raise exception 'Você não tem acesso a esta mesa'; end if;
 if a in ('open','close') then
   if not gm_mode or not manager then raise exception 'Somente o mestre pode abrir ou fechar a mesa'; end if;
   insert into public.guild_vtt_rooms(mission_id,is_open) values(mid,a='open') on conflict(mission_id) do update set is_open=excluded.is_open,updated_at=now();
 elsif a in ('move','roll') then
   select * into room from public.guild_vtt_rooms where mission_id=mid for update;
   if not found or not room.is_open then raise exception 'A mesa está fechada'; end if;
   if a='move' then
     tid:=(b->>'character_id')::uuid; px:=(b->>'x')::int;py:=(b->>'y')::int;
     if px is null or py is null or px not between 0 and 15 or py not between 0 and 9 then raise exception 'Posição inválida';end if;
     if not exists(select 1 from public.guild_reservations r where r.mission_id=mid and r.character_id=tid and r.status='reserved' and (gm_mode or r.owner_id=u)) then raise exception 'Token não autorizado';end if;
     update public.guild_vtt_rooms set positions=jsonb_set(positions,array[tid::text],jsonb_build_object('x',px,'y',py),true),updated_at=now() where mission_id=mid;
   else
     sides:=(b->>'sides')::int;
     if sides is null or sides not in (4,6,8,10,12,20,100) then raise exception 'Dado inválido';end if;
     if gm_mode then label:='Mestre';else select name into label from public.guild_characters where id=res.character_id;end if;
     result:=1+floor(random()*sides)::int;
     logs:=jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'name',label,'sides',sides,'result',result,'at',now()))||room.rolls;
     update public.guild_vtt_rooms set rolls=(select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) from jsonb_array_elements(logs) with ordinality j(value,ord) where ord<=20),updated_at=now() where mission_id=mid;
   end if;
 elsif a<>'state' then raise exception 'Operação inválida'; end if;
 select * into room from public.guild_vtt_rooms where mission_id=mid;
 if not found or not room.is_open then return jsonb_build_object('open',false,'title',m.title,'tokens','[]'::jsonb,'rolls','[]'::jsonb);end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',q.character_id,'name',q.name,'x',coalesce((room.positions->q.character_id::text->>'x')::int,2+(q.n-1)::int),'y',coalesce((room.positions->q.character_id::text->>'y')::int,7),'mine',q.owner_id=u) order by q.n),'[]'::jsonb) into tokens from (select r.character_id,r.owner_id,c.name,row_number() over(order by r.id) n from public.guild_reservations r join public.guild_characters c on c.id=r.character_id where r.mission_id=mid and r.status='reserved') q;
 return jsonb_build_object('open',true,'title',m.title,'tokens',tokens,'rolls',room.rolls);
end $$;
revoke all on function private.guild_vtt(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_vtt(text,jsonb) to authenticated;
create function public.guild_vtt(a text,b jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.guild_vtt(a,b) $$;
revoke all on function public.guild_vtt(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_vtt(text,jsonb) to authenticated;
