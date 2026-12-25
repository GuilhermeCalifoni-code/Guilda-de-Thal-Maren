-- Ciclo 13, avisos e limites diários: executar em banco local/de teste com a migração
-- 20261225183703 aplicada (psql -v ON_ERROR_STOP=1 -f ...), com ou sem a do MFA e a do ciclo
-- 11. Não executar em produção. Contas e textos fictícios; tudo é revertido no fim.
begin;
set constraints all immediate;
update private.guild_features set enabled=false;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('d3000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
-- aal2 para valer também com a migração do MFA; o Super ADM tem o autenticador.
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
-- Devolve o texto do erro, ou null se a chamada foi aceita.
create function pg_temp.err(fn text,a text,b jsonb) returns text language plpgsql as $$
begin execute format('select public.%I($1,$2)',fn) using a,b; return null;
exception when others then return sqlerrm; end $$;
-- Mensagens da conta, na ordem em que chegaram, e limpeza entre as etapas.
create function pg_temp.avisos(n int) returns text language sql security definer as
$$ select string_agg(kind||'>'||message||'>'||coalesce(right(target_id::text,3),'-'),'|' order by ctid) from public.guild_notifications where owner_id=('d3000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.limpar() returns void language sql security definer as $$ delete from public.guild_notifications $$;

-- 1 mestre, 2 ADM, 11 a 15 jogadores. Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'d3-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case n when 1 then 'gm' when 2 then 'admin' else 'player' end),jsonb_build_object('display_name','Conta '||n)
from unnest(array[1,2,11,12,13,14,15]) n;
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,sheet_details,created_at)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro','{"hp_max":"10","hp_current":"9"}',now()-interval '2 days' from unnest(array[11,12,13,14,15]) n;
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty)
select pg_temp.id(n),pg_temp.id(1),'M'||n,'F',now()+interval '100 hours',120,3,0,1,2 from unnest(array[201,202]) n;
create function pg_temp.mes() returns date language sql as $$ select date_trunc('month',now() at time zone 'America/Sao_Paulo')::date $$;
insert into public.guild_credits(owner_id,cycle,balance) select pg_temp.id(n),pg_temp.mes(),2 from unnest(array[11,12,13]) n;
-- 11 pagou com crédito do mês, 12 com o de outro mês, 13 sem gastar. 14 espera nas duas.
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values
 (pg_temp.id(401),pg_temp.id(201),pg_temp.id(11),pg_temp.id(111),pg_temp.mes(),true),
 (pg_temp.id(402),pg_temp.id(201),pg_temp.id(12),pg_temp.id(112),(pg_temp.mes()-interval '1 month')::date,true),
 (pg_temp.id(403),pg_temp.id(201),pg_temp.id(13),pg_temp.id(113),pg_temp.mes(),false);
update public.guild_missions set booked=3 where id=pg_temp.id(201);
insert into public.guild_waitlist(mission_id,owner_id,character_id) select pg_temp.id(n),pg_temp.id(14),pg_temp.id(114) from unnest(array[201,202]) n;
select pg_temp.limpar();
savepoint limpo;

-- 1. Aviso de vaga: um por contrato até a leitura.
do $$
declare vaga text:='vacancy>Uma vaga abriu em M201. Consulte o mural para reservar.>201';
begin
  update public.guild_missions set booked=2 where id=pg_temp.id(201);
  update public.guild_missions set booked=3 where id=pg_temp.id(201);
  update public.guild_missions set booked=2 where id=pg_temp.id(201);
  if pg_temp.avisos(14) is distinct from vaga then raise exception 'FAIL 1: repetiu: %',pg_temp.avisos(14); end if;
  -- Outro contrato avisa; depois de lido, o mesmo volta a avisar.
  update public.guild_missions set booked=3 where id=pg_temp.id(202);
  update public.guild_missions set booked=2 where id=pg_temp.id(202);
  if pg_temp.avisos(14) not like '%|%M202%' then raise exception 'FAIL 1: outro contrato'; end if;
  perform pg_temp.entrar(14); set local role authenticated; perform public.guild_extra('notifications_read','{}'); reset role;
  update public.guild_missions set booked=3 where id=pg_temp.id(201);
  update public.guild_missions set booked=2 where id=pg_temp.id(201);
  if (select count(*) from public.guild_notifications where kind='vacancy' and target_id=pg_temp.id(201))<>2 then raise exception 'FAIL 1: depois de lido'; end if;
  raise notice 'PASS 1: aviso de vaga não se repete antes da leitura';
end $$;
rollback to limpo;

-- 2. Limite diário de boatos e personagens, por conta.
do $$
declare n int; b jsonb:='{"title":"T","body":"B"}'; c jsonb:='{"name":"N","ancestry":"H","class_name":"B","abilities":[15,14,13,12,10,8]}'; antigos int;
begin
  -- O que é de antes das 24 horas não conta nem muda.
  insert into public.guild_rumors(author_id,title,body,created_at) select pg_temp.id(11),'A','B',now()-interval '25 hours' from generate_series(1,15);
  perform pg_temp.entrar(11); set local role authenticated;
  for n in 1..10 loop
    if pg_temp.err('guild_action','rumor_create',b) is not null or pg_temp.err('guild_action','character_create',c) is not null then raise exception 'FAIL 2: criação %',n; end if;
  end loop;
  if pg_temp.err('guild_action','rumor_create',b) is distinct from 'Você já contou 10 boatos nas últimas 24 horas. Volte a contar amanhã.' or pg_temp.err('guild_action','character_create',c) is distinct from 'Você já criou 10 personagens nas últimas 24 horas. Volte a criar amanhã.' then raise exception 'FAIL 2: passou do limite'; end if;
  perform pg_temp.entrar(12);
  if pg_temp.err('guild_action','rumor_create',b) is not null or pg_temp.err('guild_action','character_create',c) is not null then raise exception 'FAIL 2: outra conta'; end if;
  reset role;
  select count(*) into antigos from public.guild_rumors where author_id=pg_temp.id(11);
  if antigos<>25 then raise exception 'FAIL 2: % boatos',antigos; end if;
  raise notice 'PASS 2: dez por dia e por conta; o que já existe fica';
end $$;
rollback to limpo;

-- 3. Cancelamento antes da sessão: motivo, crédito e fila.
do $$
declare saldo int;
begin
  perform pg_temp.entrar(1); set local role authenticated;
  perform public.guild_edit('mission_cancel',jsonb_build_object('id',pg_temp.id(201),'reason',' Mestre doente '));
  reset role;
  if pg_temp.avisos(11) is distinct from 'cancellation>O contrato M201 foi cancelado. Seu crédito foi devolvido. Motivo: Mestre doente>201'
     or pg_temp.avisos(12) is distinct from 'cancellation>O contrato M201 foi cancelado. O crédito desta reserva era de outro mês e não volta. Motivo: Mestre doente>201'
     or pg_temp.avisos(13) is distinct from 'cancellation>O contrato M201 foi cancelado. Motivo: Mestre doente>201'
     or pg_temp.avisos(14) is distinct from 'notice>O contrato M201, em que você esperava uma vaga, foi cancelado. Motivo: Mestre doente>201' then raise exception 'FAIL 3: % % % %',pg_temp.avisos(11),pg_temp.avisos(12),pg_temp.avisos(13),pg_temp.avisos(14); end if;
  -- O aviso diz o que de fato aconteceu com o saldo.
  if (select string_agg(balance::text,',' order by owner_id) from public.guild_credits where owner_id in (pg_temp.id(11),pg_temp.id(12),pg_temp.id(13)))<>'3,2,2' then raise exception 'FAIL 3: saldo'; end if;
  if (select (status,cancel_reason,booked)::text from public.guild_missions where id=pg_temp.id(201))<>'(canceled,"Mestre doente",0)' or exists(select 1 from public.guild_waitlist where mission_id=pg_temp.id(201) and status='waiting') then raise exception 'FAIL 3: contrato'; end if;
  raise notice 'PASS 3: motivo e crédito no aviso; a fila também sabe';
end $$;
rollback to limpo;
do $$
begin
  -- Título e motivo longos cabem na mensagem, e o crédito não é cortado.
  update public.guild_missions set title=repeat('T',120) where id=pg_temp.id(201);
  perform pg_temp.entrar(1); set local role authenticated;
  perform public.guild_edit('mission_cancel',jsonb_build_object('id',pg_temp.id(201),'reason',repeat('r',500)));
  reset role;
  if (select max(length(message)) from public.guild_notifications)<>300 or pg_temp.avisos(11) not like '%Seu crédito foi devolvido. Motivo: r%' then raise exception 'FAIL 4: tamanho'; end if;
  -- Quem cancela a própria reserva recebe a mensagem de sempre.
  update public.guild_missions set booked=1 where id=pg_temp.id(202);
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values(pg_temp.id(405),pg_temp.id(202),pg_temp.id(11),pg_temp.id(111),pg_temp.mes(),false);
  perform pg_temp.limpar(); perform pg_temp.entrar(11); set local role authenticated;
  perform public.guild_action('cancel',jsonb_build_object('reservation_id',pg_temp.id(405))); reset role;
  if pg_temp.avisos(11) is distinct from 'cancellation>Sua reserva em M202 foi cancelada.>202' then raise exception 'FAIL 4: %',pg_temp.avisos(11); end if;
  -- Encerrado: a fila é avisada uma vez.
  perform pg_temp.limpar(); update public.guild_missions set starts_at=now()-interval '3 hours' where id=pg_temp.id(202);
  perform pg_temp.entrar(1); set local role authenticated;
  perform public.guild_action('mission_close',jsonb_build_object('mission_id',pg_temp.id(202),'result','Sucesso','narrative','N','rewards','{}'::jsonb)); reset role;
  if pg_temp.avisos(14) is distinct from 'notice>O contrato M202 foi encerrado, e a lista de espera em que você estava terminou.>202' then raise exception 'FAIL 4: fila no fim: %',pg_temp.avisos(14); end if;
  raise notice 'PASS 4: textos longos, reserva cancelada pela pessoa e fila de contrato encerrado';
end $$;
rollback to limpo;

-- 5. Crédito e assinatura.
do $$
declare c jsonb; s jsonb; pre text:='notice>A administração ajustou seus créditos deste mês. Agora você tem ';
begin
  perform pg_temp.entrar(2); set local role authenticated;
  c:=jsonb_build_object('owner_id',pg_temp.id(11));
  if pg_temp.err('guild_action','credit_set',c||'{"balance":2}') is not null or pg_temp.avisos(11) is not null then raise exception 'FAIL 5: avisou sem mudar'; end if;
  perform public.guild_action('credit_set',c||'{"balance":3,"expected_balance":2,"expected_unlimited":false}');
  if pg_temp.avisos(11) is distinct from pre||'3 créditos.>-' then raise exception 'FAIL 5: %',pg_temp.avisos(11); end if;
  if pg_temp.err('guild_action','credit_set',c||'{"balance":9,"expected_balance":2}') is distinct from 'O saldo mudou enquanto você editava. Confira o valor atual e tente de novo.' then raise exception 'FAIL 5: conflito'; end if;
  perform pg_temp.limpar(); perform public.guild_action('credit_set',c||'{"balance":1}'); perform public.guild_action('credit_set',c||'{"balance":0}'); perform public.guild_action('credit_set',c||'{"balance":0,"unlimited":true}'); perform public.guild_action('credit_set',c||'{"balance":7,"unlimited":true}');
  if pg_temp.avisos(11) is distinct from pre||'1 crédito.>-|'||pre||'nenhum crédito.>-|'||pre||'créditos ilimitados.>-' then raise exception 'FAIL 5: %',pg_temp.avisos(11); end if;
  -- Sem lançamento no mês: zero não é novidade; um valor é. Com a conferência da tela também.
  perform public.guild_action('credit_set',jsonb_build_object('owner_id',pg_temp.id(14),'balance',0,'expected_balance',null,'expected_unlimited',null));
  perform public.guild_action('credit_set',jsonb_build_object('owner_id',pg_temp.id(15),'balance',4,'expected_balance',null,'expected_unlimited',null));
  if pg_temp.avisos(14) is not null or pg_temp.avisos(15) is distinct from pre||'4 créditos.>-' then raise exception 'FAIL 5: sem lançamento'; end if;
  -- A staff não depende de crédito nem de plano.
  perform public.guild_action('credit_set',jsonb_build_object('owner_id',pg_temp.id(1),'balance',5));
  if pg_temp.avisos(1) is not null then raise exception 'FAIL 5: staff'; end if;
  perform pg_temp.limpar(); s:=jsonb_build_object('owner_id',pg_temp.id(12),'plan','explorador','status','active');
  perform public.guild_action('subscription_set',s); perform public.guild_action('subscription_set',s||jsonb_build_object('current_period_end',now()+interval '30 days'));
  if pg_temp.avisos(12) is distinct from 'notice>A administração atualizou sua assinatura. Plano Explorador ativo, com 4 créditos por mês.>-' then raise exception 'FAIL 5: %',pg_temp.avisos(12); end if;
  perform pg_temp.limpar(); perform public.guild_action('subscription_set',s||'{"status":"past_due"}'); perform public.guild_action('subscription_set',s||'{"plan":"lendario","status":"canceled"}'); perform public.guild_action('subscription_set',s||'{"plan":null,"status":"active"}');
  if pg_temp.avisos(12) is distinct from 'notice>A administração atualizou sua assinatura. Plano Explorador em atraso: regularize para receber créditos e fazer novas reservas.>-|notice>A administração atualizou sua assinatura. Plano Lendário cancelado: você não recebe novos créditos nem faz novas reservas.>-|notice>A administração atualizou sua assinatura. Você está sem plano.>-' then raise exception 'FAIL 5: %',pg_temp.avisos(12); end if;
  -- O crédito automático do mês entra em silêncio.
  reset role; delete from public.guild_credits where owner_id=pg_temp.id(13); set local role authenticated;
  perform public.guild_action('subscription_set',jsonb_build_object('owner_id',pg_temp.id(13),'plan','veterano','status','active'));
  perform pg_temp.limpar(); perform pg_temp.entrar(13); perform public.guild_credits_ensure(); reset role;
  if (select balance from public.guild_credits where owner_id=pg_temp.id(13) and cycle=pg_temp.mes())<>6 or pg_temp.avisos(13) is not null then raise exception 'FAIL 5: crédito do mês avisou'; end if;
  raise notice 'PASS 5: ajuste de crédito e de plano avisam o valor novo, só quando muda';
end $$;
rollback to limpo;

-- 6. Permissões.
do $$
declare f regprocedure; total int:=0;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='private'::regnamespace and p.proname in ('guild_daily_limit','guild_credit_text','guild_plan_text','guild_account_notice','guild_action','guild_edit','guild_mission_notice','guild_reservation_notice') loop
    total:=total+1;
    if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef and p.proconfig=array['search_path=""'])
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0) or has_function_privilege('anon',f,'EXECUTE')
       or has_function_privilege('authenticated',f,'EXECUTE')<>(f::text ~ '(guild_action|guild_edit)\(') then raise exception 'FAIL 6: %',f; end if;
  end loop;
  if total<>8 then raise exception 'FAIL 6: % funções',total; end if;
  raise notice 'PASS 6: search_path vazio e permissões';
end $$;

rollback;
