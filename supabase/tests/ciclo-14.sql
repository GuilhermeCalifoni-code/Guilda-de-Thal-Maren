-- Ciclo 14, compras e aviso de vaga: executar em banco local/de teste com a migração
-- 20270103120000 aplicada (psql -v ON_ERROR_STOP=1 -f ...), com ou sem a do MFA e a do ciclo
-- 11. Não executar em produção. Contas e textos fictícios; tudo é revertido no fim. A corrida
-- entre duas sessões não cabe numa transação só: aqui se testam a chave única e a regra.
begin;
set constraints all immediate;
update private.guild_features set enabled=false;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('e4000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
-- aal2 para valer também com a migração do MFA; o Super ADM tem o autenticador.
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
-- Devolve o texto do erro, ou null se a chamada foi aceita.
create function pg_temp.err(fn text,a text,b jsonb) returns text language plpgsql as $$
begin execute format('select public.%I($1,$2)',fn) using a,b; return null;
exception when others then return sqlerrm; end $$;
-- Mensagens da conta, na ordem em que chegaram, e limpeza entre as etapas.
create function pg_temp.avisos(n int) returns text language sql security definer as
$$ select string_agg(kind||'>'||message||'>'||coalesce(right(target_id::text,3),'-'),'|' order by ctid) from public.guild_notifications where owner_id=('e4000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.limpar() returns void language sql security definer as $$ delete from public.guild_notifications $$;

update private.guild_features set enabled=true,enabled_at=now() where name in ('purchase_refund','no_overlap');

-- 1 mestre, 11 a 13 jogadores. Personagem = conta + 100; 121 é o segundo da conta 11.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'e4-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case n when 1 then 'gm' else 'player' end),jsonb_build_object('display_name','Conta '||n)
from unnest(array[1,11,12,13]) n;
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,gold_cp,sheet_details)
select pg_temp.id(p),pg_temp.id(n),'P'||p,'Humano','Guerreiro',10000,'{"hp_max":"10","hp_current":"9"}' from (values(111,11),(121,11),(112,12),(113,13)) x(p,n);
insert into public.guild_items(id,name,category,price_cp,stock) select pg_temp.id(n),'I'||n,'Armas',1000,case n when 303 then 1 else 9 end from unnest(array[301,302,303]) n;
create function pg_temp.compra(item int,heroi int,chave int,preco int default 1000) returns jsonb language sql as
$$ select jsonb_strip_nulls(jsonb_build_object('item_id',pg_temp.id(item),'character_id',pg_temp.id(heroi),'expected_price_cp',preco,'key',pg_temp.id(chave))) $$;
create function pg_temp.conta(n int) returns text language sql security definer as
$$ select count(*)||'/'||(select sum(gold_cp) from public.guild_characters where owner_id=p.id)||'/'||(select coalesce(sum(quantity),0) from public.guild_inventory v join public.guild_characters c on c.id=v.character_id where c.owner_id=p.id)
   ||'/'||(select count(*) from public.guild_events where actor_id=p.id)||'/'||(select count(*) from public.guild_notifications where owner_id=p.id)
   from public.profiles p left join public.guild_purchases g on g.owner_id=p.id where p.id=('e4000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid group by p.id $$;
savepoint limpo;

-- 1. Chave de envio.
do $$
declare j jsonb; antes text; outra text:='Esta chave de envio já foi usada em outra compra';
begin
  perform pg_temp.entrar(11); set local role authenticated;
  j:=public.guild_action('buy',pg_temp.compra(301,111,501)); antes:=pg_temp.conta(11);
  if antes<>'1/19000/1/1/1' or public.guild_action('buy',pg_temp.compra(301,111,501)) is distinct from j or pg_temp.conta(11)<>antes then raise exception 'FAIL 1: repetiu % %',antes,pg_temp.conta(11); end if;
  if pg_temp.err('guild_action','buy',pg_temp.compra(302,111,501)) is distinct from outra or pg_temp.err('guild_action','buy',pg_temp.compra(301,121,501)) is distinct from outra or pg_temp.err('guild_action','buy',pg_temp.compra(301,111,501)-'item_id') is distinct from outra or pg_temp.conta(11)<>antes then raise exception 'FAIL 1: chave em outra compra'; end if;
  -- A última unidade: a repetição responde mesmo sem estoque, e com o preço antigo na tela.
  j:=public.guild_action('buy',pg_temp.compra(303,111,502));
  if public.guild_action('buy',pg_temp.compra(303,111,502,1)) is distinct from j or pg_temp.err('guild_action','buy',pg_temp.compra(303,111,503)) is distinct from 'Item indisponível' then raise exception 'FAIL 1: última unidade'; end if;
  -- Recusada não gasta a chave.
  if pg_temp.err('guild_action','buy',pg_temp.compra(301,111,504,1)) is distinct from 'Preço alterado; atualize o mercado' or pg_temp.err('guild_action','buy',pg_temp.compra(301,111,504)) is not null then raise exception 'FAIL 1: chave de compra recusada'; end if;
  -- Devolvida, a mesma chave continua sendo aquela compra.
  perform public.guild_action('purchase_refund',jsonb_build_object('purchase_id',j->'id')); antes:=pg_temp.conta(11);
  if public.guild_action('buy',pg_temp.compra(303,111,502)) is distinct from j or pg_temp.conta(11)<>antes then raise exception 'FAIL 1: devolvida'; end if;
  -- A chave é de cada conta. Sem chave, cada pedido é uma compra.
  perform pg_temp.entrar(12);
  if pg_temp.err('guild_action','buy',pg_temp.compra(301,112,501)) is not null or pg_temp.err('guild_action','buy',pg_temp.compra(301,112,null)) is not null or pg_temp.err('guild_action','buy',pg_temp.compra(301,112,null)) is not null or pg_temp.conta(12) not like '3/7000/3/%' then raise exception 'FAIL 1: sem chave %',pg_temp.conta(12); end if;
  reset role;
  raise notice 'PASS 1: mesma chave, mesma compra; sem chave, como antes';
end $$;
rollback to limpo;

-- 2. Devolução e o fim real da sessão. Horas contadas para trás, a partir de agora.
do $$
declare v record; compra uuid:=pg_temp.id(401); r text; recusa text:='Esta compra não pode ser devolvida: P112 teve uma sessão durante ou depois dela';
begin
  insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty) values(pg_temp.id(201),pg_temp.id(1),'M201','F',now()+interval '1 day',240,6,1,1,2);
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values(pg_temp.id(402),pg_temp.id(201),pg_temp.id(12),pg_temp.id(112),current_date,false);
  for v in select * from (values
    -- caso, início, minutos previstos, encerramento, compra, recusa
    ('encerrada antes, compra depois',3.0,240,1.0,0.5,false),
    ('encerrada antes, compra na hora',3.0,240,1.0,1.0,false),
    ('encerrada antes, compra durante',3.0,240,1.0,2.0,true),
    ('encerrada antes, compra anterior',3.0,240,1.0,4.0,true),
    ('com atraso, compra entre o previsto e o encerramento',9.0,240,1.0,3.0,false),
    ('com atraso, compra durante',9.0,240,1.0,6.0,true),
    ('ainda aberta, compra durante',3.0,240,null,1.0,true),
    ('ainda aberta, compra depois do previsto',6.0,240,null,1.0,false),
    ('ainda não começou',-1.0,240,null,1.0,false)) x(caso,inicio,minutos,fim,comprada,recusada) loop
    begin
      update public.guild_missions set starts_at=now()-v.inicio*interval '1 hour',duration_minutes=v.minutos where id=pg_temp.id(201);
      if v.fim is not null then
        insert into public.guild_reports(mission_id,result,narrative,author_id,created_at) values(pg_temp.id(201),'Sucesso','N',pg_temp.id(1),now()-v.fim*interval '1 hour');
        update public.guild_reservations set status='attended' where id=pg_temp.id(402); update public.guild_missions set status='closed' where id=pg_temp.id(201);
      end if;
      insert into public.guild_purchases(id,owner_id,character_id,item_id,price_cp,created_at,refund_until) values(compra,pg_temp.id(12),pg_temp.id(112),pg_temp.id(301),1000,now()-v.comprada*interval '1 hour',now()+interval '20 hours');
      insert into public.guild_inventory(character_id,item_id,quantity) values(pg_temp.id(112),pg_temp.id(301),1);
      perform pg_temp.entrar(12); set local role authenticated; r:=pg_temp.err('guild_action','purchase_refund',jsonb_build_object('purchase_id',compra));
      raise exception using errcode='P0099';
    exception when sqlstate 'P0099' then null; end;
    reset role;
    if r is distinct from (case when v.recusada then recusa end) then raise exception 'FAIL 2: %: %',v.caso,r; end if;
  end loop;
  raise notice 'PASS 2: só impede a sessão que foi além da hora da compra';
end $$;
rollback to limpo;
-- O encerramento de verdade grava a hora usada na regra.
do $$
declare j jsonb;
begin
  insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty) values(pg_temp.id(201),pg_temp.id(1),'M201','F',now()-interval '1 hour',240,6,1,1,2);
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values(pg_temp.id(402),pg_temp.id(201),pg_temp.id(12),pg_temp.id(112),current_date,false);
  perform pg_temp.entrar(1); set local role authenticated;
  perform public.guild_action('mission_close',jsonb_build_object('mission_id',pg_temp.id(201),'result','Sucesso','narrative','N','rewards',jsonb_build_object(pg_temp.id(402)::text,'{"peg":1,"present":true}'::jsonb)));
  perform pg_temp.entrar(12); j:=public.guild_action('buy',pg_temp.compra(301,112,501));
  if pg_temp.err('guild_action','purchase_refund',jsonb_build_object('purchase_id',j->'id')) is not null then raise exception 'FAIL 3: devolução recusada'; end if;
  reset role;
  raise notice 'PASS 3: compra feita depois do encerramento antecipado pode voltar';
end $$;
rollback to limpo;

-- 4. Aviso de vaga com choque de horário.
do $$
declare q text:=to_char((now()+interval '101 hours') at time zone 'America/Sao_Paulo','DD/MM "às" HH24:MI'); comum text:='vacancy>Uma vaga abriu em M201. Consulte o mural para reservar.>201';
begin
  insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty)
  select pg_temp.id(n),pg_temp.id(1),'M'||n,'F',now()+h*interval '1 hour',120,2,2,1,2 from (values(201,100),(202,101)) x(n,h);
  insert into public.guild_reservations(id,mission_id,owner_id,character_id,cycle,spent) values(pg_temp.id(403),pg_temp.id(202),pg_temp.id(12),pg_temp.id(112),current_date,false);
  insert into public.guild_waitlist(mission_id,owner_id,character_id) values(pg_temp.id(201),pg_temp.id(12),pg_temp.id(112)),(pg_temp.id(201),pg_temp.id(13),pg_temp.id(113));
  perform pg_temp.limpar(); update public.guild_missions set booked=1 where id=pg_temp.id(201);
  if pg_temp.avisos(12) is distinct from 'vacancy>Uma vaga abriu em M201. Você já tem reserva em M202 nesse horário ('||q||'), e por isso não dá para reservar esta.>201' or pg_temp.avisos(13) is distinct from comum then raise exception 'FAIL 4: % %',pg_temp.avisos(12),pg_temp.avisos(13); end if;
  -- Desligada a regra, ou cancelada a outra reserva, volta o texto comum.
  perform pg_temp.limpar(); update private.guild_features set enabled=false where name='no_overlap';
  update public.guild_missions set booked=2 where id=pg_temp.id(201); update public.guild_missions set booked=1 where id=pg_temp.id(201);
  if pg_temp.avisos(12) is distinct from comum then raise exception 'FAIL 4: desligada'; end if;
  update private.guild_features set enabled=true,enabled_at=now() where name='no_overlap'; update public.guild_reservations set status='canceled' where id=pg_temp.id(403);
  perform pg_temp.limpar(); update public.guild_missions set booked=2 where id=pg_temp.id(201); update public.guild_missions set booked=1 where id=pg_temp.id(201);
  if pg_temp.avisos(12) is distinct from comum then raise exception 'FAIL 4: outra cancelada'; end if;
  raise notice 'PASS 4: o aviso de vaga diz qual mesa ocupa o horário';
end $$;

rollback;
