-- Ciclo 4: executar em banco local/de teste com todas as migrações aplicadas
-- (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção.
-- Contas fictícias; tudo é revertido no fim. As corridas entre duas sessões não
-- cabem numa transação só: aqui se testa a regra.
begin;
set constraints all immediate;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c4000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.mes() returns date language sql as
$$ select date_trunc('month',now() at time zone 'America/Sao_Paulo')::date $$;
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
create function pg_temp.cancelar(contrato int,motivo text) returns text language sql as
$$ select pg_temp.err('guild_edit','mission_cancel',jsonb_build_object('id',pg_temp.id(contrato),'reason',motivo)) $$;
-- Leituras sem a segurança por linha, para conferir o resultado.
create function pg_temp.saldo(n int) returns text language sql security definer as
$$ select string_agg(balance||'/'||unlimited,',') from public.guild_credits where owner_id=('c4000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.reserva(n int) returns text language sql security definer as
$$ select status||'/'||peg_awarded||'/'||gold_awarded_cp from public.guild_reservations where id=('c4000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.avisos(n int,tipo text) returns text language sql security definer as
$$ select string_agg(message,'|' order by message) from public.guild_notifications where owner_id=('c4000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid and kind=tipo $$;

-- 1 mestre, 2 ADM, 11 a 21 jogadores.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c4-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case n when 1 then 'gm' when 2 then 'admin' when 20 then 'gm' else 'player' end),
  jsonb_build_object('display_name','C4 '||n)
from unnest(array[1,2,11,12,13,14,15,16,17,18,19,20,21]) n;
-- 20 deixou a staff: a assinatura de cortesia continua gravada.
update public.profiles set role='player' where id=pg_temp.id(20);
update public.guild_subscriptions s set plan=v.plan,status=v.status,current_period_end=v.fim
from (values
  (11,'aventureiro','active',null::timestamptz),(12,'explorador','active',now()+interval '10 days'),
  (13,'veterano','active',null),(14,'lendario','active',null),
  (15,'explorador','past_due',null),(16,'explorador','canceled',null),
  (17,'explorador','active',now()-interval '1 day'),(18,null,'active',null),
  (19,'explorador','active',null),(21,'explorador','active',null)) v(n,plan,status,fim)
where s.owner_id=pg_temp.id(v.n);
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,sheet_details)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro','{"hp_max":"10","hp_current":"10"}' from generate_series(11,21) n;
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,band,difficulty) values
  (pg_temp.id(201),pg_temp.id(1),'Futuro','F',now()+interval '5 days',120,6,1,2),
  (pg_temp.id(202),pg_temp.id(1),'Futuro B','F',now()+interval '6 days',120,6,1,2),
  (pg_temp.id(211),pg_temp.id(1),'Encerrar','F',now()-interval '3 hours',120,6,1,2),
  (pg_temp.id(221),pg_temp.id(1),'Vazia','F',now()-interval '3 hours',120,6,1,2),
  (pg_temp.id(222),pg_temp.id(1),'Em curso','F',now()-interval '119 minutes',120,6,1,2);

set local role authenticated;
do $$
declare esperado text[]:=array['2/false','4/false','6/false','0/true',null,null,null,null]; n int;
begin
  -- Leitura garante o crédito, e repetir não muda nada.
  for n in 11..18 loop
    perform pg_temp.entrar(n);
    perform public.guild_credits_ensure();
    perform public.guild_credits_ensure();
    if pg_temp.saldo(n) is distinct from esperado[n-10] then raise exception 'FAIL 1: jogador % ficou com %',n,pg_temp.saldo(n); end if;
  end loop;
  perform pg_temp.entrar(1);
  perform public.guild_credits_ensure();
  if pg_temp.saldo(1) is not null or pg_temp.saldo(19) is not null then raise exception 'FAIL 1: mestre gerou crédito'; end if;
  raise notice 'PASS 1: 2/4/6/ilimitado; atraso, cancelada, vencida, sem plano e staff não recebem';
end $$;

do $$
begin
  -- Reserva sem leitura antes gera e gasta 1.
  perform pg_temp.entrar(19);
  if pg_temp.reservar(201,119) is not null or pg_temp.saldo(19) is distinct from '3/false' then raise exception 'FAIL 2: reserva não gerou o crédito'; end if;
  perform public.guild_credits_ensure();
  if pg_temp.reservar(202,119) is not null or pg_temp.saldo(19) is distinct from '2/false' then raise exception 'FAIL 2: crédito em dobro'; end if;
  perform pg_temp.entrar(14);
  if pg_temp.reservar(201,114) is not null or pg_temp.saldo(14) is distinct from '0/true' then raise exception 'FAIL 2: ilimitado'; end if;
  perform pg_temp.entrar(15);
  if pg_temp.reservar(201,115) is distinct from 'Assinatura inativa: regularize para fazer novas reservas' then raise exception 'FAIL 2: atraso'; end if;
  perform pg_temp.entrar(17);
  if pg_temp.reservar(201,117) is distinct from 'Sem créditos no ciclo atual' or pg_temp.saldo(17) is not null then raise exception 'FAIL 2: vencida'; end if;
  raise notice 'PASS 2: a primeira reserva do mês gera o crédito e gasta 1';
end $$;

do $$
declare b jsonb:=jsonb_build_object('owner_id',pg_temp.id(21));
begin
  -- Lançamento manual com saldo 0 vale o mês todo.
  perform pg_temp.entrar(2);
  if pg_temp.err('guild_action','credit_set',b||'{"balance":0}') is not null then raise exception 'FAIL 3: credit_set'; end if;
  perform pg_temp.entrar(21);
  perform public.guild_credits_ensure();
  if pg_temp.saldo(21) is distinct from '0/false' or pg_temp.reservar(201,121) is distinct from 'Sem créditos no ciclo atual' then raise exception 'FAIL 3: sobrescreveu o manual'; end if;
  -- Troca de plano, cancelamento e reativação no mesmo mês não dão crédito.
  perform pg_temp.entrar(2);
  if pg_temp.err('guild_action','subscription_set',jsonb_build_object('owner_id',pg_temp.id(19),'plan','explorador','status','canceled')) is not null
     or pg_temp.err('guild_action','subscription_set',jsonb_build_object('owner_id',pg_temp.id(19),'plan','lendario','status','active')) is not null then raise exception 'FAIL 3: subscription_set'; end if;
  perform public.guild_credits_ensure();
  if pg_temp.saldo(19) is distinct from '2/false' then raise exception 'FAIL 3: troca de plano dobrou'; end if;
  -- Quem regulariza no meio do mês e ainda não tinha lançamento recebe uma vez.
  if pg_temp.err('guild_action','subscription_set',jsonb_build_object('owner_id',pg_temp.id(16),'plan','aventureiro','status','active')) is not null then raise exception 'FAIL 3: reativação'; end if;
  perform public.guild_credits_ensure();
  if pg_temp.saldo(16) is distinct from '2/false' then raise exception 'FAIL 3: ADM não garantiu o crédito de todos'; end if;
  raise notice 'PASS 3: manual, troca de plano e reativação não dobram; ADM garante o de todos';
  -- Cortesia que sobrou do cargo antigo não é plano pago; plano dado depois é.
  if pg_temp.saldo(20) is not null then raise exception 'FAIL 4: ex-mestre ganhou Lendário'; end if;
  if pg_temp.err('guild_action','subscription_set',jsonb_build_object('owner_id',pg_temp.id(20),'plan','lendario','status','active')) is not null then raise exception 'FAIL 4: plano do ex-mestre'; end if;
  perform public.guild_credits_ensure();
  if pg_temp.saldo(20) is distinct from '0/true' or pg_temp.saldo(2) is not null then raise exception 'FAIL 4: plano pago do ex-mestre'; end if;
  if (select provider from public.guild_subscriptions where owner_id=pg_temp.id(1)) is distinct from 'staff' then raise exception 'FAIL 4: cortesia da staff'; end if;
  raise notice 'PASS 4: cortesia de ex-staff não gera crédito';
end $$;
reset role;

-- 2. Presença. 11 presente sem PEG com ouro; 12 presente sem nada; 13 ausente;
-- 14 e 15 pela chamada antiga.
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent)
select pg_temp.id(n+290),pg_temp.id(211),pg_temp.id(n),pg_temp.id(n+100),pg_temp.mes(),false from generate_series(11,15) n;
update public.guild_missions set booked=5 where id=pg_temp.id(211);
update public.guild_characters set peg=5 where id in (pg_temp.id(111),pg_temp.id(114));
create function pg_temp.encerrar(extra jsonb) returns text language sql as $$
  select pg_temp.err('guild_action','mission_close',jsonb_build_object('mission_id',pg_temp.id(211),'result','Sucesso','narrative','Relato','rewards',
    jsonb_build_object(pg_temp.id(301)::text,'{"present":true,"peg":0,"gold_cp":1000}'::jsonb,pg_temp.id(302)::text,'{"present":true,"peg":0}'::jsonb,
      pg_temp.id(303)::text,'{"present":false,"peg":0,"gold_cp":0}'::jsonb,pg_temp.id(304)::text,'{"peg":1,"gold_cp":50}'::jsonb,pg_temp.id(305)::text,'{"peg":0}'::jsonb)||extra)) $$;
set local role authenticated;
do $$
declare ruim jsonb;
begin
  perform pg_temp.entrar(1);
  foreach ruim in array array['{"present":false,"peg":0,"gold_cp":1000}','{"present":false,"peg":1}','{"present":"true","peg":1}',
      '{"present":null,"peg":1}','{"present":true}','{"present":true,"peg":3}','{"peg":0,"gold_cp":1000}']::jsonb[] loop
    if pg_temp.encerrar(jsonb_build_object(pg_temp.id(305)::text,ruim)) is distinct from 'Recompensa inválida' or pg_temp.reserva(301) is distinct from 'reserved/0/0' then
      raise exception 'FAIL 5: aceitou %',ruim; end if;
  end loop;
  raise notice 'PASS 5: ausente com PEG ou ouro e valores inválidos são recusados sem mudar nada';
  if pg_temp.encerrar('{}') is not null
     or pg_temp.reserva(301) is distinct from 'attended/0/1000' or pg_temp.reserva(302) is distinct from 'attended/0/0'
     or pg_temp.reserva(303) is distinct from 'absent/0/0' or pg_temp.reserva(304) is distinct from 'attended/1/50' or pg_temp.reserva(305) is distinct from 'absent/0/0' then
    raise exception 'FAIL 6: presença'; end if;
  if pg_temp.avisos(11,'reward') is distinct from 'Recompensas registradas: 0 PEG e 10 PO em Encerrar.'
     or pg_temp.avisos(12,'reward') is distinct from 'Presença registrada em Encerrar, sem recompensas.'
     or pg_temp.avisos(13,'reward') is not null or pg_temp.avisos(15,'reward') is not null
     or pg_temp.avisos(14,'reward') is distinct from 'Recompensas registradas: 1 PEG e 0,5 PO em Encerrar.'
     or pg_temp.avisos(11,'level') is not null or pg_temp.avisos(14,'level') is null then raise exception 'FAIL 6: mensagens'; end if;
  raise notice 'PASS 6: presente com 0 PEG recebe o ouro; a chamada antiga continua igual';
end $$;
reset role;

-- 3. Sessão que não aconteceu. 13 gastou neste mês, 12 no mês anterior, 14 é ilimitado.
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values
  (pg_temp.id(313),pg_temp.id(221),pg_temp.id(13),pg_temp.id(113),pg_temp.mes(),true),
  (pg_temp.id(312),pg_temp.id(221),pg_temp.id(12),pg_temp.id(112),(pg_temp.mes()-interval '1 month')::date,true),
  (pg_temp.id(314),pg_temp.id(221),pg_temp.id(14),pg_temp.id(114),pg_temp.mes(),false);
update public.guild_missions set booked=3 where id=pg_temp.id(221);
insert into public.guild_waitlist(mission_id,owner_id,character_id) values(pg_temp.id(221),pg_temp.id(11),pg_temp.id(111));
set local role authenticated;
do $$
declare indisponivel text:='Contrato indisponível para alteração';
begin
  perform pg_temp.entrar(1);
  if pg_temp.cancelar(221,'Motivo') is distinct from indisponivel then raise exception 'FAIL 7: mestre cancelou'; end if;
  perform pg_temp.entrar(13);
  if pg_temp.cancelar(221,'Motivo') is distinct from indisponivel then raise exception 'FAIL 7: jogador cancelou'; end if;
  perform pg_temp.entrar(2);
  if pg_temp.cancelar(222,'Motivo') is distinct from 'A sessão ainda pode estar em andamento. Cancele só depois do fim da duração prevista.'
     or pg_temp.cancelar(221,'  ') is distinct from 'Informe o motivo do cancelamento'
     or pg_temp.cancelar(211,'Motivo') is distinct from indisponivel
     or pg_temp.err('guild_edit','mission_edit',jsonb_build_object('id',pg_temp.id(221))) is distinct from indisponivel
     or pg_temp.reserva(313) is distinct from 'reserved/0/0' then raise exception 'FAIL 7: recusas'; end if;
  raise notice 'PASS 7: só a administração, com motivo, depois da duração e nunca encerrado';

  if pg_temp.cancelar(221,'Mestre adoeceu') is not null or pg_temp.cancelar(221,'De novo') is distinct from indisponivel then raise exception 'FAIL 8: cancelamento'; end if;
  if pg_temp.saldo(13) is distinct from '7/false' or pg_temp.saldo(12) is distinct from '4/false' or pg_temp.saldo(14) is distinct from '0/true' then
    raise exception 'FAIL 8: devolução % % %',pg_temp.saldo(13),pg_temp.saldo(12),pg_temp.saldo(14); end if;
  if (select status||'/'||booked||'/'||cancel_reason from public.guild_missions where id=pg_temp.id(221)) is distinct from 'canceled/0/Mestre adoeceu'
     or exists(select 1 from public.guild_reservations where mission_id=pg_temp.id(221) and status<>'canceled')
     or exists(select 1 from public.guild_waitlist where mission_id=pg_temp.id(221) and status='waiting') then raise exception 'FAIL 8: contrato'; end if;
  if pg_temp.avisos(13,'cancellation') is distinct from 'A sessão de Vazia não aconteceu e foi cancelada. Seu crédito foi devolvido.'
     or pg_temp.avisos(12,'cancellation') is distinct from 'A sessão de Vazia não aconteceu e foi cancelada.' then raise exception 'FAIL 8: mensagens'; end if;
  raise notice 'PASS 8: crédito do mês volta uma vez; o do mês anterior não volta';

  -- Contrato futuro: o mestre continua cancelando como antes (o segundo texto é o do ciclo 13).
  perform pg_temp.entrar(1);
  if pg_temp.cancelar(201,'Remarcado') is not null or pg_temp.saldo(19) is distinct from '3/false'
     or coalesce(pg_temp.avisos(19,'cancellation'),'') not in ('Sua reserva em Futuro foi cancelada.','O contrato Futuro foi cancelado. Seu crédito foi devolvido. Motivo: Remarcado') then raise exception 'FAIL 9: contrato futuro'; end if;
  raise notice 'PASS 9: cancelamento de contrato futuro não mudou';
end $$;
reset role;

do $$
declare f regprocedure;
begin
  foreach f in array array['private.guild_credit_grant(uuid)','private.guild_credits_ensure()','public.guild_credits_ensure()',
      'private.guild_action(text,jsonb)','private.guild_edit(text,jsonb)','private.guild_reservation_notice()']::regprocedure[] loop
    if not exists(select 1 from pg_proc p where p.oid=f and p.proconfig=array['search_path=""'] and p.prosecdef=(p.pronamespace='private'::regnamespace))
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0)
       or has_function_privilege('anon',f,'EXECUTE')
       or has_function_privilege('authenticated',f,'EXECUTE')=(f::text ~ 'credit_grant|reservation_notice') then
      raise exception 'FAIL 10: % com search_path ou permissão errada',f; end if;
  end loop;
  raise notice 'PASS 10: search_path vazio e permissões';
end $$;

rollback;
