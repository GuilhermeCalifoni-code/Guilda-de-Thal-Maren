-- Ciclo 5, mural: executar em banco local/de teste com a migração 20261225002948 aplicada
-- (psql -v ON_ERROR_STOP=1 -f ...), com ou sem a do MFA. Não executar em produção.
-- Contas fictícias; tudo é revertido no fim. As corridas entre duas sessões não cabem
-- numa transação só: aqui se testa a regra.
begin;
set constraints all immediate;
-- Ponto de partida da entrega, mesmo num banco com funções já ligadas. Desfeito no fim.
do $$ begin if to_regclass('private.guild_features') is not null then update private.guild_features set enabled=false; end if; end $$;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c5000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal1')::text,true) $$;
-- Devolve o texto do erro, ou null se a chamada foi aceita.
create function pg_temp.err(f text,a text,b jsonb) returns text language plpgsql as $$
begin
  execute format('select public.%I($1,$2)',f) using a,b;
  return null;
exception when others then return sqlerrm;
end $$;
create function pg_temp.reservar(contrato int,personagem int) returns text language sql as
$$ select pg_temp.err('guild_action','reserve',jsonb_build_object('mission_id',pg_temp.id(contrato),'character_id',pg_temp.id(personagem))) $$;
create function pg_temp.esperar(contrato int,personagem int) returns text language sql as
$$ select pg_temp.err('guild_extra','wait_join',jsonb_build_object('mission_id',pg_temp.id(contrato),'character_id',pg_temp.id(personagem))) $$;
-- O corpo que o front em produção envia, mais o que o caso acrescentar.
create function pg_temp.corpo(extra jsonb) returns jsonb language sql as
$$ select jsonb_build_object('title','Editado','description','D','starts_at',now()+interval '5 days','duration_minutes',120,'capacity',1,'band',1,'difficulty',2,'theme','T','hotmart_url','','art',1)||extra $$;
create function pg_temp.editar(contrato int,extra jsonb) returns text language sql as
$$ select pg_temp.err('guild_edit','mission_edit',pg_temp.corpo(jsonb_build_object('id',pg_temp.id(contrato))||extra)) $$;
create function pg_temp.faltar(contrato int,reserva int) returns text language sql as
$$ select pg_temp.err('guild_action','mission_close',jsonb_build_object('mission_id',pg_temp.id(contrato),'result','Sucesso','narrative','N','rewards',jsonb_build_object(pg_temp.id(reserva)::text,jsonb_build_object('present',false,'peg',0,'gold_cp',0)))) $$;
-- Leituras sem a segurança por linha, para conferir o resultado.
create function pg_temp.regra(n int) returns text language sql security definer as
$$ select coalesce(session_level::text,'-')||'/'||band from public.guild_missions where id=('c5000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.fila(contrato int) returns text language sql security definer as
$$ select string_agg(right(owner_id::text,2)||':'||status,',' order by owner_id) from public.guild_waitlist where mission_id=('c5000000-0000-4000-8000-'||lpad(contrato::text,12,'0'))::uuid $$;
create function pg_temp.avisos(n int,tipo text) returns text language sql security definer as
$$ select string_agg(message,'|' order by message) from public.guild_notifications where owner_id=('c5000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid and kind=tipo
   -- Aviso simples de falta, que existe a partir do ciclo 7 e não faz parte destas regras.
   and message not like '%fale com a administração da Guilda.' $$;
create function pg_temp.saldo(n int) returns int language sql security definer as
$$ select balance from public.guild_credits where owner_id=('c5000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.corrigir(reserva int,motivo text) returns text language sql as
$$ select pg_temp.err('guild_action','absence_fix',jsonb_build_object('reservation_id',pg_temp.id(reserva),'reason',motivo)) $$;
create function pg_temp.reserva(n int) returns text language sql security definer as
$$ select status||'/'||peg_awarded||'/'||gold_awarded_cp||'/'||(absent_at is null) from public.guild_reservations where id=('c5000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.volta() returns text language sql as
$$ select to_char(date_trunc('month',now() at time zone 'America/Sao_Paulo')+interval '1 month','DD/MM/YYYY') $$;

-- 1 mestre, 2 ADM, 11 a 24 jogadores. Personagem = jogador + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c5-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case n when 1 then 'gm' when 2 then 'admin' else 'player' end),
  jsonb_build_object('display_name','C5 '||n)
from unnest(array[1,2]||array(select generate_series(11,24))) n;
update public.guild_subscriptions set plan='veterano' where owner_id in (select pg_temp.id(n) from generate_series(11,24) n);
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,level,sheet_details,sheet_review)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro',nivel,'{"hp_max":"10","hp_current":"0"}','changes_requested'
from (values(1,5),(2,5),(11,3),(12,4),(13,5),(14,6),(15,7),(16,1),(17,20),(18,5),(19,1),(20,1),(21,1),(22,1),(23,1),(24,1)) v(n,nivel);
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,session_level,difficulty) values
  (pg_temp.id(201),pg_temp.id(1),'Nível 5','F',now()+interval '5 days',120,6,0,5,5,2),
  (pg_temp.id(202),pg_temp.id(1),'Faixa 5','F',now()+interval '5 days',120,6,0,5,null,2),
  (pg_temp.id(203),pg_temp.id(1),'Nível 1','F',now()+interval '5 days',120,6,0,1,1,2),
  (pg_temp.id(204),pg_temp.id(1),'Nível 20','F',now()+interval '5 days',120,6,0,17,20,2),
  (pg_temp.id(205),pg_temp.id(1),'Lotado 5','F',now()+interval '5 days',120,1,0,5,5,2),
  (pg_temp.id(206),pg_temp.id(1),'Faixa cheia','F',now()+interval '5 days',120,1,0,1,null,2);

set local role authenticated;
do $$
declare v jsonb; ruim text:='O nível da sessão vai de 1 a 20'; novo uuid;
begin
  perform pg_temp.entrar(1);
  -- Front em produção: sem o campo, o contrato continua sendo de faixa.
  novo:=(public.guild_action('mission_create',pg_temp.corpo('{"band":9}'))->>'id')::uuid;
  if (select session_level is null and band=9 from public.guild_missions where id=novo) is not true then raise exception 'FAIL 1: criação sem nível'; end if;
  novo:=(public.guild_action('mission_create',pg_temp.corpo('{"session_level":6}')-'band')->>'id')::uuid;
  if (select session_level=6 and band=5 from public.guild_missions where id=novo) is not true then raise exception 'FAIL 1: criação com nível'; end if;
  foreach v in array array['0','21','5.5','"5"','""','true','[]']::jsonb[] loop
    if pg_temp.err('guild_action','mission_create',pg_temp.corpo(jsonb_build_object('session_level',v))) is distinct from ruim
       or pg_temp.editar(201,jsonb_build_object('session_level',v)) is distinct from ruim then raise exception 'FAIL 1: aceitou nível %',v; end if;
  end loop;
  raise notice 'PASS 1: criação com e sem nível; valores inválidos recusados';
end $$;

do $$
declare n int;
begin
  -- 1 abaixo a 1 acima.
  foreach n in array array[11,15] loop
    perform pg_temp.entrar(n);
    if pg_temp.reservar(201,n+100) is distinct from 'Este contrato aceita personagens de nível 4 a 6' then raise exception 'FAIL 2: jogador % no nível 5',n; end if;
  end loop;
  foreach n in array array[12,13,14] loop
    perform pg_temp.entrar(n);
    if pg_temp.reservar(201,n+100) is not null then raise exception 'FAIL 2: jogador % recusado',n; end if;
  end loop;
  perform pg_temp.entrar(13);
  if pg_temp.reservar(203,113) is distinct from 'Este contrato aceita personagens de nível 1 a 2'
     or pg_temp.reservar(204,113) is distinct from 'Este contrato aceita personagens de nível 19 a 20' then raise exception 'FAIL 2: pontas'; end if;
  perform pg_temp.entrar(16);
  if pg_temp.reservar(203,116) is not null then raise exception 'FAIL 2: nível 1'; end if;
  perform pg_temp.entrar(17);
  if pg_temp.reservar(204,117) is not null then raise exception 'FAIL 2: nível 20'; end if;
  -- Sem nível: faixa e mensagem de sempre.
  perform pg_temp.entrar(12);
  if pg_temp.reservar(202,112) is distinct from 'Personagem incompatível com a faixa de nível' then raise exception 'FAIL 2: faixa'; end if;
  perform pg_temp.entrar(15);
  if pg_temp.reservar(202,115) is not null then raise exception 'FAIL 2: faixa aceita 5 a 8'; end if;
  -- Personagem de outra pessoa continua recusado.
  perform pg_temp.entrar(18);
  if pg_temp.reservar(201,113) is null then raise exception 'FAIL 2: personagem alheio'; end if;
  raise notice 'PASS 2: nível 1 abaixo a 1 acima; contrato sem nível segue a faixa';
end $$;
reset role;

-- Ficha pronta: só os PV, e a revisão pedida acima não impede.
do $$
declare d jsonb; esperado text;
begin
  for d,esperado in values ('{}'::jsonb,'PV máximos e PV atuais'),('{"hp_max":"10"}','PV atuais'),('{"hp_current":"5"}','PV máximos'),
      ('{"hp_max":"0","hp_current":"0"}','PV máximos'),('{"hp_max":"10","hp_current":"11"}','PV atuais (no máximo 10)'),
      ('{"hp_max":"dez","hp_current":"-1"}','PV máximos e PV atuais'),('{"hp_max":" 10","hp_current":"99999"}','PV máximos e PV atuais'),
      ('{"hp_max":"9999","hp_current":"0"}',null),('{"hp_max":10,"hp_current":10}',null) loop
    if private.guild_sheet_missing(d) is distinct from esperado then raise exception 'FAIL 3: % deu %',d,private.guild_sheet_missing(d); end if;
  end loop;
end $$;
update public.guild_characters set sheet_details='{"hp_max":"10"}' where id in (pg_temp.id(118),pg_temp.id(119));
set local role authenticated;
do $$
declare falta text:='A ficha de P18 ainda não está pronta para jogar. Falta preencher: PV atuais.';
begin
  perform pg_temp.entrar(18);
  if pg_temp.reservar(201,118) is distinct from falta or pg_temp.reservar(202,118) is distinct from falta or pg_temp.saldo(18) is not null then raise exception 'FAIL 3: reserva com ficha incompleta: %',pg_temp.reservar(201,118); end if;
  if pg_temp.reservar(203,118) is distinct from 'Este contrato aceita personagens de nível 1 a 2' then raise exception 'FAIL 3: ordem'; end if;
  perform public.guild_extra('sheet_save',jsonb_build_object('id',pg_temp.id(118),'details','{"hp_max":"10","hp_current":"10"}'::jsonb));
  if pg_temp.reservar(201,118) is not null then raise exception 'FAIL 3: ficha pronta e pendente foi recusada'; end if;
  raise notice 'PASS 3: ficha pronta exige PV, não exige aprovação e não gasta crédito ao recusar';
end $$;

-- Fila: mesma regra, e a promoção (reserva quando abre vaga) também.
do $$
begin
  perform pg_temp.entrar(13);
  if pg_temp.reservar(205,113) is not null then raise exception 'FAIL 4: lotar'; end if;
  perform pg_temp.entrar(15);
  if pg_temp.esperar(205,115) is distinct from 'Este contrato aceita personagens de nível 4 a 6' then raise exception 'FAIL 4: nível na fila'; end if;
  perform pg_temp.entrar(16);
  if pg_temp.reservar(206,116) is not null then raise exception 'FAIL 4: lotar faixa'; end if;
  perform pg_temp.entrar(13);
  if pg_temp.esperar(206,113) is distinct from 'Personagem incompatível' then raise exception 'FAIL 4: faixa na fila'; end if;
  perform pg_temp.entrar(19);
  if pg_temp.esperar(206,119) is distinct from 'A ficha de P19 ainda não está pronta para jogar. Falta preencher: PV atuais.' then raise exception 'FAIL 4: ficha na fila'; end if;
  perform pg_temp.entrar(12); if pg_temp.esperar(205,112) is not null then raise exception 'FAIL 4: 12'; end if;
  perform pg_temp.entrar(14); if pg_temp.esperar(205,114) is not null then raise exception 'FAIL 4: 14'; end if;
  perform pg_temp.entrar(18); if pg_temp.esperar(205,118) is not null then raise exception 'FAIL 4: 18'; end if;
end $$;
reset role;
-- Enquanto esperam: 14 evolui para fora, 18 apaga os PV. 13, que já reservou, também evolui.
update public.guild_characters set peg=66,level=7 where id in (pg_temp.id(114),pg_temp.id(113));
update public.guild_characters set sheet_details='{}' where id=pg_temp.id(118);
set local role authenticated;
do $$
begin
  perform pg_temp.entrar(13);
  if not exists(select 1 from public.guild_reservations where mission_id=pg_temp.id(201) and status='reserved') then raise exception 'FAIL 4: evoluir tirou a reserva'; end if;
  perform public.guild_action('cancel',(select jsonb_build_object('reservation_id',id) from public.guild_reservations where mission_id=pg_temp.id(205)));
  if pg_temp.avisos(12,'vacancy') is distinct from 'Uma vaga abriu em Lotado 5. Consulte o mural para reservar.'
     or pg_temp.avisos(14,'vacancy') is distinct from 'Uma vaga abriu em Lotado 5. P14 já não se encaixa nos níveis 4 a 6; reserve com outro personagem.'
     or pg_temp.avisos(18,'vacancy') is distinct from 'Uma vaga abriu em Lotado 5. Antes de reservar, preencha na ficha de P18: PV máximos e PV atuais.' then raise exception 'FAIL 4: avisos de vaga'; end if;
  perform pg_temp.entrar(14);
  if pg_temp.reservar(205,114) is distinct from 'Este contrato aceita personagens de nível 4 a 6' then raise exception 'FAIL 4: promoção fora do nível'; end if;
  perform pg_temp.entrar(18);
  if pg_temp.reservar(205,118) is null then raise exception 'FAIL 4: promoção sem ficha'; end if;
  raise notice 'PASS 4: fila e promoção com a mesma regra; quem evoluiu mantém a reserva';
end $$;

-- Mudança de nível com gente na fila.
do $$
begin
  perform pg_temp.entrar(1);
  -- Front em produção, só o título: o nível fica e ninguém sai, nem quem evoluiu.
  if pg_temp.editar(205,'{"band":5}') is not null or pg_temp.regra(205)<>'5/5' or pg_temp.fila(205)<>'12:waiting,14:waiting,18:waiting' then raise exception 'FAIL 5: edição sem o campo: % %',pg_temp.regra(205),pg_temp.fila(205); end if;
  -- Nível 6 aceita 5 a 7: sai o 12 (nível 4), ficam 14 (7) e 18 (5, sem ficha).
  if pg_temp.editar(205,'{"session_level":6}') is not null or pg_temp.regra(205)<>'6/5' or pg_temp.fila(205)<>'12:left,14:waiting,18:waiting' then raise exception 'FAIL 5: nível 6: % %',pg_temp.regra(205),pg_temp.fila(205); end if;
  if pg_temp.avisos(12,'notice') is distinct from 'Você saiu da lista de espera de Editado: o contrato agora aceita níveis 5 a 7, e P12 não se encaixa.' or pg_temp.avisos(14,'notice') is not null then raise exception 'FAIL 5: aviso %',pg_temp.avisos(12,'notice'); end if;
  -- Front em produção trocando a faixa: volta à regra de faixa, com o mesmo cuidado.
  if pg_temp.editar(205,'{"band":1}') is not null or pg_temp.regra(205)<>'-/1' or pg_temp.fila(205)<>'12:left,14:left,18:left' then raise exception 'FAIL 5: faixa'; end if;
  -- Nulo explícito tira o nível.
  if pg_temp.editar(205,'{"session_level":2}') is not null or pg_temp.regra(205)<>'2/1'
     or pg_temp.editar(205,'{"session_level":null}') is not null or pg_temp.regra(205)<>'-/1' then raise exception 'FAIL 5: nulo'; end if;
  if pg_temp.editar(201,'{"session_level":9}') is distinct from 'Não é possível editar um contrato com reservas ativas' then raise exception 'FAIL 5: com reservas'; end if;
  raise notice 'PASS 5: mudar o nível tira da fila só quem não cabe, com aviso';
end $$;
reset role;

-- Faltas. 20 falta três vezes; 21 tem falta do mês passado e três anteriores à migração;
-- 23 falta três vezes com o bloqueio desligado; 2 é staff. Sessões "deste mês" começam no máximo agora e nunca antes da virada.
do $$
declare mes timestamptz:=date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'; k int;
begin
  for k in 1..5 loop
    insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty)
    values(pg_temp.id(300+k),pg_temp.id(1),'S'||k,'F',case when k=5 then mes-interval '1 minute' else greatest(mes,now()-interval '3 hours') end,120,6,1,1,2);
    insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent)
    values(pg_temp.id(400+k),pg_temp.id(300+k),pg_temp.id(20),pg_temp.id(120),mes::date,false);
  end loop;
  for k in 21..23 loop
    insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty)
    values(pg_temp.id(300+k),pg_temp.id(1),'S'||k,'F',greatest(mes,now()-interval '3 hours'),120,6,1,1,2);
    insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent)
    values(pg_temp.id(400+k),pg_temp.id(300+k),pg_temp.id(23),pg_temp.id(123),mes::date,false);
  end loop;
  insert into public.guild_reservations(mission_id,owner_id,character_id,cycle,spent,status)
  select pg_temp.id(300+n),pg_temp.id(21),pg_temp.id(121),mes::date,false,'absent' from generate_series(1,3) n;
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent,status,absent_at)
  select pg_temp.id(430+n),pg_temp.id(300+n),pg_temp.id(2),pg_temp.id(102),mes::date,false,'absent',now() from generate_series(1,3) n;
  insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty) values
    (pg_temp.id(311),pg_temp.id(1),'Futuro','F',now()+interval '5 days',120,6,0,1,2),
    (pg_temp.id(312),pg_temp.id(1),'Futuro B','F',now()+interval '6 days',120,6,0,1,2),
    (pg_temp.id(313),pg_temp.id(1),'Futuro cheio','F',now()+interval '6 days',120,1,0,1,2);
end $$;
set local role authenticated;
-- Como a migração entrega: bloqueio desligado.
do $$
declare n int;
begin
  perform pg_temp.entrar(1);
  for n in 321..323 loop if pg_temp.faltar(n,n+100) is not null then raise exception 'FAIL 6: encerrar'; end if; end loop;
  if pg_temp.avisos(23,'notice') is not null or pg_temp.reserva(423)<>'absent/0/0/false' then raise exception 'FAIL 6: avisou ou não registrou a hora'; end if;
  perform pg_temp.entrar(22); perform pg_temp.reservar(313,122);
  perform pg_temp.entrar(23);
  if public.guild_absences() is distinct from '{"count":3,"limit":null,"blocked_until":null}' then raise exception 'FAIL 6: %',public.guild_absences(); end if;
  if pg_temp.esperar(313,123) is not null then raise exception 'FAIL 6: fila'; end if;
  perform pg_temp.entrar(22);
  perform public.guild_action('cancel',(select jsonb_build_object('reservation_id',id) from public.guild_reservations where mission_id=pg_temp.id(313) and status='reserved'));
  if pg_temp.avisos(23,'vacancy') is distinct from 'Uma vaga abriu em Futuro cheio. Consulte o mural para reservar.' then raise exception 'FAIL 6: aviso de vaga'; end if;
  perform pg_temp.entrar(23);
  if pg_temp.reservar(313,123) is not null then raise exception 'FAIL 6: promoção'; end if;
  perform public.guild_action('cancel',(select jsonb_build_object('reservation_id',id) from public.guild_reservations where mission_id=pg_temp.id(313) and status='reserved'));
  raise notice 'PASS 6: desligado, 3 faltas não recusam nem avisam, mas são contadas';
end $$;
reset role;
-- Forma recomendada para religar: antes da data marcada, continua desligado.
create or replace function private.guild_absence_limit() returns int language sql stable security definer set search_path='' as
$$select case when now()>=((date_trunc('month',now() at time zone 'America/Sao_Paulo')+interval '1 month') at time zone 'America/Sao_Paulo') then 3 end$$;
do $$ begin if private.guild_absence_limit() is not null then raise exception 'FAIL 6: religou antes da data'; end if; end $$;
create or replace function private.guild_absence_limit() returns int language sql stable security definer set search_path='' as
$$select case when now()>=(date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') then 3 end$$;
set local role authenticated;
do $$
declare bloqueio text:='Você teve 3 ou mais faltas neste mês. Novas reservas voltam a partir de '||pg_temp.volta()||'.';
begin
  perform pg_temp.entrar(1);
  -- Sessão do mês passado, encerrada agora: não conta nem avisa.
  if pg_temp.faltar(305,405) is not null or pg_temp.faltar(301,401) is not null then raise exception 'FAIL 7: encerrar'; end if;
  if pg_temp.avisos(20,'notice') is not null then raise exception 'FAIL 7: avisou cedo'; end if;
  if pg_temp.faltar(302,402) is not null or pg_temp.avisos(20,'notice') is distinct from 'Falta registrada em S2. É a 2ª neste mês: com mais uma, novas reservas ficam bloqueadas até '||pg_temp.volta()||'.' then raise exception 'FAIL 7: 2ª falta: %',pg_temp.avisos(20,'notice'); end if;
  perform pg_temp.entrar(20);
  if public.guild_absences() is distinct from '{"count":2,"limit":3,"blocked_until":null}' then raise exception 'FAIL 7: contagem 2'; end if;
  if pg_temp.reservar(311,120) is not null then raise exception 'FAIL 7: bloqueou com 2'; end if;
  perform pg_temp.entrar(22); perform pg_temp.reservar(313,122);
  perform pg_temp.entrar(20); if pg_temp.esperar(313,120) is not null then raise exception 'FAIL 7: fila com 2'; end if;

  perform pg_temp.entrar(1);
  if pg_temp.faltar(303,403) is not null or pg_temp.avisos(20,'notice') not like '%|Falta registrada em S3. É a 3ª neste mês: novas reservas voltam a partir de '||pg_temp.volta()||'. As que você já tem continuam valendo.' then raise exception 'FAIL 7: 3ª falta'; end if;
  perform pg_temp.entrar(20);
  if public.guild_absences() is distinct from jsonb_build_object('count',3,'limit',3,'blocked_until',to_date(pg_temp.volta(),'DD/MM/YYYY')) then raise exception 'FAIL 7: contagem 3: %',public.guild_absences(); end if;
  if pg_temp.reservar(312,120) is distinct from bloqueio then raise exception 'FAIL 7: reservou bloqueado: %',pg_temp.reservar(312,120); end if;
  -- Promoção da fila.
  perform pg_temp.entrar(22);
  perform public.guild_action('cancel',(select jsonb_build_object('reservation_id',id) from public.guild_reservations where mission_id=pg_temp.id(313) and status='reserved'));
  if pg_temp.avisos(20,'vacancy') is distinct from 'Uma vaga abriu em Futuro cheio. Pelas faltas deste mês, você só volta a reservar a partir de '||pg_temp.volta()||'.' then raise exception 'FAIL 7: aviso de vaga'; end if;
  perform pg_temp.entrar(20);
  if pg_temp.reservar(313,120) is distinct from bloqueio then raise exception 'FAIL 7: promoção bloqueada'; end if;
  perform public.guild_extra('wait_leave',(select jsonb_build_object('id',id) from public.guild_waitlist where status='waiting'));
  perform pg_temp.entrar(22); perform pg_temp.reservar(313,122);
  perform pg_temp.entrar(20);
  if pg_temp.esperar(313,120) is distinct from bloqueio then raise exception 'FAIL 7: fila bloqueada'; end if;
  -- A reserva que já existia pode ser cancelada, e o crédito volta (sem uso no mês).
  if pg_temp.saldo(20)<>5 then raise exception 'FAIL 7: o bloqueio mexeu no crédito'; end if;
  perform public.guild_action('cancel',(select jsonb_build_object('reservation_id',id) from public.guild_reservations where mission_id=pg_temp.id(311)));
  if pg_temp.avisos(20,'cancellation') is distinct from 'Sua reserva em Futuro foi cancelada.' or pg_temp.avisos(12,'cancellation') is not null then raise exception 'FAIL 7: falta ou fila como reserva cancelada'; end if;
  if pg_temp.saldo(20)<>6 or pg_temp.reservar(311,120) is distinct from bloqueio then raise exception 'FAIL 7: cancelar bloqueado'; end if;
  -- 4ª falta não repete o aviso.
  perform pg_temp.entrar(1);
  if pg_temp.faltar(304,404) is not null or (select count(*) from unnest(string_to_array(pg_temp.avisos(20,'notice'),'|')) x where x like 'Falta registrada%')<>2 then raise exception 'FAIL 7: 4ª falta'; end if;
  raise notice 'PASS 7: 2ª e 3ª falta avisam; com 3 não reserva, não entra na fila nem é promovido, mas cancela';

  perform pg_temp.entrar(21);
  if public.guild_absences()->>'count'<>'0' or pg_temp.reservar(311,121) is not null then raise exception 'FAIL 8: falta anterior à migração contou'; end if;
  perform pg_temp.entrar(2);
  if public.guild_absences()->>'count'<>'0' or pg_temp.reservar(201,102) is not null then raise exception 'FAIL 8: staff bloqueada'; end if;
  raise notice 'PASS 8: faltas anteriores à migração e staff não bloqueiam';
end $$;

-- Correção de falta lançada por engano. 23 tem 3 faltas; 431 é falta do próprio ADM.
do $$
begin
  perform pg_temp.entrar(1);
  if pg_temp.corrigir(421,'x') is distinct from 'Acesso administrativo necessário' then raise exception 'FAIL 9: mestre corrigiu'; end if;
  perform pg_temp.entrar(23);
  if pg_temp.corrigir(421,'x') is distinct from 'Acesso administrativo necessário' or pg_temp.reservar(312,123) is null then raise exception 'FAIL 9: jogador corrigiu ou não estava bloqueado'; end if;
  perform pg_temp.entrar(2);
  if pg_temp.corrigir(421,'  ') is distinct from 'Informe o motivo da correção, com até 500 caracteres'
     or pg_temp.corrigir(421,null) is distinct from 'Informe o motivo da correção, com até 500 caracteres'
     or pg_temp.corrigir(421,repeat('a',501)) is distinct from 'Informe o motivo da correção, com até 500 caracteres'
     or pg_temp.corrigir(999,'x') is distinct from 'Reserva não encontrada'
     or pg_temp.corrigir(431,'x') is distinct from 'Você não pode corrigir a própria falta' then raise exception 'FAIL 9: recusas'; end if;
  if pg_temp.reserva(421)<>'absent/0/0/false' then raise exception 'FAIL 9: recusa alterou'; end if;
  if pg_temp.corrigir(421,' Mestre confundiu os nomes ') is not null or pg_temp.reserva(421)<>'attended/0/0/true' then raise exception 'FAIL 9: correção: %',pg_temp.reserva(421); end if;
  if pg_temp.corrigir(421,'de novo') is distinct from 'Esta reserva não tem falta para corrigir' then raise exception 'FAIL 9: repetiu'; end if;
  if (select count(*) from public.guild_events where action='absence_fix')<>1
     or not exists(select 1 from public.guild_events where action='absence_fix' and actor_id=pg_temp.id(2) and target_id=pg_temp.id(421) and detail='Mestre confundiu os nomes') then raise exception 'FAIL 9: evento'; end if;
  if pg_temp.avisos(23,'notice') is distinct from 'Sua falta em S21 foi corrigida: a presença está registrada.' or pg_temp.avisos(23,'reward') is not null then raise exception 'FAIL 9: mensagens'; end if;
  perform pg_temp.entrar(23);
  if public.guild_absences()->>'count'<>'2' or pg_temp.reservar(312,123) is not null then raise exception 'FAIL 9: bloqueio não caiu'; end if;
  raise notice 'PASS 9: só a administração corrige, uma vez, com motivo; o bloqueio cai na hora';
end $$;
reset role;
-- Virada do mês: as mesmas faltas passam a ser do mês anterior.
update public.guild_missions set starts_at=starts_at-interval '1 month' where id in (select pg_temp.id(n) from generate_series(301,304) n);
set local role authenticated;
do $$
begin
  perform pg_temp.entrar(20);
  if public.guild_absences() is distinct from '{"count":0,"limit":3,"blocked_until":null}' or pg_temp.reservar(311,120) is not null then raise exception 'FAIL 10: bloqueio não acabou'; end if;
  raise notice 'PASS 10: no mês seguinte o bloqueio acaba sozinho';
end $$;
reset role;

do $$
declare k text;
begin
  foreach k in array array['reservation','cancellation','vacancy','reward','level','purchase','sheet','notice'] loop
    insert into public.guild_notifications(owner_id,kind,message) values(pg_temp.id(24),k,'x');
  end loop;
  begin
    insert into public.guild_notifications(owner_id,kind,message) values(pg_temp.id(24),'outro','x');
    raise exception 'FAIL 11: aceitou tipo desconhecido';
  exception when check_violation then null; end;
  raise notice 'PASS 11: os sete tipos continuam, mais "notice", e nenhum outro';
end $$;

do $$
declare f regprocedure; interna boolean;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in ('private'::regnamespace,'public'::regnamespace)
      and p.proname in ('guild_session_level','guild_level_fits','guild_level_range','guild_level_band','guild_sheet_missing','guild_month','guild_absence_count','guild_absence_release','guild_absence_limit','guild_absences','guild_action','guild_edit','guild_extra','guild_mission_notice','guild_reservation_notice') loop
    interna:=f::text !~ '(guild_absences|guild_action|guild_edit|guild_extra)\(';
    if not exists(select 1 from pg_proc p where p.oid=f and p.proconfig=array['search_path=""'] and p.prosecdef=(p.pronamespace='private'::regnamespace))
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0)
       or has_function_privilege('anon',f,'EXECUTE')
       or has_function_privilege('authenticated',f,'EXECUTE')=interna then raise exception 'FAIL 12: % com search_path ou permissão errada',f; end if;
  end loop;
  raise notice 'PASS 12: search_path vazio e permissões';
end $$;

rollback;
