-- Ciclo 19, ajustes: executar em banco local/de teste com a migração 20261228212249 aplicada
-- (psql -v ON_ERROR_STOP=1 -f ...), com ou sem a do MFA. Não executar em produção.
-- Contas e textos fictícios; tudo é revertido no fim, pelo rollback da última linha.
begin;
set constraints all immediate;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('e1900000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
-- aal2 para valer também com a migração do MFA; o Super ADM tem o autenticador.
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
-- Devolve o texto do erro, ou null se a chamada foi aceita.
create function pg_temp.err(fn text,a text,b jsonb) returns text language plpgsql as $$
begin execute format('select public.%I($1,$2)',fn) using a,b; return null;
exception when others then return sqlerrm; end $$;
create function pg_temp.lanca(b jsonb) returns text language sql as
$$ select pg_temp.err('guild_adjust','ledger_adjust',jsonb_build_object('character_id',pg_temp.id(111),'reason','Prêmio do torneio')||b) $$;
-- Leituras sem a segurança por linha.
create function pg_temp.ficha(n int) returns text language sql security definer as
$$ select gold_cp||'/'||peg||'/'||level from public.guild_characters where id=('e1900000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.extrato(n int) returns text language sql security definer as
$$ select string_agg(kind||':'||gold_delta_cp||':'||peg_delta||':'||coalesce(note,'-')||':'||coalesce(reference_id::text,'-'),'|' order by id) from public.guild_ledger
   where character_id=('e1900000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid and kind<>'inicial' $$;
create function pg_temp.avisos(n int) returns text language sql security definer as
$$ select string_agg(kind||'>'||message,'|' order by ctid) from public.guild_notifications where owner_id=('e1900000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.eventos(acao text) returns text language sql security definer as
$$ select string_agg(right(actor_id::text,3)||'>'||coalesce(detail,'-'),'|' order by id) from public.guild_events where action=acao $$;
create function pg_temp.preparar(n int,gold bigint,pontos int,nivel int) returns void language sql security definer as
$$ update public.guild_characters set gold_cp=gold,peg=pontos,level=nivel where id=('e1900000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
   delete from public.guild_notifications; delete from public.guild_ledger where character_id=('e1900000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;

-- 1 mestre, 2 ADM, 3 Super ADM, 11 e 12 jogadores. Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'e19-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case when n=1 then 'gm' when n=2 then 'admin' when n=3 then 'super_admin' else 'player' end),
  jsonb_build_object('display_name','Conta '||n)
from unnest(array[1,2,3,11,12]) n;
insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,created_at,updated_at) values(pg_temp.id(900),pg_temp.id(3),'C19','totp','verified',now(),now());
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,sheet_details)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro','{"hp_max":"10","hp_current":"9"}' from unnest(array[1,2,3,11,12]) n;
insert into public.guild_lore(id,author_id,title,category,body) values(pg_temp.id(501),pg_temp.id(3),'Porto','Locais','Texto');
insert into public.guild_rumors(id,author_id,title,body) values(pg_temp.id(601),pg_temp.id(11),'Estrada','Ouvi dizer');
delete from public.guild_notifications;
select pg_temp.preparar(111,1000,0,1);
savepoint limpo;

-- 1. Quem lança.
do $$
declare quem int;
begin
  foreach quem in array array[1,11] loop
    perform pg_temp.entrar(quem); set local role authenticated;
    if pg_temp.lanca('{"gold_cp":100}') is distinct from 'Acesso administrativo necessário' then raise exception 'FAIL 1: cargo % lançou',quem; end if;
    reset role;
  end loop;
  perform set_config('request.jwt.claims','',true); set local role authenticated;
  if pg_temp.lanca('{"gold_cp":100}') is distinct from 'Acesso não autorizado' then raise exception 'FAIL 1: sem conta'; end if;
  reset role; perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.err('guild_adjust','outra','{}') is distinct from 'Operação desconhecida' then raise exception 'FAIL 1: ação desconhecida'; end if;
  reset role;
  if pg_temp.ficha(111)<>'1000/0/1' or pg_temp.extrato(111) is not null or pg_temp.avisos(11) is not null then raise exception 'FAIL 1: deixou rastro'; end if;
  raise notice 'PASS 1: só ADM e Super ADM lançam; mestre, jogador e visitante são recusados';
end $$;
rollback to limpo;

-- 2. Motivo e valores.
do $$
declare motivo text:='Informe o motivo, de 3 a 500 caracteres';
begin
  perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.lanca('{"gold_cp":100,"reason":""}') is distinct from motivo
     or pg_temp.lanca('{"gold_cp":100,"reason":"  ab  "}') is distinct from motivo
     or pg_temp.lanca(jsonb_build_object('gold_cp',100,'reason',repeat('a',501))) is distinct from motivo then raise exception 'FAIL 2: motivo'; end if;
  if pg_temp.lanca('{"gold_cp":0,"peg":0}') is distinct from 'Informe quanto de ouro ou de PEG dar ou tirar'
     or pg_temp.lanca('{}') is distinct from 'Informe quanto de ouro ou de PEG dar ou tirar' then raise exception 'FAIL 2: zero'; end if;
  if pg_temp.lanca('{"gold_cp":"100"}') is distinct from 'Informe o ouro e o PEG em números' then raise exception 'FAIL 2: texto'; end if;
  if pg_temp.lanca('{"gold_cp":12.5}') is null or pg_temp.lanca('{"peg":1.5}') is null then raise exception 'FAIL 2: fração aceita'; end if;
  if pg_temp.lanca('{"gold_cp":100000001}') is distinct from 'O ouro de um lançamento vai de −1.000.000 a +1.000.000 PO'
     or pg_temp.lanca('{"peg":457}') is distinct from 'O PEG de um lançamento vai de −456 a +456' then raise exception 'FAIL 2: limites'; end if;
  if pg_temp.err('guild_adjust','ledger_adjust',jsonb_build_object('character_id',pg_temp.id(999),'gold_cp',1,'reason','abc')) is distinct from 'Personagem não encontrado' then raise exception 'FAIL 2: personagem'; end if;
  -- O próprio personagem do ADM (102).
  if pg_temp.err('guild_adjust','ledger_adjust',jsonb_build_object('character_id',pg_temp.id(102),'gold_cp',1,'reason','abc')) is distinct from 'Você não pode lançar ouro ou PEG no próprio personagem' then raise exception 'FAIL 2: próprio'; end if;
  reset role;
  if pg_temp.ficha(111)<>'1000/0/1' or pg_temp.ficha(102)<>'0/0/1' or pg_temp.extrato(111) is not null then raise exception 'FAIL 2: gravou'; end if;
  raise notice 'PASS 2: motivo de 3 a 500, valores inteiros e no limite, sem o próprio personagem';
end $$;
rollback to limpo;

-- 3. Dar ouro e PEG: saldo, extrato com motivo, mensagem, histórico e aviso de evolução.
do $$
begin
  perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.lanca('{"gold_cp":1250,"peg":6,"reason":"  Prêmio do torneio  "}') is not null then raise exception 'FAIL 3: recusou'; end if;
  reset role;
  if pg_temp.ficha(111)<>'2250/6/1' then raise exception 'FAIL 3: saldo %',pg_temp.ficha(111); end if;
  if pg_temp.extrato(111)<>'ajuste:1250:6:Prêmio do torneio:-' then raise exception 'FAIL 3: extrato %',pg_temp.extrato(111); end if;
  if pg_temp.avisos(11)<>'level>P11 pode evoluir para o nível 2.|reward>A Guilda fez um lançamento manual em P11: +12,5 PO e +6 PEG. Motivo: Prêmio do torneio' then raise exception 'FAIL 3: avisos %',pg_temp.avisos(11); end if;
  if pg_temp.eventos('ledger_adjust')<>'002>P11: +12,5 PO e +6 PEG. Motivo: Prêmio do torneio' then raise exception 'FAIL 3: evento %',pg_temp.eventos('ledger_adjust'); end if;
  -- O Super ADM também lança, e tirar aparece com o sinal de menos.
  perform pg_temp.entrar(3); set local role authenticated;
  if pg_temp.lanca('{"gold_cp":-250}') is not null then raise exception 'FAIL 3: Super ADM'; end if;
  reset role;
  if pg_temp.ficha(111)<>'2000/6/1' or pg_temp.avisos(11) not like '%: −2,5 PO. Motivo: Prêmio do torneio' then raise exception 'FAIL 3: tirar %',pg_temp.avisos(11); end if;
  raise notice 'PASS 3: lançamento grava saldo, extrato com motivo, mensagem ao dono, histórico e aviso de evolução';
end $$;
rollback to limpo;

-- 4. Nunca negativo e o nível não desce.
do $$
begin
  perform pg_temp.preparar(111,1000,7,2);
  perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.lanca('{"gold_cp":-1001}') is distinct from 'P11 tem 10 PO: não dá para tirar 10,01 PO' then raise exception 'FAIL 4: ouro %',pg_temp.lanca('{"gold_cp":-1001}'); end if;
  if pg_temp.lanca('{"peg":-2}') is distinct from 'P11 já está no nível 2, que pede 6 PEG, e ficaria com 5. O nível não desce, então este lançamento não pode ser feito.' then raise exception 'FAIL 4: nível'; end if;
  -- Um lançamento recusado não deixa nada, nem a parte que era válida.
  if pg_temp.lanca('{"gold_cp":500,"peg":-2}') is null then raise exception 'FAIL 4: parcial'; end if;
  reset role;
  if pg_temp.ficha(111)<>'1000/7/2' or pg_temp.extrato(111) is not null or pg_temp.avisos(11) is not null then raise exception 'FAIL 4: gravou'; end if;
  set local role authenticated;
  if pg_temp.lanca('{"gold_cp":-1000,"peg":-1}') is not null then raise exception 'FAIL 4: limite exato'; end if;
  reset role;
  if pg_temp.ficha(111)<>'0/6/2' then raise exception 'FAIL 4: limite %',pg_temp.ficha(111); end if;
  perform pg_temp.preparar(111,0,0,1);
  set local role authenticated;
  if pg_temp.lanca('{"peg":-1}') is distinct from 'P11 tem 0 PEG: não dá para tirar 1' then raise exception 'FAIL 4: PEG negativo'; end if;
  reset role;
  raise notice 'PASS 4: ouro e PEG nunca ficam negativos e o nível não desce';
end $$;
rollback to limpo;

-- 5. Conferência do saldo que a tela mostrava.
do $$
declare mudou text:='O saldo de P11 mudou enquanto você editava. Confira o valor atual e tente de novo.';
begin
  perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.lanca('{"gold_cp":1,"expected_gold_cp":999,"expected_peg":0}') is distinct from mudou
     or pg_temp.lanca('{"gold_cp":1,"expected_gold_cp":1000,"expected_peg":3}') is distinct from mudou
     or pg_temp.lanca('{"gold_cp":1,"expected_gold_cp":null}') is distinct from mudou then raise exception 'FAIL 5: aceitou saldo velho'; end if;
  if pg_temp.lanca('{"gold_cp":1,"expected_gold_cp":1000,"expected_peg":0}') is not null then raise exception 'FAIL 5: recusou saldo certo'; end if;
  -- Repetido com o mesmo saldo esperado: o segundo envio é recusado.
  if pg_temp.lanca('{"gold_cp":1,"expected_gold_cp":1000,"expected_peg":0}') is distinct from mudou then raise exception 'FAIL 5: duplicou'; end if;
  reset role;
  if pg_temp.ficha(111)<>'1001/0/1' then raise exception 'FAIL 5: saldo %',pg_temp.ficha(111); end if;
  raise notice 'PASS 5: saldo esperado diferente recusa, igual aceita, e o envio repetido não duplica';
end $$;
rollback to limpo;

-- 6. Biblioteca só do Super ADM.
do $$
declare novo jsonb:='{"title":"Torre","category":"Locais","body":"Alta","art":1}'; so text:='Só o Super ADM escreve na Biblioteca. A administração continua lendo todos os verbetes.'; n int;
begin
  foreach n in array array[1,11] loop
    perform pg_temp.entrar(n); set local role authenticated;
    if pg_temp.err('guild_action','lore_create',novo) is distinct from 'Acesso administrativo necessário'
       or pg_temp.err('guild_edit','lore_edit',novo||jsonb_build_object('id',pg_temp.id(501))) is distinct from 'Acesso administrativo necessário' then raise exception 'FAIL 6: cargo %',n; end if;
    reset role;
  end loop;
  perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.err('guild_action','lore_create',novo) is distinct from so then raise exception 'FAIL 6: ADM criou'; end if;
  if pg_temp.err('guild_edit','lore_edit',novo||jsonb_build_object('id',pg_temp.id(501))) is distinct from so then raise exception 'FAIL 6: ADM editou'; end if;
  -- A ADM continua lendo.
  select count(*) into n from public.guild_lore where id=pg_temp.id(501) and title='Porto';
  if n<>1 then raise exception 'FAIL 6: ADM não lê'; end if;
  reset role;
  perform pg_temp.entrar(3); set local role authenticated;
  if pg_temp.err('guild_action','lore_create',novo) is not null then raise exception 'FAIL 6: Super ADM não criou'; end if;
  if pg_temp.err('guild_edit','lore_edit',novo||jsonb_build_object('id',pg_temp.id(501))) is not null then raise exception 'FAIL 6: Super ADM não editou'; end if;
  select count(*) into n from public.guild_lore where title='Torre';
  if n<>2 then raise exception 'FAIL 6: % verbetes',n; end if;
  reset role;
  -- Sem conta (migração, painel) não bloqueia.
  perform set_config('request.jwt.claims','',true);
  update public.guild_lore set title='Porto' where id=pg_temp.id(501);
  raise notice 'PASS 6: só o Super ADM cria e edita verbetes; a ADM lê; manutenção sem conta segue';
end $$;
rollback to limpo;

-- 7. Autores do mural.
do $$
declare n int; nome text;
begin
  perform pg_temp.entrar(12); set local role authenticated;
  select count(*),max(display_name) into n,nome from public.guild_rumor_authors();
  if n<>1 or nome<>'Conta 11' then raise exception 'FAIL 7: % %',n,nome; end if;
  reset role;
  perform set_config('request.jwt.claims','',true); set local role authenticated;
  begin
    perform * from public.guild_rumor_authors(); raise exception 'FAIL 7: sem conta leu';
  exception when insufficient_privilege then null; end;
  reset role;
  raise notice 'PASS 7: todo membro lê só o nome de quem contou boato; sem conta, não';
end $$;
rollback to limpo;

-- 8. Permissões e search_path.
do $$
declare f regprocedure; total int:=0;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='private'::regnamespace and p.proname in ('guild_adjust','guild_lore_writer','guild_rumor_authors') loop
    total:=total+1;
    if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef and p.proconfig=array['search_path=""'])
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0) or has_function_privilege('anon',f,'EXECUTE')
       or has_function_privilege('authenticated',f,'EXECUTE')<>(f::text !~ 'guild_lore_writer') then raise exception 'FAIL 8: %',f; end if;
  end loop;
  if total<>3 then raise exception 'FAIL 8: % funções',total; end if;
  foreach f in array array['public.guild_adjust(text,jsonb)'::regprocedure,'public.guild_rumor_authors()'::regprocedure] loop
    if has_function_privilege('anon',f,'EXECUTE') or not has_function_privilege('authenticated',f,'EXECUTE') then raise exception 'FAIL 8: %',f; end if;
  end loop;
  if not exists(select 1 from private.guild_features where name='ledger_adjust' and enabled) then raise exception 'FAIL 8: marca da entrega'; end if;
  raise notice 'PASS 8: search_path vazio e permissões';
end $$;

rollback;
