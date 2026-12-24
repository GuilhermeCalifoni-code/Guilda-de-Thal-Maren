-- Ciclo 2: executar em banco local/de teste com todas as migrações aplicadas
-- (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção.
-- Contas fictícias; tudo é revertido no fim. A corrida real entre duas sessões
-- não cabe numa transação só: aqui se testa a regra de cada campo.
begin;
set constraints all immediate;

insert into auth.users (
  id, email, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data
) values
  ('c2000000-0000-4000-8000-000000000001','c2-adm@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"admin"}','{"display_name":"ADM C2"}'),
  ('c2000000-0000-4000-8000-000000000002','c2-player@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"player"}','{"display_name":"Jogadora C2"}'),
  ('c2000000-0000-4000-8000-000000000003','c2-mfa@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"player"}','{"display_name":"Jogador MFA C2"}');
insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,created_at,updated_at) values
  ('c2000000-0000-4000-8000-000000000901','c2000000-0000-4000-8000-000000000003','C2','totp','verified',now(),now());
insert into public.guild_items(id,name,category,price_cp,stock,discount) values
  ('c2000000-0000-4000-8000-000000000401','Item C2','Armas',100,5,0);

-- Devolve o texto do erro, ou null se a ação foi aceita.
create function pg_temp.err(a text,b jsonb) returns text language plpgsql as $$
begin
  perform public.guild_action(a,b);
  return null;
exception when others then return sqlerrm;
end $$;
create function pg_temp.credit(extra jsonb) returns jsonb language sql as
$$ select '{"owner_id":"c2000000-0000-4000-8000-000000000002"}'::jsonb||extra $$;
create function pg_temp.offer(extra jsonb) returns jsonb language sql as
$$ select '{"item_id":"c2000000-0000-4000-8000-000000000401"}'::jsonb||extra $$;
create function pg_temp.saldo() returns text language sql as
$$ select balance||'/'||unlimited from public.guild_credits where owner_id='c2000000-0000-4000-8000-000000000002' $$;
create function pg_temp.oferta() returns text language sql as
$$ select stock||'/'||discount from public.guild_items where id='c2000000-0000-4000-8000-000000000401' $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c2000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
do $$
declare conflito text:='O saldo mudou enquanto você editava. Confira o valor atual e tente de novo.';
begin
  -- Sem linha no ciclo: quem viu um saldo é recusado; quem viu "sem linha" grava.
  if pg_temp.err('credit_set',pg_temp.credit('{"balance":4,"expected_balance":0,"expected_unlimited":false}')) is distinct from conflito
     or pg_temp.saldo() is not null then raise exception 'FAIL 1: saldo esperado sem linha'; end if;
  if pg_temp.err('credit_set',pg_temp.credit('{"balance":4,"expected_balance":null,"expected_unlimited":null}')) is not null
     or pg_temp.saldo() is distinct from '4/false' then raise exception 'FAIL 1: primeira gravação com null'; end if;
  raise notice 'PASS 1: null aceita a primeira gravação do ciclo';

  if pg_temp.err('credit_set',pg_temp.credit('{"balance":9,"expected_balance":null,"expected_unlimited":null}')) is distinct from conflito
     or pg_temp.err('credit_set',pg_temp.credit('{"balance":9,"expected_balance":null}')) is distinct from conflito
     or pg_temp.err('credit_set',pg_temp.credit('{"balance":9,"expected_balance":3,"expected_unlimited":false}')) is distinct from conflito
     or pg_temp.err('credit_set',pg_temp.credit('{"balance":9,"expected_balance":4,"expected_unlimited":true}')) is distinct from conflito
     or pg_temp.err('credit_set',pg_temp.credit('{"balance":9,"expected_unlimited":true}')) is distinct from conflito
     or pg_temp.saldo() is distinct from '4/false' then raise exception 'FAIL 2: saldo diferente do esperado foi aceito'; end if;
  raise notice 'PASS 2: saldo ou plano ilimitado diferente é recusado e nada muda';

  if pg_temp.err('credit_set',pg_temp.credit('{"balance":6,"unlimited":true,"expected_balance":4,"expected_unlimited":false}')) is not null
     or pg_temp.saldo() is distinct from '6/true' then raise exception 'FAIL 3: valor esperado certo'; end if;
  if pg_temp.err('credit_set',pg_temp.credit('{"balance":2}')) is not null
     or pg_temp.saldo() is distinct from '2/false' then raise exception 'FAIL 3: chamada antiga'; end if;
  if pg_temp.err('credit_set',pg_temp.credit('{"balance":101,"expected_balance":2}')) is distinct from 'Saldo inválido' then
    raise exception 'FAIL 3: limite do saldo'; end if;
  raise notice 'PASS 3: valor esperado certo grava, e a chamada antiga continua igual';
end $$;

do $$
declare conflito text:='O estoque mudou enquanto você editava. Confira o valor atual e tente de novo.';
begin
  if pg_temp.err('item_offer',pg_temp.offer('{"stock":8,"discount":5,"expected_stock":6}')) is distinct from conflito
     or pg_temp.err('item_offer',pg_temp.offer('{"stock":8,"discount":5,"expected_stock":null}')) is distinct from conflito
     or pg_temp.oferta() is distinct from '5/0' then raise exception 'FAIL 4: estoque diferente do esperado foi aceito'; end if;
  if pg_temp.err('item_offer',pg_temp.offer('{"stock":8,"discount":5,"expected_stock":5}')) is not null
     or pg_temp.oferta() is distinct from '8/5' then raise exception 'FAIL 4: estoque esperado certo'; end if;
  if pg_temp.err('item_offer',pg_temp.offer('{"stock":3,"discount":1}')) is not null
     or pg_temp.oferta() is distinct from '3/1' then raise exception 'FAIL 4: chamada antiga'; end if;
  if pg_temp.err('item_offer','{"item_id":"c2000000-0000-4000-8000-000000000499","stock":1,"discount":0,"expected_stock":1}')
     is distinct from 'Item não encontrado' then raise exception 'FAIL 4: item inexistente'; end if;
  raise notice 'PASS 4: oferta confere o estoque só quando a tela o envia';
end $$;

-- Os campos novos não abrem as ações para quem não é da administração.
select set_config('request.jwt.claims','{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}',true);
do $$
declare n int; sem_cargo text:='Acesso administrativo necessário';
begin
  if pg_temp.err('credit_set',pg_temp.credit('{"balance":9,"expected_balance":2}')) is distinct from sem_cargo
     or pg_temp.err('item_offer',pg_temp.offer('{"stock":9,"discount":0,"expected_stock":3}')) is distinct from sem_cargo then
    raise exception 'FAIL 5: cargo'; end if;
  raise notice 'PASS 5: jogadora continua sem acesso';

  update public.profiles set display_name='Jogadora Ativa' where id=auth.uid();
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL 6: conta ativa não mudou o nome'; end if;
  begin
    update public.profiles set display_name=E' \t ' where id=auth.uid();
    raise exception 'FAIL 6: nome só com espaços foi aceito';
  exception when insufficient_privilege then null;
  end;
  update public.profiles set display_name='Invasão' where id<>auth.uid();
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL 6: mudou o nome de outra conta'; end if;
  begin
    update public.profiles set role='super_admin' where id=auth.uid();
    raise exception 'FAIL 6: mudou o próprio cargo';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS 6: conta ativa muda só o próprio nome, e nunca para um nome vazio';
end $$;

-- Segundo fator pendente (aal1) não muda; com aal2, muda.
select set_config('request.jwt.claims','{"sub":"c2000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}',true);
do $$
declare n int;
begin
  update public.profiles set display_name='Sem fator' where id=auth.uid();
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL 7: mudou o nome sem o segundo fator'; end if;
  perform set_config('request.jwt.claims','{"sub":"c2000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2"}',true);
  update public.profiles set display_name='Com fator' where id=auth.uid();
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL 7: não mudou o nome com o segundo fator'; end if;
  raise notice 'PASS 7: segundo fator pendente bloqueia; confirmado libera';
end $$;
reset role;

-- Conta suspensa: não muda o nome, mas continua lendo o próprio perfil.
update auth.users set banned_until=now()+interval '1 day' where id='c2000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}',true);
do $$
declare n int;
begin
  update public.profiles set display_name='Suspensa' where id=auth.uid();
  get diagnostics n=row_count;
  if n<>0 or (select display_name from public.profiles where id=auth.uid()) is distinct from 'Jogadora Ativa' then
    raise exception 'FAIL 8: conta suspensa mudou o nome ou deixou de ler o perfil'; end if;
  raise notice 'PASS 8: conta suspensa não muda o nome';
end $$;
reset role;

do $$
declare f oid:='private.guild_action(text,jsonb)'::regprocedure;
begin
  if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef and p.proconfig=array['search_path=""']
      and p.proowner=(select proowner from pg_proc where oid='private.guild_extra(text,jsonb)'::regprocedure))
     or not has_function_privilege('authenticated',f,'EXECUTE') or has_function_privilege('anon',f,'EXECUTE')
     or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0) then
    raise exception 'FAIL 9: security definer, search_path, dono ou permissões';
  end if;
  raise notice 'PASS 9: função protegida, com dono e permissões preservados';
end $$;

rollback;
