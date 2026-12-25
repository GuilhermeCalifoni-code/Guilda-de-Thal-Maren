-- Ciclo 3: cargo antigo e novo na auditoria, e trava do último Super ADM.
-- Só acrescenta. A Edge Function em produção continua funcionando sem mudança.
-- A transação é controlada pelo executor da migração.

-- Nulos nos registros antigos e nos que a Edge Function anterior gravar.
alter table public.account_admin_audit
  add column old_role text check (old_role in ('player','gm','admin','super_admin')),
  add column new_role text check (new_role in ('player','gm','admin','super_admin'));

-- A regra fica na tabela para valer também para a Edge Function anterior e para
-- alteração manual. Só olha UPDATE de cargo: não impede excluir nem criar conta.
create function private.guild_keep_super_admin() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 -- A conferência depende de enxergar o que a outra sessão acabou de confirmar.
 if current_setting('transaction_isolation')<>'read committed' then
   raise exception 'Troque o cargo do Super ADM em uma transação read committed';
 end if;
 -- Duas trocas simultâneas entram uma de cada vez; a segunda já vê a primeira.
 perform pg_advisory_xact_lock(hashtext('guild_super_admin'));
 -- Conta suspensa ou sem e-mail confirmado não administra (ver private.guild_role).
 if not exists(select 1 from public.profiles p join auth.users u on u.id=p.id
     where p.role='super_admin' and p.id<>old.id and u.email_confirmed_at is not null
       and (u.banned_until is null or u.banned_until<=now())) then
   raise exception 'A Guilda precisa de pelo menos um Super ADM ativo. Promova outra conta antes de mudar este cargo.';
 end if;
 return new;
end $$;
revoke all on function private.guild_keep_super_admin() from public,anon,authenticated,service_role;

create trigger guild_keep_super_admin before update of role on public.profiles
 for each row when (old.role='super_admin' and new.role is distinct from old.role)
 execute function private.guild_keep_super_admin();

-- Troca e registro na mesma transação. Quem chama é a Edge Function, que já
-- validou a sessão e o segundo fator de "actor"; o cargo dele é conferido de novo aqui.
create function private.guild_role_change(actor uuid,target uuid,new_role text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare previous text;
begin
 if new_role is null or new_role not in ('player','gm','admin','super_admin') then raise exception 'Cargo inválido';end if;
 if actor is null or actor=target then raise exception 'Ninguém altera o próprio cargo';end if;
 -- Mesma ordem do gatilho (linha, depois trava) para não haver impasse entre os dois.
 select p.role into previous from public.profiles p where p.id=target for no key update;
 if not found then raise exception 'Conta não encontrada';end if;
 perform pg_advisory_xact_lock(hashtext('guild_super_admin'));
 if not exists(select 1 from public.profiles p join auth.users u on u.id=p.id
     where p.id=actor and p.role='super_admin' and u.email_confirmed_at is not null
       and (u.banned_until is null or u.banned_until<=now())) then
   raise exception 'Acesso exclusivo do Super ADM';
 end if;
 if previous=new_role then raise exception 'A conta já tem esse cargo';end if;
 update public.profiles p set role=guild_role_change.new_role where p.id=target;
 insert into public.account_admin_audit(actor_id,target_id,action,old_role,new_role)
 values(actor,target,'role_change',previous,guild_role_change.new_role);
 return jsonb_build_object('ok',true,'id',target,'old_role',previous,'new_role',guild_role_change.new_role);
end $$;
revoke all on function private.guild_role_change(uuid,uuid,text) from public,anon,authenticated,service_role;
grant usage on schema private to service_role;
grant execute on function private.guild_role_change(uuid,uuid,text) to service_role;

create function public.guild_role_change(actor uuid,target uuid,new_role text) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_role_change(actor,target,new_role)$$;
-- "actor" vem de quem chama: nunca libere para authenticated.
revoke all on function public.guild_role_change(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.guild_role_change(uuid,uuid,text) to service_role;

-- A Edge Function só usa a função nova depois que a API a enxerga.
notify pgrst,'reload schema';
