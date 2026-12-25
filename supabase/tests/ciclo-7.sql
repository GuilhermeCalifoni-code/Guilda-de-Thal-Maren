-- Ciclo 7, personagem: executar em banco local/de teste com a migração 20261225131122 aplicada
-- (psql -v ON_ERROR_STOP=1 -f ...), com ou sem a do MFA. Não executar em produção.
-- Contas fictícias; tudo é revertido no fim. As corridas entre duas sessões não cabem
-- numa transação só: aqui se testa a regra.
begin;
set constraints all immediate;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c7000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal1')::text,true) $$;
-- Devolve o texto do erro, ou null se a chamada foi aceita.
create function pg_temp.err(f text,a text,b jsonb) returns text language plpgsql as $$
begin
  execute format('select public.%I($1,$2)',f) using a,b;
  return null;
exception when others then return sqlerrm;
end $$;
-- O corpo que o front em produção envia, mais o que o caso acrescentar.
create function pg_temp.novo(extra jsonb) returns jsonb language sql as
$$ select '{"name":"Novo","ancestry":"Humano","class_name":"Mago","bio":"B","abilities":[8,15,14,13,12,10]}'::jsonb||extra $$;
create function pg_temp.aplicar(personagem int,origem text,bonus jsonb) returns text language sql as
$$ select pg_temp.err('guild_action','ability_apply',jsonb_build_object('character_id',pg_temp.id(personagem),'source',origem,'bonus',bonus)) $$;
create function pg_temp.revisar(personagem int,extra jsonb) returns text language sql as
$$ select pg_temp.err('guild_extra','sheet_review',jsonb_build_object('id',pg_temp.id(personagem))||extra) $$;
-- Leituras sem a segurança por linha, para conferir o resultado.
create function pg_temp.ficha(personagem int) returns text language sql security definer as
$$ select array_to_string(abilities,',')||' '||ability_increases::text||' '||sheet_review||' '||coalesce(review_comment,'-') from public.guild_characters where id=('c7000000-0000-4000-8000-'||lpad(personagem::text,12,'0'))::uuid $$;
create function pg_temp.avisos(n int,tipo text) returns text language sql security definer as
$$ select string_agg(message,'|' order by message) from public.guild_notifications where owner_id=('c7000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid and kind=tipo $$;

-- 1 mestre, 2 ADM, 11 a 14 jogadores. Personagem = jogador + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c7-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case n when 1 then 'gm' when 2 then 'admin' else 'player' end),
  jsonb_build_object('display_name','C7 '||n)
from unnest(array[1,2,11,12,13,14]) n;
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,level,peg,abilities,sheet_review,sheet_details) values
  (pg_temp.id(111),pg_temp.id(11),'P11','Anão','Guerreiro',8,84,'{15,14,13,12,10,8}','approved','{"hp_max":"10","hp_current":"9"}'),
  (pg_temp.id(112),pg_temp.id(12),'P12','Elfo','Mago',1,6,'{19,20,20,20,20,20}','approved','{"hp_max":"10","hp_current":"9"}'),
  (pg_temp.id(113),pg_temp.id(13),'P13','Elfo','Mago',1,0,'{15,14,13,12,10,8}','pending','{}'),
  (pg_temp.id(114),pg_temp.id(14),'P14','Elfo','Mago',1,0,'{15,14,13,12,10,8}','pending','{}');

set local role authenticated;
do $$
declare v jsonb; novo uuid; ruim text;
begin
  perform pg_temp.entrar(13);
  -- Front em produção: sem os campos, ou com eles nulos.
  foreach v in array array['{}','{"bonus":null,"details":null}']::jsonb[] loop
    novo:=(public.guild_action('character_create',pg_temp.novo(v))->>'id')::uuid;
    if (select abilities=array[8,15,14,13,12,10] and ability_increases='{}' and sheet_details='{}' and sheet_review='pending' and level=1 and gold_cp=0 from public.guild_characters where id=novo) is not true then raise exception 'FAIL 1: criação antiga'; end if;
  end loop;
  novo:=(public.guild_action('character_create',pg_temp.novo('{"bonus":[0,2,1,0,0,1],"details":{"hp_max":"8","hp_current":"8","skills":"Arcanismo"}}'))->>'id')::uuid;
  if (select abilities=array[8,17,15,13,12,11] and ability_increases='{"race":[0,2,1,0,0,1]}' and sheet_details='{"hp_max":"8","hp_current":"8","skills":"Arcanismo"}' and sheet_review='pending' from public.guild_characters where id=novo) is not true then raise exception 'FAIL 1: criação completa'; end if;
  foreach v in array array['[1,1,1,1,1,1]','[2,0,1,0,0,0]','[2,2,0,0,0,0]','[0,0,0,0,0,2]']::jsonb[] loop
    ruim:=pg_temp.err('guild_action','character_create',pg_temp.novo(jsonb_build_object('bonus',v)));
    if ruim is not null then raise exception 'FAIL 1: recusou %: %',v,ruim; end if;
  end loop;
  foreach v in array array['[3,0,0,0,0,0]','[-1,2,0,0,0,0]','[1,1,1]','[1,1,1,1,1,1,1]','[1.5,0,0,0,0,0]','["1",0,0,0,0,0]','[null,1,0,0,0,0]','[[1],0,0,0,0,0]','{"0":1}','"1"','1','true']::jsonb[] loop
    if pg_temp.err('guild_action','character_create',pg_temp.novo(jsonb_build_object('bonus',v))) is distinct from 'Informe o bônus dos seis atributos, de 0 a 2 em cada um' then raise exception 'FAIL 1: formato %',v; end if;
  end loop;
  foreach v in array array['[2,2,1,0,0,0]','[1,1,1,1,1,0]','[2,1,1,1,1,1]','[0,0,0,0,0,0]']::jsonb[] loop
    if pg_temp.err('guild_action','character_create',pg_temp.novo(jsonb_build_object('bonus',v))) is distinct from 'O bônus de raça soma até 4 pontos, ou 1 em cada atributo' then raise exception 'FAIL 1: soma %',v; end if;
  end loop;
  -- A matriz é conferida antes do bônus.
  if pg_temp.err('guild_action','character_create',pg_temp.novo('{"abilities":[17,15,13,12,10,8],"bonus":[1,1,1,1,1,1]}')) is distinct from 'Use os valores da matriz padrão 15,14,13,12,10,8' then raise exception 'FAIL 1: matriz'; end if;
  raise notice 'PASS 1: criação antiga igual; bônus e ficha juntos; formatos inválidos recusados';
end $$;

do $$
declare v jsonb; e text; antes bigint;
begin
  perform pg_temp.entrar(13);
  select count(*) into antes from public.guild_characters;
  -- As mesmas regras na criação e no salvamento da ficha.
  for v,e in select * from (values('{"x":"1"}'::jsonb,'Campo de ficha inválido'),(jsonb_build_object('skills',repeat('a',4001)),'Campo de ficha inválido'),('[]','Ficha inválida'),('"x"','Ficha inválida'),
     ((select jsonb_object_agg(k,repeat('a',4000)) from unnest(array['skills','feats','spells','features','equipment','languages','bonds','flaws','ideals']) k),'Ficha inválida')) x(a,b) loop
    if pg_temp.err('guild_action','character_create',pg_temp.novo(jsonb_build_object('details',v))) is distinct from e
       or pg_temp.err('guild_extra','sheet_save',jsonb_build_object('id',pg_temp.id(113),'details',v)) is distinct from e then raise exception 'FAIL 2: %',left(v::text,60); end if;
  end loop;
  if pg_temp.err('guild_extra','sheet_save',jsonb_build_object('id',pg_temp.id(113))) is distinct from 'Ficha inválida' then raise exception 'FAIL 2: sem details'; end if;
  if pg_temp.err('guild_extra','sheet_save',jsonb_build_object('id',pg_temp.id(113),'details',jsonb_build_object('skills',repeat('a',4000)))) is not null then raise exception 'FAIL 2: limite'; end if;
  if (select count(*) from public.guild_characters)<>antes then raise exception 'FAIL 2: criou com ficha inválida'; end if;
  raise notice 'PASS 2: ficha inválida recusada na criação e no salvamento, sem criar nada';
end $$;

do $$
declare o text;
begin
  perform pg_temp.entrar(11);
  if pg_temp.aplicar(111,'race','[2,0,1,0,0,0]') is not null or pg_temp.ficha(111) is distinct from '17,14,14,12,10,8 {"race": [2, 0, 1, 0, 0, 0]} pending -' then raise exception 'FAIL 3: raça: %',pg_temp.ficha(111); end if;
  if pg_temp.aplicar(111,'race','[1,0,0,0,0,0]') is distinct from 'O bônus de raça de P11 já foi aplicado' then raise exception 'FAIL 3: raça duas vezes'; end if;
  if pg_temp.aplicar(111,'8','[2,1,0,0,0,0]') is distinct from 'O aumento de nível soma exatamente 2 pontos' or pg_temp.aplicar(111,'8','[1,0,0,0,0,0]') is distinct from 'O aumento de nível soma exatamente 2 pontos' or pg_temp.aplicar(111,'8','[1,1,1,1,1,1]') is distinct from 'O aumento de nível soma exatamente 2 pontos' then raise exception 'FAIL 3: soma'; end if;
  -- Fora de ordem, um de cada vez; o do próprio nível vale, o seguinte não.
  if pg_temp.aplicar(111,'8','[2,0,0,0,0,0]') is not null or pg_temp.aplicar(111,'4','[1,1,0,0,0,0]') is not null then raise exception 'FAIL 3: níveis 8 e 4'; end if;
  if pg_temp.ficha(111) is distinct from '20,15,14,12,10,8 {"4": [1, 1, 0, 0, 0, 0], "8": [2, 0, 0, 0, 0, 0], "race": [2, 0, 1, 0, 0, 0]} pending -' then raise exception 'FAIL 3: %',pg_temp.ficha(111); end if;
  if pg_temp.aplicar(111,'4','[0,1,1,0,0,0]') is distinct from 'O aumento do nível 4 de P11 já foi aplicado' then raise exception 'FAIL 3: nível 4 duas vezes'; end if;
  if pg_temp.aplicar(111,'10','[0,1,1,0,0,0]') is distinct from 'P11 ainda não chegou ao nível 10' then raise exception 'FAIL 3: nível futuro'; end if;
  if pg_temp.aplicar(111,'6','[1,0,1,0,0,0]') is distinct from 'Nenhum atributo pode passar de 20' then raise exception 'FAIL 3: teto'; end if;
  if pg_temp.aplicar(111,'6','[0,0,0,0,0,2]') is not null then raise exception 'FAIL 3: recusa gastou o nível 6'; end if;
  foreach o in array array['5','7','20','0','04','4 ','raça','','Race',null] loop
    if pg_temp.aplicar(111,o,'[1,1,0,0,0,0]') is distinct from 'Origem do aumento inválida' then raise exception 'FAIL 3: origem %',o; end if;
  end loop;
  -- Só o dono, nem a administração.
  if pg_temp.aplicar(113,'race','[1,1,0,0,0,0]') is distinct from 'Personagem não encontrado' then raise exception 'FAIL 3: alheio'; end if;
  perform pg_temp.entrar(2);
  if pg_temp.aplicar(113,'race','[1,1,0,0,0,0]') is distinct from 'Personagem não encontrado' then raise exception 'FAIL 3: ADM'; end if;
  raise notice 'PASS 3: raça uma vez, nível uma vez e só até o atual, soma 2, teto 20, só o dono';
end $$;

-- Atributos de 8 a 20 na evolução, na edição, na reserva e na mesa.
reset role;
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty) values
  (pg_temp.id(201),pg_temp.id(1),'Mesa','F',now()+interval '5 days',120,6,0,1,2),
  (pg_temp.id(202),pg_temp.id(1),'Perdida','F',now()-interval '3 hours',60,6,3,1,2);
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values
  (pg_temp.id(402),pg_temp.id(202),pg_temp.id(12),pg_temp.id(112),current_date,true),
  (pg_temp.id(403),pg_temp.id(202),pg_temp.id(13),pg_temp.id(113),current_date,false),
  (pg_temp.id(404),pg_temp.id(202),pg_temp.id(14),pg_temp.id(114),current_date,true);
update public.guild_subscriptions set plan='veterano' where owner_id=pg_temp.id(12);
set local role authenticated;
do $$
declare s jsonb;
begin
  perform pg_temp.entrar(12);
  if pg_temp.aplicar(112,'race','[1,0,0,0,0,0]') is not null then raise exception 'FAIL 4: 19 para 20'; end if;
  if pg_temp.err('guild_action','level_up',jsonb_build_object('character_id',pg_temp.id(112))) is not null then raise exception 'FAIL 4: evolução'; end if;
  if pg_temp.err('guild_edit','character_edit',jsonb_build_object('id',pg_temp.id(112),'name','P12')) is not null then raise exception 'FAIL 4: edição'; end if;
  if pg_temp.err('guild_action','reserve',jsonb_build_object('mission_id',pg_temp.id(201),'character_id',pg_temp.id(112))) is not null then raise exception 'FAIL 4: reserva'; end if;
  perform pg_temp.entrar(1);
  perform public.guild_vtt('open',jsonb_build_object('mission_id',pg_temp.id(201),'mode','gm'));
  perform pg_temp.entrar(12);
  s:=public.guild_vtt('sheet',jsonb_build_object('mission_id',pg_temp.id(201),'character_id',pg_temp.id(112)))->'sheet';
  if s->'abilities' is distinct from '[20,20,20,20,20,20]' or (s->>'level')::int<>2 then raise exception 'FAIL 4: mesa: %',s; end if;
  perform public.guild_vtt('hp_adjust',jsonb_build_object('mission_id',pg_temp.id(201),'character_id',pg_temp.id(112),'delta',-1));
  perform public.guild_vtt('roll',jsonb_build_object('mission_id',pg_temp.id(201),'sides',20));
  raise notice 'PASS 4: atributos em 20 passam por evolução, edição, reserva e mesa';
end $$;

-- Comentário da revisão.
do $$
declare longo text:=repeat('ã',500);
begin
  perform pg_temp.entrar(1);
  if pg_temp.revisar(112,'{"status":"changes_requested"}') is not null or pg_temp.ficha(112) not like '% changes_requested -' or pg_temp.avisos(12,'sheet') is distinct from 'Seu mestre solicitou uma revisão da ficha.' then raise exception 'FAIL 5: chamada antiga'; end if;
  if pg_temp.revisar(112,jsonb_build_object('status','changes_requested','comment',longo||'a')) is distinct from 'O comentário da revisão vai até 500 caracteres' then raise exception 'FAIL 5: 501'; end if;
  if pg_temp.revisar(112,jsonb_build_object('status','changes_requested','comment',E'\n Falta a CA. ')) is not null or pg_temp.ficha(112) not like '% changes_requested Falta a CA.' or pg_temp.avisos(12,'sheet') not like '%|Seu mestre solicitou uma revisão da ficha. Comentário: Falta a CA.' then raise exception 'FAIL 5: comentário: % %',pg_temp.ficha(112),pg_temp.avisos(12,'sheet'); end if;
  -- O dono lê na ficha; outro jogador, não.
  perform pg_temp.entrar(12);
  if (select review_comment from public.guild_characters where id=pg_temp.id(112)) is distinct from 'Falta a CA.' then raise exception 'FAIL 5: dono não lê'; end if;
  perform pg_temp.entrar(13);
  if exists(select 1 from public.guild_characters where id=pg_temp.id(112)) then raise exception 'FAIL 5: outro jogador lê'; end if;
  -- Mudar os PV na mesa não apaga; reenviar apaga.
  perform pg_temp.entrar(12);
  perform public.guild_vtt('hp_adjust',jsonb_build_object('mission_id',pg_temp.id(201),'character_id',pg_temp.id(112),'delta',-1));
  if pg_temp.ficha(112) not like '%Falta a CA.' then raise exception 'FAIL 5: PV apagou'; end if;
  if pg_temp.err('guild_extra','sheet_save',jsonb_build_object('id',pg_temp.id(112),'details','{"hp_max":"9","hp_current":"9"}'::jsonb)) is not null or pg_temp.ficha(112) not like '% pending -' then raise exception 'FAIL 5: reenvio'; end if;
  -- 500 caracteres cabem na ficha; a mensagem é cortada em 300. Revisão sem comentário limpa o anterior.
  perform pg_temp.entrar(2);
  if pg_temp.revisar(112,jsonb_build_object('status','changes_requested','comment',longo)) is not null or right(pg_temp.ficha(112),500)<>longo then raise exception 'FAIL 5: 500'; end if;
  if not exists(select 1 from unnest(string_to_array(pg_temp.avisos(12,'sheet'),'|')) x where length(x)=300 and x like '%ã…') then raise exception 'FAIL 5: corte'; end if;
  if pg_temp.revisar(112,'{"status":"changes_requested","comment":"  "}') is not null or pg_temp.ficha(112) not like '% changes_requested -' then raise exception 'FAIL 5: vazio'; end if;
  perform pg_temp.revisar(112,'{"status":"changes_requested","comment":"x"}');
  if pg_temp.revisar(112,'{"status":"approved","comment":"Boa ficha"}') is not null or pg_temp.ficha(112) not like '% approved -' or pg_temp.avisos(12,'sheet') not like '%Seu registro de ficha foi aprovado. Comentário: Boa ficha%' then raise exception 'FAIL 5: aprovação'; end if;
  raise notice 'PASS 5: comentário opcional, até 500, para o dono; limpo ao reenviar ou aprovar';
end $$;
reset role;
-- Evoluir e aumentar atributo também mandam a ficha de volta: o comentário antigo sai.
do $$
begin
  update public.guild_characters set peg=14,sheet_review='changes_requested',review_comment='x' where id=pg_temp.id(112);
  if pg_temp.ficha(112) not like '% x' then raise exception 'FAIL 6: preparo'; end if;
  perform pg_temp.entrar(12); set local role authenticated;
  if pg_temp.err('guild_action','level_up',jsonb_build_object('character_id',pg_temp.id(112))) is not null or pg_temp.ficha(112) not like '% pending -' then raise exception 'FAIL 6: evolução: %',pg_temp.ficha(112); end if;
  reset role;
  update public.guild_characters set level=4,sheet_review='changes_requested',review_comment='x',abilities='{10,10,10,10,10,10}' where id=pg_temp.id(112);
  update public.guild_characters set sheet_review='changes_requested',review_comment='x' where id=pg_temp.id(112);
  set local role authenticated;
  if pg_temp.aplicar(112,'4','[1,1,0,0,0,0]') is not null or pg_temp.ficha(112) not like '11,11,% pending -' then raise exception 'FAIL 6: atributo: %',pg_temp.ficha(112); end if;
  reset role;
  raise notice 'PASS 6: evolução e aumento limpam o comentário';
end $$;

-- Falta: com crédito, sem crédito e, com o interruptor ligado, um aviso só.
do $$
declare corpo jsonb;
begin
  corpo:=jsonb_build_object('mission_id',pg_temp.id(202),'result','Sucesso','narrative','N','rewards',(select jsonb_object_agg(pg_temp.id(n)::text,'{"present":false,"peg":0,"gold_cp":0}'::jsonb) from unnest(array[402,403,404]) n));
  begin
    perform pg_temp.entrar(1); set local role authenticated;
    if pg_temp.err('guild_action','mission_close',corpo) is not null then raise exception 'FAIL 7: encerramento'; end if;
    reset role;
    if pg_temp.avisos(12,'notice') is distinct from 'Falta registrada em Perdida. O crédito desta reserva não volta. Se foi engano, fale com a administração da Guilda.' then raise exception 'FAIL 7: %',pg_temp.avisos(12,'notice'); end if;
    if pg_temp.avisos(13,'notice') is distinct from 'Falta registrada em Perdida. Se foi engano, fale com a administração da Guilda.' then raise exception 'FAIL 7: sem crédito: %',pg_temp.avisos(13,'notice'); end if;
    if (select target_id from public.guild_notifications where owner_id=pg_temp.id(12) and kind='notice') is distinct from pg_temp.id(202) then raise exception 'FAIL 7: destino'; end if;
    raise exception using errcode='P0099';
  exception when sqlstate 'P0099' then null; end;
  reset role;
  -- Limite 2: a 1ª falta já cai no aviso antigo, sozinho.
  create or replace function private.guild_absence_limit() returns int language sql stable security definer set search_path='' as 'select 2';
  update public.guild_missions set starts_at=greatest(date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo',now()-interval '3 hours') where id=pg_temp.id(202);
  perform pg_temp.entrar(1); set local role authenticated;
  if pg_temp.err('guild_action','mission_close',corpo) is not null then raise exception 'FAIL 7: encerramento ligado'; end if;
  reset role;
  if (select count(*) from public.guild_notifications where owner_id=pg_temp.id(12) and kind='notice')<>1 or pg_temp.avisos(12,'notice') not like 'Falta registrada em Perdida. É a 1ª neste mês:%' then raise exception 'FAIL 7: duplicado: %',pg_temp.avisos(12,'notice'); end if;
  raise notice 'PASS 7: toda falta avisa uma vez, com o contrato';
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='private'::regnamespace and p.proname in ('guild_ability_bonus','guild_ability_sum','guild_sheet_check','guild_sheet_comment','guild_clip','guild_action','guild_extra','guild_reservation_notice') loop
    if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef and p.proconfig=array['search_path=""'])
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0)
       or has_function_privilege('anon',f,'EXECUTE')
       or has_function_privilege('authenticated',f,'EXECUTE')<>(f::text ~ 'guild_(action|extra)\(') then raise exception 'FAIL 8: % com search_path ou permissão errada',f; end if;
  end loop;
  perform pg_temp.entrar(13); set local role authenticated;
  begin
    update public.guild_characters set ability_increases='{}';
    raise exception 'FAIL 8: gravou direto';
  exception when insufficient_privilege then null; end;
  reset role;
  raise notice 'PASS 8: search_path vazio, permissões e nenhuma gravação direta';
end $$;

rollback;
