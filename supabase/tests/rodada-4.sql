-- Etapa A: executar em banco local/de teste com o schema anterior e a
-- migração da Rodada 4 já aplicados (psql -v ON_ERROR_STOP=1 -f ...).
-- Não executar em produção. Fixtures de identidade isoladas; tudo é revertido.
begin;

do $$
begin
  if exists (
    select 1 from public.profiles p
    where not exists (select 1 from public.guild_subscriptions s where s.owner_id=p.id)
  ) then raise exception 'FAIL: backfill incompleto'; end if;
  if exists (
    select 1 from public.profiles p join public.guild_subscriptions s on s.owner_id=p.id
    where s.status is distinct from 'active'
       or s.plan is distinct from (case when p.role in ('gm','admin','super_admin') then 'lendario' end)
       or s.provider is distinct from (case when p.role in ('gm','admin','super_admin') then 'staff' end)
  ) then raise exception 'FAIL: backfill de cortesia por cargo'; end if;
  raise notice 'PASS extra: backfill ativo, cortesia Lendário para staff e sem plano para jogadores';
end $$;

-- O trigger original é DEFERRABLE INITIALLY DEFERRED. Dispare-o nesta transação
-- para testar o provisionamento de perfil e assinatura, em vez de inserir perfis à mão.
set constraints all immediate;

insert into auth.users (
  id, email, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data
) values
  ('94000000-0000-4000-8000-000000000001','r4-gm1@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"gm"}','{"display_name":"Mestre R4 A"}'),
  ('94000000-0000-4000-8000-000000000002','r4-gm2@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"gm"}','{"display_name":"Mestre R4 B"}'),
  ('94000000-0000-4000-8000-000000000003','r4-adm@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"admin"}','{"display_name":"ADM R4"}'),
  ('94000000-0000-4000-8000-000000000004','r4-player@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"player"}','{"display_name":"Jogadora R4"}'),
  ('94000000-0000-4000-8000-000000000005','r4-super@example.invalid','authenticated','authenticated',now(),'{"guild_managed":true,"guild_role":"super_admin"}','{"display_name":"Super ADM R4"}');

do $$
begin
  if (select count(*) from public.guild_subscriptions where owner_id in (
    '94000000-0000-4000-8000-000000000001','94000000-0000-4000-8000-000000000002',
    '94000000-0000-4000-8000-000000000003','94000000-0000-4000-8000-000000000005'
  ) and status='active' and plan='lendario' and provider='staff') <> 4
  or not exists (select 1 from public.guild_subscriptions
    where owner_id='94000000-0000-4000-8000-000000000004'
      and status='active' and plan is null and provider is null) then
    raise exception 'FAIL: provisionamento automático da assinatura';
  end if;
  raise notice 'PASS: quatro perfis staff Lendário, jogadora ativa sem plano';
end $$;

insert into public.guild_characters(id,owner_id,name,ancestry,class_name,sheet_details) values
 ('94000000-0000-4000-8000-000000000101','94000000-0000-4000-8000-000000000001','Personagem GM','Humano','Guerreiro','{"hp_max":"10","hp_current":"10"}'),
 ('94000000-0000-4000-8000-000000000103','94000000-0000-4000-8000-000000000003','Personagem ADM','Humano','Guerreiro','{"hp_max":"10","hp_current":"10"}'),
 ('94000000-0000-4000-8000-000000000104','94000000-0000-4000-8000-000000000004','Personagem jogadora','Humano','Guerreiro','{"hp_max":"10","hp_current":"10"}'),
 ('94000000-0000-4000-8000-000000000105','94000000-0000-4000-8000-000000000005','Personagem Super ADM','Humano','Guerreiro','{"hp_max":"10","hp_current":"10"}');

insert into public.guild_credits(owner_id,cycle,balance,unlimited) values
 ('94000000-0000-4000-8000-000000000001',date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,4,false),
 ('94000000-0000-4000-8000-000000000004',date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,3,false);

insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty) values
 ('94000000-0000-4000-8000-000000000201','94000000-0000-4000-8000-000000000001','Contrato próprio','Fixture',now()+interval '5 days',120,4,0,1,1),
 ('94000000-0000-4000-8000-000000000202','94000000-0000-4000-8000-000000000002','Contrato de outro mestre','Fixture',now()+interval '6 days',120,4,0,1,1),
 ('94000000-0000-4000-8000-000000000203','94000000-0000-4000-8000-000000000001','Contrato próprio cheio','Fixture',now()+interval '7 days',120,1,1,1,1),
 ('94000000-0000-4000-8000-000000000204','94000000-0000-4000-8000-000000000001','Contrato passado com reserva antiga','Fixture',now()-interval '1 day',120,4,1,1,1),
 ('94000000-0000-4000-8000-000000000205','94000000-0000-4000-8000-000000000002','Reserva antiga da jogadora','Fixture',now()+interval '8 days',120,4,1,1,1),
 ('94000000-0000-4000-8000-000000000206','94000000-0000-4000-8000-000000000002','Cortesia sem créditos','Fixture',now()+interval '9 days',120,4,0,1,1),
 ('94000000-0000-4000-8000-000000000207','94000000-0000-4000-8000-000000000002','Cortesia com assinatura atrasada','Fixture',now()+interval '10 days',120,4,0,1,1),
 ('94000000-0000-4000-8000-000000000208','94000000-0000-4000-8000-000000000002','Fila externa de cortesia','Fixture',now()+interval '11 days',120,1,1,1,1),
 ('94000000-0000-4000-8000-000000000209','94000000-0000-4000-8000-000000000002','Fila externa com assinatura atrasada','Fixture',now()+interval '12 days',120,1,1,1,1);

-- Inserção privilegiada apenas para simular o dado histórico proibido pelo reserve
-- novo e uma reserva que antecede o atraso (não é um fluxo oferecido ao jogador).
insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values
 ('94000000-0000-4000-8000-000000000301','94000000-0000-4000-8000-000000000204','94000000-0000-4000-8000-000000000001','94000000-0000-4000-8000-000000000101',date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,false),
 ('94000000-0000-4000-8000-000000000302','94000000-0000-4000-8000-000000000205','94000000-0000-4000-8000-000000000004','94000000-0000-4000-8000-000000000104',date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,true);

update public.guild_subscriptions set plan='explorador', status='past_due',
  current_period_end=now()-interval '6 days'
where owner_id='94000000-0000-4000-8000-000000000004';

-- Mestre A: casos 1, 2, 3 e 5.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"94000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
do $$
begin
  begin
    perform public.guild_action('reserve','{"mission_id":"94000000-0000-4000-8000-000000000201","character_id":"94000000-0000-4000-8000-000000000101"}');
    raise exception 'FAIL: caso 1 aceitou reserva própria';
  exception when others then
    if sqlerrm <> 'Você mestra este contrato' then raise; end if;
  end;
  raise notice 'PASS 1: mestre não reserva o próprio contrato';

  begin
    perform public.guild_extra('wait_join','{"mission_id":"94000000-0000-4000-8000-000000000203","character_id":"94000000-0000-4000-8000-000000000101"}');
    raise exception 'FAIL: caso 2 aceitou fila própria';
  exception when others then
    if sqlerrm <> 'Você mestra este contrato' then raise; end if;
  end;
  raise notice 'PASS 2: mestre não entra na própria fila';

  if (public.guild_action('reserve','{"mission_id":"94000000-0000-4000-8000-000000000202","character_id":"94000000-0000-4000-8000-000000000101"}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: caso 3 resposta da reserva externa';
  end if;
  if not exists (
      select 1 from public.guild_reservations where owner_id=auth.uid()
        and mission_id='94000000-0000-4000-8000-000000000202' and status='reserved' and spent is false
    ) then raise exception 'FAIL: caso 3 reserva externa'; end if;
  if (select balance from public.guild_credits where owner_id=auth.uid() and cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date) is distinct from 4 then
    raise exception 'FAIL: caso 3 saldo de crédito alterado';
  end if;
  raise notice 'PASS 3: mestre reserva contrato de outro mestre com spent=false e saldo intacto';

  begin
    perform public.guild_action('mission_close','{"mission_id":"94000000-0000-4000-8000-000000000204","result":"Sucesso","narrative":"Fixture","rewards":{"94000000-0000-4000-8000-000000000301":{"peg":1,"gold_cp":100}}}');
    raise exception 'FAIL: caso 5 aceitou recompensa própria';
  exception when others then
    if sqlerrm <> 'Você não pode registrar recompensa do próprio personagem' then raise; end if;
  end;
  raise notice 'PASS 5: mestre não registra recompensa do próprio personagem';
end $$;

-- Cortesia sem linha de crédito: não exige saldo nem cria linha artificial.
reset role;
delete from public.guild_credits where owner_id='94000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
declare reservation_id uuid;
begin
  if (public.guild_action('reserve','{"mission_id":"94000000-0000-4000-8000-000000000206","character_id":"94000000-0000-4000-8000-000000000101"}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: mestre sem créditos não reservou contrato externo';
  end if;
  select id into reservation_id from public.guild_reservations
    where owner_id=auth.uid() and mission_id='94000000-0000-4000-8000-000000000206'
      and status='reserved' and spent is false;
  if reservation_id is null or exists(select 1 from public.guild_credits where owner_id=auth.uid()) then
    raise exception 'FAIL: reserva de cortesia sem créditos incorreta';
  end if;
  if (public.guild_extra('wait_join','{"mission_id":"94000000-0000-4000-8000-000000000208","character_id":"94000000-0000-4000-8000-000000000101"}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: mestre sem créditos não entrou na fila externa';
  end if;
  if not exists (select 1 from public.guild_waitlist where owner_id=auth.uid() and mission_id='94000000-0000-4000-8000-000000000208' and status='waiting') then
    raise exception 'FAIL: fila externa de cortesia não registrada'; end if;
  if (public.guild_action('cancel',jsonb_build_object('reservation_id',reservation_id))->>'ok') is distinct from 'true' then
    raise exception 'FAIL: cancelamento de cortesia sem créditos';
  end if;
  if exists(select 1 from public.guild_credits where owner_id=auth.uid())
    or not exists(select 1 from public.guild_reservations where id=reservation_id and status='canceled') then
    raise exception 'FAIL: cancelamento de cortesia sem créditos incorreto';
  end if;
  raise notice 'PASS extra: mestre sem linha de créditos reserva, entra na fila e cancela sem reembolso';
end $$;

-- O cargo basta mesmo com uma assinatura atrasada e saldo finito.
reset role;
insert into public.guild_credits(owner_id,cycle,balance,unlimited) values
 ('94000000-0000-4000-8000-000000000001',date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,4,false);
update public.guild_subscriptions set status='past_due' where owner_id='94000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
declare reservation_id uuid;
begin
  if (public.guild_action('reserve','{"mission_id":"94000000-0000-4000-8000-000000000207","character_id":"94000000-0000-4000-8000-000000000101"}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: mestre com assinatura atrasada não reservou contrato externo';
  end if;
  select id into reservation_id from public.guild_reservations
    where owner_id=auth.uid() and mission_id='94000000-0000-4000-8000-000000000207' and status='reserved' and spent is false;
  if reservation_id is null
    or (select balance from public.guild_credits where owner_id=auth.uid()) is distinct from 4 then
    raise exception 'FAIL: reserva em atraso alterou crédito';
  end if;
  if (public.guild_extra('wait_join','{"mission_id":"94000000-0000-4000-8000-000000000209","character_id":"94000000-0000-4000-8000-000000000101"}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: mestre em atraso não entrou na fila externa';
  end if;
  if not exists(select 1 from public.guild_waitlist where owner_id=auth.uid() and mission_id='94000000-0000-4000-8000-000000000209' and status='waiting') then
    raise exception 'FAIL: fila externa em atraso não registrada';
  end if;
  if (public.guild_action('cancel',jsonb_build_object('reservation_id',reservation_id))->>'ok') is distinct from 'true' then
    raise exception 'FAIL: cancelamento de cortesia em atraso';
  end if;
  if (select balance from public.guild_credits where owner_id=auth.uid()) is distinct from 4 then
    raise exception 'FAIL: cancelamento de cortesia creditou saldo';
  end if;
  raise notice 'PASS extra: mestre past_due reserva e entra na fila, sem débito ou reembolso';
end $$;

-- ADM e Super ADM não revisam o próprio personagem. ADM pode alterar assinatura.
select set_config('request.jwt.claims','{"sub":"94000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}',true);
do $$
begin
  begin
    perform public.guild_extra('sheet_review','{"id":"94000000-0000-4000-8000-000000000103","status":"approved"}');
    raise exception 'FAIL: caso 4 aceitou revisão própria';
  exception when others then
    if sqlerrm <> 'Você não pode revisar a ficha do próprio personagem' then raise; end if;
  end;
  raise notice 'PASS 4: ADM não revisa ficha própria';
  if (public.guild_action('reserve','{"mission_id":"94000000-0000-4000-8000-000000000202","character_id":"94000000-0000-4000-8000-000000000103"}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: ADM não reservou por cortesia';
  end if;
  if not exists(select 1 from public.guild_reservations where owner_id=auth.uid() and mission_id='94000000-0000-4000-8000-000000000202' and status='reserved' and spent is false)
     or exists(select 1 from public.guild_credits where owner_id=auth.uid()) then
    raise exception 'FAIL: reserva de cortesia ADM incorreta';
  end if;
  raise notice 'PASS extra: ADM reserva sem créditos';

  if (public.guild_action('subscription_set','{"owner_id":"94000000-0000-4000-8000-000000000002","plan":"veterano","status":"active","current_period_end":"2030-01-15T00:00:00Z"}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: ADM não conseguiu gravar assinatura';
  end if;
  if not exists(select 1 from public.guild_subscriptions where owner_id='94000000-0000-4000-8000-000000000002' and plan='veterano' and status='active' and current_period_end='2030-01-15T00:00:00Z'::timestamptz) then
    raise exception 'FAIL: assinatura do outro perfil não atualizada ou não legível pelo ADM';
  end if;
  raise notice 'PASS extra: ADM grava e lê assinatura de outro perfil';
end $$;

select set_config('request.jwt.claims','{"sub":"94000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}',true);
do $$
begin
  begin
    perform public.guild_extra('sheet_review','{"id":"94000000-0000-4000-8000-000000000105","status":"approved"}');
    raise exception 'FAIL: Super ADM revisou ficha própria';
  exception when others then
    if sqlerrm <> 'Você não pode revisar a ficha do próprio personagem' then raise; end if;
  end;
  if not exists(select 1 from public.guild_subscriptions where owner_id='94000000-0000-4000-8000-000000000002' and plan='veterano') then
    raise exception 'FAIL: Super ADM não lê assinatura de outro perfil';
  end if;
  raise notice 'PASS extra: Super ADM não revisa ficha própria e lê assinaturas';
  if (public.guild_action('reserve','{"mission_id":"94000000-0000-4000-8000-000000000202","character_id":"94000000-0000-4000-8000-000000000105"}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: Super ADM não reservou por cortesia';
  end if;
  if not exists(select 1 from public.guild_reservations where owner_id=auth.uid() and mission_id='94000000-0000-4000-8000-000000000202' and status='reserved' and spent is false)
     or exists(select 1 from public.guild_credits where owner_id=auth.uid()) then
    raise exception 'FAIL: reserva de cortesia Super ADM incorreta';
  end if;
  raise notice 'PASS extra: Super ADM reserva sem créditos';

end $$;

-- Jogadora com atraso: nova reserva/fila bloqueadas, cancelamento preservado.
select set_config('request.jwt.claims','{"sub":"94000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}',true);
do $$
begin
  begin
    perform public.guild_action('reserve','{"mission_id":"94000000-0000-4000-8000-000000000202","character_id":"94000000-0000-4000-8000-000000000104"}');
    raise exception 'FAIL: caso 6 aceitou reserva com atraso';
  exception when others then
    if sqlerrm <> 'Assinatura inativa: regularize para fazer novas reservas' then raise; end if;
  end;
  begin
    perform public.guild_extra('wait_join','{"mission_id":"94000000-0000-4000-8000-000000000203","character_id":"94000000-0000-4000-8000-000000000104"}');
    raise exception 'FAIL: aceitou fila com atraso';
  exception when others then
    if sqlerrm <> 'Assinatura inativa: regularize para fazer novas reservas' then raise; end if;
  end;
  if (public.guild_action('cancel','{"reservation_id":"94000000-0000-4000-8000-000000000302"}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: caso 6 cancelamento da reserva antiga';
  end if;
  if not exists(select 1 from public.guild_reservations where id='94000000-0000-4000-8000-000000000302' and status='canceled') then
    raise exception 'FAIL: reserva antiga não cancelada';
  end if;
  if (select balance from public.guild_credits where owner_id=auth.uid() and cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date) is distinct from 4 then
    raise exception 'FAIL: cancelamento não devolveu crédito';
  end if;
  raise notice 'PASS 6: past_due bloqueia reserva/fila e permite cancelamento antigo';

  if (select count(*) from public.guild_subscriptions) <> 1
     or not exists(select 1 from public.guild_subscriptions where owner_id=auth.uid() and status='past_due')
     or exists(select 1 from public.guild_subscriptions where owner_id='94000000-0000-4000-8000-000000000002') then
    raise exception 'FAIL: caso 7 RLS da assinatura';
  end if;
  if has_table_privilege(current_user,'public.guild_subscriptions','INSERT')
     or has_table_privilege(current_user,'public.guild_subscriptions','UPDATE')
     or has_table_privilege(current_user,'public.guild_subscriptions','DELETE') then
    raise exception 'FAIL: authenticated tem escrita direta na assinatura';
  end if;
  raise notice 'PASS 7: RLS limita leitura e impede escrita direta';

  if exists(select 1 from public.guild_master_names() where id in ('94000000-0000-4000-8000-000000000003','94000000-0000-4000-8000-000000000004','94000000-0000-4000-8000-000000000005'))
     or not exists(select 1 from public.guild_master_names() where id='94000000-0000-4000-8000-000000000001' and display_name='Mestre R4 A')
     or not exists(select 1 from public.guild_master_names() where id='94000000-0000-4000-8000-000000000002' and display_name='Mestre R4 B') then
    raise exception 'FAIL: caso 8 escopo dos nomes de mestre';
  end if;
  raise notice 'PASS 8: nomes somente de responsáveis por contratos';

  begin
    perform public.guild_action('subscription_set','{"owner_id":"94000000-0000-4000-8000-000000000004","plan":"lendario","status":"active","current_period_end":null}');
    raise exception 'FAIL: caso 9 jogador alterou assinatura';
  exception when others then
    if sqlerrm <> 'Acesso administrativo necessário' then raise; end if;
  end;
  raise notice 'PASS 9: jogador não chama subscription_set';
end $$;

reset role;
-- Estados adicionais definidos em A2: canceled e linha ausente são fail-closed.
update public.guild_subscriptions set status='canceled' where owner_id='94000000-0000-4000-8000-000000000004';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"94000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}',true);
do $$
begin
  begin
    perform public.guild_action('reserve','{"mission_id":"94000000-0000-4000-8000-000000000202","character_id":"94000000-0000-4000-8000-000000000104"}');
    raise exception 'FAIL: assinatura cancelada aceitou reserva';
  exception when others then
    if sqlerrm <> 'Assinatura inativa: regularize para fazer novas reservas' then raise; end if;
  end;
  raise notice 'PASS extra: assinatura cancelada bloqueia reserva';
end $$;
reset role;

delete from public.guild_subscriptions where owner_id='94000000-0000-4000-8000-000000000004';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"94000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}',true);
do $$
begin
  begin
    perform public.guild_extra('wait_join','{"mission_id":"94000000-0000-4000-8000-000000000203","character_id":"94000000-0000-4000-8000-000000000104"}');
    raise exception 'FAIL: assinatura ausente aceitou fila';
  exception when others then
    if sqlerrm <> 'Assinatura inativa: regularize para fazer novas reservas' then raise; end if;
  end;
  raise notice 'PASS extra: assinatura ausente bloqueia fila';
end $$;

select set_config('request.jwt.claims','{"sub":"94000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}',true);
do $$
begin
  if (public.guild_action('subscription_set','{"owner_id":"94000000-0000-4000-8000-000000000004","plan":null,"status":"active","current_period_end":null}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: upsert de assinatura ausente por Super ADM';
  end if;
  if not exists(select 1 from public.guild_subscriptions where owner_id='94000000-0000-4000-8000-000000000004' and status='active' and plan is null) then
    raise exception 'FAIL: assinatura não inserida pelo upsert';
  end if;
  raise notice 'PASS extra: Super ADM insere assinatura ausente por upsert';
end $$;

-- Jogadora novamente ativa: a cortesia não muda o débito regular.
select set_config('request.jwt.claims','{"sub":"94000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}',true);
do $$
begin
  if (public.guild_action('reserve','{"mission_id":"94000000-0000-4000-8000-000000000202","character_id":"94000000-0000-4000-8000-000000000104"}')->>'ok') is distinct from 'true' then
    raise exception 'FAIL: jogadora ativa não reservou';
  end if;
  if not exists(select 1 from public.guild_reservations where owner_id=auth.uid() and mission_id='94000000-0000-4000-8000-000000000202' and status='reserved' and spent is true)
     or (select balance from public.guild_credits where owner_id=auth.uid()) is distinct from 3 then
    raise exception 'FAIL: reserva regular não consumiu crédito';
  end if;
  raise notice 'PASS extra: jogadora ativa consome um crédito';
end $$;

select set_config('request.jwt.claims','{"role":"authenticated","aal":"aal1"}',true);
do $$
begin
  begin
    perform * from public.guild_master_names();
    raise exception 'FAIL: consulta de nomes sem perfil autorizado';
  exception when others then
    if sqlerrm <> 'Acesso não autorizado' or sqlstate <> '42501' then raise; end if;
  end;
  raise notice 'PASS extra: consulta de nomes exige perfil autorizado';
end $$;
reset role;

-- As rejeições não podem alterar dados, nem gerar recompensa ou evento falso.
do $$
begin
  if exists(select 1 from public.guild_reservations where mission_id='94000000-0000-4000-8000-000000000201')
     or exists(select 1 from public.guild_waitlist where mission_id='94000000-0000-4000-8000-000000000203')
     or not exists(select 1 from public.guild_missions where id='94000000-0000-4000-8000-000000000204' and status='open')
     or not exists(select 1 from public.guild_characters where id='94000000-0000-4000-8000-000000000101' and peg=0 and gold_cp=0)
     or exists(select 1 from public.guild_reports where mission_id='94000000-0000-4000-8000-000000000204')
     or not exists(select 1 from public.guild_characters where id='94000000-0000-4000-8000-000000000103' and sheet_review='pending')
     or not exists(select 1 from public.guild_events where actor_id='94000000-0000-4000-8000-000000000003' and action='subscription_set' and target_id='94000000-0000-4000-8000-000000000002') then
    raise exception 'FAIL: efeitos colaterais ou auditoria incorretos';
  end if;
  raise notice 'PASS extra: efeitos proibidos ausentes e alteração administrativa auditada';
end $$;

rollback;
