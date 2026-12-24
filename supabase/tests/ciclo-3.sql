-- Ciclo 3: executar em banco local/de teste com todas as migrações aplicadas
-- (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção.
-- Contas fictícias; tudo é revertido no fim. A corrida real entre duas sessões
-- não cabe numa transação só: aqui se testa a regra.
begin;
set constraints all immediate;

insert into auth.users (
  id, email, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data
) values
  ('c3000000-0000-4000-8000-000000000001','c3-a@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"super_admin"}','{"display_name":"Super A"}'),
  ('c3000000-0000-4000-8000-000000000002','c3-b@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"super_admin"}','{"display_name":"Super B"}'),
  ('c3000000-0000-4000-8000-000000000003','c3-p@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"player"}','{"display_name":"Jogadora C3"}'),
  ('c3000000-0000-4000-8000-000000000004','c3-adm@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"admin"}','{"display_name":"ADM C3"}');
-- Super ADMs que já existam no banco de teste não podem mascarar a regra.
update public.profiles set role='player' where role='super_admin' and id::text not like 'c3000000-%';

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c3000000-0000-4000-8000-00000000000'||n)::uuid $$;
create function pg_temp.cargo(n int) returns text language sql security definer as
$$ select role from public.profiles where id=('c3000000-0000-4000-8000-00000000000'||n)::uuid $$;
-- Devolve o texto do erro, ou null se a troca foi aceita.
create function pg_temp.troca(actor int,target int,cargo text) returns text language plpgsql as $$
begin
  perform public.guild_role_change(pg_temp.id(actor),pg_temp.id(target),cargo);
  return null;
exception when others then return sqlerrm;
end $$;
-- Caminho da Edge Function anterior: update direto em profiles.
create function pg_temp.direto(target int,cargo text) returns text language plpgsql as $$
begin
  update public.profiles set role=cargo where id=pg_temp.id(target);
  return null;
exception when others then return sqlerrm;
end $$;

set local role service_role;
do $$
declare n int;
begin
  if pg_temp.troca(1,3,'gm') is not null or pg_temp.cargo(3)<>'gm' then raise exception 'FAIL 1: troca'; end if;
  select count(*) into n from public.account_admin_audit
    where actor_id=pg_temp.id(1) and target_id=pg_temp.id(3) and action='role_change' and old_role='player' and new_role='gm';
  if n<>1 then raise exception 'FAIL 1: registro sem cargo antigo e novo'; end if;
  raise notice 'PASS 1: troca grava um registro com cargo antigo e novo';

  if pg_temp.troca(1,1,'player') is distinct from 'Ninguém altera o próprio cargo'
     or pg_temp.troca(4,3,'super_admin') is distinct from 'Acesso exclusivo do Super ADM'
     or pg_temp.troca(1,9,'gm') is distinct from 'Conta não encontrada'
     or pg_temp.troca(1,3,'rei') is distinct from 'Cargo inválido'
     or pg_temp.troca(1,3,null) is distinct from 'Cargo inválido'
     or pg_temp.troca(1,3,'gm') is distinct from 'A conta já tem esse cargo'
     or (select count(*) from public.account_admin_audit where target_id::text like 'c3000000-%')<>1 then
    raise exception 'FAIL 2: troca recusada foi aceita ou registrada'; end if;
  raise notice 'PASS 2: recusas não mudam o cargo nem geram registro';
end $$;
reset role;

-- Se o registro falha, a troca também é desfeita.
create function pg_temp.falha() returns trigger language plpgsql as $$ begin raise exception 'auditoria fora do ar'; end $$;
create trigger c3_falha before insert on public.account_admin_audit for each row execute function pg_temp.falha();
do $$
begin
  if pg_temp.troca(1,3,'admin') is distinct from 'auditoria fora do ar' or pg_temp.cargo(3)<>'gm' then
    raise exception 'FAIL 3: cargo mudou sem registro'; end if;
  raise notice 'PASS 3: sem registro não há troca';
end $$;
drop trigger c3_falha on public.account_admin_audit;

set local role service_role;
do $$
declare ultimo text:='A Guilda precisa de pelo menos um Super ADM ativo. Promova outra conta antes de mudar este cargo.';
begin
  -- Caminho antigo, com a Edge Function anterior no ar.
  if pg_temp.direto(2,'admin') is not null then raise exception 'FAIL 4: havia outro Super ADM'; end if;
  if pg_temp.direto(1,'player') is distinct from ultimo or pg_temp.cargo(1)<>'super_admin' then
    raise exception 'FAIL 4: último Super ADM rebaixado'; end if;
  if pg_temp.direto(1,'super_admin') is not null or pg_temp.direto(3,'player') is not null then
    raise exception 'FAIL 4: bloqueou o que não rebaixa Super ADM'; end if;
  if pg_temp.troca(2,1,'player') is distinct from 'Acesso exclusivo do Super ADM' then
    raise exception 'FAIL 4: quem perdeu o cargo ainda rebaixou outro'; end if;
  raise notice 'PASS 4: o último Super ADM não é rebaixado, nem pelo caminho antigo';

  if pg_temp.troca(1,2,'super_admin') is not null then raise exception 'FAIL 5: promoção'; end if;
  begin
    update public.profiles set role='player' where role='super_admin';
    raise exception 'FAIL 5: um único comando rebaixou todos';
  exception when others then
    if sqlerrm is distinct from ultimo then raise; end if;
  end;
  raise notice 'PASS 5: um único comando também não rebaixa todos';
end $$;
reset role;

-- Suspenso não conta como Super ADM restante, nem troca cargos.
update auth.users set banned_until=now()+interval '1 day' where id=pg_temp.id(2);
do $$
begin
  if pg_temp.direto(1,'player') is null then raise exception 'FAIL 6: sobrou só um Super ADM suspenso'; end if;
  if pg_temp.troca(2,3,'admin') is distinct from 'Acesso exclusivo do Super ADM' then raise exception 'FAIL 6: suspenso trocou cargo'; end if;
  if pg_temp.troca(1,2,'player') is not null then raise exception 'FAIL 6: não rebaixou o suspenso'; end if;
  raise notice 'PASS 6: conta suspensa não conta e pode ser rebaixada';
  -- A trava é só de cargo: exclusão e nome continuam livres para manutenção.
  update public.profiles set display_name='Super A2' where id=pg_temp.id(1);
  delete from auth.users where id=pg_temp.id(1);
  if pg_temp.cargo(1) is not null then raise exception 'FAIL 7: exclusão bloqueada'; end if;
  raise notice 'PASS 7: exclusão de conta não é afetada';
end $$;

-- Membro comum, ADM ou Super ADM logado não chama a função nem grava cargo.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c3000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}',true);
do $$
begin
  begin perform public.guild_role_change(pg_temp.id(1),pg_temp.id(4),'super_admin'); raise exception 'FAIL 8: public';
  exception when insufficient_privilege then null; end;
  begin perform private.guild_role_change(pg_temp.id(1),pg_temp.id(4),'super_admin'); raise exception 'FAIL 8: private';
  exception when insufficient_privilege then null; end;
  begin update public.profiles set role='super_admin' where id=auth.uid(); raise exception 'FAIL 8: update';
  exception when insufficient_privilege then null; end;
  begin insert into public.account_admin_audit(actor_id,action,new_role) values(auth.uid(),'role_change','gm'); raise exception 'FAIL 8: auditoria';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.account_admin_audit)<>0 then raise exception 'FAIL 8: ADM leu a auditoria'; end if;
  raise notice 'PASS 8: usuário logado não troca cargo nem mexe na auditoria';
end $$;
reset role;

do $$
declare f regprocedure; r text;
begin
  foreach f in array array['private.guild_role_change(uuid,uuid,text)','public.guild_role_change(uuid,uuid,text)','private.guild_keep_super_admin()']::regprocedure[] loop
    if not exists(select 1 from pg_proc p where p.oid=f and p.proconfig=array['search_path=""']
        and p.prosecdef=(p.pronamespace='private'::regnamespace))
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0) then
      raise exception 'FAIL 9: % sem search_path vazio ou aberta a public',f; end if;
    foreach r in array array['anon','authenticated'] loop
      if has_function_privilege(r,f,'EXECUTE') then raise exception 'FAIL 9: % executa %',r,f; end if;
    end loop;
    if has_function_privilege('service_role',f,'EXECUTE')<>(f::text like '%guild_role_change%') then raise exception 'FAIL 9: service_role em %',f; end if;
  end loop;
  raise notice 'PASS 9: só service_role executa, com search_path vazio';
end $$;

rollback;
