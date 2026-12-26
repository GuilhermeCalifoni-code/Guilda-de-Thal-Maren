-- Ciclo 17, regras do mestre e da administração: executar em banco local/de teste com a migração
-- 20261226011359 aplicada (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção.
-- Contas e textos fictícios; tudo é revertido no fim. As corridas entre duas conexões não cabem
-- numa transação só: aqui se confere a trava de cada caso pelo resultado do segundo envio.
begin;
set constraints all immediate;
update private.guild_features set enabled=false;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('d7000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
-- aal2 para valer também com a migração do MFA; o Super ADM tem o autenticador.
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
create function pg_temp.err(fn text,a text,b jsonb) returns text language plpgsql as $$
begin execute format('select public.%I($1,$2)',fn) using a,b; return null;
exception when others then return sqlerrm; end $$;
create function pg_temp.avisos(n int) returns text language sql security definer as
$$ select string_agg(kind||'>'||message||'>'||coalesce(right(target_id::text,3),'-'),'|' order by ctid) from public.guild_notifications where owner_id=('d7000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.limpar() returns void language sql security definer as $$ delete from public.guild_notifications $$;
create function pg_temp.ligar(nome text) returns void language sql security definer as $$ update private.guild_features set enabled=true,enabled_at=now() where name=nome $$;
create function pg_temp.mes() returns date language sql as $$ select date_trunc('month',now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.saldo(n int) returns text language sql security definer as
$$ select balance||case when unlimited then ' ilimitado' else '' end from public.guild_credits where owner_id=('d7000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid and cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.quando(t timestamptz) returns text language sql as $$ select to_char(t at time zone 'America/Sao_Paulo','DD/MM/YYYY "às" HH24:MI') $$;
create function pg_temp.contrato(b jsonb) returns jsonb language sql as
$$ select '{"title":"Novo","description":"D","duration_minutes":120,"capacity":3,"band":1,"difficulty":2,"art":1}'::jsonb||b $$;

-- 1 e 6 mestres, 2 ADM, 3 Super ADM, 11 a 17 jogadores. Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'d7-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case when n in (1,6) then 'gm' when n=2 then 'admin' when n=3 then 'super_admin' else 'player' end),jsonb_build_object('display_name','Conta '||n)
from unnest(array[1,2,3,6,11,12,13,14,15,16,17]) n;
insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,created_at,updated_at) values(pg_temp.id(900),pg_temp.id(3),'C17','totp','verified',now(),now());
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,sheet_details)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro','{"hp_max":"10","hp_current":"9"}' from unnest(array[2,11,12,13,14,15,16,17]) n;
-- 201 e 202 do mestre 1; 203 do mestre 6; 204 encerrado.
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty,status) values
 (pg_temp.id(201),pg_temp.id(1),'M201','F',now()+interval '30 hours',120,6,6,1,2,'open'),
 (pg_temp.id(202),pg_temp.id(1),'M202','F',now()+interval '200 hours',120,3,0,1,2,'open'),
 (pg_temp.id(203),pg_temp.id(6),'M203','F',now()+interval '100 hours',120,3,1,1,2,'open'),
 (pg_temp.id(204),pg_temp.id(1),'M204','F',now()-interval '50 hours',120,3,2,1,2,'closed');
-- 11 crédito deste mês; 12 do mês passado; 13 sem gastar; 14 ilimitado, do mês passado;
-- 15 do mês passado, plano em atraso; 16 do mês passado, plano ativo. 17 na fila.
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent)
select pg_temp.id(n+290),pg_temp.id(201),pg_temp.id(n),pg_temp.id(n+100),case when n in (11,13) then pg_temp.mes() else (pg_temp.mes()-interval '1 month')::date end,n<>13 from generate_series(11,16) n;
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values(pg_temp.id(320),pg_temp.id(203),pg_temp.id(11),pg_temp.id(111),pg_temp.mes(),false);
insert into public.guild_waitlist(mission_id,owner_id,character_id) values(pg_temp.id(201),pg_temp.id(17),pg_temp.id(117));
insert into public.guild_credits(owner_id,cycle,balance,unlimited) values(pg_temp.id(11),pg_temp.mes(),1,false),(pg_temp.id(12),pg_temp.mes(),2,false),(pg_temp.id(14),pg_temp.mes(),0,true);
update public.guild_subscriptions set plan='explorador',status=case when owner_id=pg_temp.id(15) then 'past_due' else 'active' end where owner_id in (pg_temp.id(15),pg_temp.id(16));
insert into public.guild_items(id,name,category,price_cp,stock) values(pg_temp.id(501),'Escudo','Armaduras',1000,5);
select pg_temp.limpar();
savepoint limpo;

-- 0. Desligado: nada novo responde, e o que existe segue igual.
do $$
declare f jsonb;
begin
  perform pg_temp.entrar(2); set local role authenticated;
  f:=public.guild_features();
  if not f @> '{"reschedule":false,"reward_fix":false,"gm_no_overlap":false,"item_edit":false}' then raise exception 'FAIL 0: %',f; end if;
  if pg_temp.err('guild_manage','mission_reschedule','{}') is distinct from 'Esta função ainda não está disponível'
     or pg_temp.err('guild_manage','reward_fix','{}') is distinct from 'Esta função ainda não está disponível'
     or pg_temp.err('guild_manage','item_edit','{}') is distinct from 'Esta função ainda não está disponível'
     or pg_temp.err('guild_manage','outra','{}') is distinct from 'Operação desconhecida'
     or pg_temp.err('guild_manage',null,'{}') is distinct from 'Operação desconhecida' then raise exception 'FAIL 0: respondeu desligado'; end if;
  -- Dois contratos na mesma hora e edição de data com fila, como hoje.
  perform pg_temp.entrar(1);
  perform public.guild_action('mission_create',pg_temp.contrato(jsonb_build_object('starts_at',now()+interval '200 hours')));
  reset role; update public.guild_missions set booked=0 where id=pg_temp.id(201); update public.guild_reservations set status='canceled' where mission_id=pg_temp.id(201); set local role authenticated;
  if pg_temp.err('guild_edit','mission_edit',pg_temp.contrato(jsonb_build_object('id',pg_temp.id(201),'starts_at',now()+interval '90 hours'))) is not null then raise exception 'FAIL 0: edição'; end if;
  reset role;
  -- Cancelar por aqui o crédito do mês passado continua sem voltar.
  if pg_temp.saldo(12)<>'2' or pg_temp.saldo(15) is not null then raise exception 'FAIL 0: crédito'; end if;
  raise notice 'PASS 0: desligado, nada muda';
end $$;
rollback to limpo;

-- 1. Remarcar: quem pode, o que recusa.
do $$
declare b jsonb; alvo timestamptz:=now()+interval '100 hours'; atual timestamptz; e text; n int;
begin
  perform pg_temp.ligar('reschedule');
  select starts_at into atual from public.guild_missions where id=pg_temp.id(201);
  b:=jsonb_build_object('mission_id',pg_temp.id(201),'starts_at',alvo,'expected_starts_at',atual,'reason','Viagem do mestre');
  set local role authenticated;
  foreach n in array array[6,11] loop
    perform pg_temp.entrar(n);
    if pg_temp.err('guild_manage','mission_reschedule',b) is distinct from 'Só o mestre do contrato e a administração remarcam' then raise exception 'FAIL 1: conta %',n; end if;
  end loop;
  perform pg_temp.entrar(1);
  e:=concat_ws('|',pg_temp.err('guild_manage','mission_reschedule',b||'{"reason":"  "}'),pg_temp.err('guild_manage','mission_reschedule',b||jsonb_build_object('reason',repeat('x',301))),
    pg_temp.err('guild_manage','mission_reschedule',b-'starts_at'),pg_temp.err('guild_manage','mission_reschedule',b||'{"starts_at":"infinity"}'),
    pg_temp.err('guild_manage','mission_reschedule',b||jsonb_build_object('starts_at',atual)),pg_temp.err('guild_manage','mission_reschedule',b||jsonb_build_object('starts_at',now()+interval '23 hours 59 minutes')),
    pg_temp.err('guild_manage','mission_reschedule',b||jsonb_build_object('starts_at',now()+interval '1 year 1 hour')),
    pg_temp.err('guild_manage','mission_reschedule',b-'expected_starts_at'));
  if e<>'Informe o motivo, com até 300 caracteres|Informe o motivo, com até 300 caracteres|Informe a nova data|Informe a nova data|O contrato já está marcado para essa data|A nova data precisa ser daqui a pelo menos 24 horas|A nova data pode ser no máximo daqui a 1 ano|A data mudou enquanto você editava. Confira a atual e tente de novo.' then raise exception 'FAIL 1: %',e; end if;
  -- A edição comum não pula o aviso: com inscritos já era recusada, e agora também só com fila.
  if pg_temp.err('guild_edit','mission_edit',pg_temp.contrato(jsonb_build_object('id',pg_temp.id(201),'starts_at',alvo))) is distinct from 'Não é possível editar um contrato com reservas ativas' then raise exception 'FAIL 1: edição'; end if;
  reset role; update public.guild_reservations set status='canceled' where mission_id=pg_temp.id(201); update public.guild_missions set booked=0 where id=pg_temp.id(201); set local role authenticated;
  if pg_temp.err('guild_edit','mission_edit',pg_temp.contrato(jsonb_build_object('id',pg_temp.id(201),'starts_at',alvo))) not like 'Este contrato tem inscritos ou gente na fila.%' then raise exception 'FAIL 1: edição com fila'; end if;
  -- Sem mudar a data, a edição passa.
  if pg_temp.err('guild_edit','mission_edit',pg_temp.contrato(jsonb_build_object('id',pg_temp.id(201),'starts_at',atual))) is not null then raise exception 'FAIL 1: edição sem data'; end if;
  reset role; update public.guild_missions set starts_at=now()-interval '1 minute' where id=pg_temp.id(202); set local role authenticated;
  if pg_temp.err('guild_manage','mission_reschedule',jsonb_build_object('mission_id',pg_temp.id(202),'starts_at',alvo,'expected_starts_at',now()-interval '1 minute','reason','x')) is distinct from 'A sessão já começou: não dá mais para remarcar'
     or pg_temp.err('guild_manage','mission_reschedule',b||jsonb_build_object('mission_id',pg_temp.id(204))) is distinct from 'Este contrato já foi encerrado ou cancelado' then raise exception 'FAIL 1: começada ou encerrada'; end if;
  raise notice 'PASS 1: só o mestre do contrato e a administração remarcam, com motivo e 24 horas';
end $$;
rollback to limpo;

-- 2. Avisos, cancelamento até o início e crédito de volta.
do $$
declare b jsonb; atual timestamptz; alvo timestamptz; de_para text; n int; j jsonb;
begin
  perform pg_temp.ligar('reschedule');
  -- A nova data cai em cima do M203, em que o 11 já tem reserva: avisa, mas não impede.
  select starts_at into alvo from public.guild_missions where id=pg_temp.id(203);
  select starts_at into atual from public.guild_missions where id=pg_temp.id(201);
  b:=jsonb_build_object('mission_id',pg_temp.id(201),'starts_at',alvo,'expected_starts_at',atual,'reason',' Viagem ');
  perform pg_temp.entrar(1); set local role authenticated;
  perform public.guild_manage('mission_reschedule',b);
  -- Segundo envio igual, ou de outra pessoa que viu a data antiga.
  if pg_temp.err('guild_manage','mission_reschedule',b) not like 'A data mudou%' then raise exception 'FAIL 2: envio repetido'; end if;
  reset role;
  de_para:=' foi remarcado de '||pg_temp.quando(atual)||' para '||pg_temp.quando(alvo)||'.';
  if pg_temp.avisos(12) is distinct from 'notice>O contrato M201'||de_para||' Você pode cancelar até o início, e o crédito volta. Motivo: Viagem>201'
     or pg_temp.avisos(13) is distinct from 'notice>O contrato M201'||de_para||' Você pode cancelar até o início. Motivo: Viagem>201'
     or pg_temp.avisos(17) is distinct from 'notice>O contrato M201, em que você espera vaga,'||de_para||' Motivo: Viagem>201'
     or pg_temp.avisos(11) not like '%|notice>Atenção: a nova data de M201 bate com outra mesa sua. Você já tem reserva em M203 nesse horário (%).>201'
     or pg_temp.avisos(1) is not null then raise exception 'FAIL 2: % / %',pg_temp.avisos(11),pg_temp.avisos(17); end if;
  if not exists(select 1 from public.guild_missions where id=pg_temp.id(201) and rescheduled_from=atual and reschedule_reason='Viagem')
     or not exists(select 1 from public.guild_events where action='mission_reschedule' and target_id=pg_temp.id(201) and detail like 'De % para %. Motivo: Viagem') then raise exception 'FAIL 2: histórico'; end if;
  -- A uma hora da sessão, e mesmo com a função desligada depois, o direito vale.
  update private.guild_features set enabled=false; update public.guild_missions set starts_at=now()+interval '1 hour' where id=pg_temp.id(201);
  set local role authenticated;
  foreach n in array array[11,12,13,14,15,16] loop
    perform pg_temp.entrar(n);
    j:=public.guild_manage('reschedule_cancel',jsonb_build_object('reservation_id',pg_temp.id(n+290)));
    if (j->>'refunded')::boolean is distinct from (n<>13) then raise exception 'FAIL 2: resposta % %',n,j; end if;
    if pg_temp.err('guild_manage','reschedule_cancel',jsonb_build_object('reservation_id',pg_temp.id(n+290))) is distinct from 'Esta reserva não está mais ativa' then raise exception 'FAIL 2: devolveu duas vezes'; end if;
  end loop;
  -- 11: 1+1. 12: 2+1. 13 não gastou. 14 ilimitado. 15 em atraso: só o devolvido. 16: plano do mês (4) + 1.
  if (pg_temp.saldo(11),pg_temp.saldo(12),pg_temp.saldo(14),pg_temp.saldo(15),pg_temp.saldo(16)) is distinct from ('2','3','0 ilimitado','1','5') or pg_temp.saldo(13) is not null then
    raise exception 'FAIL 2: saldos % % % % % %',pg_temp.saldo(11),pg_temp.saldo(12),pg_temp.saldo(13),pg_temp.saldo(14),pg_temp.saldo(15),pg_temp.saldo(16); end if;
  reset role;
  if (select booked from public.guild_missions where id=pg_temp.id(201))<>0 then raise exception 'FAIL 2: vagas'; end if;
  -- O 15 regulariza: o plano entra somado, uma vez só.
  update public.guild_subscriptions set status='active' where owner_id=pg_temp.id(15);
  perform pg_temp.entrar(15); set local role authenticated; perform public.guild_credits_ensure(); perform public.guild_credits_ensure();
  if pg_temp.saldo(15)<>'5' then raise exception 'FAIL 2: plano depois da devolução: %',pg_temp.saldo(15); end if;
  reset role;
  raise notice 'PASS 2: avisos, choque, cancelamento até o início e crédito de qualquer mês, uma vez';
end $$;
rollback to limpo;

-- 3. Os outros caminhos: "cancel", desistência, contrato cancelado, lançamento manual e reserva nova.
do $$
declare atual timestamptz;
begin
  perform pg_temp.ligar('reschedule'); perform pg_temp.ligar('late_withdraw');
  select starts_at into atual from public.guild_missions where id=pg_temp.id(201);
  -- Remarcado pela administração: o mestre também fica sabendo. Título longo não corta o motivo.
  update public.guild_missions set title=repeat('T',120) where id=pg_temp.id(201);
  perform pg_temp.entrar(2); set local role authenticated;
  perform public.guild_manage('mission_reschedule',jsonb_build_object('mission_id',pg_temp.id(201),'starts_at',now()+interval '100 hours','expected_starts_at',atual,'reason','Feriado '||repeat('z',292)));
  reset role;
  if pg_temp.avisos(1) not like 'notice>O seu contrato T%A mudança foi feita pela administração. Motivo: Feriado z%' or pg_temp.avisos(12) not like '%o crédito volta. Motivo: Feriado z%' then raise exception 'FAIL 3: %',pg_temp.avisos(12); end if;
  -- "cancel", usado por aba antiga, também devolve o crédito do mês passado, sem somar duas vezes.
  perform pg_temp.entrar(12); set local role authenticated; perform public.guild_action('cancel',jsonb_build_object('reservation_id',pg_temp.id(302)));
  perform pg_temp.entrar(11); perform public.guild_action('cancel',jsonb_build_object('reservation_id',pg_temp.id(301)));
  if pg_temp.saldo(12)<>'3' or pg_temp.saldo(11)<>'2' then raise exception 'FAIL 3: cancel % %',pg_temp.saldo(12),pg_temp.saldo(11); end if;
  -- Reserva feita depois da remarcação segue o prazo normal.
  perform public.guild_action('reserve',jsonb_build_object('mission_id',pg_temp.id(201),'character_id',pg_temp.id(111)));
  reset role; update public.guild_missions set starts_at=now()+interval '5 hours',rescheduled_at=clock_timestamp() where id=pg_temp.id(201); set local role authenticated;
  if pg_temp.err('guild_manage','reschedule_cancel',jsonb_build_object('reservation_id',(select id from public.guild_reservations where owner_id=pg_temp.id(11) and mission_id=pg_temp.id(201) and status='reserved'))) not like '%vale o prazo normal%' then raise exception 'FAIL 3: reserva nova'; end if;
  -- Ninguém cancela a reserva de outra pessoa.
  if pg_temp.err('guild_manage','reschedule_cancel',jsonb_build_object('reservation_id',pg_temp.id(305))) is distinct from 'Reserva não encontrada' then raise exception 'FAIL 3: reserva alheia'; end if;
  -- Desistir perderia o crédito: manda cancelar.
  perform pg_temp.entrar(15);
  if pg_temp.err('guild_player','withdraw',jsonb_build_object('reservation_id',pg_temp.id(305))) is distinct from 'Este contrato foi remarcado: cancele a reserva, e o crédito volta' then raise exception 'FAIL 3: desistência'; end if;
  perform public.guild_manage('reschedule_cancel',jsonb_build_object('reservation_id',pg_temp.id(305)));
  -- Lançamento manual por cima da devolução: o plano não soma depois.
  perform pg_temp.entrar(2); perform public.guild_action('credit_set',jsonb_build_object('owner_id',pg_temp.id(15),'balance',3,'expected_balance',1,'expected_unlimited',false));
  reset role; update public.guild_subscriptions set status='active' where owner_id=pg_temp.id(15);
  perform pg_temp.entrar(15); set local role authenticated; perform public.guild_credits_ensure();
  if pg_temp.saldo(15)<>'3' then raise exception 'FAIL 3: manual alterado: %',pg_temp.saldo(15); end if;
  -- Contrato cancelado: a remarcada devolve também o crédito do mês passado (16: plano 4 + 1).
  perform pg_temp.entrar(1); perform public.guild_edit('mission_cancel',jsonb_build_object('id',pg_temp.id(201),'reason','Fim'));
  reset role;
  if pg_temp.saldo(16) is distinct from '5' or pg_temp.saldo(11)<>'2' then raise exception 'FAIL 3: contrato cancelado % %',pg_temp.saldo(16),pg_temp.saldo(11); end if;
  -- Depois do início, não.
  update public.guild_missions set status='open',starts_at=now()-interval '1 second' where id=pg_temp.id(201); update public.guild_reservations set status='reserved' where id=pg_temp.id(306);
  perform pg_temp.entrar(16); set local role authenticated;
  if pg_temp.err('guild_manage','reschedule_cancel',jsonb_build_object('reservation_id',pg_temp.id(306))) is distinct from 'A sessão já começou: não dá mais para cancelar' then raise exception 'FAIL 3: depois do início'; end if;
  reset role;
  raise notice 'PASS 3: cancelamento comum, desistência, lançamento manual, reserva nova e contrato cancelado';
end $$;
rollback to limpo;

-- 3b. Contrato remarcado e depois cancelado, antes da sessão ou por não ter acontecido.
do $$
declare caso text; n int; volta text; saldos text; atual timestamptz;
begin
  foreach caso in array array['cancelado','não aconteceu','sem remarcar','não aconteceu sem remarcar'] loop
    begin
      perform pg_temp.ligar('reschedule');
      if caso not like '%sem remarcar' then
        perform pg_temp.entrar(1); set local role authenticated;
        -- Duas remarcações: o crédito volta uma vez só.
        for n in 1..2 loop
          select starts_at into atual from public.guild_missions where id=pg_temp.id(201);
          perform public.guild_manage('mission_reschedule',jsonb_build_object('mission_id',pg_temp.id(201),'starts_at',now()+make_interval(days=>n+10),'expected_starts_at',atual,'reason','x'));
        end loop;
        reset role;
      end if;
      -- O direito vale mesmo com a função desligada depois.
      update private.guild_features set enabled=false;
      if caso like 'não aconteceu%' then update public.guild_missions set starts_at=now()-interval '5 hours' where id=pg_temp.id(201); end if;
      perform pg_temp.limpar(); perform pg_temp.entrar(2); set local role authenticated;
      perform public.guild_edit('mission_cancel',jsonb_build_object('id',pg_temp.id(201),'reason','Fim'));
      if pg_temp.err('guild_edit','mission_cancel',jsonb_build_object('id',pg_temp.id(201),'reason','Fim')) is null then raise exception 'FAIL 3b: cancelou duas vezes'; end if;
      reset role;
      select string_agg(coalesce(pg_temp.saldo(x),'-'),',' order by x) into saldos from generate_series(11,16) x;
      -- 11 deste mês; 12, 14, 15 e 16 do passado; 13 sem gastar; 14 ilimitado.
      if saldos is distinct from (case when caso like '%sem remarcar' then '2,2,-,0 ilimitado,-,-' else '2,3,-,0 ilimitado,1,5' end) then raise exception 'FAIL 3b %: saldos %',caso,saldos; end if;
      for n in 11..16 loop
        volta:=case when n=13 then '' when n=11 or caso not like '%sem remarcar' then ' Seu crédito foi devolvido.' when caso='sem remarcar' then ' O crédito desta reserva era de outro mês e não volta.' else '' end;
        if pg_temp.avisos(n) is distinct from 'cancellation>'||(case when caso like 'não aconteceu%' then 'A sessão de M201 não aconteceu e foi cancelada.'||volta else 'O contrato M201 foi cancelado.'||volta||' Motivo: Fim' end)||'>201' then raise exception 'FAIL 3b %: % recebeu %',caso,n,pg_temp.avisos(n); end if;
      end loop;
      -- 15 regulariza: o plano soma ao devolvido, uma vez.
      update public.guild_subscriptions set status='active' where owner_id=pg_temp.id(15);
      perform pg_temp.entrar(15); set local role authenticated; perform public.guild_credits_ensure(); perform public.guild_credits_ensure(); reset role;
      if pg_temp.saldo(15) is distinct from (case when caso like '%sem remarcar' then '4' else '5' end) then raise exception 'FAIL 3b %: plano %',caso,pg_temp.saldo(15); end if;
      raise exception 'desfaz';
    exception when raise_exception then if sqlerrm<>'desfaz' then raise; end if; end;
  end loop;
  raise notice 'PASS 3b: contrato remarcado e cancelado devolve o crédito de qualquer mês, e o aviso diz isso';
end $$;
rollback to limpo;

-- 4. Corrigir recompensa.
do $$
declare b jsonb; e text; n int;
begin
  perform pg_temp.ligar('reward_fix');
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent,status,peg_awarded,gold_awarded_cp) values
   (pg_temp.id(401),pg_temp.id(204),pg_temp.id(11),pg_temp.id(111),pg_temp.mes(),false,'attended',2,5000),
   (pg_temp.id(402),pg_temp.id(204),pg_temp.id(12),pg_temp.id(112),pg_temp.mes(),false,'absent',0,0),
   (pg_temp.id(403),pg_temp.id(204),pg_temp.id(2),pg_temp.id(102),pg_temp.mes(),false,'attended',1,0);
  update public.guild_characters set peg=7,gold_cp=6000,level=2 where id=pg_temp.id(111); perform pg_temp.limpar();
  b:=jsonb_build_object('reservation_id',pg_temp.id(401),'peg',1,'gold_cp',3050,'expected_peg',2,'expected_gold_cp',5000,'reason','Digitado errado');
  set local role authenticated;
  foreach n in array array[1,11] loop
    perform pg_temp.entrar(n);
    if pg_temp.err('guild_manage','reward_fix',b) is distinct from 'Acesso administrativo necessário' then raise exception 'FAIL 4: conta %',n; end if;
  end loop;
  perform pg_temp.entrar(2);
  e:=concat_ws('|',pg_temp.err('guild_manage','reward_fix',b||'{"reason":""}'),pg_temp.err('guild_manage','reward_fix',b||'{"peg":3}'),pg_temp.err('guild_manage','reward_fix',b||'{"peg":-1}'),pg_temp.err('guild_manage','reward_fix',b-'peg'),
    pg_temp.err('guild_manage','reward_fix',b||'{"gold_cp":100000001}'),pg_temp.err('guild_manage','reward_fix',b||'{"peg":2,"gold_cp":5000}'),
    pg_temp.err('guild_manage','reward_fix',b||jsonb_build_object('reservation_id',pg_temp.id(402))),pg_temp.err('guild_manage','reward_fix',b||jsonb_build_object('reservation_id',pg_temp.id(403))),
    pg_temp.err('guild_manage','reward_fix',b||jsonb_build_object('reservation_id',pg_temp.id(302))),pg_temp.err('guild_manage','reward_fix',b-'expected_gold_cp'));
  if e<>'Informe o motivo, com até 300 caracteres|O PEG deste contrato vai de 0 a 2|O PEG deste contrato vai de 0 a 2|O PEG deste contrato vai de 0 a 2|O ouro vai de 0 a 1.000.000 PO|A recompensa já é essa|Só quem esteve presente tem recompensa para corrigir|Você não pode corrigir a recompensa do próprio personagem|Só dá para corrigir a recompensa de contrato encerrado|A recompensa mudou enquanto você editava. Confira o valor atual e tente de novo.' then raise exception 'FAIL 4: %',e; end if;
  -- 7 PEG, nível 2 pede 6: tirar 2 não pode; tirar 1 pode.
  if pg_temp.err('guild_manage','reward_fix',b||'{"peg":0}') is distinct from 'P11 já está no nível 2, que pede 6 PEG, e ficaria com 5. O nível não desce, então esta correção não pode ser feita.' then raise exception 'FAIL 4: nível'; end if;
  perform public.guild_manage('reward_fix',b);
  if pg_temp.err('guild_manage','reward_fix',b) not like 'A recompensa mudou%' then raise exception 'FAIL 4: segundo envio'; end if;
  reset role;
  if (select (peg,gold_cp,level) from public.guild_characters where id=pg_temp.id(111)) is distinct from (6,4050::bigint,2)
     or (select (peg_awarded,gold_awarded_cp,status) from public.guild_reservations where id=pg_temp.id(401)) is distinct from (1,3050::bigint,'attended'::text) then raise exception 'FAIL 4: valores'; end if;
  if (select (kind,gold_delta_cp,peg_delta,reference_id,note) from public.guild_ledger where character_id=pg_temp.id(111) order by id desc limit 1) is distinct from ('ajuste'::text,-1950::bigint,-1,pg_temp.id(204),'Digitado errado'::text) then raise exception 'FAIL 4: extrato'; end if;
  if pg_temp.avisos(11) is distinct from 'reward>A recompensa de M204 foi corrigida de 2 PEG e 50 PO para 1 PEG e 30,5 PO. Motivo: Digitado errado>111' then raise exception 'FAIL 4: %',pg_temp.avisos(11); end if;
  if not exists(select 1 from public.guild_events where action='reward_fix' and actor_id=pg_temp.id(2) and target_id=pg_temp.id(401) and detail='Recompensa de P11 de 2 PEG e 50 PO para 1 PEG e 30,5 PO. Motivo: Digitado errado') then raise exception 'FAIL 4: histórico'; end if;
  -- Ouro já gasto. E o Super ADM aumenta a recompensa.
  update public.guild_characters set gold_cp=1000 where id=pg_temp.id(111); perform pg_temp.entrar(3); set local role authenticated;
  b:=b||'{"peg":1,"gold_cp":0,"expected_peg":1,"expected_gold_cp":3050}';
  if pg_temp.err('guild_manage','reward_fix',b) is distinct from 'P11 já gastou parte desse ouro: tem 10 PO, e a correção tiraria 30,5 PO' then raise exception 'FAIL 4: ouro negativo: %',pg_temp.err('guild_manage','reward_fix',b); end if;
  perform public.guild_manage('reward_fix',b||'{"peg":2,"gold_cp":4050}'); reset role;
  if (select (peg,gold_cp) from public.guild_characters where id=pg_temp.id(111)) is distinct from (7,2000::bigint) then raise exception 'FAIL 4: aumento'; end if;
  raise notice 'PASS 4: correção pela diferença, com extrato, histórico, aviso e recusas';
end $$;
rollback to limpo;

-- 5. Mestre sem duas mesas no mesmo horário.
do $$
declare t timestamptz; c jsonb;
begin
  -- Choque anterior à regra: 202 e 205.
  select starts_at into t from public.guild_missions where id=pg_temp.id(202);
  insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,band,difficulty) values(pg_temp.id(205),pg_temp.id(1),'M205','F',t+interval '1 hour',120,3,1,2);
  perform pg_temp.ligar('gm_no_overlap'); perform pg_temp.ligar('reschedule');
  perform pg_temp.entrar(1); set local role authenticated;
  c:=pg_temp.contrato(jsonb_build_object('starts_at',t-interval '119 minutes'));
  if pg_temp.err('guild_action','mission_create',c) is distinct from 'Você já mestra M202 nesse horário ('||pg_temp.quando(t)||'). Escolha outra data ou hora.' then raise exception 'FAIL 5: criar: %',pg_temp.err('guild_action','mission_create',c); end if;
  -- Terminar quando a outra começa não é choque. O segundo envio igual já é.
  c:=c||jsonb_build_object('starts_at',t-interval '2 hours');
  if pg_temp.err('guild_action','mission_create',c) is not null or pg_temp.err('guild_action','mission_create',c) not like 'Você já mestra Novo%' then raise exception 'FAIL 5: encostado'; end if;
  -- O choque antigo aceita edição sem mudar a hora e encurtar; mudar para outro choque, não.
  c:=pg_temp.contrato(jsonb_build_object('id',pg_temp.id(205),'title','M205b','starts_at',t+interval '1 hour'));
  if pg_temp.err('guild_edit','mission_edit',c) is not null or pg_temp.err('guild_edit','mission_edit',c||'{"duration_minutes":90}') is not null
     or pg_temp.err('guild_edit','mission_edit',c||'{"duration_minutes":180}') not like 'Você já mestra M202%'
     or pg_temp.err('guild_edit','mission_edit',c||jsonb_build_object('starts_at',t+interval '30 minutes')) not like 'Você já mestra M202%' then raise exception 'FAIL 5: editar'; end if;
  -- Remarcar, pelo mestre e pela administração.
  c:=jsonb_build_object('mission_id',pg_temp.id(201),'starts_at',t,'expected_starts_at',(select starts_at from public.guild_missions where id=pg_temp.id(201)),'reason','x');
  if pg_temp.err('guild_manage','mission_reschedule',c) not like 'Você já mestra M202%' then raise exception 'FAIL 5: remarcar'; end if;
  perform pg_temp.entrar(2);
  if pg_temp.err('guild_manage','mission_reschedule',c) not like 'O mestre deste contrato já mestra M202%' then raise exception 'FAIL 5: remarcar pela administração'; end if;
  -- Outro mestre usa a hora à vontade, e contrato cancelado libera a hora.
  perform pg_temp.entrar(6);
  if pg_temp.err('guild_action','mission_create',pg_temp.contrato(jsonb_build_object('starts_at',t))) is not null then raise exception 'FAIL 5: outro mestre'; end if;
  perform pg_temp.entrar(1); perform public.guild_edit('mission_cancel',jsonb_build_object('id',pg_temp.id(202),'reason','x')); perform public.guild_edit('mission_cancel',jsonb_build_object('id',pg_temp.id(205),'reason','x'));
  if pg_temp.err('guild_manage','mission_reschedule',c) is not null then raise exception 'FAIL 5: hora liberada'; end if;
  reset role;
  raise notice 'PASS 5: criar, editar e remarcar respeitam a agenda do mestre; choque antigo fica';
end $$;
rollback to limpo;

-- 6. Nome e preço do item.
do $$
declare b jsonb; compra jsonb; e text;
begin
  perform pg_temp.ligar('item_edit'); update public.guild_characters set gold_cp=10000 where id=pg_temp.id(111);
  b:=jsonb_build_object('item_id',pg_temp.id(501),'name',' Escudo de carvalho ','price_cp',2000,'expected_name','Escudo','expected_price_cp',1000);
  compra:=jsonb_build_object('item_id',pg_temp.id(501),'character_id',pg_temp.id(111),'expected_price_cp',1000);
  perform pg_temp.entrar(11); set local role authenticated; perform public.guild_action('buy',compra);
  if pg_temp.err('guild_manage','item_edit',b) is distinct from 'Acesso administrativo necessário' then raise exception 'FAIL 6: jogador'; end if;
  perform pg_temp.entrar(1);
  if pg_temp.err('guild_manage','item_edit',b) is distinct from 'Acesso administrativo necessário' then raise exception 'FAIL 6: mestre'; end if;
  perform pg_temp.entrar(2);
  if pg_temp.err('guild_manage','item_edit',b||'{"name":" "}') not like '%guild_items_name_check%' or pg_temp.err('guild_manage','item_edit',b||jsonb_build_object('name',repeat('x',101))) not like '%guild_items_name_check%' or pg_temp.err('guild_manage','item_edit',b||'{"price_cp":0}') not like '%guild_items_price_cp_check%'
     or pg_temp.err('guild_manage','item_edit',b||'{"price_cp":100000001}') not like '%guild_items_price_cp_check%' or pg_temp.err('guild_manage','item_edit',b-'price_cp') not like '%null value%' or pg_temp.err('guild_manage','item_edit',b-'name') not like '%null value%' then raise exception 'FAIL 6: limites'; end if;
  if pg_temp.err('guild_manage','item_edit',b||'{"name":"Escudo","price_cp":1000}') is distinct from 'O item já tem esse nome e esse preço' or pg_temp.err('guild_manage','item_edit',b||jsonb_build_object('item_id',pg_temp.id(599))) is distinct from 'Item não encontrado' then raise exception 'FAIL 6: recusas'; end if;
  perform public.guild_manage('item_edit',b);
  if pg_temp.err('guild_manage','item_edit',b) is distinct from 'O item mudou enquanto você editava. Confira os valores atuais e tente de novo.' then raise exception 'FAIL 6: segundo envio'; end if;
  -- Compra que viu o preço antigo é recusada; a nova guarda o nome novo; a antiga não muda.
  perform pg_temp.entrar(11);
  e:=pg_temp.err('guild_action','buy',compra);
  if e is distinct from 'Preço alterado; atualize o mercado' then raise exception 'FAIL 6: compra em andamento: %',e; end if;
  perform public.guild_action('buy',compra||'{"expected_price_cp":2000}');
  if (select string_agg(item_name||' '||price_cp,'|' order by price_cp) from public.guild_purchases where owner_id=pg_temp.id(11)) is distinct from 'Escudo 1000|Escudo de carvalho 2000' then raise exception 'FAIL 6: compras'; end if;
  reset role;
  if not exists(select 1 from public.guild_events where action='item_edit' and detail='Escudo, 10 PO → Escudo de carvalho, 20 PO') then raise exception 'FAIL 6: histórico'; end if;
  raise notice 'PASS 6: nome e preço do item, sem mudar compras feitas';
end $$;
rollback to limpo;

-- 7. Permissões.
do $$
declare f regprocedure; total int:=0;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='private'::regnamespace and p.proname in ('guild_short_title','guild_when_text','guild_gold_text','guild_mission_schedule','guild_credit_grant','guild_credit_manual','guild_reservation_rescheduled','guild_reservation_notice','guild_purchase_name','guild_manage') loop
    total:=total+1;
    if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef and p.proconfig=array['search_path=""'])
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0) or has_function_privilege('anon',f,'EXECUTE')
       or has_function_privilege('authenticated',f,'EXECUTE')<>(f::text ~ 'guild_manage\(') then raise exception 'FAIL 7: %',f; end if;
  end loop;
  if total<>10 or has_function_privilege('anon','public.guild_manage(text,jsonb)','EXECUTE') or not has_function_privilege('authenticated','public.guild_manage(text,jsonb)','EXECUTE') then raise exception 'FAIL 7: % funções',total; end if;
  -- Sem conta não responde.
  perform set_config('request.jwt.claims','',true);
  if pg_temp.err('guild_manage','item_edit','{}') is distinct from 'Acesso não autorizado' then raise exception 'FAIL 7: sem conta'; end if;
  raise notice 'PASS 7: search_path vazio e permissões';
end $$;

rollback;
