-- Ciclo 11, denúncia na conversa: executar em banco local/de teste com a migração
-- 20261225183423 aplicada (psql -v ON_ERROR_STOP=1 -f ...), com ou sem a do MFA. Não executar
-- em produção. Contas e textos fictícios; tudo é revertido no fim. As corridas entre duas
-- sessões não cabem numa transação só: aqui se testam a chave única e a regra.
begin;
set constraints all immediate;
-- Ponto de partida da entrega, mesmo num banco com funções já ligadas. Desfeito no fim.
update private.guild_features set enabled=false;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('d1000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
-- aal2 para valer também com a migração do MFA; o Super ADM tem o autenticador.
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
-- Devolve o texto do erro, ou null se a chamada foi aceita.
create function pg_temp.err(a text,b jsonb) returns text language plpgsql as $$
begin perform public.guild_message(a,b); return null;
exception when others then return sqlerrm; end $$;
-- As leituras são "stable": dentro da mesma expressão não veriam o que ela acabou de gravar.
create function pg_temp.conversa(contrato uuid,antes bigint default null) returns jsonb language plpgsql volatile as $$ begin return public.guild_chat(contrato,antes); end $$;
create function pg_temp.lista(situacao text default null,antes bigint default null) returns jsonb language plpgsql volatile as $$ begin return public.guild_support_tickets(situacao,antes); end $$;
create function pg_temp.abrir(chamado uuid,antes bigint default null) returns jsonb language plpgsql volatile as $$ begin return public.guild_support_ticket(chamado,antes); end $$;
-- O teste é uma transação só: este é o registro que outra, anterior, teria confirmado.
create function pg_temp.confirmado(chamado uuid,idade interval default '0') returns void language sql security definer as
$$ insert into public.guild_complaint_reads(ticket_id,reader_id,period,read_at,recorded_by) select chamado,auth.uid(),clock_timestamp()-idade,clock_timestamp()-idade,'3'::xid8 where exists(select 1 from public.guild_complaints where ticket_id=chamado) $$;
create function pg_temp.denuncia(chamado uuid,antes bigint default null) returns jsonb language plpgsql volatile as $$ begin perform pg_temp.confirmado(chamado); return public.guild_complaint_chat(chamado,antes); end $$;
create function pg_temp.registro(chamado uuid default null) returns jsonb language plpgsql volatile as $$ begin return public.guild_complaint_reads(chamado); end $$;
create function pg_temp.le(chamado uuid) returns text language plpgsql as $$
begin perform public.guild_complaint_chat(chamado); return null;
exception when others then return sqlerrm; end $$;
create function pg_temp.pedido(contrato int,motivo text,chave int,msg bigint default null) returns jsonb language sql as
$$ select jsonb_build_object('mission_id',pg_temp.id(contrato),'reason',motivo,'key',pg_temp.id(chave),'message_id',msg) $$;
create function pg_temp.falar(contrato int,texto text,chave int) returns text language sql as
$$ select pg_temp.err('chat_send',jsonb_build_object('mission_id',pg_temp.id(contrato),'body',texto,'key',pg_temp.id(chave))) $$;
create function pg_temp.ler(contrato int) returns text language plpgsql as $$
begin return pg_temp.conversa(pg_temp.id(contrato))->>'access';
exception when others then return sqlerrm; end $$;
create function pg_temp.chamado(t uuid) returns text language plpgsql as $$
begin return pg_temp.abrir(t)->'ticket'->>'status';
exception when others then return sqlerrm; end $$;
-- Leituras e preparo sem a segurança por linha.
create function pg_temp.ligar(nome text,ligado boolean default true) returns void language sql security definer as
$$ update private.guild_features set enabled=ligado,enabled_at=now() where name=nome $$;
create function pg_temp.avisos(n int) returns text language sql security definer as
$$ select string_agg(message||'>'||coalesce(right(target_id::text,3),'-'),'|' order by message) from public.guild_notifications where owner_id=('d1000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid and kind='notice' $$;
create function pg_temp.envelhecer() returns void language sql security definer as $$
  update public.guild_chat_messages set created_at=created_at-interval '61 seconds';
  update public.guild_support_messages set created_at=created_at-interval '61 seconds' $$;

create function pg_temp.tudo() returns void language sql security definer as
$$ update private.guild_features set enabled=true,enabled_at=now() where name in ('contract_chat','support','chat_complaints') $$;
create function pg_temp.linhas() returns bigint language sql security definer as $$ select count(*) from public.guild_complaint_reads $$;

-- 1 e 5 mestres, 2 e 4 ADM, 3 Super ADM, 11 a 14 jogadores. Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'d1-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case when n in (1,5) then 'gm' when n in (2,4) then 'admin' when n=3 then 'super_admin' else 'player' end),
  jsonb_build_object('display_name','Conta '||n)
from unnest(array[1,2,3,4,5,11,12,13,14]) n;
insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,created_at,updated_at) values(gen_random_uuid(),pg_temp.id(3),'t','totp','verified',now(),now());
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,sheet_details)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro','{"hp_max":"10","hp_current":"9"}' from unnest(array[1,2,3,4,5,11,12,13,14]) n;
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty)
select pg_temp.id(n),pg_temp.id(1),'M'||n,'F',now()+interval '100 hours',120,6,0,1,2 from unnest(array[201,202]) n;
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent)
select pg_temp.id(390+n),pg_temp.id(201),pg_temp.id(n),pg_temp.id(n+100),date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,true from unnest(array[11,12,13]) n;
update public.guild_missions set booked=3 where id=pg_temp.id(201);
delete from public.guild_notifications;
savepoint limpo;

-- 0. Desligada na entrega; só abre com as três funções ligadas.
do $$
declare off text:='Esta função ainda não está disponível'; nome text;
begin
  perform pg_temp.entrar(11); set local role authenticated;
  if public.guild_features()->'chat_complaints' is distinct from 'false' or pg_temp.err('chat_complaint','{}') is distinct from off then raise exception 'FAIL 0: veio ligada'; end if;
  perform pg_temp.entrar(2);
  if pg_temp.le(pg_temp.id(1)) is distinct from off then raise exception 'FAIL 0: leitura ligada'; end if;
  begin perform pg_temp.registro(); raise exception 'FAIL 0: registro ligado';
  exception when raise_exception then if sqlerrm<>off then raise; end if; end;
  foreach nome in array array['contract_chat','support','chat_complaints'] loop
    reset role; perform pg_temp.tudo(),pg_temp.ligar(nome,false); perform pg_temp.entrar(11); set local role authenticated;
    if pg_temp.err('chat_complaint',pg_temp.pedido(201,'x',501)) is distinct from off then raise exception 'FAIL 0: abriu sem %',nome; end if;
  end loop;
  reset role;
  raise notice 'PASS 0: desligada na entrega; exige as três funções ligadas';
end $$;
rollback to limpo;

-- 1. Quem denuncia, o que a administração lê e quando o acesso termina.
do $$
declare t uuid; n int; j jsonb; k jsonb; antiga bigint; alvo bigint; fora text:='Só quem participou deste contrato denuncia a conversa'; nao text:='Chamado não encontrado'; antes bigint; linhas bigint;
begin
  select count(*) into antes from public.guild_events;
  perform pg_temp.tudo(); perform pg_temp.entrar(12); set local role authenticated;
  perform pg_temp.falar(201,'Apagada antes',501); antiga:=(pg_temp.conversa(pg_temp.id(201))->'messages'->0->>'id')::bigint;
  perform public.guild_message('chat_delete',jsonb_build_object('id',antiga));
  perform pg_temp.falar(201,'Mensagem alvo',502); alvo:=(pg_temp.conversa(pg_temp.id(201))->'messages'->0->>'id')::bigint;
  if pg_temp.err('chat_complaint',pg_temp.pedido(201,'x',503,alvo)) is distinct from 'Escolha a mensagem de outra pessoa' then raise exception 'FAIL 1: própria mensagem'; end if;
  foreach n in array array[14,5,2,3] loop
    perform pg_temp.entrar(n);
    if pg_temp.err('chat_complaint',pg_temp.pedido(201,'x',504)) is distinct from fora then raise exception 'FAIL 1: conta % denunciou',n; end if;
  end loop;
  perform pg_temp.entrar(11);
  if pg_temp.err('chat_complaint',pg_temp.pedido(999,'x',504)) is distinct from fora or pg_temp.err('chat_complaint',pg_temp.pedido(201,E' \n',504)) is distinct from 'Escreva o motivo'
     or pg_temp.err('chat_complaint',pg_temp.pedido(201,repeat('a',4001),504)) is distinct from 'O limite é de 4000 caracteres' or pg_temp.err('chat_complaint',pg_temp.pedido(201,'x',504,alvo+1000)) is distinct from 'Mensagem não encontrada'
     or pg_temp.err('chat_complaint',pg_temp.pedido(201,'x',504)-'key') is distinct from 'Envio sem chave: atualize a página e tente de novo' then raise exception 'FAIL 1: validação'; end if;
  reset role; delete from public.guild_notifications; set local role authenticated;
  j:=public.guild_message('chat_complaint',pg_temp.pedido(201,'O motivo',505,alvo)); t:=(j->>'id')::uuid;
  if j->'staffed'<>'true' or public.guild_message('chat_complaint',pg_temp.pedido(201,' O motivo ',505,alvo)) is distinct from j then raise exception 'FAIL 1: clique duplo'; end if;
  if pg_temp.err('chat_complaint',pg_temp.pedido(201,'O motivo',505)) is distinct from 'Esta chave de envio já foi usada em outra mensagem' or pg_temp.err('chat_complaint',pg_temp.pedido(202,'O motivo',505,alvo)) is distinct from 'Esta chave de envio já foi usada em outra mensagem' then raise exception 'FAIL 1: chave'; end if;
  k:=pg_temp.abrir(t);
  if k->'ticket'->>'subject'<>'Denúncia na conversa de M201' or k->'messages'->0->>'body'<>'O motivo' or k->'ticket'->'author_email'<>'null' or k->'ticket'->'complaint' is distinct from jsonb_build_object('mission_id',pg_temp.id(201),'mission','M201','message_id',alvo,'staffed',true,'can_read',false) then raise exception 'FAIL 1: chamado %',k; end if;
  -- Avisa só a administração; nenhum participante. O texto é o de qualquer chamado.
  if pg_temp.avisos(2) not like 'O chamado nº % espera resposta da administração.>-' or pg_temp.avisos(3) is null or concat(pg_temp.avisos(1),pg_temp.avisos(11),pg_temp.avisos(12),pg_temp.avisos(13))<>'' then raise exception 'FAIL 1: avisos'; end if;
  foreach n in array array[1,5,11,12,14] loop
    perform pg_temp.entrar(n);
    if pg_temp.le(t) is distinct from nao then raise exception 'FAIL 1: conta % leu',n; end if;
  end loop;
  -- Apagada depois da denúncia: some para os participantes e fica para a administração.
  perform pg_temp.entrar(12); perform public.guild_message('chat_delete',jsonb_build_object('id',alvo));
  if pg_temp.conversa(pg_temp.id(201))::text ~ 'Mensagem alvo|Apagada antes|reported|account|@' then raise exception 'FAIL 1: mudou para o participante'; end if;
  perform pg_temp.entrar(2); j:=pg_temp.denuncia(t);
  if j->'reported'->>'body'<>'Mensagem alvo' or j->'reported'->>'deleted_at' is null or j->'reported'->>'account'<>'Conta 12' or j->'reported'->>'account_email' is distinct from 'd1-12@example.invalid'
     or j->'messages'->0 is distinct from j->'reported' or j->'messages'->1->>'body'<>'Apagada antes' or j->'messages'->1->'reported'<>'false' or j->'messages'->0->>'author'<>'P12' or jsonb_array_length(j->'erased')<>2
     or j->'ticket'->'complaint'->'can_read'<>'true' or j->'ticket'->>'author'<>'Conta 11' or j->'ticket'->>'author_email' is distinct from 'd1-11@example.invalid' then raise exception 'FAIL 1: leitura %',j; end if;
  -- Só aquela conversa, e só pela denúncia.
  if pg_temp.ler(201) is distinct from 'Só quem participa deste contrato vê a conversa' or pg_temp.falar(201,'x',506) is null then raise exception 'FAIL 1: ADM entrou na conversa'; end if;
  k:=public.guild_message('support_open',jsonb_build_object('subject','S','body','B','key',pg_temp.id(507)));
  if pg_temp.le((k->>'id')::uuid) is distinct from 'Este chamado não é uma denúncia' or pg_temp.abrir((k->>'id')::uuid)->'ticket'->'complaint'<>'null' or pg_temp.le(pg_temp.id(1)) is distinct from nao then raise exception 'FAIL 1: chamado comum'; end if;
  -- Encerrar tira o acesso, e a tentativa não vira registro; reabrir devolve.
  perform public.guild_message('support_close',jsonb_build_object('ticket_id',t)); linhas:=pg_temp.linhas();
  if pg_temp.le(t) is distinct from 'Esta denúncia foi encerrada: a conversa não pode mais ser lida' or pg_temp.err('complaint_read',jsonb_build_object('ticket_id',t)) is distinct from 'Esta denúncia foi encerrada: a conversa não pode mais ser lida' or pg_temp.abrir(t)->'ticket'->'complaint'->'can_read'<>'false' or pg_temp.linhas()<>linhas then raise exception 'FAIL 1: leu encerrada'; end if;
  perform pg_temp.entrar(11); perform public.guild_message('support_reply',jsonb_build_object('ticket_id',t,'body','De novo','key',pg_temp.id(508)));
  perform pg_temp.entrar(3); perform pg_temp.confirmado(t);
  if pg_temp.le(t) is not null then raise exception 'FAIL 1: reaberta'; end if;
  -- Desligar a conversa não esconde a prova.
  perform pg_temp.ligar('contract_chat',false);
  if pg_temp.le(t) is not null then raise exception 'FAIL 1: conversa desligada'; end if;
  reset role;
  if antes<>(select count(*) from public.guild_events) then raise exception 'FAIL 1: eventos'; end if;
  raise notice 'PASS 1: denúncia, prova preservada e acesso só com o chamado aberto';
end $$;
rollback to limpo;

-- 2. ADM que participou da conversa não vê nem atende a denúncia.
do $$
declare t uuid; meu uuid; m bigint; j jsonb; nao text:='Chamado não encontrado';
begin
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values(pg_temp.id(410),pg_temp.id(201),pg_temp.id(2),pg_temp.id(102),current_date,false);
  perform pg_temp.tudo(); perform pg_temp.entrar(2); set local role authenticated;
  perform pg_temp.falar(201,'Do ADM',501); m:=(pg_temp.conversa(pg_temp.id(201))->'messages'->0->>'id')::bigint;
  reset role; delete from public.guild_notifications; set local role authenticated;
  perform pg_temp.entrar(11); t:=(public.guild_message('chat_complaint',pg_temp.pedido(201,'Motivo',502,m))->>'id')::uuid;
  perform public.guild_message('support_reply',jsonb_build_object('ticket_id',t,'body','Mais','key',pg_temp.id(503)));
  if pg_temp.avisos(2) is not null or pg_temp.avisos(3) is null or pg_temp.avisos(4) is null then raise exception 'FAIL 2: aviso ao ADM que participou'; end if;
  perform pg_temp.entrar(4); perform pg_temp.denuncia(t);
  perform pg_temp.entrar(2); perform pg_temp.confirmado(t);
  if pg_temp.le(t) is distinct from nao or pg_temp.err('complaint_read',jsonb_build_object('ticket_id',t)) is distinct from nao or pg_temp.chamado(t) is distinct from nao or pg_temp.lista()->'tickets'<>'[]' or pg_temp.registro()->'reads'<>'[]' or pg_temp.registro(t)->'reads'<>'[]'
     or pg_temp.err('support_reply',jsonb_build_object('ticket_id',t,'body','x','key',pg_temp.id(504))) is distinct from nao or pg_temp.err('support_close',jsonb_build_object('ticket_id',t)) is distinct from nao then raise exception 'FAIL 2: ADM que participou viu a denúncia'; end if;
  if pg_temp.ler(201)<>'write' then raise exception 'FAIL 2: perdeu o acesso normal'; end if;
  -- Sair da mesa não muda isso.
  reset role; update public.guild_reservations set status='canceled' where id=pg_temp.id(410); set local role authenticated;
  if pg_temp.le(t) is distinct from nao or pg_temp.lista()->'tickets'<>'[]' then raise exception 'FAIL 2: saiu para ler'; end if;
  -- Quando é ele quem denuncia, vê o próprio chamado como qualquer pessoa, sem ler por ele.
  meu:=(public.guild_message('chat_complaint',pg_temp.pedido(201,'Do ADM',505))->>'id')::uuid;
  perform pg_temp.entrar(3); perform public.guild_message('support_reply',jsonb_build_object('ticket_id',meu,'body','Vou ver','key',pg_temp.id(506)));
  perform pg_temp.entrar(2); j:=pg_temp.abrir(meu);
  if j->'messages'->0->>'author'<>'Administração' or j->'ticket'->'author'<>'null' or j->'ticket'->'author_email'<>'null' or j->'ticket'->'mine'<>'true' or pg_temp.le(meu) is distinct from nao or jsonb_array_length(pg_temp.lista()->'tickets')<>1 then raise exception 'FAIL 2: ADM que denunciou %',j; end if;
  -- Sem outra pessoa na administração: fica guardada, e quem denunciou sabe.
  reset role;
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent,status) values(pg_temp.id(411),pg_temp.id(201),pg_temp.id(4),pg_temp.id(104),current_date,false,'canceled');
  update auth.users set banned_until=now()+interval '1 day' where id in (select id from public.profiles where role in ('admin','super_admin') and id not in (pg_temp.id(2),pg_temp.id(4)));
  perform pg_temp.entrar(12); set local role authenticated;
  j:=public.guild_message('chat_complaint',pg_temp.pedido(201,'Sem ninguém',507));
  if j->'staffed'<>'false' or pg_temp.abrir((j->>'id')::uuid)->'ticket'->'complaint'->'staffed'<>'false' then raise exception 'FAIL 2: sem outro ADM'; end if;
  reset role; update auth.users set banned_until=null where id=pg_temp.id(3); set local role authenticated;
  if pg_temp.abrir((j->>'id')::uuid)->'ticket'->'complaint'->'staffed'<>'true' then raise exception 'FAIL 2: ADM voltou'; end if;
  perform pg_temp.entrar(3); perform pg_temp.confirmado((j->>'id')::uuid);
  if pg_temp.le((j->>'id')::uuid) is not null then raise exception 'FAIL 2: ADM que voltou não leu'; end if;
  reset role;
  raise notice 'PASS 2: ADM que participou não vê nem atende; sem outro ADM, a denúncia espera';
end $$;
rollback to limpo;

-- 3. Quem já saiu, contrato cancelado, fila de espera, limite por dia e título longo.
do $$
declare n int; m bigint; t uuid; j jsonb;
begin
  insert into public.guild_waitlist(mission_id,owner_id,character_id) values(pg_temp.id(201),pg_temp.id(14),pg_temp.id(114));
  update public.guild_missions set title=repeat('T',120) where id=pg_temp.id(201);
  perform pg_temp.tudo();
  insert into public.guild_chat_messages(mission_id,author_id,character_id,body,client_key) select pg_temp.id(201),pg_temp.id(11),pg_temp.id(111),'m'||g,pg_temp.id(500+g) from generate_series(1,31) g;
  select max(id) into m from public.guild_chat_messages;
  perform pg_temp.entrar(1); set local role authenticated; perform public.guild_edit('mission_cancel',jsonb_build_object('id',pg_temp.id(201),'reason','F'));
  perform pg_temp.entrar(12);
  t:=(public.guild_message('chat_complaint',pg_temp.pedido(201,'Depois',601,m))->>'id')::uuid;
  if length(pg_temp.abrir(t)->'ticket'->>'subject')<>120 then raise exception 'FAIL 3: assunto'; end if;
  if pg_temp.ler(201) is distinct from 'Só quem participa deste contrato vê a conversa' then raise exception 'FAIL 3: a denúncia devolveu a leitura'; end if;
  perform pg_temp.entrar(14);
  if pg_temp.err('chat_complaint',pg_temp.pedido(201,'x',602)) is distinct from 'Só quem participou deste contrato denuncia a conversa' then raise exception 'FAIL 3: fila denunciou'; end if;
  perform pg_temp.entrar(1);
  if pg_temp.err('chat_complaint',pg_temp.pedido(201,'Mestre',603)) is not null then raise exception 'FAIL 3: mestre'; end if;
  perform pg_temp.entrar(3); j:=pg_temp.denuncia(t);
  if jsonb_array_length(j->'messages')<>30 or j->'next'<>j->'messages'->-1->'id' or jsonb_array_length(pg_temp.denuncia(t,(j->>'next')::bigint)->'messages')<>1 or pg_temp.denuncia(t,(j->>'next')::bigint)->'next'<>'null' then raise exception 'FAIL 3: páginas'; end if;
  perform pg_temp.entrar(12);
  for n in 611..614 loop perform public.guild_message('chat_complaint',pg_temp.pedido(201,'d'||n,n)); end loop;
  if pg_temp.err('chat_complaint',pg_temp.pedido(201,'x',615)) not like 'Você já fez 5 denúncias%' or pg_temp.err('chat_complaint',pg_temp.pedido(201,'d614',614)) is not null then raise exception 'FAIL 3: limite'; end if;
  -- Chamados comuns não tiram o direito de denunciar.
  perform pg_temp.entrar(13);
  for n in 621..625 loop perform public.guild_message('support_open',jsonb_build_object('subject','S','body','B','key',pg_temp.id(n))); end loop;
  if pg_temp.err('chat_complaint',pg_temp.pedido(201,'x',626)) is not null then raise exception 'FAIL 3: barrada pelos chamados'; end if;
  reset role;
  raise notice 'PASS 3: quem saiu denuncia sem voltar a ler; limite por dia; páginas';
end $$;
rollback to limpo;

-- 4. Registro de leitura: um por período, consultável e imutável.
do $$
declare t uuid; j jsonb; n int; cmd text; falta text:='Registre a leitura para abrir esta conversa';
begin
  perform pg_temp.tudo(); perform pg_temp.entrar(11); set local role authenticated;
  t:=(public.guild_message('chat_complaint',pg_temp.pedido(201,'x',501))->>'id')::uuid;
  perform pg_temp.entrar(2);
  -- Ver o chamado não é ler a conversa.
  perform pg_temp.abrir(t);
  if pg_temp.registro(t)<>'{"reads":[],"next":null}' or pg_temp.linhas()<>0 then raise exception 'FAIL 4: chamado registrou'; end if;
  -- Sem registro, ou com um vencido, a conversa não abre.
  if pg_temp.le(t) is distinct from falta then raise exception 'FAIL 4: leu sem registro'; end if;
  perform pg_temp.confirmado(t,'15 minutes 1 second');
  if pg_temp.le(t) is distinct from falta then raise exception 'FAIL 4: registro vencido'; end if;
  -- Registrar não devolve conteúdo, e cinco vezes seguidas são uma linha (duas, se o período virar).
  for n in 1..5 loop j:=public.guild_message('complaint_read',jsonb_build_object('ticket_id',t)); end loop;
  if (select string_agg(k,',' order by k) from jsonb_object_keys(j) k)<>'ok,until' or (j->>'until')::timestamptz not between now() and clock_timestamp()+interval '15 minutes' then raise exception 'FAIL 4: resposta %',j; end if;
  if pg_temp.linhas()-1 not between 1 and 2 then raise exception 'FAIL 4: % linhas',pg_temp.linhas(); end if;
  -- O registro desta mesma transação ainda pode ser desfeito, e por isso não abre a conversa.
  if pg_temp.le(t) is distinct from falta then raise exception 'FAIL 4: leu com registro não confirmado'; end if;
  perform pg_temp.confirmado(t,'14 minutes');
  if pg_temp.le(t) is not null then raise exception 'FAIL 4: registro confirmado'; end if;
  j:=pg_temp.registro(t)->'reads'->0;
  if j->>'reader'<>'Conta 2' or j->>'reader_email' is distinct from 'd1-2@example.invalid' or j->'mine'<>'true' or (j->>'ticket_id')::uuid<>t or j->>'read_at' is null or j->>'mission'<>'M201' then raise exception 'FAIL 4: registro %',j; end if;
  n:=pg_temp.linhas(); perform pg_temp.entrar(3); perform pg_temp.denuncia(t);
  if pg_temp.linhas()=n or pg_temp.registro()->'reads'->0->>'reader'<>'Conta 3' then raise exception 'FAIL 4: outra pessoa'; end if;
  reset role;
  insert into public.guild_complaint_reads(ticket_id,reader_id,period) select t,pg_temp.id(2),now()-make_interval(hours=>g) from generate_series(1,30) g;
  perform pg_temp.entrar(4); set local role authenticated; j:=pg_temp.registro();
  if jsonb_array_length(j->'reads')<>30 or j->'next'<>j->'reads'->-1->'id' or jsonb_array_length(public.guild_complaint_reads(null,(j->>'next')::bigint)->'reads')<2 then raise exception 'FAIL 4: páginas'; end if;
  foreach n in array array[1,11,12] loop
    perform pg_temp.entrar(n);
    begin perform pg_temp.registro(); raise exception 'FAIL 4: conta % consultou',n;
    exception when raise_exception then if sqlerrm<>'Acesso administrativo necessário' then raise; end if; end;
  end loop;
  reset role;
  foreach cmd in array array['update public.guild_complaint_reads set read_at=now()','delete from public.guild_complaint_reads','truncate public.guild_complaint_reads'] loop
    begin execute cmd; raise exception 'FAIL 4: aceitou %',cmd;
    exception when raise_exception then if sqlerrm<>'O registro de leitura não pode ser alterado nem apagado' then raise; end if; end;
  end loop;
  begin delete from public.guild_support_tickets where id=t; raise exception 'FAIL 4: apagou o chamado';
  exception when foreign_key_violation then null; end;
  raise notice 'PASS 4: registro agrupado, consultável só pela administração e imutável';
end $$;
rollback to limpo;

-- 5. Permissões, com tudo ligado.
do $$
declare f regprocedure; t text; cmd text; quem text; total int:=0;
begin
  perform pg_temp.tudo();
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in ('private'::regnamespace,'public'::regnamespace) and p.proname ~ '^guild_(complaint|ticket_)' loop
    total:=total+1;
    if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef=(p.pronamespace='private'::regnamespace) and p.proconfig=array['search_path=""'])
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0)
       or has_function_privilege('anon',f,'EXECUTE')
       or has_function_privilege('authenticated',f,'EXECUTE')<>((select proname from pg_proc where oid=f)::text ~ '^guild_complaint_(chat|reads)$') then raise exception 'FAIL 5: %',f; end if;
  end loop;
  if total<>14 then raise exception 'FAIL 5: % funções',total; end if;
  foreach t in array array['guild_complaints','guild_complaint_reads'] loop
    if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then raise exception 'FAIL 5: %',t; end if;
    foreach quem in array array['anon','authenticated','service_role'] loop
      foreach cmd in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE'] loop
        if has_table_privilege(quem,'public.'||t,cmd) then raise exception 'FAIL 5: % em % por %',cmd,t,quem; end if;
      end loop;
    end loop;
  end loop;
  perform set_config('request.jwt.claims','{}',true); set local role authenticated;
  if pg_temp.le(pg_temp.id(1)) is distinct from 'Acesso não autorizado' or pg_temp.err('chat_complaint','{}') is distinct from 'Acesso não autorizado' then raise exception 'FAIL 5: sem login'; end if;
  reset role;
  raise notice 'PASS 5: search_path vazio, permissões e nenhum acesso direto às tabelas';
end $$;

rollback;
