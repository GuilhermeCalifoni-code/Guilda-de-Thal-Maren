-- Ciclo 6, economia: executar em banco local/de teste com a migração 20261225124603 aplicada
-- (psql -v ON_ERROR_STOP=1 -f ...), com ou sem a do MFA. Não executar em produção.
-- Contas fictícias; tudo é revertido no fim. As corridas entre duas sessões não cabem
-- numa transação só: aqui se testa a regra.
begin;
set constraints all immediate;
-- Ponto de partida da entrega, mesmo num banco com funções já ligadas. Desfeito no fim.
update private.guild_features set enabled=false;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c6000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal1')::text,true) $$;
-- Devolve o texto do erro, ou null se a chamada foi aceita.
create function pg_temp.err(a text,b jsonb) returns text language plpgsql as $$
begin
  perform public.guild_action(a,b);
  return null;
exception when others then return sqlerrm;
end $$;
create function pg_temp.comprar(item int,personagem int,preco bigint) returns uuid language sql as
$$ select (public.guild_action('buy',jsonb_build_object('item_id',pg_temp.id(item),'character_id',pg_temp.id(personagem),'expected_price_cp',preco))->>'id')::uuid $$;
create function pg_temp.devolver(compra uuid) returns text language sql as
$$ select pg_temp.err('purchase_refund',jsonb_build_object('purchase_id',compra)) $$;
-- Leituras sem a segurança por linha, para conferir o resultado.
-- ouro/estoque/quantidade na mochila
create function pg_temp.estado(personagem int,item int) returns text language sql security definer as $$
 select c.gold_cp||'/'||i.stock||'/'||coalesce((select quantity from public.guild_inventory v where v.character_id=c.id and v.item_id=i.id),0)
 from public.guild_characters c,public.guild_items i
 where c.id=('c6000000-0000-4000-8000-'||lpad(personagem::text,12,'0'))::uuid and i.id=('c6000000-0000-4000-8000-'||lpad(item::text,12,'0'))::uuid $$;
create function pg_temp.linhas(personagem int) returns int language sql security definer as
$$ select count(*)::int from public.guild_ledger where character_id=('c6000000-0000-4000-8000-'||lpad(personagem::text,12,'0'))::uuid $$;
-- tipo:ouro>saldo:peg>saldo da última linha
create function pg_temp.ultima(personagem int) returns text language sql security definer as
$$ select kind||':'||gold_delta_cp||'>'||gold_balance_cp||':'||peg_delta||'>'||peg_balance from public.guild_ledger where character_id=('c6000000-0000-4000-8000-'||lpad(personagem::text,12,'0'))::uuid order by id desc limit 1 $$;
create function pg_temp.referencia(personagem int) returns uuid language sql security definer as
$$ select reference_id from public.guild_ledger where character_id=('c6000000-0000-4000-8000-'||lpad(personagem::text,12,'0'))::uuid order by id desc limit 1 $$;

-- 1 mestre, 2 ADM, 11 a 14 jogadores. Personagem = jogador + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c6-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case n when 1 then 'gm' when 2 then 'admin' else 'player' end),
  jsonb_build_object('display_name','C6 '||n)
from unnest(array[1,2,11,12,13,14]) n;
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,gold_cp,peg)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro',case when n=13 then 0 else 10000 end,0 from unnest(array[11,12,13,14]) n;
insert into public.guild_items(id,name,category,price_cp,stock,discount) values
  (pg_temp.id(301),'Corda','Equipamentos',1005,5,10),
  (pg_temp.id(302),'Tocha','Equipamentos',100,1000000,0),
  (pg_temp.id(303),'Elmo','Armaduras',200,1,0);

do $$
declare n int;
begin
  if pg_temp.linhas(113)<>0 then raise exception 'FAIL 1: personagem zerado gerou linha'; end if;
  if pg_temp.ultima(111) is distinct from 'ajuste:10000>10000:0>0' then raise exception 'FAIL 1: criação com saldo: %',pg_temp.ultima(111); end if;
  -- Mudança manual, sem motivo; e mudança que não toca no saldo.
  update public.guild_characters set gold_cp=gold_cp-500,peg=peg+2 where id=pg_temp.id(114);
  if pg_temp.ultima(114) is distinct from 'ajuste:-500>9500:2>2' or pg_temp.referencia(114) is not null then raise exception 'FAIL 1: ajuste: %',pg_temp.ultima(114); end if;
  n:=pg_temp.linhas(114);
  update public.guild_characters set name='Novo nome',gold_cp=gold_cp,peg=peg where id=pg_temp.id(114);
  if pg_temp.linhas(114)<>n then raise exception 'FAIL 1: linha sem mudança de saldo'; end if;
  raise notice 'PASS 1: toda mudança de saldo gera linha; sem motivo é "ajuste"; saldo igual não gera';
end $$;

-- Interruptor da devolução: desligado na entrega. O bloco se desfaz no fim.
do $$
declare compra uuid; antes text; depois text;
begin
  perform pg_temp.entrar(11); set local role authenticated;
  if public.guild_features()->'purchase_refund' is distinct from 'false'::jsonb then raise exception 'FAIL 0: não veio desligada'; end if;
  compra:=pg_temp.comprar(301,111,905);
  if (select refund_until is null from public.guild_purchases where id=compra) is not true or pg_temp.ultima(111) is distinct from 'compra:-905>9095:0>0' then raise exception 'FAIL 0: compra com a devolução desligada'; end if;
  antes:=pg_temp.estado(111,301);
  if pg_temp.devolver(compra) is distinct from 'A devolução de compras ainda não está disponível' or pg_temp.estado(111,301) is distinct from antes then raise exception 'FAIL 0: devolveu desligada'; end if;
  reset role;
  if private.guild_feature('nao_existe') or private.guild_feature(null) then raise exception 'FAIL 0: nome desconhecido ligado'; end if;
  update private.guild_features set enabled=true,enabled_at=now() where name='purchase_refund';
  set local role authenticated;
  if public.guild_features()->'purchase_refund' is distinct from 'true'::jsonb then raise exception 'FAIL 0: não ligou'; end if;
  if pg_temp.devolver(compra) is distinct from 'Esta compra é anterior à regra de devolução' then raise exception 'FAIL 0: devolveu compra feita antes de ligar'; end if;
  compra:=pg_temp.comprar(301,111,905);
  reset role; update private.guild_features set enabled=false where name='purchase_refund'; set local role authenticated;
  if pg_temp.devolver(compra) is distinct from 'A devolução de compras ainda não está disponível' then raise exception 'FAIL 0: devolveu depois de desligar'; end if;
  perform set_config('request.jwt.claims','{}',true);
  begin
    perform public.guild_features();
    raise exception 'FAIL 0: interruptores sem login';
  exception when raise_exception then if sqlerrm<>'Acesso não autorizado' then raise; end if; end;
  raise exception using errcode='P0099';
exception when sqlstate 'P0099' then
  raise notice 'PASS 0: devolução desligada na entrega; ligar não alcança compra anterior; extrato ativo';
end $$;
update private.guild_features set enabled=true,enabled_at=now() where name='purchase_refund';

set local role authenticated;
do $$
declare compra uuid; antes text; n int; avisos int;
begin
  perform pg_temp.entrar(11);
  antes:=pg_temp.estado(111,301);
  compra:=pg_temp.comprar(301,111,905);
  if pg_temp.ultima(111) is distinct from 'compra:-905>9095:0>0' or pg_temp.referencia(111) is distinct from compra then raise exception 'FAIL 2: compra: %',pg_temp.ultima(111); end if;
  if (select refund_until=created_at+interval '24 hours' and refunded_at is null from public.guild_purchases where id=compra) is not true then raise exception 'FAIL 2: prazo'; end if;
  select count(*) into avisos from public.guild_notifications;
  if pg_temp.devolver(compra) is not null then raise exception 'FAIL 2: devolução recusada: %',pg_temp.devolver(compra); end if;
  if pg_temp.estado(111,301) is distinct from antes then raise exception 'FAIL 2: % virou %',antes,pg_temp.estado(111,301); end if;
  if pg_temp.ultima(111) is distinct from 'devolucao:905>10000:0>0' or pg_temp.referencia(111) is distinct from compra then raise exception 'FAIL 2: devolução: %',pg_temp.ultima(111); end if;
  if (select refunded_at is null from public.guild_purchases where id=compra) then raise exception 'FAIL 2: refunded_at'; end if;
  if (select count(*) from public.guild_notifications)<>avisos then raise exception 'FAIL 2: mensagem inesperada'; end if;
  n:=pg_temp.linhas(111);
  if pg_temp.devolver(compra) is distinct from 'Esta compra já foi devolvida' or pg_temp.linhas(111)<>n or pg_temp.estado(111,301) is distinct from antes then raise exception 'FAIL 2: devolveu duas vezes'; end if;
  -- Duas unidades: sai uma e a linha da mochila fica.
  compra:=pg_temp.comprar(301,111,905); perform pg_temp.comprar(301,111,905);
  if pg_temp.devolver(compra) is not null or pg_temp.estado(111,301) is distinct from '9095/4/1' then raise exception 'FAIL 2: duas unidades: %',pg_temp.estado(111,301); end if;
  raise notice 'PASS 2: devolução integral, uma vez, com extrato, estoque e mochila';
end $$;

do $$
declare compra uuid; estoque_cheio uuid;
begin
  perform pg_temp.entrar(11);
  compra:=pg_temp.comprar(303,111,200);
  perform pg_temp.entrar(12);
  if pg_temp.devolver(compra) is distinct from 'Compra não encontrada' then raise exception 'FAIL 3: compra alheia'; end if;
  perform pg_temp.entrar(2);
  if pg_temp.devolver(compra) is distinct from 'Compra não encontrada' then raise exception 'FAIL 3: ADM devolveu compra alheia'; end if;
  if pg_temp.devolver(null) is distinct from 'Compra não encontrada' then raise exception 'FAIL 3: sem id'; end if;
  perform set_config('request.jwt.claims','{}',true);
  if pg_temp.devolver(compra) is distinct from 'Acesso não autorizado' then raise exception 'FAIL 3: sem login'; end if;
  -- O último em estoque volta à venda.
  perform pg_temp.entrar(11);
  if pg_temp.devolver(compra) is not null or pg_temp.estado(111,303) not like '%/1/0' then raise exception 'FAIL 3: último em estoque'; end if;
  estoque_cheio:=pg_temp.comprar(302,111,100);
  perform set_config('c6.cheio',estoque_cheio::text,true);
  raise notice 'PASS 3: só o próprio jogador devolve a própria compra';
end $$;
reset role;

-- Estoque reposto até o máximo e ouro muito acima do que uma recompensa permite.
update public.guild_items set stock=1000000 where id=pg_temp.id(302);
update public.guild_characters set gold_cp=9000000000000 where id=pg_temp.id(111);
set local role authenticated;
do $$
begin
  perform pg_temp.entrar(11);
  if pg_temp.devolver(current_setting('c6.cheio')::uuid) is not null or pg_temp.estado(111,302) is distinct from '9000000000100/1000000/0' then raise exception 'FAIL 4: %',pg_temp.estado(111,302); end if;
  raise notice 'PASS 4: estoque no limite e ouro alto não quebram a devolução';
end $$;
reset role;

-- Compras do jogador 12: prazo, regra antiga, mochila e sessão.
insert into public.guild_purchases(id,owner_id,character_id,item_id,price_cp,created_at,refund_until)
select pg_temp.id(v.n),pg_temp.id(12),pg_temp.id(112),pg_temp.id(301),905,now()-v.idade,case when v.regra then now()-v.idade+interval '24 hours' end
from (values(401,interval '24 hours 1 second',true),(402,interval '1 hour',false),(403,interval '24 hours',true),(404,interval '3 hours',true),(405,interval '3 hours',true),(406,interval '3 hours',true)) v(n,idade,regra);
insert into public.guild_inventory values(pg_temp.id(112),pg_temp.id(301),3);
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty) values
  (pg_temp.id(201),pg_temp.id(1),'Antes','F',now()-interval '30 hours',60,6,1,1,2),
  (pg_temp.id(202),pg_temp.id(1),'Futura','F',now()+interval '1 hour',60,6,1,1,2),
  (pg_temp.id(203),pg_temp.id(1),'Durante','F',now()-interval '2 hours',60,6,1,1,2);
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent,status) values
  (pg_temp.id(501),pg_temp.id(201),pg_temp.id(12),pg_temp.id(112),current_date,false,'reserved'),
  (pg_temp.id(502),pg_temp.id(202),pg_temp.id(12),pg_temp.id(112),current_date,false,'reserved'),
  (pg_temp.id(503),pg_temp.id(203),pg_temp.id(12),pg_temp.id(112),current_date,false,'canceled');
create function pg_temp.sessao(situacao text) returns text language plpgsql as $$
begin
  update public.guild_reservations set status=situacao where id=pg_temp.id(503);
  perform pg_temp.entrar(12); set local role authenticated;
  return pg_temp.devolver(pg_temp.id(405));
end $$;
do $$
declare s text; m text; v record;
begin
  perform pg_temp.entrar(12); set local role authenticated;
  if pg_temp.devolver(pg_temp.id(401)) is distinct from 'O prazo de 24 horas para devolver esta compra terminou' then raise exception 'FAIL 5: prazo'; end if;
  if pg_temp.devolver(pg_temp.id(402)) is distinct from 'Esta compra é anterior à regra de devolução' then raise exception 'FAIL 5: compra antiga'; end if;
  reset role;
  foreach s in array array['reserved','attended','absent'] loop
    m:=pg_temp.sessao(s); reset role;
    if m is distinct from 'Esta compra não pode ser devolvida: P12 teve uma sessão durante ou depois dela' then raise exception 'FAIL 5: sessão % aceita: %',s,m; end if;
  end loop;
  -- Limites, com a compra feita há 3 horas: em andamento na compra (fim 1 minuto depois) e
  -- iniciada agora recusam; terminada na hora exata da compra ou a 1 minuto de começar, não.
  for v in select * from (values(interval '3 hours 59 minutes',60,true),(interval '0',60,true),(interval '4 hours',60,false),(interval '-1 minute',60,false)) x(atras,minutos,recusa) loop
    update public.guild_missions set starts_at=now()-v.atras,duration_minutes=v.minutos where id=pg_temp.id(203);
    begin
      m:=pg_temp.sessao('reserved');
      raise exception using errcode='P0099';
    exception when sqlstate 'P0099' then null; end;
    reset role;
    if (m is not null)<>v.recusa or m not like '%durante ou depois dela' then raise exception 'FAIL 5: limite %: %',v.atras,m; end if;
  end loop;
  update public.guild_missions set starts_at=now()-interval '2 hours' where id=pg_temp.id(203);
  -- Reserva cancelada, sessão futura e sessão anterior à compra não impedem.
  m:=pg_temp.sessao('canceled');
  if m is not null then raise exception 'FAIL 5: recusou: %',m; end if;
  if pg_temp.devolver(pg_temp.id(403)) is not null then raise exception 'FAIL 5: 24 horas exatas'; end if;
  if pg_temp.devolver(pg_temp.id(404)) is not null then raise exception 'FAIL 5: terceira unidade'; end if;
  if pg_temp.devolver(pg_temp.id(406)) is distinct from 'O item não está mais na mochila de P12' or pg_temp.linhas(112)<>4 then raise exception 'FAIL 5: mochila vazia'; end if;
  reset role;
  raise notice 'PASS 5: prazo, compra antiga, sessão iniciada e mochila';
end $$;

-- Encerramento: três personagens, um sem recompensa, e o motivo não vaza.
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty) values(pg_temp.id(210),pg_temp.id(1),'Encerra','F',now()-interval '1 day',60,6,3,1,2);
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent)
select pg_temp.id(500+n),pg_temp.id(210),pg_temp.id(n),pg_temp.id(100+n),current_date,false from unnest(array[11,13,14]) n;
do $$
declare n int; total int;
begin
  n:=pg_temp.linhas(111); total:=pg_temp.linhas(114);
  perform pg_temp.entrar(1); set local role authenticated;
  if pg_temp.err('mission_close',jsonb_build_object('mission_id',pg_temp.id(210),'result','Sucesso','narrative','N','rewards',jsonb_build_object(
     pg_temp.id(511)::text,'{"present":true,"peg":0,"gold_cp":0}'::jsonb,
     pg_temp.id(513)::text,'{"present":true,"peg":2,"gold_cp":0}'::jsonb,
     pg_temp.id(514)::text,'{"present":true,"peg":0,"gold_cp":750}'::jsonb))) is not null then raise exception 'FAIL 6: encerramento'; end if;
  reset role;
  if pg_temp.linhas(111)<>n then raise exception 'FAIL 6: presença sem recompensa gerou linha'; end if;
  if pg_temp.ultima(113) is distinct from 'recompensa:0>0:2>2' or pg_temp.referencia(113) is distinct from pg_temp.id(210) then raise exception 'FAIL 6: PEG: %',pg_temp.ultima(113); end if;
  if pg_temp.ultima(114) is distinct from 'recompensa:750>10250:0>2' or pg_temp.linhas(114)<>total+1 then raise exception 'FAIL 6: ouro: %',pg_temp.ultima(114); end if;
  update public.guild_characters set gold_cp=gold_cp+1 where id=pg_temp.id(114);
  if pg_temp.ultima(114) is distinct from 'ajuste:1>10251:0>2' or pg_temp.referencia(114) is not null then raise exception 'FAIL 6: o motivo vazou: %',pg_temp.ultima(114); end if;
  raise notice 'PASS 6: recompensa por personagem, sem linha zerada e sem vazar o motivo';
end $$;

-- Leitura e gravação.
do $$
declare v record; n int; cmd text;
begin
  for v in select * from (values(11,1),(13,1),(1,0),(2,4)) x(quem,donos) loop
    perform pg_temp.entrar(v.quem); set local role authenticated;
    select count(distinct owner_id) into n from public.guild_ledger where owner_id::text like 'c6000000-%';
    reset role;
    if n<>v.donos then raise exception 'FAIL 7: conta % lê % donos',v.quem,n; end if;
  end loop;
  foreach cmd in array array['insert into public.guild_ledger(character_id,owner_id,kind,gold_delta_cp,gold_balance_cp,peg_delta,peg_balance) values(pg_temp.id(111),pg_temp.id(11),''ajuste'',1,1,0,0)','update public.guild_ledger set gold_delta_cp=1','delete from public.guild_ledger','update public.guild_purchases set refunded_at=null','select private.guild_ledger_reason(''compra'',null)','select * from private.guild_features','update private.guild_features set enabled=true','select private.guild_feature(''purchase_refund'')'] loop
    perform pg_temp.entrar(11); set local role authenticated;
    begin
      execute cmd;
      raise exception 'FAIL 7: aceitou %',cmd;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
  if has_table_privilege('anon','public.guild_ledger','SELECT') or has_table_privilege('service_role','public.guild_ledger','INSERT') then raise exception 'FAIL 7: anon ou service_role'; end if;
  raise notice 'PASS 7: dono e administração leem; ninguém grava direto';
end $$;

-- A soma sempre é o saldo, linha a linha.
do $$
begin
  if exists(select 1 from (select l.*,sum(gold_delta_cp) over w g,sum(peg_delta) over w p from public.guild_ledger l window w as (partition by character_id order by id)) x where g<>gold_balance_cp or p<>peg_balance)
     or exists(select 1 from public.guild_characters c left join (select character_id,sum(gold_delta_cp) g,sum(peg_delta) p from public.guild_ledger group by 1) l on l.character_id=c.id where c.gold_cp<>coalesce(g,0) or c.peg<>coalesce(p,0)) then raise exception 'FAIL 8: soma diferente do saldo'; end if;
  raise notice 'PASS 8: a soma do extrato é o saldo de todos os personagens';
end $$;

-- Excluir personagem e conta leva o extrato junto.
do $$
begin
  delete from public.guild_reservations where owner_id=pg_temp.id(14);
  delete from public.guild_characters where id=pg_temp.id(114);
  if pg_temp.linhas(114)<>0 then raise exception 'FAIL 9: extrato órfão'; end if;
  delete from public.guild_notifications where owner_id=pg_temp.id(14);
  delete from auth.users where id=pg_temp.id(14);
  raise notice 'PASS 9: exclusão de personagem e de conta não falha por causa do extrato';
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in ('private'::regnamespace,'public'::regnamespace) and p.proname in ('guild_ledger_reason','guild_ledger_write','guild_action','guild_feature','guild_features') loop
    if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef=(p.pronamespace='private'::regnamespace) and p.proconfig=array['search_path=""'])
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0)
       or has_function_privilege('anon',f,'EXECUTE')
       or has_function_privilege('authenticated',f,'EXECUTE')<>(f::text ~ '(guild_action|guild_features)\(') then raise exception 'FAIL 10: % com search_path ou permissão errada',f; end if;
  end loop;
  raise notice 'PASS 10: search_path vazio e permissões';
end $$;

rollback;
