-- Ciclo 9, mensagens: executar em banco local/de teste com a migração 20261230120000 aplicada
-- (psql -v ON_ERROR_STOP=1 -f ...), com ou sem a do MFA. Não executar em produção.
-- Contas e textos fictícios; tudo é revertido no fim. As corridas entre duas sessões não
-- cabem numa transação só: aqui se testam a trava, a chave única e a regra.
begin;
set constraints all immediate;
-- Ponto de partida da entrega, mesmo num banco com funções já ligadas. Desfeito no fim.
update private.guild_features set enabled=false;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c9000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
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
$$ select string_agg(message||'>'||coalesce(right(target_id::text,3),'-'),'|' order by message) from public.guild_notifications where owner_id=('c9000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid and kind='notice' $$;
create function pg_temp.envelhecer() returns void language sql security definer as $$
  update public.guild_chat_messages set created_at=created_at-interval '61 seconds';
  update public.guild_support_messages set created_at=created_at-interval '61 seconds' $$;

-- 1 e 5 mestres, 2 e 4 ADM, 3 Super ADM, 11 a 14 jogadores. Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c9-'||n||'@example.invalid','authenticated','authenticated',now(),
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

-- 0. Tudo desligado na entrega.
do $$
declare a text; quem int; antes bigint;
begin
  select count(*) into antes from public.guild_events;
  foreach quem in array array[1,2,3,11] loop
    perform pg_temp.entrar(quem); set local role authenticated;
    if public.guild_features()->'contract_chat' is distinct from 'false' or public.guild_features()->'support' is distinct from 'false' then raise exception 'FAIL 0: veio ligada'; end if;
    foreach a in array array['chat_send','chat_delete','support_open','support_reply','support_close','support_delete'] loop
      if pg_temp.err(a,'{}') is distinct from 'Esta função ainda não está disponível' then raise exception 'FAIL 0: % ligada',a; end if;
    end loop;
    if pg_temp.err('outra','{}') is distinct from 'Operação desconhecida' or pg_temp.err(null,'{}') is distinct from 'Operação desconhecida' then raise exception 'FAIL 0: ação desconhecida'; end if;
    if pg_temp.ler(201) is distinct from 'Esta função ainda não está disponível' or pg_temp.chamado(pg_temp.id(1)) is distinct from 'Esta função ainda não está disponível' then raise exception 'FAIL 0: leitura'; end if;
    begin
      perform pg_temp.lista(); raise exception 'FAIL 0: lista ligada';
    exception when raise_exception then if sqlerrm<>'Esta função ainda não está disponível' then raise; end if; end;
    reset role;
  end loop;
  -- Um interruptor não liga o outro.
  perform pg_temp.ligar('support'); perform pg_temp.entrar(11); set local role authenticated;
  if pg_temp.ler(201) is distinct from 'Esta função ainda não está disponível' then raise exception 'FAIL 0: conversa ligada junto'; end if;
  reset role; perform pg_temp.ligar('support',false),pg_temp.ligar('contract_chat'); set local role authenticated;
  if pg_temp.err('support_open','{}') is distinct from 'Esta função ainda não está disponível' then raise exception 'FAIL 0: chamado ligado junto'; end if;
  reset role;
  if exists(select 1 from public.guild_notifications) or antes<>(select count(*) from public.guild_events) then raise exception 'FAIL 0: deixou rastro'; end if;
  raise notice 'PASS 0: as duas funções vêm desligadas e nada fica gravado';
end $$;
rollback to limpo;

-- 1. Conversa: quem lê, quem escreve e o que aparece.
do $$
declare fora text:='Só quem participa deste contrato vê a conversa'; n int; j jsonb; antes bigint;
begin
  select count(*) into antes from public.guild_events;
  perform pg_temp.ligar('contract_chat');
  perform pg_temp.entrar(11); set local role authenticated;
  if pg_temp.falar(201,E' Oi,\nmesa \n',501) is not null then raise exception 'FAIL 1: jogador não escreveu'; end if;
  perform pg_temp.entrar(1);
  if pg_temp.falar(201,'Boa noite',502) is not null then raise exception 'FAIL 1: mestre não escreveu'; end if;
  j:=pg_temp.conversa(pg_temp.id(201));
  if j->>'access'<>'write' or j->'next'<>'null' or j->'deleted'<>'[]' or jsonb_array_length(j->'messages')<>2
     or (select string_agg(concat_ws('/',v->>'author',v->>'from_gm',v->>'mine',v->>'body'),'|' order by o) from jsonb_array_elements(j->'messages') with ordinality x(v,o)) is distinct from E'Conta 1/true/true/Boa noite|P11/false/false/Oi,\nmesa' then raise exception 'FAIL 1: %',j; end if;
  -- Nada que identifique a conta do jogador.
  if j::text ~ 'Conta 11|c9000000|@' or (select string_agg(k,',' order by k) from jsonb_object_keys(j->'messages'->0) k)<>'author,body,created_at,deleted_at,from_gm,id,mine' then raise exception 'FAIL 1: vazou a conta: %',j; end if;
  -- Sem reserva não lê: outro jogador, outro mestre, ADM e Super ADM.
  foreach n in array array[14,5,2,3] loop
    perform pg_temp.entrar(n);
    if pg_temp.ler(201) is distinct from fora or pg_temp.falar(201,'x',510+n) is distinct from fora then raise exception 'FAIL 1: conta % entrou',n; end if;
  end loop;
  if pg_temp.ler(999) is distinct from fora or pg_temp.falar(999,'x',530) is distinct from fora then raise exception 'FAIL 1: contrato inexistente'; end if;
  perform pg_temp.entrar(11);
  if pg_temp.ler(202) is distinct from fora then raise exception 'FAIL 1: leu contrato sem reserva'; end if;
  -- O ADM com reserva participa como jogador.
  reset role;
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values(pg_temp.id(410),pg_temp.id(201),pg_temp.id(2),pg_temp.id(102),current_date,false);
  perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.ler(201)<>'write' or pg_temp.falar(201,'Eu vou',531) is not null or pg_temp.conversa(pg_temp.id(201))->'messages'->0->>'author'<>'P2' then raise exception 'FAIL 1: ADM com reserva'; end if;
  reset role;
  if antes<>(select count(*) from public.guild_events) then raise exception 'FAIL 1: a administração veria nos eventos quem conversa'; end if;
  -- Mestre que perdeu o cargo não entra mais, nem recebe aviso; conta suspensa também não.
  perform set_config('request.jwt.claims','{}',true);
  update public.profiles set role='player' where id=pg_temp.id(1);
  perform pg_temp.entrar(1); set local role authenticated;
  if pg_temp.ler(201) is distinct from fora then raise exception 'FAIL 1: ex-mestre'; end if;
  reset role; delete from public.guild_notifications; perform pg_temp.entrar(11); set local role authenticated;
  if pg_temp.falar(201,'Cadê o mestre?',533) is not null or pg_temp.avisos(1) is not null or pg_temp.avisos(12) is null then raise exception 'FAIL 1: aviso ao ex-mestre'; end if;
  reset role; update auth.users set banned_until=now()+interval '1 day' where id=pg_temp.id(12);
  perform pg_temp.entrar(12); set local role authenticated;
  if pg_temp.ler(201) is distinct from 'Acesso não autorizado' or pg_temp.falar(201,'x',532) is distinct from 'Acesso não autorizado' then raise exception 'FAIL 1: conta suspensa'; end if;
  reset role;
  raise notice 'PASS 1: só inscritos e o mestre leem; o autor aparece pelo personagem';
end $$;
rollback to limpo;

-- 2. Quem cancela perde a leitura; contrato encerrado ou cancelado fica só para leitura.
do $$
declare fora text:='Só quem participa deste contrato vê a conversa'; fim text:='Este contrato terminou: a conversa fica só para leitura'; n int; msg bigint;
begin
  perform pg_temp.ligar('contract_chat');
  perform pg_temp.entrar(13); set local role authenticated;
  if pg_temp.falar(201,'Vou faltar',501) is not null then raise exception 'FAIL 2: envio'; end if;
  msg:=(pg_temp.conversa(pg_temp.id(201))->'messages'->0->>'id')::bigint;
  perform public.guild_action('cancel',jsonb_build_object('reservation_id',pg_temp.id(403)));
  if pg_temp.ler(201) is distinct from fora or pg_temp.falar(201,'x',502) is distinct from fora or pg_temp.err('chat_delete',jsonb_build_object('id',msg)) is distinct from fora then raise exception 'FAIL 2: cancelou e continuou lendo'; end if;
  perform pg_temp.entrar(11);
  if pg_temp.conversa(pg_temp.id(201))->'messages'->0->>'author' is distinct from 'P13' or pg_temp.falar(201,'Até lá',503) is not null then raise exception 'FAIL 2: a conversa mudou'; end if;
  msg:=(pg_temp.conversa(pg_temp.id(201))->'messages'->0->>'id')::bigint;
  reset role;
  update public.guild_missions set status='closed' where id=pg_temp.id(201);
  update public.guild_reservations set status=case when owner_id=pg_temp.id(11) then 'attended' else 'absent' end where mission_id=pg_temp.id(201) and status='reserved';
  set local role authenticated;
  foreach n in array array[1,11,12] loop
    perform pg_temp.entrar(n);
    if pg_temp.ler(201) is distinct from 'read' or pg_temp.falar(201,'x',510+n) is distinct from fim then raise exception 'FAIL 2: conta % no contrato encerrado',n; end if;
  end loop;
  perform pg_temp.entrar(11);
  if pg_temp.err('chat_delete',jsonb_build_object('id',msg)) is distinct from fim then raise exception 'FAIL 2: apagou depois do fim'; end if;
  -- A resposta que se perdeu antes do fim ainda é reconhecida pela chave.
  if pg_temp.falar(201,'Até lá',503) is not null then raise exception 'FAIL 2: reenvio'; end if;
  foreach n in array array[2,3,13,14] loop
    perform pg_temp.entrar(n);
    if pg_temp.ler(201) is distinct from fora then raise exception 'FAIL 2: conta % leu o encerrado',n; end if;
  end loop;
  -- Contrato cancelado: as reservas viram "canceled", então hoje só o mestre continua lendo.
  reset role;
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values(pg_temp.id(420),pg_temp.id(202),pg_temp.id(14),pg_temp.id(114),current_date,false);
  update public.guild_missions set booked=1 where id=pg_temp.id(202);
  perform pg_temp.entrar(14); set local role authenticated;
  if pg_temp.falar(202,'Oi',540) is not null then raise exception 'FAIL 2: 202'; end if;
  perform pg_temp.entrar(1); perform public.guild_edit('mission_cancel',jsonb_build_object('id',pg_temp.id(202),'reason','F'));
  if pg_temp.ler(202) is distinct from 'read' or pg_temp.falar(202,'x',541) is distinct from fim then raise exception 'FAIL 2: mestre no cancelado'; end if;
  perform pg_temp.entrar(14);
  if pg_temp.ler(202) is distinct from fora then raise exception 'FAIL 2: reserva cancelada'; end if;
  reset role;
  raise notice 'PASS 2: cancelamento tira a leitura; contrato terminado só se lê';
end $$;
rollback to limpo;

-- 3. Limites, chave de envio, páginas, avisos e mensagem apagada.
do $$
declare n int; j jsonb; k jsonb; x text; v text; invisivel text[]:=array[U&'\200B',U&'\00A0',U&' \FEFF\2060 ',U&'\200D',U&'\FE0F',U&'\3164',U&'\2800',U&'\+0E0020',U&'\202E\00AD']; aviso text:='Há mensagens novas na conversa de M201.>201';
begin
  perform pg_temp.ligar('contract_chat'); perform pg_temp.entrar(11); set local role authenticated;
  if pg_temp.falar(201,E' \n ',501) is distinct from 'Escreva a mensagem' or pg_temp.falar(201,null,501) is distinct from 'Escreva a mensagem' or pg_temp.falar(201,repeat('á',1001),501) is distinct from 'O limite é de 1000 caracteres' then raise exception 'FAIL 3: tamanho'; end if;
  if pg_temp.err('chat_send',jsonb_build_object('mission_id',pg_temp.id(201),'body','{"a":1}'::jsonb,'key',pg_temp.id(501))) is distinct from 'Escreva a mensagem' then raise exception 'FAIL 3: aceitou objeto'; end if;
  foreach v in array invisivel loop
    if pg_temp.falar(201,v,501) is distinct from 'Escreva a mensagem' then raise exception 'FAIL 3: aceitou só invisível: %',v::bytea; end if;
  end loop;
  if pg_temp.err('chat_send',jsonb_build_object('mission_id',pg_temp.id(201),'body','x')) is distinct from 'Envio sem chave: atualize a página e tente de novo' then raise exception 'FAIL 3: sem chave'; end if;
  j:=public.guild_message('chat_send',jsonb_build_object('mission_id',pg_temp.id(201),'body',repeat('á',1000),'key',pg_temp.id(501)));
  k:=public.guild_message('chat_send',jsonb_build_object('mission_id',pg_temp.id(201),'body',repeat('á',1000)||' ','key',pg_temp.id(501)));
  if j is distinct from k or jsonb_array_length(pg_temp.conversa(pg_temp.id(201))->'messages')<>1 then raise exception 'FAIL 3: clique duplo gravou duas'; end if;
  if pg_temp.falar(201,'outra',501) is distinct from 'Esta chave de envio já foi usada em outra mensagem' then raise exception 'FAIL 3: chave repetida'; end if;
  -- A mesma chave em outra conta é outra mensagem.
  perform pg_temp.entrar(12);
  if pg_temp.falar(201,'outra',501) is not null then raise exception 'FAIL 3: chave de outra conta'; end if;
  -- Um aviso por pessoa até ela ler; nunca para quem escreveu, nem para quem não participa.
  if pg_temp.avisos(1)<>aviso or pg_temp.avisos(13)<>aviso or pg_temp.avisos(11)<>aviso or pg_temp.avisos(12)<>aviso or concat(pg_temp.avisos(2),pg_temp.avisos(3),pg_temp.avisos(5),pg_temp.avisos(14))<>'' then raise exception 'FAIL 3: avisos'; end if;
  perform pg_temp.entrar(13); perform public.guild_extra('notifications_read','{}');
  perform pg_temp.entrar(12); perform pg_temp.falar(201,'mais uma',502);
  if pg_temp.avisos(13)<>aviso||'|'||aviso or pg_temp.avisos(1)<>aviso then raise exception 'FAIL 3: aviso depois de lido'; end if;
  -- Apagar: só a própria, uma vez, sem mostrar o texto. A hora não muda.
  k:=jsonb_build_object('id',j->'id');
  if pg_temp.err('chat_delete',k) is distinct from 'Mensagem não encontrada' then raise exception 'FAIL 3: apagou a de outra pessoa'; end if;
  perform pg_temp.entrar(1);
  if pg_temp.err('chat_delete',k) is distinct from 'Mensagem não encontrada' then raise exception 'FAIL 3: mestre apagou a do jogador'; end if;
  perform pg_temp.entrar(11);
  if pg_temp.err('chat_delete',k) is not null then raise exception 'FAIL 3: não apagou'; end if;
  x:=pg_temp.conversa(pg_temp.id(201))->'messages'->-1->>'deleted_at';
  if x is null or pg_temp.conversa(pg_temp.id(201))->'messages'->-1->'body'<>'null' or pg_temp.conversa(pg_temp.id(201))::text like '%ááá%' then raise exception 'FAIL 3: texto apagado aparece'; end if;
  if pg_temp.err('chat_delete',k) is not null or pg_temp.conversa(pg_temp.id(201))->'messages'->-1->>'deleted_at'<>x then raise exception 'FAIL 3: apagou de novo'; end if;
  if pg_temp.conversa(pg_temp.id(201))->'deleted' is distinct from jsonb_build_array(j->'id') then raise exception 'FAIL 3: apagadas'; end if;
  -- Dez por minuto, contando a apagada; a repetição da chave não conta nem é barrada.
  for n in 601..609 loop if pg_temp.falar(201,'m'||n,n) is not null then raise exception 'FAIL 3: envio %',n; end if; end loop;
  if pg_temp.falar(201,'demais',610) is distinct from 'Muitas mensagens em pouco tempo. Espere um minuto e tente de novo.' or pg_temp.falar(201,'m609',609) is not null then raise exception 'FAIL 3: frequência'; end if;
  perform pg_temp.envelhecer();
  for n in 611..620 loop if pg_temp.falar(201,'m'||n,n) is not null then raise exception 'FAIL 3: envio %',n; end if; end loop;
  perform pg_temp.envelhecer();
  for n in 621..629 loop if pg_temp.falar(201,'m'||n,n) is not null then raise exception 'FAIL 3: envio %',n; end if; end loop;
  -- 31 mensagens: 30 e 1, sem repetir nem pular. Exatamente 30 não promete outra página.
  j:=pg_temp.conversa(pg_temp.id(201)); k:=pg_temp.conversa(pg_temp.id(201),(j->>'next')::bigint);
  if jsonb_array_length(j->'messages')<>30 or j->'next'<>j->'messages'->-1->'id' or jsonb_array_length(k->'messages')<>1 or k->'next'<>'null' or (k->'messages'->0->>'id')::bigint>=(j->>'next')::bigint then raise exception 'FAIL 3: páginas'; end if;
  -- A primeira de todas foi apagada: já saiu da página nova, mas o número dela continua vindo.
  if j->'deleted'<>jsonb_build_array(k->'messages'->0->'id') or k->'deleted'<>'[]' then raise exception 'FAIL 3: apagada antiga'; end if;
  k:=pg_temp.conversa(pg_temp.id(201),(j->'messages'->0->>'id')::bigint);
  if jsonb_array_length(k->'messages')<>30 or k->'next'<>'null' then raise exception 'FAIL 3: página exata'; end if;
  -- Emoji composto, sozinho ou no texto, passa e volta igual.
  perform pg_temp.entrar(13); n:=700;
  foreach v in array array[U&'\+01F468\200D\+01F469\200D\+01F467',U&'\2764\FE0F',U&'Oi\00A0\+01F3F3\FE0F\200D\+01F308!'] loop
    n:=n+1;
    if pg_temp.falar(201,v,n) is not null or pg_temp.conversa(pg_temp.id(201))->'messages'->0->>'body' is distinct from v then raise exception 'FAIL 3: emoji %',v; end if;
  end loop;
  reset role;
  raise notice 'PASS 3: tamanho, frequência, chave, páginas, avisos e mensagem apagada';
end $$;
rollback to limpo;

-- 4. Chamados: quem lê, resposta, encerramento e reabertura.
do $$
declare t uuid; n int; j jsonb; nao text:='Chamado não encontrado'; num text; m bigint;
begin
  perform pg_temp.ligar('support'); perform pg_temp.entrar(11); set local role authenticated;
  j:=jsonb_build_object('subject',' Cobrança ','body','Paguei e não entrou','key',pg_temp.id(501));
  t:=(public.guild_message('support_open',j)->>'id')::uuid;
  if (public.guild_message('support_open',j)->>'id')::uuid<>t or jsonb_array_length(pg_temp.lista()->'tickets')<>1 then raise exception 'FAIL 4: clique duplo abriu dois'; end if;
  if pg_temp.err('support_open',j||'{"subject":"Outro"}') is distinct from 'Esta chave de envio já foi usada em outra mensagem' then raise exception 'FAIL 4: chave'; end if;
  if pg_temp.err('support_open',j||'{"subject":" "}') is distinct from 'Escreva o assunto' or pg_temp.err('support_open',j||jsonb_build_object('subject',U&'\200B')) is distinct from 'Escreva o assunto' or pg_temp.err('support_open',j||jsonb_build_object('subject',repeat('a',121))) is distinct from 'O limite é de 120 caracteres' or pg_temp.err('support_open',j||jsonb_build_object('body',repeat('a',4001))) is distinct from 'O limite é de 4000 caracteres' then raise exception 'FAIL 4: tamanho'; end if;
  num:=pg_temp.abrir(t)->'ticket'->>'number';
  -- Avisa a administração, e só ela. Sem o assunto e sem target_id.
  if pg_temp.avisos(2) is distinct from 'O chamado nº '||num||' espera resposta da administração.>-' or pg_temp.avisos(3) is null or pg_temp.avisos(4) is null or concat(pg_temp.avisos(1),pg_temp.avisos(5),pg_temp.avisos(11),pg_temp.avisos(12))<>'' then raise exception 'FAIL 4: aviso de abertura'; end if;
  -- Mestre e outros jogadores não leem, não respondem, não encerram e não veem na lista.
  foreach n in array array[1,5,12] loop
    perform pg_temp.entrar(n);
    if pg_temp.chamado(t) is distinct from nao or pg_temp.err('support_reply',jsonb_build_object('ticket_id',t,'body','x','key',pg_temp.id(510))) is distinct from nao or pg_temp.err('support_close',jsonb_build_object('ticket_id',t)) is distinct from nao or pg_temp.lista() is distinct from '{"tickets":[],"next":null}' then raise exception 'FAIL 4: conta % entrou',n; end if;
  end loop;
  perform pg_temp.entrar(3);
  if pg_temp.chamado(t)<>'open' or pg_temp.lista('open')->'tickets'->0->>'author'<>'Conta 11' then raise exception 'FAIL 4: Super ADM não leu'; end if;
  perform pg_temp.entrar(2); perform public.guild_message('support_reply',jsonb_build_object('ticket_id',t,'body','Vou ver','key',pg_temp.id(502)));
  -- Quem abriu não descobre qual conta respondeu.
  perform pg_temp.entrar(11); j:=pg_temp.abrir(t);
  if j->'messages'->0->>'author'<>'Administração' or j->'messages'->0->>'body'<>'Vou ver' or j::text ~ 'Conta 2|c9000000-0000-4000-8000-00000000000|@' or j->'ticket'->'answered'<>'true' or j->'ticket'->'author'<>'null' or j->'ticket'->>'subject'<>'Cobrança' then raise exception 'FAIL 4: %',j; end if;
  if pg_temp.avisos(11) is distinct from 'A administração respondeu ao seu chamado nº '||num||': Cobrança>-' then raise exception 'FAIL 4: aviso da resposta: %',pg_temp.avisos(11); end if;
  m:=(j->'messages'->0->>'id')::bigint;
  if pg_temp.err('support_delete',jsonb_build_object('id',m)) is distinct from 'Mensagem não encontrada' then raise exception 'FAIL 4: apagou a da administração'; end if;
  -- Encerrado: a administração não responde; quem abriu reabre respondendo.
  perform pg_temp.entrar(4);
  if pg_temp.err('support_delete',jsonb_build_object('id',m)) is distinct from 'Mensagem não encontrada' then raise exception 'FAIL 4: ADM apagou a de outro ADM'; end if;
  if pg_temp.err('support_close',jsonb_build_object('ticket_id',t)) is not null or pg_temp.err('support_close',jsonb_build_object('ticket_id',t)) is not null or pg_temp.chamado(t)<>'closed' then raise exception 'FAIL 4: encerrar'; end if;
  if pg_temp.err('support_reply',jsonb_build_object('ticket_id',t,'body','x','key',pg_temp.id(503))) is distinct from 'Este chamado foi encerrado: só quem abriu pode reabrir' then raise exception 'FAIL 4: respondeu encerrado'; end if;
  if pg_temp.avisos(11) not like '%Seu chamado nº '||num||' foi encerrado. Para reabrir, responda nele.>-' then raise exception 'FAIL 4: aviso do fim'; end if;
  if jsonb_array_length(pg_temp.lista('open')->'tickets')<>0 or jsonb_array_length(pg_temp.lista('closed')->'tickets')<>1 then raise exception 'FAIL 4: filtro'; end if;
  perform pg_temp.entrar(11);
  if pg_temp.err('support_reply',jsonb_build_object('ticket_id',t,'body','Ainda não','key',pg_temp.id(504))) is not null or pg_temp.chamado(t)<>'open' or pg_temp.abrir(t)->'ticket'->'answered'<>'false' then raise exception 'FAIL 4: reabrir'; end if;
  if pg_temp.avisos(2) like '%|%' then raise exception 'FAIL 4: aviso repetido antes de ler'; end if;
  if pg_temp.err('support_delete',jsonb_build_object('id',pg_temp.abrir(t)->'messages'->0->'id')) is not null or pg_temp.abrir(t)->'messages'->0->'body'<>'null' or pg_temp.abrir(t)->'messages'->0->>'deleted_at' is null or pg_temp.abrir(t)->'ticket'->'answered'<>'true' then raise exception 'FAIL 4: apagar'; end if;
  if pg_temp.abrir(t)->'deleted' is distinct from jsonb_build_array(pg_temp.abrir(t)->'messages'->0->'id') then raise exception 'FAIL 4: apagadas'; end if;
  if pg_temp.err('support_close',jsonb_build_object('ticket_id',t)) is not null or pg_temp.chamado(t)<>'closed' then raise exception 'FAIL 4: quem abriu não encerrou'; end if;
  -- ADM que perde o cargo perde a leitura e não apaga mais o que respondeu.
  reset role; perform set_config('request.jwt.claims','{}',true); update public.profiles set role='gm' where id=pg_temp.id(2);
  perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.chamado(t) is distinct from nao or pg_temp.err('support_delete',jsonb_build_object('id',m)) is distinct from 'Mensagem não encontrada' then raise exception 'FAIL 4: ex-ADM'; end if;
  reset role;
  raise notice 'PASS 4: só quem abriu e a administração leem; encerrar, reabrir e apagar';
end $$;
rollback to limpo;

-- 5. Chamados: limites e páginas.
do $$
declare t uuid; n int; j jsonb; k jsonb;
begin
  perform pg_temp.ligar('support'); perform pg_temp.entrar(11); set local role authenticated;
  for n in 501..505 loop t:=(public.guild_message('support_open',jsonb_build_object('subject','S'||n,'body','x','key',pg_temp.id(n)))->>'id')::uuid; end loop;
  if pg_temp.err('support_open',jsonb_build_object('subject','S','body','x','key',pg_temp.id(506))) is distinct from 'Você já abriu 5 chamados nas últimas 24 horas. Continue por um deles.' then raise exception 'FAIL 5: sexto chamado'; end if;
  perform pg_temp.envelhecer();
  for n in 601..610 loop perform public.guild_message('support_reply',jsonb_build_object('ticket_id',t,'body','r'||n,'key',pg_temp.id(n))); end loop;
  if pg_temp.err('support_reply',jsonb_build_object('ticket_id',t,'body','r','key',pg_temp.id(611))) is distinct from 'Muitas mensagens em pouco tempo. Espere um minuto e tente de novo.' then raise exception 'FAIL 5: frequência'; end if;
  if pg_temp.err('support_reply',jsonb_build_object('ticket_id',t,'body','r610','key',pg_temp.id(610))) is not null or pg_temp.err('support_reply',jsonb_build_object('ticket_id',t,'body','r','key',pg_temp.id(610))) is distinct from 'Esta chave de envio já foi usada em outra mensagem' then raise exception 'FAIL 5: chave'; end if;
  reset role;
  insert into public.guild_support_messages(ticket_id,author_id,from_staff,body,client_key) select t,pg_temp.id(11),false,'h',pg_temp.id(g) from generate_series(701,725) g;
  insert into public.guild_support_tickets(owner_id,subject) select pg_temp.id(12),'H' from generate_series(1,30);
  perform pg_temp.entrar(2); set local role authenticated;
  j:=pg_temp.abrir(t); k:=pg_temp.abrir(t,(j->>'next')::bigint);
  if jsonb_array_length(j->'messages')<>30 or jsonb_array_length(k->'messages')<>6 or k->'next'<>'null' then raise exception 'FAIL 5: páginas da conversa'; end if;
  j:=pg_temp.lista(null); k:=pg_temp.lista(null,(j->>'next')::bigint);
  if jsonb_array_length(j->'tickets')<>30 or j->'next'<>j->'tickets'->-1->'number' or jsonb_array_length(k->'tickets')<>5 then raise exception 'FAIL 5: páginas da lista'; end if;
  begin
    perform pg_temp.lista('x'); raise exception 'FAIL 5: situação';
  exception when raise_exception then if sqlerrm<>'Situação inválida' then raise; end if; end;
  reset role;
  raise notice 'PASS 5: limites de chamados e páginas';
end $$;
rollback to limpo;

-- 6. Permissões: nenhuma leitura ou gravação direta, com tudo ligado.
do $$
declare f regprocedure; t text; cmd text; n int; total int:=0; aberta text:='^guild_(message|chat|support_tickets|support_ticket)$';
begin
  perform pg_temp.ligar('contract_chat'),pg_temp.ligar('support');
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in ('private'::regnamespace,'public'::regnamespace) and p.proname ~ '^guild_(message|chat|support)' loop
    total:=total+1;
    if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef=(p.pronamespace='private'::regnamespace) and p.proconfig=array['search_path=""'])
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0)
       or has_function_privilege('anon',f,'EXECUTE')
       or has_function_privilege('authenticated',f,'EXECUTE')<>((select proname from pg_proc where oid=f)::text ~ aberta) then raise exception 'FAIL 6: % com search_path ou permissão errada',f; end if;
  end loop;
  if total<>13 then raise exception 'FAIL 6: % funções',total; end if;
  foreach t in array array['guild_chat_messages','guild_support_tickets','guild_support_messages'] loop
    if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then raise exception 'FAIL 6: %',t; end if;
    foreach cmd in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE'] loop
      if has_table_privilege('anon','public.'||t,cmd) or has_table_privilege('authenticated','public.'||t,cmd) or has_table_privilege('service_role','public.'||t,cmd) then raise exception 'FAIL 6: % em %',cmd,t; end if;
    end loop;
    foreach n in array array[1,3,11] loop
      perform pg_temp.entrar(n); set local role authenticated;
      begin
        execute format('select 1 from public.%I',t); raise exception 'FAIL 6: conta % leu % direto',n,t;
      exception when insufficient_privilege then null; end;
      reset role;
    end loop;
  end loop;
  perform set_config('request.jwt.claims','{}',true); set local role authenticated;
  if pg_temp.err('chat_send','{}') is distinct from 'Acesso não autorizado' or pg_temp.ler(201) is distinct from 'Acesso não autorizado' or pg_temp.chamado(pg_temp.id(1)) is distinct from 'Acesso não autorizado' then raise exception 'FAIL 6: sem login'; end if;
  reset role;
  raise notice 'PASS 6: search_path vazio, permissões e nenhum acesso direto às tabelas';
end $$;

rollback;
