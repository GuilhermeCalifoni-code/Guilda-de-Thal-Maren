-- Ciclo 1: executar em banco local/de teste com todas as migrações aplicadas
-- (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção.
-- Contas fictícias; tudo é revertido no fim.
begin;
set constraints all immediate;

insert into auth.users (
  id, email, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data
) values
  ('c1000000-0000-4000-8000-000000000001','c1-gm@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"gm"}','{"display_name":"Mestre C1"}'),
  ('c1000000-0000-4000-8000-000000000002','c1-player@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"player"}','{"display_name":"Jogadora C1"}');

insert into public.guild_characters(id,owner_id,name,ancestry,class_name) values
  ('c1000000-0000-4000-8000-000000000101','c1000000-0000-4000-8000-000000000002','Personagem C1','Humano','Guerreiro');

-- Um contrato passado por valor de ouro; o título identifica o caso.
create temp table c1_cases(n int primary key, cp bigint, peg int, expected text) on commit drop;
insert into c1_cases values
  (1,1250,2,'12,5 PO'), (2,1200,2,'12 PO'), (3,5,2,'0,05 PO'), (4,1000,2,'10 PO'),
  (5,0,2,'0 PO'), (6,1205,2,'12,05 PO'), (7,1234,2,'12,34 PO'), (8,50,2,'0,5 PO'),
  (9,100000,2,'1.000 PO'), (10,123450,2,'1.234,5 PO'), (11,100000000,2,'1.000.000 PO'),
  (12,0,0,null);
grant select on c1_cases to authenticated;

insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty)
select ('c1000000-0000-4000-8000-'||lpad((200+n)::text,12,'0'))::uuid,'c1000000-0000-4000-8000-000000000001',
  'Contrato C1-'||n,'Fixture',now()-interval '1 day',120,4,1,1,2 from c1_cases;
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent)
select ('c1000000-0000-4000-8000-'||lpad((300+n)::text,12,'0'))::uuid,
  ('c1000000-0000-4000-8000-'||lpad((200+n)::text,12,'0'))::uuid,
  'c1000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000101',
  date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,false from c1_cases;

-- O mestre encerra cada contrato pela função pública, como o site faz.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
do $$
declare t record;
begin
  for t in select * from c1_cases order by n loop
    if (public.guild_action('mission_close',jsonb_build_object(
      'mission_id','c1000000-0000-4000-8000-'||lpad((200+t.n)::text,12,'0'),
      'result','Sucesso','narrative','Fixture',
      'rewards',jsonb_build_object('c1000000-0000-4000-8000-'||lpad((300+t.n)::text,12,'0'),
        jsonb_build_object('peg',t.peg,'gold_cp',t.cp))))->>'ok') is distinct from 'true' then
      raise exception 'FAIL: encerramento do caso %',t.n;
    end if;
  end loop;
end $$;

-- A jogadora lê as próprias mensagens.
select set_config('request.jwt.claims','{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}',true);
do $$
declare t record; got text; wanted text;
begin
  for t in select * from c1_cases where expected is not null order by n loop
    wanted:='Recompensas registradas: '||t.peg||' PEG e '||t.expected||' em Contrato C1-'||t.n||'.';
    select message into got from public.guild_notifications
      where kind='reward' and message like '% em Contrato C1-'||t.n||'.';
    if got is distinct from wanted then
      raise exception 'FAIL 1: % cp gerou "%", esperado "%"',t.cp,got,wanted;
    end if;
  end loop;
  raise notice 'PASS 1: ouro formatado como no site em todos os valores';
  if (select count(*) from public.guild_notifications where kind='reward')
     <> (select count(*) from c1_cases where expected is not null) then
    raise exception 'FAIL 2: ausente recebeu mensagem ou houve duplicata';
  end if;
  raise notice 'PASS 2: uma mensagem por presença, nenhuma para ausente';
  if (select count(*) from public.guild_notifications where kind='reservation'
      and message ~ '^Seu nome foi inscrito em Contrato C1-\d+\.$') <> (select count(*) from c1_cases) then
    raise exception 'FAIL 3: mensagem de reserva mudou';
  end if;
end $$;
reset role;

-- Cancelamento continua com o mesmo texto.
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty) values
  ('c1000000-0000-4000-8000-000000000299','c1000000-0000-4000-8000-000000000001','Contrato C1 cancelado','Fixture',now()+interval '5 days',120,4,1,1,2);
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values
  ('c1000000-0000-4000-8000-000000000399','c1000000-0000-4000-8000-000000000299','c1000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000101',date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,false);
update public.guild_reservations set status='canceled' where id='c1000000-0000-4000-8000-000000000399';

do $$
declare f oid:='private.guild_reservation_notice()'::regprocedure;
begin
  if not exists(select 1 from public.guild_notifications where owner_id='c1000000-0000-4000-8000-000000000002'
    and kind='cancellation' and message='Sua reserva em Contrato C1 cancelado foi cancelada.') then
    raise exception 'FAIL 3: mensagem de cancelamento mudou';
  end if;
  raise notice 'PASS 3: mensagens de reserva e cancelamento inalteradas';

  if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef and p.proconfig=array['search_path=""']
      and p.proowner=(select proowner from pg_proc where oid='private.guild_mission_notice()'::regprocedure))
     or has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE')
     or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0) then
    raise exception 'FAIL 4: security definer, search_path, dono ou permissões';
  end if;
  if (select count(*) from pg_trigger where tgfoid=f and tgrelid='public.guild_reservations'::regclass and tgenabled='O') <> 1 then
    raise exception 'FAIL 4: gatilho';
  end if;
  raise notice 'PASS 4: função protegida e gatilho preservado';

  if (select count(*) from pg_indexes where schemaname='public' and tablename='guild_purchases' and indexdef in (
    'CREATE INDEX guild_purchases_owner ON public.guild_purchases USING btree (owner_id, created_at DESC)',
    'CREATE INDEX guild_purchases_character ON public.guild_purchases USING btree (character_id, created_at DESC)')) <> 2 then
    raise exception 'FAIL 5: índices de guild_purchases';
  end if;
  raise notice 'PASS 5: índices de compras por dono e por personagem';
end $$;

rollback;
