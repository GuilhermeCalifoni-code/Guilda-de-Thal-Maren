-- Ciclo 8, jogador: executar em banco local/de teste com a migração 20261225134935 aplicada
-- (psql -v ON_ERROR_STOP=1 -f ...), com ou sem a do MFA. Não executar em produção.
-- Contas e textos fictícios; tudo é revertido no fim. As corridas entre duas sessões não
-- cabem numa transação só: aqui se testa a regra.
begin;
set constraints all immediate;
-- Ponto de partida da entrega, mesmo num banco com funções já ligadas. Desfeito no fim.
update private.guild_features set enabled=false;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c8000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
-- aal2 para valer também com a migração do MFA; o Super ADM tem o autenticador.
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
-- Devolve o texto do erro, ou null se a chamada foi aceita.
create function pg_temp.err(f text,a text,b jsonb) returns text language plpgsql as $$
begin
  execute format('select public.%I($1,$2)',f) using a,b;
  return null;
exception when others then return sqlerrm;
end $$;
create function pg_temp.reservar(contrato int,personagem int) returns text language sql as
$$ select pg_temp.err('guild_action','reserve',jsonb_build_object('mission_id',pg_temp.id(contrato),'character_id',pg_temp.id(personagem))) $$;
create function pg_temp.cancelar(reserva int) returns text language sql as
$$ select pg_temp.err('guild_action','cancel',jsonb_build_object('reservation_id',pg_temp.id(reserva))) $$;
create function pg_temp.desistir(reserva int) returns text language sql as
$$ select pg_temp.err('guild_player','withdraw',jsonb_build_object('reservation_id',pg_temp.id(reserva))) $$;
create function pg_temp.info(contrato int,link text,texto text) returns text language sql as
$$ select pg_temp.err('guild_player','session_info_set',jsonb_build_object('mission_id',pg_temp.id(contrato),'call_url',link,'instructions',texto)) $$;
create function pg_temp.usar(personagem int,item int,n jsonb) returns text language sql as
$$ select pg_temp.err('guild_player','item_use',jsonb_build_object('character_id',pg_temp.id(personagem),'item_id',pg_temp.id(item),'quantity',n)) $$;
create function pg_temp.ficha(personagem int,v jsonb) returns text language sql as
$$ select pg_temp.err('guild_extra','sheet_save',jsonb_build_object('id',pg_temp.id(personagem),'details',v)) $$;
-- Leituras e preparo sem a segurança por linha.
create function pg_temp.ligar(nome text,ligado boolean default true) returns void language sql security definer as
$$ update private.guild_features set enabled=ligado,enabled_at=now() where name=nome $$;
create function pg_temp.saldo(n int) returns int language sql security definer as
$$ select balance from public.guild_credits where owner_id=('c8000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.avisos(n int,tipo text) returns text language sql security definer as
$$ select string_agg(message,'|' order by message) from public.guild_notifications where owner_id=('c8000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid and kind=tipo $$;
create function pg_temp.revisao(personagem int) returns text language sql security definer as
$$ select sheet_review||'/'||coalesce(review_comment,'-') from public.guild_characters where id=('c8000000-0000-4000-8000-'||lpad(personagem::text,12,'0'))::uuid $$;

-- 1 e 5 mestres, 2 ADM, 3 Super ADM, 11 a 16 jogadores. Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c8-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case when n in (1,5) then 'gm' when n=2 then 'admin' when n=3 then 'super_admin' else 'player' end),
  jsonb_build_object('display_name','Conta '||n)
from unnest(array[1,2,3,5,11,12,13,14,15,16]) n;
insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,created_at,updated_at) values(gen_random_uuid(),pg_temp.id(3),'t','totp','verified',now(),now());
update public.guild_subscriptions set plan='veterano' where owner_id in (select pg_temp.id(n) from generate_series(11,16) n);
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,gold_cp,sheet_details,sheet_review)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Classe '||n,10000,'{"hp_max":"10","hp_current":"9"}','approved' from unnest(array[1,2,3,5,11,12,13,14,15,16]) n;
-- 201 a 30 h; 202 a 60 h; 203 começa quando 201 acaba; 204 dentro de 201; 205 já começou;
-- 206 do mestre 5, dentro de 201; 207 lotado, dentro de 201; 208 e 209 fora de tudo.
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty)
select pg_temp.id(v.n),pg_temp.id(v.gm),'M'||v.n,'F',now()+v.em,v.minutos,v.vagas,0,1,2
from (values(201,1,interval '30 hours',120,6),(202,1,interval '60 hours',120,6),(203,1,interval '32 hours',60,6),(204,1,interval '31 hours',30,6),
  (205,1,interval '-10 minutes',120,6),(206,5,interval '29 hours',61,6),(207,5,interval '31 hours',60,1),(208,1,interval '100 hours',60,6),(209,1,interval '24 hours',60,1)) v(n,gm,em,minutos,vagas);
create function pg_temp.reserva(n int,contrato int,conta int) returns void language sql security definer as $$
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) select ('c8000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('c8000000-0000-4000-8000-'||lpad(contrato::text,12,'0'))::uuid,('c8000000-0000-4000-8000-'||lpad(conta::text,12,'0'))::uuid,('c8000000-0000-4000-8000-'||lpad((conta+100)::text,12,'0'))::uuid,date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,true;
  update public.guild_missions set booked=booked+1 where id=('c8000000-0000-4000-8000-'||lpad(contrato::text,12,'0'))::uuid $$;
insert into public.guild_credits(owner_id,cycle,balance) select pg_temp.id(n),date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,6 from generate_series(11,16) n;
insert into public.guild_items(id,name,category,price_cp,stock) values(pg_temp.id(301),'Poção','Consumíveis',100,50);
savepoint limpo;

-- 0. Tudo desligado na entrega.
set local role authenticated;
do $$
declare f jsonb; a text;
begin
  perform pg_temp.entrar(11);
  -- Sem os interruptores dos ciclos 9 e 10, que têm os próprios testes.
  f:=public.guild_features()-'contract_chat'-'support'-'promotions'-'chat_complaints'-array['reschedule','reward_fix','gm_no_overlap','item_edit','gear','sell','sheet_build','vtt_rolls','ledger_adjust'];
  if f is distinct from '{"purchase_refund":false,"cancel_24h":false,"late_withdraw":false,"session_info":false,"no_overlap":false,"party":false,"item_use":false,"hp_no_review":false,"terms":false,"cancel_hours":48}' then raise exception 'FAIL 0: %',f; end if;
  if pg_temp.reservar(201,111) is not null or pg_temp.reservar(204,111) is not null then raise exception 'FAIL 0: choque recusado com a regra desligada'; end if;
  reset role;
  update public.guild_reservations set id=pg_temp.id(401) where mission_id=pg_temp.id(201) and owner_id=pg_temp.id(11);
  set local role authenticated;
  if pg_temp.cancelar(401) is distinct from 'Cancelamento permitido até 48 horas antes da missão' then raise exception 'FAIL 0: prazo'; end if;
  foreach a in array array['withdraw','session_info_set','item_use','terms_accept'] loop
    if pg_temp.err('guild_player',a,'{}') is distinct from 'Esta função ainda não está disponível' then raise exception 'FAIL 0: % ligada',a; end if;
  end loop;
  if pg_temp.err('guild_player','outra','{}') is distinct from 'Operação desconhecida' or pg_temp.err('guild_player',null,'{}') is distinct from 'Operação desconhecida' then raise exception 'FAIL 0: ação desconhecida'; end if;
  begin
    perform public.guild_party(pg_temp.id(201)); raise exception 'FAIL 0: companhia ligada';
  exception when raise_exception then if sqlerrm<>'Esta função ainda não está disponível' then raise; end if; end;
  if public.guild_terms_status() is distinct from '{"pending":[],"blocks":false}' then raise exception 'FAIL 0: aceite pedido'; end if;
  if pg_temp.ficha(111,'{"hp_max":"10","hp_current":"8"}') is not null or pg_temp.revisao(111)<>'pending/-' then raise exception 'FAIL 0: PV sem revisão'; end if;
  raise notice 'PASS 0: as oito funções vêm desligadas e as regras de hoje valem';
end $$;
rollback to limpo;

-- 1 e 2. Prazo de 24 horas e desistência.
do $$
declare antes int;
begin
  perform pg_temp.reserva(401,201,11),pg_temp.reserva(402,202,11),pg_temp.reserva(403,205,11),pg_temp.reserva(404,209,11);
  perform pg_temp.ligar('late_withdraw');
  insert into public.guild_waitlist(mission_id,owner_id,character_id) values(pg_temp.id(209),pg_temp.id(12),pg_temp.id(112));
  perform pg_temp.entrar(11); set local role authenticated;
  antes:=pg_temp.saldo(11);
  -- Com 48 horas: 30 h já é desistência, 60 h ainda é cancelamento.
  if pg_temp.desistir(402) is distinct from 'Ainda dá tempo de cancelar com o crédito de volta' then raise exception 'FAIL 1: desistiu dentro do prazo'; end if;
  if pg_temp.desistir(403) is distinct from 'A sessão já começou: não dá mais para desistir' then raise exception 'FAIL 1: desistiu depois do início'; end if;
  perform pg_temp.entrar(13);
  if pg_temp.desistir(404) is distinct from 'Reserva não encontrada' then raise exception 'FAIL 1: reserva alheia'; end if;
  perform pg_temp.entrar(11);
  if pg_temp.desistir(404) is not null or pg_temp.saldo(11)<>antes then raise exception 'FAIL 1: desistência'; end if;
  if pg_temp.desistir(404) is distinct from 'Esta reserva não está mais ativa' or pg_temp.cancelar(404) is null or pg_temp.saldo(11)<>antes then raise exception 'FAIL 1: desistiu duas vezes'; end if;
  if (select status||'/'||(withdrawn_at is not null)||'/'||(absent_at is null)||'/'||spent from public.guild_reservations where id=pg_temp.id(404)) is distinct from 'canceled/true/true/true' or (select booked from public.guild_missions where id=pg_temp.id(209))<>0 then raise exception 'FAIL 1: registro'; end if;
  if pg_temp.avisos(11,'cancellation') is distinct from 'Você desistiu de M209 e a vaga foi liberada. O crédito desta reserva não volta.' then raise exception 'FAIL 1: %',pg_temp.avisos(11,'cancellation'); end if;
  if pg_temp.avisos(12,'vacancy') is distinct from 'Uma vaga abriu em M209. Consulte o mural para reservar.' then raise exception 'FAIL 1: fila'; end if;
  reset role;
  if private.guild_absence_count(pg_temp.id(11))<>0 then raise exception 'FAIL 1: contou falta'; end if;
  -- Com 24 horas, o que era desistência volta a ser cancelamento. 24 h exatas ainda cancela.
  perform pg_temp.ligar('cancel_24h'); set local role authenticated;
  if (public.guild_features()->>'cancel_hours')::int<>24 then raise exception 'FAIL 2: prazo informado'; end if;
  if pg_temp.desistir(401) is distinct from 'Ainda dá tempo de cancelar com o crédito de volta' or pg_temp.cancelar(401) is not null or pg_temp.saldo(11)<>antes+1 then raise exception 'FAIL 2: cancelamento a 30 h'; end if;
  if (select withdrawn_at from public.guild_reservations where id=pg_temp.id(401)) is not null then raise exception 'FAIL 2: cancelamento marcado como desistência'; end if;
  reset role; perform pg_temp.reserva(405,209,13),pg_temp.reserva(406,208,13);
  update public.guild_missions set starts_at=now()+interval '24 hours'-interval '1 second' where id=pg_temp.id(208);
  perform pg_temp.entrar(13); set local role authenticated;
  if pg_temp.cancelar(406) is distinct from 'Cancelamento permitido até 24 horas antes da missão' or pg_temp.cancelar(405) is not null or pg_temp.desistir(406) is not null then raise exception 'FAIL 2: limites'; end if;
  reset role;
  raise notice 'PASS 1: desistência sem crédito, sem falta, com vaga e fila avisada';
  raise notice 'PASS 2: prazo de 24 horas, com o limite exato';
end $$;
rollback to limpo;

-- 3. Link e instruções.
do $$
declare n int; k text; m text;
begin
  perform pg_temp.reserva(401,201,11),pg_temp.reserva(402,201,12);
  perform pg_temp.ligar('session_info');
  perform pg_temp.entrar(1); set local role authenticated;
  foreach k in array array['http://a.com','https://','https://a b.com','https://a.com/x y','https://meet.google.com@mal.com/x','javascript:alert(1)','https://-a.com',E'https://a.com/\nx','ftp://a.com','https://'||repeat('a',500)||'.com'] loop
    if pg_temp.info(201,k,null) is distinct from 'Informe um link completo, começando com https://' then raise exception 'FAIL 3: aceitou %',k; end if;
  end loop;
  foreach k in array array['https://meet.google.com/abc-defg-hij','https://discord.gg/x','https://zoom.us/j/1?pwd=a%20b#c','https://a.com:8443'] loop
    if pg_temp.info(201,k,null) is not null then raise exception 'FAIL 3: recusou %',k; end if;
  end loop;
  if pg_temp.info(201,null,repeat('a',4001)) is distinct from 'As instruções vão até 4000 caracteres' then raise exception 'FAIL 3: tamanho'; end if;
  if pg_temp.info(201,' https://a.com/1 ',E'Oi\n') is not null then raise exception 'FAIL 3: gravação'; end if;
  m:='As informações da sessão de M201 mudaram. Confira no contrato.';
  if pg_temp.avisos(11,'notice') is distinct from m or pg_temp.avisos(12,'notice') is distinct from m then raise exception 'FAIL 3: avisos: %',pg_temp.avisos(11,'notice'); end if;
  -- Depois de lido, uma mudança avisa de novo; gravar o mesmo, não.
  perform pg_temp.entrar(11); perform public.guild_extra('notifications_read','{}');
  perform pg_temp.entrar(1);
  if pg_temp.info(201,'https://a.com/1','Oi') is not null or pg_temp.avisos(11,'notice')<>m then raise exception 'FAIL 3: avisou sem mudança'; end if;
  if pg_temp.info(201,'https://a.com/2','Oi') is not null or pg_temp.avisos(11,'notice')<>m||'|'||m or pg_temp.avisos(12,'notice')<>m then raise exception 'FAIL 3: segundo aviso'; end if;
  -- Quem grava: mestre do contrato e administração.
  foreach n in array array[5,11,13] loop
    perform pg_temp.entrar(n);
    if pg_temp.info(201,'https://x.com',null) is null then raise exception 'FAIL 3: conta % gravou',n; end if;
  end loop;
  perform pg_temp.entrar(2);
  if pg_temp.info(201,'https://a.com/3','Oi') is not null then raise exception 'FAIL 3: ADM'; end if;
  -- Quem lê, direto na tabela.
  reset role; update public.guild_reservations set status='canceled' where id=pg_temp.id(402);
  for n,k in select * from (values(1,'1'),(2,'1'),(3,'1'),(11,'1'),(12,'0'),(5,'0'),(13,'0')) x(a,b) loop
    perform pg_temp.entrar(n); set local role authenticated;
    if (select count(*)::text from public.guild_session_info)<>k then raise exception 'FAIL 3: conta % leu %',n,(select count(*) from public.guild_session_info); end if;
    reset role;
  end loop;
  perform pg_temp.ligar('session_info',false); perform pg_temp.entrar(11); set local role authenticated;
  if exists(select 1 from public.guild_session_info) then raise exception 'FAIL 3: leu desligado'; end if;
  reset role; perform pg_temp.ligar('session_info');
  update public.guild_missions set status='closed' where id=pg_temp.id(201);
  perform pg_temp.entrar(1); set local role authenticated;
  if pg_temp.info(201,'https://a.com/4',null) is distinct from 'Este contrato já foi encerrado ou cancelado' then raise exception 'FAIL 3: encerrado'; end if;
  reset role;
  raise notice 'PASS 3: só https; só participantes leem; aviso sem repetição';
end $$;
rollback to limpo;

-- 4. Choque de horário. 5. Companhia.
do $$
declare w jsonb; quando text; p jsonb;
begin
  perform pg_temp.reserva(401,201,11),pg_temp.reserva(402,207,12);
  perform pg_temp.ligar('no_overlap');
  select to_char(starts_at at time zone 'America/Sao_Paulo','DD/MM "às" HH24:MI') into quando from public.guild_missions where id=pg_temp.id(201);
  perform pg_temp.entrar(11); set local role authenticated;
  if pg_temp.reservar(204,111) is distinct from 'Você já tem reserva em M201 nesse horário ('||quando||')' then raise exception 'FAIL 4: dentro: %',pg_temp.reservar(204,111); end if;
  if pg_temp.reservar(206,111) is distinct from 'Você já tem reserva em M201 nesse horário ('||quando||')' then raise exception 'FAIL 4: um minuto'; end if;
  if pg_temp.saldo(11)<>6 then raise exception 'FAIL 4: gastou crédito'; end if;
  -- Encostado não é choque.
  if pg_temp.reservar(203,111) is not null then raise exception 'FAIL 4: encostado'; end if;
  -- A fila avisa e deixa entrar.
  w:=public.guild_extra('wait_join',jsonb_build_object('mission_id',pg_temp.id(207),'character_id',pg_temp.id(111)));
  if w->>'warning' is distinct from 'Você já tem reserva em M201 nesse horário ('||quando||')' or (w->>'ok')::boolean is not true then raise exception 'FAIL 4: fila %',w; end if;
  perform pg_temp.entrar(13);
  w:=public.guild_extra('wait_join',jsonb_build_object('mission_id',pg_temp.id(207),'character_id',pg_temp.id(113)));
  if w ? 'warning' then raise exception 'FAIL 4: aviso sem choque'; end if;
  -- Reserva cancelada ou de outra pessoa não conta.
  if pg_temp.reservar(204,113) is not null then raise exception 'FAIL 4: reserva alheia'; end if;
  -- Encostado pelo outro lado: a reserva começa quando esta mesa acaba.
  perform pg_temp.entrar(14);
  if pg_temp.reservar(203,114) is not null or pg_temp.reservar(201,114) is not null then raise exception 'FAIL 4: encostado antes'; end if;
  -- O mestre não reserva em cima da própria mesa.
  perform pg_temp.entrar(1);
  if pg_temp.reservar(206,101) is distinct from 'Você mestra M201 nesse horário ('||quando||')' then raise exception 'FAIL 4: mestre: %',pg_temp.reservar(206,101); end if;
  reset role; update public.guild_missions set status='canceled' where id in (pg_temp.id(201),pg_temp.id(204)); set local role authenticated;
  if pg_temp.reservar(206,101) is not null then raise exception 'FAIL 4: mesa cancelada'; end if;
  reset role;
  raise notice 'PASS 4: choque recusado na reserva, avisado na fila; encostado e cancelado passam';
end $$;
rollback to limpo;
do $$
declare p jsonb; n int;
begin
  perform pg_temp.reserva(401,201,11),pg_temp.reserva(402,201,12),pg_temp.reserva(403,201,13);
  update public.guild_reservations set status='canceled' where id=pg_temp.id(403);
  perform pg_temp.ligar('party'); perform pg_temp.entrar(11); set local role authenticated;
  p:=public.guild_party(pg_temp.id(201));
  if p is distinct from '[{"name":"P11","class_name":"Classe 11","level":1,"mine":true},{"name":"P12","class_name":"Classe 12","level":1,"mine":false}]' then raise exception 'FAIL 5: %',p; end if;
  -- Nada além disso: a ficha e a reserva dos outros continuam fechadas.
  if exists(select 1 from public.guild_characters where owner_id=pg_temp.id(12)) or exists(select 1 from public.guild_reservations where owner_id=pg_temp.id(12)) then raise exception 'FAIL 5: abriu a ficha'; end if;
  foreach n in array array[13,14,5] loop
    perform pg_temp.entrar(n);
    begin
      perform public.guild_party(pg_temp.id(201)); raise exception 'FAIL 5: conta % viu',n;
    exception when raise_exception then if sqlerrm<>'Só quem tem reserva neste contrato vê a companhia' then raise; end if; end;
  end loop;
  foreach n in array array[1,2] loop perform pg_temp.entrar(n); if jsonb_array_length(public.guild_party(pg_temp.id(201)))<>2 then raise exception 'FAIL 5: conta %',n; end if; end loop;
  reset role;
  raise notice 'PASS 5: inscritos veem só nome, classe e nível';
end $$;
rollback to limpo;

-- 6. Item usado.
do $$
declare compra uuid; n jsonb;
begin
  perform pg_temp.ligar('item_use'),pg_temp.ligar('purchase_refund');
  perform pg_temp.entrar(11); set local role authenticated;
  compra:=(public.guild_action('buy',jsonb_build_object('item_id',pg_temp.id(301),'character_id',pg_temp.id(111),'expected_price_cp',100))->>'id')::uuid;
  perform public.guild_action('buy',jsonb_build_object('item_id',pg_temp.id(301),'character_id',pg_temp.id(111),'expected_price_cp',100));
  perform public.guild_action('buy',jsonb_build_object('item_id',pg_temp.id(301),'character_id',pg_temp.id(111),'expected_price_cp',100));
  foreach n in array array['0','-1','1.5','"1"','null','1e9','[]']::jsonb[] loop
    if pg_temp.usar(111,301,n) is distinct from 'Informe uma quantidade inteira a partir de 1' then raise exception 'FAIL 6: quantidade %',n; end if;
  end loop;
  if pg_temp.usar(111,301,'4') is distinct from 'A mochila de P11 não tem essa quantidade do item' or pg_temp.usar(111,999,'1') is null then raise exception 'FAIL 6: além da mochila'; end if;
  perform pg_temp.entrar(12);
  if pg_temp.usar(111,301,'1') is distinct from 'Personagem não encontrado' then raise exception 'FAIL 6: mochila alheia'; end if;
  perform pg_temp.entrar(11);
  if pg_temp.usar(111,301,'2') is not null then raise exception 'FAIL 6: uso recusado'; end if;
  if (select quantity from public.guild_inventory where character_id=pg_temp.id(111))<>1 then raise exception 'FAIL 6: uso'; end if;
  if pg_temp.usar(111,301,'1') is not null then raise exception 'FAIL 6: último recusado'; end if;
  if exists(select 1 from public.guild_inventory where character_id=pg_temp.id(111)) then raise exception 'FAIL 6: último'; end if;
  if (select string_agg(quantity::text,',' order by id) from public.guild_item_uses) is distinct from '2,1' then raise exception 'FAIL 6: registro'; end if;
  if pg_temp.err('guild_action','purchase_refund',jsonb_build_object('purchase_id',compra)) is distinct from 'Este item já foi usado e não pode ser devolvido' then raise exception 'FAIL 6: devolveu usado'; end if;
  perform pg_temp.entrar(12);
  if exists(select 1 from public.guild_item_uses) then raise exception 'FAIL 6: outro jogador lê'; end if;
  reset role;
  raise notice 'PASS 6: uso com quantidade e registro; item usado não devolve';
end $$;
rollback to limpo;

-- 7. PV sem revisão.
do $$
declare v jsonb;
begin
  perform pg_temp.ligar('hp_no_review'); perform pg_temp.entrar(11); set local role authenticated;
  if pg_temp.ficha(111,'{"hp_max":"10","hp_current":"3"}') is not null or pg_temp.revisao(111)<>'approved/-' then raise exception 'FAIL 7: PV'; end if;
  reset role; update public.guild_characters set sheet_review='changes_requested',review_comment='x' where id=pg_temp.id(111); set local role authenticated;
  if pg_temp.ficha(111,'{"hp_max":"10","hp_current":"4"}') is not null or pg_temp.revisao(111)<>'changes_requested/x' then raise exception 'FAIL 7: pedido de ajuste'; end if;
  -- Qualquer outra diferença, PV que não é número ou reenvio sem mudança: revisão, como hoje.
  foreach v in array array['{"hp_max":"11","hp_current":"5"}','{"hp_max":"10","hp_current":"5","skills":"x"}','{"hp_current":"5"}','{"hp_max":"10","hp_current":"cinco"}','{"hp_max":"10","hp_current":""}','{"hp_max":"10"}','{"hp_max":"10","hp_current":"4"}']::jsonb[] loop
    reset role; update public.guild_characters set sheet_details='{"hp_max":"10","hp_current":"4"}',sheet_review='approved' where id=pg_temp.id(111); set local role authenticated;
    if pg_temp.ficha(111,v) is not null or pg_temp.revisao(111)<>'pending/-' then raise exception 'FAIL 7: %',v; end if;
  end loop;
  reset role;
  raise notice 'PASS 7: só a mudança dos PV atuais mantém a revisão';
end $$;
rollback to limpo;

-- 8. Aceite.
do $$
declare s jsonb; docs jsonb; reg uuid; cmd text; q record;
begin
  perform pg_temp.reserva(401,202,12),pg_temp.reserva(402,207,14);
  -- Publicar funciona antes de ligar, só para o Super ADM; ninguém mais lê.
  foreach cmd in array array['1','2','11'] loop
    perform pg_temp.entrar(cmd::int); set local role authenticated;
    if pg_temp.err('guild_player','terms_publish','{"kind":"regulamento","body":"R1"}') is distinct from 'Somente Super ADM publica as regras e a política' then raise exception 'FAIL 8: conta % publicou',cmd; end if;
    reset role;
  end loop;
  perform pg_temp.entrar(3); set local role authenticated;
  if pg_temp.err('guild_player','terms_publish','{"kind":"outro","body":"x"}') is distinct from 'Tipo de texto inválido' or pg_temp.err('guild_player','terms_publish','{"kind":"regulamento","body":" \n "}') is null or pg_temp.err('guild_player','terms_publish',jsonb_build_object('kind','regulamento','body',repeat('a',200001))) is null then raise exception 'FAIL 8: publicação inválida'; end if;
  reg:=(public.guild_player('terms_publish','{"kind":"regulamento","body":"Regra ç 1"}')->>'id')::uuid;
  perform public.guild_player('terms_publish','{"kind":"privacidade","body":"Política 1"}');
  -- sha256 de 'Regra ç 1' em UTF-8, calculado fora do banco.
  if (select hash||version from public.guild_terms where id=reg) is distinct from '57897b019efe2afdcd7b37b609ba0c072b8c51d9aeb0e92ece556ca64f49ffe11' then raise exception 'FAIL 8: hash'; end if;
  if pg_temp.err('guild_player','terms_publish','{"kind":"regulamento","body":"Regra ç 1"}') is distinct from 'Este texto já é a versão em vigor' then raise exception 'FAIL 8: repetida'; end if;
  perform pg_temp.entrar(11);
  if exists(select 1 from public.guild_terms) or pg_temp.reservar(208,111) is not null then raise exception 'FAIL 8: desligado e já valendo'; end if;
  reset role; perform pg_temp.ligar('terms');
  -- Sem aceite: não reserva nem entra na fila; lê, cancela e joga.
  perform pg_temp.entrar(12); set local role authenticated;
  if pg_temp.reservar(208,112) is distinct from 'Aceite as regras da Guilda e a política de privacidade antes de reservar' then raise exception 'FAIL 8: reservou'; end if;
  if pg_temp.err('guild_extra','wait_join',jsonb_build_object('mission_id',pg_temp.id(207),'character_id',pg_temp.id(112))) is distinct from 'Aceite as regras da Guilda e a política de privacidade antes de entrar na lista de espera' then raise exception 'FAIL 8: fila'; end if;
  if (select count(*) from public.guild_terms)<>2 or not exists(select 1 from public.guild_missions) or pg_temp.cancelar(401) is not null or pg_temp.ficha(112,'{"hp_max":"9","hp_current":"9"}') is not null then raise exception 'FAIL 8: bloqueou o resto'; end if;
  s:=public.guild_terms_status();
  if (s->>'blocks')::boolean is not true or jsonb_array_length(s->'pending')<>2 or s->'pending'->0->>'kind'<>'regulamento' or s->'pending'->0 ? 'body' then raise exception 'FAIL 8: situação %',s; end if;
  select jsonb_agg(jsonb_build_object('id',x->'id','hash',x->'hash')) into docs from jsonb_array_elements(s->'pending') x;
  for q in select * from (values(jsonb_build_object('documents',docs),'Confirme a sua idade para aceitar'),(jsonb_build_object('documents',docs,'age_confirmed','true'),'Confirme a sua idade para aceitar'),('{"age_confirmed":true}','Informe os textos aceitos'),('{"age_confirmed":true,"documents":[]}','Informe os textos aceitos'),
     (jsonb_build_object('age_confirmed',true,'documents',jsonb_set(docs,'{1,hash}','"x"')),'O texto mudou. Leia a versão atual antes de aceitar')) x(corpo,erro) loop
    if pg_temp.err('guild_player','terms_accept',q.corpo) is distinct from q.erro then raise exception 'FAIL 8: % em vez de %',pg_temp.err('guild_player','terms_accept',q.corpo),q.erro; end if;
  end loop;
  if exists(select 1 from public.guild_terms_acceptances) then raise exception 'FAIL 8: aceite pela metade'; end if;
  -- Um texto só ainda deixa a outra pendência.
  if pg_temp.err('guild_player','terms_accept',jsonb_build_object('age_confirmed',true,'documents',jsonb_build_array(docs->0))) is not null or pg_temp.reservar(208,112) is null then raise exception 'FAIL 8: meio aceite'; end if;
  if pg_temp.err('guild_player','terms_accept',jsonb_build_object('age_confirmed',true,'documents',docs)) is not null or pg_temp.reservar(208,112) is not null then raise exception 'FAIL 8: aceite'; end if;
  if (select string_agg(kind||version||(hash=(select t.hash from public.guild_terms t where t.id=terms_id))||age_confirmed||(accepted_at=now()),',' order by kind) from public.guild_terms_acceptances) is distinct from 'privacidade1truetruetrue,regulamento1truetruetrue' then raise exception 'FAIL 8: registro'; end if;
  if public.guild_terms_status() is distinct from '{"pending":[],"blocks":false}' then raise exception 'FAIL 8: ainda pendente'; end if;
  -- Leitura: o dono e a administração.
  perform pg_temp.entrar(13); if exists(select 1 from public.guild_terms_acceptances) then raise exception 'FAIL 8: outro jogador lê aceites'; end if;
  perform pg_temp.entrar(2); if (select count(*) from public.guild_terms_acceptances)<>2 then raise exception 'FAIL 8: ADM não lê'; end if;
  -- Staff vê a pendência, mas não é impedida.
  perform pg_temp.entrar(5);
  s:=public.guild_terms_status();
  if jsonb_array_length(s->'pending')<>2 or (s->>'blocks')::boolean or pg_temp.reservar(208,105) is not null then raise exception 'FAIL 8: staff'; end if;
  -- Versão nova: pede de novo, e o texto antigo não vale mais.
  perform pg_temp.entrar(3); perform public.guild_player('terms_publish','{"kind":"regulamento","body":"Regra 2"}');
  perform pg_temp.entrar(12);
  s:=public.guild_terms_status();
  if jsonb_array_length(s->'pending')<>1 or (s->'pending'->0->>'version')::int<>2 or pg_temp.reservar(203,112) is null then raise exception 'FAIL 8: versão nova'; end if;
  if pg_temp.err('guild_player','terms_accept',jsonb_build_object('age_confirmed',true,'documents',jsonb_build_array(docs->0))) is distinct from 'O texto mudou. Leia a versão atual antes de aceitar' then raise exception 'FAIL 8: aceitou versão velha'; end if;
  -- Ninguém edita nem apaga, nem quem administra o banco por engano.
  reset role;
  foreach cmd in array array['update public.guild_terms set body=''x''','delete from public.guild_terms','update public.guild_terms_acceptances set hash=''x''','delete from public.guild_terms_acceptances','truncate public.guild_terms_acceptances'] loop
    begin
      execute cmd; raise exception 'FAIL 8: aceitou %',cmd;
    exception when raise_exception then if sqlerrm<>'Este registro não pode ser alterado nem apagado' then raise; end if; end;
  end loop;
  raise notice 'PASS 8: publicação, aceite com hash e idade, bloqueio só da reserva e da fila, registro fechado';
end $$;
-- Excluir uma conta não falha por causa do aceite nem o apaga.
do $$
declare s jsonb;
begin
  perform pg_temp.entrar(16); set local role authenticated;
  s:=public.guild_terms_status();
  perform public.guild_player('terms_accept',jsonb_build_object('age_confirmed',true,'documents',s->'pending'));
  reset role;
  delete from public.guild_events where actor_id=pg_temp.id(16);
  delete from public.guild_characters where owner_id=pg_temp.id(16);
  delete from public.guild_credits where owner_id=pg_temp.id(16);
  delete from auth.users where id=pg_temp.id(16);
  if (select count(*) from public.guild_terms_acceptances where owner_id=pg_temp.id(16))<>2 then raise exception 'FAIL 9: aceite perdido'; end if;
  raise notice 'PASS 9: o aceite sobrevive à exclusão da conta e não a impede';
end $$;
rollback to limpo;

do $$
declare f regprocedure; t text; cmd text; aberta text:='^guild_(action|extra|player|features|party|terms_status|session_info_read|terms_read)$';
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in ('private'::regnamespace,'public'::regnamespace)
      and p.proname in ('guild_action','guild_extra','guild_reservation_notice','guild_features','guild_player','guild_party','guild_terms_status','guild_cancel_hours','guild_overlap','guild_only_hp','guild_terms_current','guild_terms_missing','guild_session_member','guild_session_info_read','guild_terms_read','guild_locked_record') loop
    if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef=(p.pronamespace='private'::regnamespace) and p.proconfig=array['search_path=""'])
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0)
       or has_function_privilege('anon',f,'EXECUTE')
       or has_function_privilege('authenticated',f,'EXECUTE')<>((select proname from pg_proc where oid=f)::text ~ aberta) then raise exception 'FAIL 10: % com search_path ou permissão errada',f; end if;
  end loop;
  foreach t in array array['guild_session_info','guild_item_uses','guild_terms','guild_terms_acceptances'] loop
    if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) or has_table_privilege('anon','public.'||t,'SELECT') then raise exception 'FAIL 10: %',t; end if;
    foreach cmd in array array['INSERT','UPDATE','DELETE','TRUNCATE'] loop
      if has_table_privilege('authenticated','public.'||t,cmd) or has_table_privilege('service_role','public.'||t,cmd) then raise exception 'FAIL 10: % em %',cmd,t; end if;
    end loop;
  end loop;
  -- Sem login, nada responde.
  perform set_config('request.jwt.claims','{}',true); set local role authenticated;
  if pg_temp.err('guild_player','withdraw','{}') is distinct from 'Acesso não autorizado' then raise exception 'FAIL 10: sem login'; end if;
  reset role;
  raise notice 'PASS 10: search_path vazio, permissões e nenhuma gravação direta';
end $$;

rollback;
