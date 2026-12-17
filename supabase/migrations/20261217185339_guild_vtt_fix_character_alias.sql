CREATE OR REPLACE FUNCTION private.guild_vtt(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); mid uuid:=(b->>'mission_id')::uuid; m public.guild_missions%rowtype; room public.guild_vtt_rooms%rowtype; res public.guild_reservations%rowtype; manager boolean; gm_mode boolean:=coalesce(b->>'mode','player')='gm'; tid uuid; px int; py int; sides int; result int; label text; tokens jsonb; logs jsonb; pos jsonb; c public.guild_characters%rowtype; hp int; maxhp int; amount int; details jsonb; inventory jsonb; stats jsonb;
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
 elsif a in ('move','roll','hp_adjust','hp_setup','sheet') then
   select * into room from public.guild_vtt_rooms where mission_id=mid for update;
   if not found or not room.is_open then raise exception 'A mesa está fechada'; end if;
   if a in ('hp_adjust','hp_setup','sheet') then
     tid:=(b->>'character_id')::uuid;
     if not exists(select 1 from public.guild_reservations r where r.mission_id=mid and r.character_id=tid and r.status='reserved' and (gm_mode or r.owner_id=u)) then raise exception 'Ficha não autorizada';end if;
     select * into c from public.guild_characters where id=tid for update;
     if not found then raise exception 'Personagem não encontrado';end if;
     if a='sheet' then
       select coalesce(jsonb_agg(jsonb_build_object('name',i.name,'quantity',gi.quantity) order by i.name),'[]'::jsonb) into inventory from public.guild_inventory gi join public.guild_items i on i.id=gi.item_id where gi.character_id=c.id;
       return jsonb_build_object('sheet',jsonb_build_object('id',c.id,'name',c.name,'ancestry',c.ancestry,'class_name',c.class_name,'level',c.level,'background',c.background,'subclass',c.subclass,'bio',c.bio,'abilities',c.abilities,'peg',c.peg,'gold_cp',c.gold_cp,'sheet_review',c.sheet_review,'sheet_notes',c.sheet_notes,'details',c.sheet_details,'inventory',inventory));
     end if;
     details:=c.sheet_details;
     if length(details->>'hp_max') between 1 and 4 and translate(details->>'hp_max','0123456789','')='' then maxhp:=(details->>'hp_max')::int;end if;
     if length(details->>'hp_current') between 1 and 4 and translate(details->>'hp_current','0123456789','')='' then hp:=(details->>'hp_current')::int;end if;
     if a='hp_setup' then
       if maxhp between 1 and 9999 and hp between 0 and maxhp then raise exception 'PV já configurados; edite o máximo na ficha dos Alojamentos';end if;
       maxhp:=(b->>'max')::int;hp:=(b->>'current')::int;
       if maxhp is null or hp is null or maxhp not between 1 and 9999 or hp not between 0 and maxhp then raise exception 'Informe PV atuais e máximos válidos';end if;
       update public.guild_characters set sheet_details=details||jsonb_build_object('hp_max',maxhp::text,'hp_current',hp::text),sheet_review='pending' where id=c.id;
     else
       amount:=(b->>'delta')::int;
       if amount is null or amount not between -9999 and 9999 or amount=0 then raise exception 'Valor inválido';end if;
       if maxhp is null or hp is null or maxhp<1 or hp>maxhp then raise exception 'Configure os PV primeiro';end if;
       hp:=greatest(0,least(maxhp,hp+amount));
       update public.guild_characters set sheet_details=jsonb_set(details,'{hp_current}',to_jsonb(hp::text),true) where id=c.id;
     end if;
   elsif a='move' then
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
 select coalesce(jsonb_agg(jsonb_build_object('id',q.character_id,'name',q.name,'x',coalesce((room.positions->q.character_id::text->>'x')::int,2+(q.n-1)::int),'y',coalesce((room.positions->q.character_id::text->>'y')::int,7),'mine',q.owner_id=u) order by q.n),'[]'::jsonb) into tokens from (select r.character_id,r.owner_id,chr.name,row_number() over(order by r.id) n from public.guild_reservations r join public.guild_characters chr on chr.id=r.character_id where r.mission_id=mid and r.status='reserved') q;
 select coalesce(jsonb_agg(jsonb_build_object('id',c2.id,'name',c2.name,'level',c2.level,'class_name',c2.class_name,'ancestry',c2.ancestry,'hp_current',c2.sheet_details->>'hp_current','hp_max',c2.sheet_details->>'hp_max','armor_class',c2.sheet_details->>'armor_class','initiative',c2.sheet_details->>'initiative','speed',c2.sheet_details->>'speed') order by c2.name),'[]'::jsonb) into stats from public.guild_reservations r join public.guild_characters c2 on c2.id=r.character_id where r.mission_id=mid and r.status='reserved' and (gm_mode or r.owner_id=u);
 return jsonb_build_object('open',true,'title',m.title,'tokens',tokens,'rolls',room.rolls,'characters',stats);
end $function$
;
