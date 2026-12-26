-- Ciclo 18, mesa virtual: marcações no mapa, vistas por todos os que estão na mesa.
-- Cada pessoa tem uma marcação por mesa; ela troca de lugar a cada novo toque, sai quando a
-- própria pessoa a retira ou o mestre limpa o mapa, e vence sozinha em 5 minutos ou
-- quando a mesa fecha.
--
-- Compatível com o front em produção: só acrescenta. A mesa responde como antes, com um campo a
-- mais ("marks"), que o site atual ignora. private.guild_vtt não muda: é ela que continua
-- decidindo quem entra na mesa, inclusive para marcar.
-- A transação é controlada pelo executor.
-- Reversão: create or replace function public.guild_vtt(a text,b jsonb) returns jsonb
--  language sql set search_path to '' as $f$ select private.guild_vtt(a,b) $f$;

-- Se a mesa estiver ocupada, desiste logo em vez de parar o site; é só aplicar de novo.
set local lock_timeout='3s';

do $$
begin
 if to_regprocedure('private.guild_vtt_marks(text,jsonb)') is not null then
   raise exception 'Ciclo 18 não aplicado: as marcações já existem neste banco. Nada foi alterado.';
 end if;
 -- Esta função é substituída abaixo: se não for a que só repassa, outra mudança se perderia.
 if (select regexp_replace(p.prosrc,'\s+','','g') from pg_proc p where p.oid='public.guild_vtt(text,jsonb)'::regprocedure)<>'selectprivate.guild_vtt(a,b)' then
   raise exception 'Ciclo 18 não aplicado: a chamada da mesa não é a esperada. Nada foi alterado.';
 end if;
end $$;

-- {"<conta>":{"id","name","x","y","at"}}
alter table public.guild_vtt_rooms add column marks jsonb not null default '{}'::jsonb;

create function private.guild_vtt_marks(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); mid uuid:=(b->>'mission_id')::uuid; gm_mode boolean:=coalesce(b->>'mode','player')='gm'; room jsonb; px int; py int; label text; list jsonb;
begin
 -- "state" recusa quem não tem acesso à mesa, com as mesmas regras de sempre.
 room:=private.guild_vtt(case when a in ('mark','mark_clear') then 'state' else a end,b);
 -- A ficha completa também passa por aqui e não traz a mesa.
 if room->>'open' is null then return room;end if;
 if a in ('mark','mark_clear') then
   if not (room->>'open')::boolean then raise exception 'A mesa está fechada';end if;
   if a='mark' then
     px:=(b->>'x')::int;py:=(b->>'y')::int;
     if px is null or py is null or px not between 0 and 15 or py not between 0 and 9 then raise exception 'Posição inválida';end if;
     if gm_mode then label:='Mestre';else
       select c.name into label from public.guild_reservations r join public.guild_characters c on c.id=r.character_id where r.mission_id=mid and r.owner_id=u and r.status='reserved';
     end if;
     update public.guild_vtt_rooms set marks=marks||jsonb_build_object(u::text,jsonb_build_object('id',gen_random_uuid(),'name',label,'x',px,'y',py,'at',now())) where mission_id=mid and is_open;
   -- Cada um tira a sua; só o mestre, e só quando pede ("all"), limpa o mapa inteiro.
   else
     update public.guild_vtt_rooms set marks=case when gm_mode and coalesce((b->>'all')::boolean,false) then '{}'::jsonb else marks-u::text end where mission_id=mid and is_open;
   end if;
 -- Fechar a mesa encerra as marcações: elas não reaparecem na próxima abertura.
 elsif a='close' then
   update public.guild_vtt_rooms set marks='{}'::jsonb where mission_id=mid and marks<>'{}'::jsonb;
 end if;
 if not (room->>'open')::boolean then return room;end if;
 select coalesce(jsonb_agg(e.value||jsonb_build_object('mine',e.key=u::text) order by e.value->>'at',e.key),'[]'::jsonb) into list
 from public.guild_vtt_rooms v cross join lateral jsonb_each(v.marks) e
 where v.mission_id=mid and (e.value->>'at')::timestamptz>now()-interval '5 minutes';
 return room||jsonb_build_object('marks',list);
end $$;

revoke all on function private.guild_vtt_marks(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_vtt_marks(text,jsonb) to authenticated;
create or replace function public.guild_vtt(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_vtt_marks(a,b)$$;
revoke all on function public.guild_vtt(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_vtt(text,jsonb) to authenticated;

notify pgrst,'reload schema';
