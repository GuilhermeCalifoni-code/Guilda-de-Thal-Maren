-- Ciclo 10, promoções: executar em banco local/de teste com a migração 20261225152412 aplicada
-- (psql -v ON_ERROR_STOP=1 -f ...), com ou sem as do MFA e do ciclo 9. Não executar em produção.
-- Contas e itens fictícios; tudo é revertido no fim. A corrida entre duas sessões não cabe numa
-- transação só. A virada do prazo cabe: now() fica parado no começo da transação, como numa
-- compra que esperou a trava do item, e o relógio do servidor segue.
begin;
set constraints all immediate;
-- Ponto de partida da entrega, mesmo num banco com funções já ligadas.
update private.guild_features set enabled=false;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('ca000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
create function pg_temp.err(a text,b jsonb) returns text language plpgsql as $$
begin perform public.guild_promotion(a,b); return null;
exception when others then return sqlerrm; end $$;
-- null: comprou por aquele preço.
create function pg_temp.comprar(item int,preco bigint,conta int default 11) returns text language plpgsql as $$
begin perform public.guild_action('buy',jsonb_build_object('item_id',pg_temp.id(item),'character_id',pg_temp.id(conta+100),'expected_price_cp',preco)); return null;
exception when others then return sqlerrm; end $$;
create function pg_temp.criar(item int,pct text,inicio timestamptz,fim timestamptz) returns text language sql as
$$ select pg_temp.err('promotion_create',jsonb_build_object('item_id',pg_temp.id(item),'percent',pct,'starts_at',inicio,'ends_at',fim)) $$;
create function pg_temp.ler(situacao text,antes uuid default null) returns jsonb language plpgsql volatile as $$ begin return public.guild_promotions(situacao,antes); end $$;
create function pg_temp.leitura(situacao text) returns text language plpgsql as $$
begin perform pg_temp.ler(situacao); return null;
exception when others then return sqlerrm; end $$;
-- item:percentual:desconto:cheio:atual:vale
create function pg_temp.lista(situacao text) returns text language sql as
$$ select string_agg(concat_ws(':',v->>'item',v->>'percent',v->>'discount',v->>'full_price_cp',v->>'price_cp',v->>'applies'),'|' order by o) from jsonb_array_elements(pg_temp.ler(situacao)->'promotions') with ordinality x(v,o) $$;
create function pg_temp.ligar(nome text,ligado boolean default true) returns void language sql security definer as
$$ update private.guild_features set enabled=ligado,enabled_at=now() where name=nome $$;

-- 1 mestre, 2 ADM, 3 Super ADM, 11 e 12 jogadores. Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c10-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case n when 1 then 'gm' when 2 then 'admin' when 3 then 'super_admin' else 'player' end),
  jsonb_build_object('display_name','C10 '||n)
from unnest(array[1,2,3,11,12]) n;
insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,created_at,updated_at) values(gen_random_uuid(),pg_temp.id(3),'t','totp','verified',now(),now());
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,gold_cp)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro',10000 from unnest(array[11,12]) n;
insert into public.guild_items(id,name,category,price_cp,stock,discount) values
  (pg_temp.id(301),'Corda','Equipamentos',1005,50,10),
  (pg_temp.id(302),'Tocha','Equipamentos',333,50,0);
savepoint limpo;

-- 0. Desligada: compra igual à de hoje, até com uma promoção gravada.
do $$
declare n int; a text;
begin
  insert into public.guild_promotions(item_id,percent,starts_at,ends_at) values(pg_temp.id(301),50,now()-interval '1 hour',now()+interval '1 hour');
  foreach n in array array[1,2,3,11] loop
    perform pg_temp.entrar(n); set local role authenticated;
    if public.guild_features()->'promotions' is distinct from 'false' then raise exception 'FAIL 0: veio ligada'; end if;
    foreach a in array array['promotion_create','promotion_end'] loop
      if pg_temp.err(a,'{}') is distinct from 'Esta função ainda não está disponível' then raise exception 'FAIL 0: % ligada',a; end if;
    end loop;
    if pg_temp.leitura('active') is distinct from 'Esta função ainda não está disponível' or pg_temp.err('outra','{}') is distinct from 'Operação desconhecida' or pg_temp.err(null,'{}') is distinct from 'Operação desconhecida' then raise exception 'FAIL 0: leitura ou ação'; end if;
    reset role;
  end loop;
  perform pg_temp.entrar(11); set local role authenticated;
  if pg_temp.comprar(301,503) is distinct from 'Preço alterado; atualize o mercado' or pg_temp.comprar(301,905) is not null or pg_temp.comprar(302,333) is not null then raise exception 'FAIL 0: preço mudou desligada'; end if;
  reset role;
  if (select gold_cp from public.guild_characters where id=pg_temp.id(111))<>10000-905-333 or exists(select 1 from public.guild_events where action like 'promotion%') then raise exception 'FAIL 0: saldo ou rastro'; end if;
  raise notice 'PASS 0: desligada, o preço e a compra são os de hoje';
end $$;
rollback to limpo;

-- 1. Quem cria e o que é recusado.
do $$
declare t timestamptz:=clock_timestamp(); n int; dia interval:='1 day';
begin
  perform pg_temp.ligar('promotions');
  foreach n in array array[1,11] loop
    perform pg_temp.entrar(n); set local role authenticated;
    if pg_temp.criar(301,'20',null,t+dia) is distinct from 'Acesso administrativo necessário' or pg_temp.err('promotion_end','{}') is distinct from 'Acesso administrativo necessário'
       or pg_temp.leitura('scheduled') is distinct from 'Acesso administrativo necessário' or pg_temp.leitura('ended') is distinct from 'Acesso administrativo necessário' or pg_temp.leitura('active') is not null then raise exception 'FAIL 1: conta %',n; end if;
    reset role;
  end loop;
  perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.criar(301,'0',null,t+dia) is distinct from 'O desconto vai de 1 a 90 por cento' or pg_temp.criar(301,'91',null,t+dia) is distinct from 'O desconto vai de 1 a 90 por cento' or pg_temp.criar(301,null,null,t+dia) is distinct from 'O desconto vai de 1 a 90 por cento' or pg_temp.criar(301,'10.5',null,t+dia) not like 'invalid input syntax%' then raise exception 'FAIL 1: desconto'; end if;
  if pg_temp.criar(301,'20',null,null) is distinct from 'Informe quando a promoção termina' or pg_temp.criar(301,'20',null,'infinity') is distinct from 'Informe quando a promoção termina' or pg_temp.criar(301,'20',t-dia,t+dia) not like 'O início já passou%'
     or pg_temp.criar(301,'20','-infinity',t+dia) not like 'O início já passou%' or pg_temp.criar(301,'20',null,t-dia) is distinct from 'O fim precisa ser depois do início' or pg_temp.criar(301,'20',t+dia,t+dia) is distinct from 'O fim precisa ser depois do início' or pg_temp.criar(999,'20',null,t+dia) is distinct from 'Item não encontrado' then raise exception 'FAIL 1: prazo ou item'; end if;
  -- Sem sobreposição; encostar uma na outra pode, e outro item também.
  if pg_temp.criar(301,'20',t+dia,t+3*dia) is not null then raise exception 'FAIL 1: ADM não criou'; end if;
  if pg_temp.criar(301,'20',t+dia,t+3*dia) is distinct from 'Este item já tem promoção nesse período' or pg_temp.criar(301,'5',null,t+dia+interval '1 second') is distinct from 'Este item já tem promoção nesse período' or pg_temp.criar(301,'5',t+2*dia,t+9*dia) is distinct from 'Este item já tem promoção nesse período' or pg_temp.criar(301,'5',null,t+9*dia) is distinct from 'Este item já tem promoção nesse período' then raise exception 'FAIL 1: sobreposição'; end if;
  perform pg_temp.entrar(3);
  if pg_temp.criar(301,'90',null,t+dia) is not null or pg_temp.criar(301,'1',t+3*dia,t+4*dia) is not null or pg_temp.criar(302,'30',t+dia,t+3*dia) is not null then raise exception 'FAIL 1: Super ADM, vizinhas ou outro item'; end if;
  reset role;
  if (select string_agg(actor_id||detail,'|' order by id) from public.guild_events where action='promotion_create') is distinct from pg_temp.id(2)||'Corda, 20%|'||pg_temp.id(3)||'Corda, 90%|'||pg_temp.id(3)||'Corda, 1%|'||pg_temp.id(3)||'Tocha, 30%' then raise exception 'FAIL 1: registro'; end if;
  raise notice 'PASS 1: só a administração cria; limites, prazo e uma por item em cada período';
end $$;
rollback to limpo;

-- 2. Preço: o maior desconto, sem somar, com o arredondamento de hoje; e a devolução.
do $$
declare t timestamptz:=clock_timestamp(); compra uuid;
begin
  perform pg_temp.ligar('promotions'),pg_temp.ligar('purchase_refund');
  perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.criar(301,'5',null,t+interval '1 day') is not null or pg_temp.criar(302,'35',null,t+interval '1 hour') is not null then raise exception 'FAIL 2: criar'; end if;
  perform pg_temp.entrar(11);
  -- 333 a 65 % = 216,45, para cima. A promoção de 5 % não vence o permanente de 10 %.
  if pg_temp.lista('active') is distinct from 'Tocha:35:35:333:217:true|Corda:5:10:1005:905:false' then raise exception 'FAIL 2: %',pg_temp.lista('active'); end if;
  if (select string_agg(k,',' order by k collate "C") from jsonb_object_keys(pg_temp.ler('active')->'promotions'->0) k)<>'applies,discount,ended_early,ends_at,full_price_cp,id,item,item_id,percent,price_cp,starts_at' then raise exception 'FAIL 2: campos'; end if;
  if pg_temp.comprar(302,333) is distinct from 'Preço alterado; atualize o mercado' or pg_temp.comprar(302,216) is distinct from 'Preço alterado; atualize o mercado' or pg_temp.comprar(302,null) is distinct from 'Preço alterado; atualize o mercado' or pg_temp.comprar(302,217) is not null or pg_temp.comprar(301,905) is not null then raise exception 'FAIL 2: compra'; end if;
  -- Permanente mudado durante a promoção continua sem somar.
  perform pg_temp.entrar(2); perform public.guild_action('item_offer',jsonb_build_object('item_id',pg_temp.id(302),'discount',10,'stock',5));
  if pg_temp.lista('active') not like 'Tocha:35:35:333:217:true%' then raise exception 'FAIL 2: somou'; end if;
  -- Encerra, e a devolução devolve o que foi pago na promoção.
  if pg_temp.err('promotion_end',jsonb_build_object('promotion_id',pg_temp.ler('active')->'promotions'->0->'id')) is not null then raise exception 'FAIL 2: encerrar'; end if;
  perform pg_temp.entrar(11);
  if pg_temp.comprar(302,217) is distinct from 'Preço alterado; atualize o mercado' then raise exception 'FAIL 2: preço depois de encerrada'; end if;
  select id into compra from public.guild_purchases where item_id=pg_temp.id(302);
  perform public.guild_action('purchase_refund',jsonb_build_object('purchase_id',compra));
  if (select gold_cp from public.guild_characters where id=pg_temp.id(111))<>10000-905 or (select gold_delta_cp from public.guild_ledger where reference_id=compra and kind='devolucao')<>217 then raise exception 'FAIL 2: devolução'; end if;
  reset role;
  raise notice 'PASS 2: maior desconto sem somar, mesmo arredondamento, devolve o que foi pago';
end $$;
rollback to limpo;

-- 3. Virada do prazo: vale a hora do servidor depois da trava, e não a do começo do pedido.
do $$
declare inicio timestamptz; fim timestamptz;
begin
  perform pg_temp.ligar('promotions');
  inicio:=clock_timestamp()+interval '0.6 seconds'; fim:=inicio+interval '0.6 seconds';
  insert into public.guild_promotions(item_id,percent,starts_at,ends_at) values(pg_temp.id(302),50,inicio,fim);
  perform pg_temp.entrar(11); set local role authenticated;
  if pg_temp.comprar(302,167) is distinct from 'Preço alterado; atualize o mercado' or pg_temp.comprar(302,333) is not null then raise exception 'FAIL 3: antes do início'; end if;
  perform pg_sleep(extract(epoch from inicio-clock_timestamp())+0.05);
  if pg_temp.comprar(302,333) is distinct from 'Preço alterado; atualize o mercado' or pg_temp.comprar(302,167) is not null then raise exception 'FAIL 3: durante'; end if;
  perform pg_sleep(extract(epoch from fim-clock_timestamp())+0.05);
  if now()>=inicio then raise exception 'FAIL 3: o teste perdeu o sentido'; end if;
  if pg_temp.comprar(302,167) is distinct from 'Preço alterado; atualize o mercado' or pg_temp.comprar(302,333) is not null then raise exception 'FAIL 3: depois do fim'; end if;
  if pg_temp.lista('active') is not null then raise exception 'FAIL 3: ainda aparece'; end if;
  reset role;
  -- Limites exatos: começa valendo, termina não valendo.
  if (select array[private.guild_promotion_percent(pg_temp.id(302),inicio-interval '1 microsecond'),private.guild_promotion_percent(pg_temp.id(302),inicio),private.guild_promotion_percent(pg_temp.id(302),fim-interval '1 microsecond'),private.guild_promotion_percent(pg_temp.id(302),fim)]) is distinct from array[0,50,50,0] then raise exception 'FAIL 3: limites'; end if;
  raise notice 'PASS 3: na virada, o preço é o da hora do servidor';
end $$;
rollback to limpo;

-- 4. Encerrar antes, situações, páginas e religar.
do $$
declare t timestamptz:=clock_timestamp(); dia interval:='1 day'; agora uuid; futura uuid; j jsonb; k jsonb;
begin
  perform pg_temp.ligar('promotions'); perform pg_temp.entrar(2); set local role authenticated;
  if pg_temp.criar(302,'40',null,t+dia) is not null or pg_temp.criar(302,'60',t+2*dia,t+3*dia) is not null then raise exception 'FAIL 4: criar'; end if;
  agora:=(pg_temp.ler('active')->'promotions'->0->>'id')::uuid; futura:=(pg_temp.ler('scheduled')->'promotions'->0->>'id')::uuid;
  if pg_temp.lista('scheduled') is distinct from 'Tocha:60:60:333:134:true' or pg_temp.lista('ended') is not null then raise exception 'FAIL 4: situações'; end if;
  perform pg_temp.entrar(11);
  if pg_temp.ler('active')::text like '%'||futura||'%' then raise exception 'FAIL 4: membro viu a futura'; end if;
  perform pg_temp.entrar(3);
  if pg_temp.err('promotion_end',jsonb_build_object('promotion_id',futura)) is not null or pg_temp.err('promotion_end',jsonb_build_object('promotion_id',agora)) is not null or pg_temp.err('promotion_end',jsonb_build_object('promotion_id',agora)) is not null then raise exception 'FAIL 4: encerrar'; end if;
  if pg_temp.err('promotion_end','{}') is distinct from 'Promoção não encontrada' then raise exception 'FAIL 4: inexistente'; end if;
  j:=pg_temp.ler('ended');
  if pg_temp.lista('active') is not null or pg_temp.lista('scheduled') is not null or jsonb_array_length(j->'promotions')<>2 or j->'promotions'->0->'ended_early'<>'true' or (j->'promotions'->0->>'ends_at')::timestamptz>clock_timestamp() then raise exception 'FAIL 4: encerradas'; end if;
  -- A encerrada não ocupa o período, nem a que nunca começou.
  if pg_temp.criar(302,'10',null,t+4*dia) is not null then raise exception 'FAIL 4: período liberado'; end if;
  reset role;
  if (select count(*) from public.guild_events where action='promotion_end')<>2 then raise exception 'FAIL 4: registro'; end if;
  -- Desligar tira o desconto na hora; religar devolve o que ainda está no prazo.
  perform pg_temp.ligar('promotions',false); perform pg_temp.entrar(11); set local role authenticated;
  if pg_temp.comprar(302,300) is distinct from 'Preço alterado; atualize o mercado' or pg_temp.comprar(302,333) is not null then raise exception 'FAIL 4: desligar'; end if;
  reset role; perform pg_temp.ligar('promotions'); set local role authenticated;
  if pg_temp.comprar(302,300) is not null then raise exception 'FAIL 4: religar'; end if;
  reset role;
  -- Prazo vencido não se encerra; páginas de 30, sem repetir nem pular, inclusive com empate.
  insert into public.guild_promotions(item_id,percent,starts_at,ends_at) select pg_temp.id(301),20,t-10*dia,t-9*dia from generate_series(1,29);
  perform pg_temp.entrar(2); set local role authenticated;
  j:=pg_temp.ler('ended'); k:=pg_temp.ler('ended',(j->>'next')::uuid);
  if jsonb_array_length(j->'promotions')<>30 or j->'next'<>j->'promotions'->-1->'id' or jsonb_array_length(k->'promotions')<>1 or k->'next'<>'null' or j::text like '%'||(k->'promotions'->0->>'id')||'%' then raise exception 'FAIL 4: páginas'; end if;
  if pg_temp.err('promotion_end',jsonb_build_object('promotion_id',k->'promotions'->0->'id')) is distinct from 'Esta promoção já terminou' then raise exception 'FAIL 4: encerrou vencida'; end if;
  if pg_temp.leitura('x') is distinct from 'Situação inválida' or pg_temp.leitura(null) is distinct from 'Situação inválida' then raise exception 'FAIL 4: situação'; end if;
  reset role;
  raise notice 'PASS 4: encerrar antes, situações, páginas, desligar e religar';
end $$;
rollback to limpo;

-- 5. Permissões, com tudo ligado.
do $$
declare f regprocedure; cmd text; n int; total int:=0;
begin
  perform pg_temp.ligar('promotions');
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in ('private'::regnamespace,'public'::regnamespace) and p.proname in ('guild_promotion','guild_promotions','guild_promotion_percent','guild_action') loop
    total:=total+1;
    if not exists(select 1 from pg_proc p where p.oid=f and p.prosecdef=(p.pronamespace='private'::regnamespace) and p.proconfig=array['search_path=""'])
       or exists(select 1 from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid=f and a.grantee=0)
       or has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE')<>(f::text !~ 'percent') then raise exception 'FAIL 5: %',f; end if;
  end loop;
  if total<>7 then raise exception 'FAIL 5: % funções',total; end if;
  if not (select relrowsecurity from pg_class where oid='public.guild_promotions'::regclass) then raise exception 'FAIL 5: segurança por linha'; end if;
  foreach cmd in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE'] loop
    if has_table_privilege('anon','public.guild_promotions',cmd) or has_table_privilege('authenticated','public.guild_promotions',cmd) or has_table_privilege('service_role','public.guild_promotions',cmd) then raise exception 'FAIL 5: %',cmd; end if;
  end loop;
  update auth.users set banned_until=now()+interval '1 day' where id=pg_temp.id(2);
  foreach n in array array[2,99] loop
    perform pg_temp.entrar(n); set local role authenticated;
    if pg_temp.err('promotion_create','{}') is distinct from 'Acesso não autorizado' or pg_temp.leitura('active') is distinct from 'Acesso não autorizado' then raise exception 'FAIL 5: conta % sem acesso',n; end if;
    reset role;
  end loop;
  raise notice 'PASS 5: permissões e nenhum acesso direto à tabela';
end $$;

rollback;
