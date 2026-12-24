-- Ciclo 1: formato do ouro na mensagem de recompensa e índices de compras.
-- Só acrescenta: assinatura, gatilho e permissões continuam os mesmos.

-- Única mudança em relação à V0.5: o ouro sai como no money() de src/lib/format.ts
-- ("12,5 PO", "0,05 PO", "1.234,5 PO"), sem depender do locale do servidor.
create or replace function private.guild_reservation_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare title text; gold text;
begin
 select m.title into title from public.guild_missions m where m.id=new.mission_id;
 if tg_op='INSERT' then
  update public.guild_waitlist set status='fulfilled' where mission_id=new.mission_id and owner_id=new.owner_id and status='waiting';
  insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reservation',left('Seu nome foi inscrito em '||title||'.',300),new.mission_id);
 elsif new.status is distinct from old.status then
  if new.status='canceled' then insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('Sua reserva em '||title||' foi cancelada.',300),new.mission_id);
  elsif new.status='attended' then
   gold:=replace(to_char(new.gold_awarded_cp/100,'FM999,999,999,999,999,990'),',','.')
    ||case when new.gold_awarded_cp%100=0 then '' else ','||rtrim(to_char(new.gold_awarded_cp%100,'FM00'),'0') end;
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reward',left('Recompensas registradas: '||new.peg_awarded||' PEG e '||gold||' PO em '||title||'.',300),new.character_id);
  end if;
 end if;
 return new;
end $$;
revoke all on function private.guild_reservation_notice() from public,anon,authenticated;

-- Mercado: a segurança por linha filtra owner_id; ordena por created_at desc, limite 100.
create index guild_purchases_owner on public.guild_purchases(owner_id,created_at desc);
-- Compras recentes na ficha: filtra character_id; ordena por created_at desc, limite 10.
create index guild_purchases_character on public.guild_purchases(character_id,created_at desc);
