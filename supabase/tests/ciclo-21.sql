-- Ciclo 21, mercado: executar em banco local/de teste com a migração 20261228200000 aplicada
-- (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção. Contas e itens fictícios; tudo
-- é revertido no fim. As corridas entre duas conexões não cabem numa transação só: aqui se
-- confere a regra que as travas protegem (uma unidade por venda, compra vendida não volta).
begin;
set constraints all immediate;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c2100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
-- aal2 para valer também com a migração do MFA.
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
create function pg_temp.err(fn text,a text,b jsonb) returns text language plpgsql as $$
begin execute format('select public.%I($1,$2)',fn) using a,b; return null;
exception when others then return sqlerrm; end $$;
-- Vende uma unidade do item pelo valor informado; nulo quando dá certo.
create function pg_temp.vender(item int,valor bigint,heroi int default 111) returns text language sql as
$$ select pg_temp.err('guild_trade','sell',jsonb_build_object('item_id',pg_temp.id(item),'character_id',pg_temp.id(heroi),'expected_gold_cp',valor)) $$;
-- "quantidade/equipadas" do item na mochila, ou "-" se não está.
create function pg_temp.m(item int,heroi int default 111) returns text language sql security definer as
$$ select coalesce((select quantity||'/'||equipped from public.guild_inventory where character_id=pg_temp.id(heroi) and item_id=pg_temp.id(item)),'-') $$;
create function pg_temp.ouro(heroi int default 111) returns bigint language sql security definer as
$$ select gold_cp from public.guild_characters where id=pg_temp.id(heroi) $$;
create function pg_temp.estoque(item int) returns int language sql security definer as
$$ select stock from public.guild_items where id=pg_temp.id(item) $$;
create function pg_temp.vendida(compra int) returns boolean language sql security definer as
$$ select sold_at is not null from public.guild_purchases where id=pg_temp.id(compra) $$;
create function pg_temp.ligar(nome text,ligado boolean) returns void language sql security definer as
$$ update private.guild_features set enabled=ligado,enabled_at=case when ligado then now() end where name=nome $$;
-- Importação com os campos que a tela monta a partir do SRD; "extra" troca o que o caso testa.
create function pg_temp.importar(extra jsonb default '{}') returns text language sql as
$$ select pg_temp.err('guild_trade','item_import',jsonb_build_object('srd_id','ring-of-protection','name','Anel de proteção',
   'description','+1 na CA e nos testes de resistência.','category','Itens mágicos','price_cp',350000,'stock',2,'rarity','raro',
   'consumable',false,'magic',true,'attunement',true,'effects','{"v":1,"magic":{"ac":1,"saves":1}}'::jsonb)||extra) $$;

-- 0. O que a migração entrega.
do $$ begin
 assert (select enabled from private.guild_features where name='sell'),'a migração entrega "sell" ligado';
 assert private.guild_sell_percent()<=55,'o balcão dá pelo menos 45% de desconto, deu %',private.guild_sell_percent();
 assert private.guild_sell_percent()=50,'a constante do balcão é 50 (a mesma de src/lib/market.ts)';
 assert position('''venda''' in (select pg_get_constraintdef(oid) from pg_constraint where conname='guild_ledger_kind_check'))>0,'o extrato aceita venda';
 assert (select array_agg(x[1] order by x[1]) from regexp_matches((select pg_get_constraintdef(oid) from pg_constraint where conname='guild_ledger_kind_check'),'''([^'']*)''','g') x)
   =array['ajuste','compra','devolucao','inicial','recompensa','venda'],'só acrescenta "venda" à lista';
 assert (select convalidated from pg_constraint where conname='guild_ledger_kind_check'),'a restrição nova vale para as linhas de hoje';
 assert (select regexp_replace(prosrc,'\s+','','g') from pg_proc where oid='public.guild_trade(text,jsonb)'::regprocedure)='selectprivate.guild_trade(a,b)','a pública só repassa';
 assert has_function_privilege('authenticated','public.guild_trade(text,jsonb)','execute') and not has_function_privilege('anon','public.guild_trade(text,jsonb)','execute'),'só quem entrou chama';
 assert not has_function_privilege('authenticated','private.guild_sell_percent()','execute'),'a constante é interna';
 assert (select regexp_replace(prosrc,'\s+','','g') from pg_proc where oid='public.guild_player(text,jsonb)'::regprocedure)='selectprivate.guild_player_gate(a,b)','o porteiro do ciclo 20 continua';
end $$;
do $$ begin perform pg_temp.ligar('purchase_refund',true);perform pg_temp.ligar('promotions',true);end $$;

-- 2 ADM, 11 e 12 jogadores. Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c21-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case n when 2 then 'admin' else 'player' end),jsonb_build_object('display_name','Conta '||n)
from unnest(array[2,11,12]) n;
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,gold_cp,sheet_details)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro',100000,'{"hp_max":"10","hp_current":"9"}' from unnest(array[11,12]) n;
insert into public.guild_items(id,name,category,price_cp,stock,discount) values
 (pg_temp.id(301),'Espada longa','Armas',1501,9,10),(pg_temp.id(302),'Poção de cura','Consumíveis',5000,9,0),
 (pg_temp.id(303),'Cota de malha','Armaduras',7500,999999,0),(pg_temp.id(304),'Corda de seda','Equipamentos',1000,9,0),
 (pg_temp.id(305),'Lanterna','Equipamentos',500,9,0),(pg_temp.id(307),'Tônico','Consumíveis',1000,9,0),(pg_temp.id(306),'Pederneira','Equipamentos',1,9,0);
insert into public.guild_inventory(character_id,item_id,quantity,equipped) values
 (pg_temp.id(111),pg_temp.id(301),2,1),(pg_temp.id(111),pg_temp.id(302),1,0),(pg_temp.id(111),pg_temp.id(303),1,1),
 (pg_temp.id(111),pg_temp.id(304),3,0),(pg_temp.id(111),pg_temp.id(305),2,0),(pg_temp.id(112),pg_temp.id(304),1,0);
-- Compras de 304 (corda): 401 antiga a 1200, 402 depois a 900, 403 ainda no prazo de devolução.
insert into public.guild_purchases(id,owner_id,character_id,item_id,price_cp,created_at,refund_until) values
 (pg_temp.id(401),pg_temp.id(11),pg_temp.id(111),pg_temp.id(304),1201,now()-interval '5 days',now()-interval '4 days'),
 (pg_temp.id(402),pg_temp.id(11),pg_temp.id(111),pg_temp.id(304),900,now()-interval '3 days',null),
 (pg_temp.id(403),pg_temp.id(11),pg_temp.id(111),pg_temp.id(304),1000,now()-interval '1 hour',now()+interval '23 hours'),
 -- 305 (lanterna): só uma compra, ainda no prazo.
 (pg_temp.id(404),pg_temp.id(11),pg_temp.id(111),pg_temp.id(305),500,now()-interval '2 hours',now()+interval '22 hours');
-- Promoção ativa na espada: a venda de presente ignora promoção e desconto.
insert into public.guild_promotions(item_id,percent,starts_at,ends_at)
values(pg_temp.id(301),30,now()-interval '1 hour',now()+interval '1 day');

do $$
declare g bigint; e public.guild_item_exits%rowtype; l public.guild_ledger%rowtype; n int;
begin
 perform pg_temp.entrar(11);
 set local role authenticated;
 -- 1. Recusas antes de qualquer mudança.
 assert pg_temp.err('guild_trade','roubar','{}')='Operação desconhecida','ação desconhecida';
 assert pg_temp.vender(303,3750)='Desequipe antes de vender: Cota de malha está no corpo de P11','o que está no corpo não vai ao balcão';
 assert pg_temp.vender(301,750,112)='Personagem não encontrado','só o dono vende';
 assert pg_temp.vender(306,0)='Este item não está na mochila de P11','só o que está na mochila';
 assert pg_temp.vender(301,1000) like 'O valor de venda mudou: o balcão agora paga 7,5 PO.%','confere o valor que a tela mostrou';
 assert pg_temp.err('guild_trade','sell',jsonb_build_object('item_id',pg_temp.id(301),'character_id',pg_temp.id(111))) like 'O valor de venda mudou%','sem o valor visto, não vende';
 assert pg_temp.m(301)='2/1' and pg_temp.ouro()=100000,'nada mudou com as recusas';

 -- 2. Presente (sem compra): metade do preço de catálogo, arredondado para baixo, sem promoção.
 g:=pg_temp.ouro();
 assert pg_temp.vender(301,750) is null,'vende a espada guardada por 7,5 PO';
 assert pg_temp.m(301)='1/1','sai a guardada; a da mão fica';
 assert pg_temp.ouro()=g+750,'o ouro entra na bolsa';
 assert pg_temp.vender(301,750)='Desequipe antes de vender: Espada longa está no corpo de P11','a última está na mão';
 select * into e from public.guild_item_exits where character_id=pg_temp.id(111) and item_id=pg_temp.id(301);
 assert e.kind='venda' and e.gold_cp=750 and e.purchase_id is null and e.owner_id=pg_temp.id(11),'a saída registra a venda';
 select * into l from public.guild_ledger where character_id=pg_temp.id(111) order by id desc limit 1;
 assert l.kind='venda' and l.gold_delta_cp=750 and l.gold_balance_cp=g+750 and l.reference_id=e.id,'o extrato aponta a saída';
 assert pg_temp.estoque(301)=10,'o item volta ao estoque';
 assert (select count(*) from public.guild_notifications where owner_id=pg_temp.id(11) and kind='purchase' and target_id=pg_temp.id(111)
   and message='O comerciante comprou Espada longa de P11 por 7,5 PO.')=1,'mensagem ao dono';

 -- 3. Compra mais antiga primeiro, pelo preço pago nela.
 g:=pg_temp.ouro();
 assert pg_temp.vender(304,600) is null and pg_temp.vendida(401) and not pg_temp.vendida(402),'a mais antiga (1201 → 600) vai primeiro';
 assert pg_temp.vender(304,450) is null and pg_temp.vendida(402),'depois a de prazo nulo (900 → 450)';
 assert pg_temp.ouro()=g+1050 and pg_temp.m(304)='1/0','duas cordas vendidas';
 assert (select purchase_id from public.guild_item_exits where item_id=pg_temp.id(304) and gold_cp=600)=pg_temp.id(401),'a saída aponta a compra';
 -- Só resta a compra no prazo: devolver paga mais.
 assert pg_temp.vender(304,500)='Esta compra ainda pode ser devolvida pelo valor cheio — use Devolver','no prazo, devolve em vez de vender';
 assert pg_temp.vender(305,250)='Esta compra ainda pode ser devolvida pelo valor cheio — use Devolver','lanterna também';
 assert pg_temp.m(304)='1/0' and not pg_temp.vendida(403),'nada mudou';

 -- 4. Compra vendida não é devolvida.
 reset role;
 perform pg_temp.ligar('purchase_refund',false);
 set local role authenticated;
 -- Com a devolução desligada o prazo não vale: a compra no prazo vai ao balcão.
 assert pg_temp.vender(305,250) is null and pg_temp.vendida(404) and pg_temp.m(305)='1/0','sem devolução, vende a compra da lanterna';
 reset role;
 perform pg_temp.ligar('purchase_refund',true);
 set local role authenticated;
 g:=pg_temp.ouro();
 assert pg_temp.err('guild_action','purchase_refund',jsonb_build_object('purchase_id',pg_temp.id(404)))='Esta compra já foi vendida ao balcão e não pode ser devolvida','a vendida não volta';
 assert pg_temp.ouro()=g and pg_temp.m(305)='1/0' and pg_temp.estoque(305)=10,'a devolução recusada não muda nada';
 assert (select refunded_at is null from public.guild_purchases where id=pg_temp.id(404)),'continua só vendida';
 -- A devolução de hoje continua valendo para a compra no prazo, e devolvida não se vende.
 assert pg_temp.err('guild_action','purchase_refund',jsonb_build_object('purchase_id',pg_temp.id(403))) is null and pg_temp.m(304)='-','devolve a corda no prazo';
 assert pg_temp.ouro()=g+1000,'devolução pelo valor cheio';

 -- 5. Consumível e a última unidade: a linha da mochila some.
 assert pg_temp.vender(302,2500) is null and pg_temp.m(302)='-','vende a poção, e a linha some';
 -- Estoque no limite: vende e fica no limite.
 reset role;
 update public.guild_inventory set equipped=0 where character_id=pg_temp.id(111) and item_id=pg_temp.id(303);
 update public.guild_items set stock=1000000 where id=pg_temp.id(303);
 set local role authenticated;
 assert pg_temp.vender(303,3750) is null and pg_temp.estoque(303)=1000000,'estoque não passa do limite';
 -- 1 PC vira 0: a venda vale, sem linha no extrato (o saldo não mudou).
 reset role;
 insert into public.guild_inventory(character_id,item_id,quantity) values(pg_temp.id(111),pg_temp.id(306),1);
 set local role authenticated;
 n:=(select count(*) from public.guild_ledger where character_id=pg_temp.id(111));
 assert pg_temp.vender(306,0) is null and (select count(*) from public.guild_ledger where character_id=pg_temp.id(111))=n,'item de 1 PC sai por nada, sem extrato';

 -- Usada a cara, a barata não se vende pelo preço da cara.
 reset role;
 perform pg_temp.ligar('item_use',true);
 insert into public.guild_inventory(character_id,item_id,quantity) values(pg_temp.id(111),pg_temp.id(307),2);
 insert into public.guild_purchases(id,owner_id,character_id,item_id,price_cp,created_at,refund_until) values
  (pg_temp.id(405),pg_temp.id(11),pg_temp.id(111),pg_temp.id(307),1000,now()-interval '5 days',null),
  (pg_temp.id(406),pg_temp.id(11),pg_temp.id(111),pg_temp.id(307),200,now()-interval '3 days',null);
 set local role authenticated;
 assert pg_temp.err('guild_player','item_use',jsonb_build_object('item_id',pg_temp.id(307),'character_id',pg_temp.id(111),'quantity',1)) is null and pg_temp.m(307)='1/0','usa um tônico';
 assert pg_temp.vender(307,500) like 'O valor de venda mudou: o balcão agora paga 1 PO.%','a compra do que foi usado não vale mais';
 assert pg_temp.vender(307,100) is null and pg_temp.vendida(406) and not pg_temp.vendida(405),'vende pela compra barata';

 -- 6. Leitura: o dono vê as próprias vendas; outro jogador não.
 assert (select count(*) from public.guild_item_exits where kind='venda')=8,'oito vendas de P11';
 assert (select count(*) from public.guild_events where action='sell' and actor_id=pg_temp.id(11))=0,'jogador não lê as atividades';
 perform pg_temp.entrar(12);
 assert (select count(*) from public.guild_item_exits)=0,'outro jogador não lê';
 perform pg_temp.entrar(2);
 assert (select count(*) from public.guild_events where action='sell' and detail='P11 vendeu Espada longa por 7,5 PO')=1,'a venda vai para as atividades';

 -- 7. Desligado, não vende.
 reset role;
 perform pg_temp.ligar('sell',false);
 set local role authenticated;
 perform pg_temp.entrar(12);
 assert pg_temp.vender(304,500,112)='A venda no mercado ainda não está disponível','desligado não vende';
 reset role;
 perform pg_temp.ligar('sell',true);
end $$;

-- 8. Importação do SRD.
do $$
declare r jsonb; i public.guild_items%rowtype;
begin
 set local role authenticated;
 perform pg_temp.entrar(11);
 assert pg_temp.importar()='Acesso administrativo necessário','jogador não importa';
 perform pg_temp.entrar(2);
 assert pg_temp.importar('{"srd_id":"Anel!"}')='Identificador do SRD inválido','identificador do SRD';
 assert pg_temp.importar('{"name":" "}')='O nome do item vai de 1 a 100 caracteres','nome';
 assert pg_temp.importar('{"category":"Relíquias"}')='Categoria inválida','categoria';
 assert pg_temp.importar('{"price_cp":0}')='O preço vai de 0,01 a 1.000.000 PO' and pg_temp.importar('{"price_cp":100000001}')='O preço vai de 0,01 a 1.000.000 PO'
   and pg_temp.importar('{"price_cp":10.5}')='O preço vai de 0,01 a 1.000.000 PO','preço';
 assert pg_temp.importar('{"stock":-1}')='O estoque vai de 0 a 1.000.000','estoque';
 assert pg_temp.importar('{"rarity":"épico"}')='Raridade inválida','raridade';
 assert pg_temp.importar('{"magic":"sim"}')='Informe sim ou não em consumível, mágico e sintonia','sim ou não';
 assert pg_temp.importar('{"magic":false,"category":"Equipamentos","effects":{}}')='Só item mágico pede sintonia','sintonia só em mágico';
 assert pg_temp.importar('{"magic":false,"attunement":false,"effects":{}}')='Item da categoria Itens mágicos é mágico','categoria mágica';
 assert pg_temp.importar('{"category":"Consumíveis","consumable":false,"attunement":false,"effects":{}}')='Item da categoria Consumíveis se gasta','consumível';
 assert pg_temp.importar('{"effects":{"magic":{"ac":4}}}')='Cada bônus mágico vai de 0 a 3','os efeitos passam pela validação do ciclo 20';
 assert pg_temp.importar('{"category":"Consumíveis","consumable":true,"attunement":false,"effects":{"weapon":{"group":"simples","kind":"corpo","dice":"1d4","type":"cortante"}}}')
   ='Item consumível não tem efeito de equipamento: o efeito é resolvido na mesa','consumível sem efeito de equipamento';
 assert not exists(select 1 from public.guild_items where srd_id is not null),'nada entrou com as recusas';
 r:=public.guild_trade('item_import',jsonb_build_object('srd_id','ring-of-protection','name','Anel de proteção',
   'description','+1 na CA e nos testes de resistência.','category','Itens mágicos','price_cp',350000,'stock',2,'rarity','raro',
   'consumable',false,'magic',true,'attunement',true,'effects','{"v":1,"magic":{"ac":1,"saves":1}}'::jsonb));
 select * into i from public.guild_items where id=(r->>'id')::uuid;
 assert i.srd_id='ring-of-protection' and i.rarity='raro' and i.magic and i.attunement and not i.consumable
   and i.effects='{"v":1,"magic":{"ac":1,"saves":1}}' and i.price_cp=350000 and i.stock=2 and i.discount=0,'o anel entra como enviado';
 assert pg_temp.importar()='Anel de proteção já está no catálogo','o mesmo item do SRD não entra duas vezes';
 assert pg_temp.importar('{"name":"Outro nome"}')='Anel de proteção já está no catálogo','nem com outro nome';
 -- Arma mágica: efeito de arma na categoria Itens mágicos, com bônus.
 assert pg_temp.importar('{"srd_id":"weapon-1-longsword","name":"Espada longa +1","rarity":"incomum","attunement":false,
   "effects":{"v":1,"srd_id":"longsword","weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"cortante","props":["versatil"],"versatile":"1d10"},"magic":{"attack":1,"damage":1}}}') is null,'espada +1';
 -- Mundano: efeitos vazios ganham o SRD pelo nome, como na criação da administração.
 assert pg_temp.importar('{"srd_id":"chain-mail","name":"Cota de malha","category":"Armaduras","magic":false,"attunement":false,"rarity":"comum","price_cp":7500,"effects":{}}') is null,'cota de malha';
 assert (select effects->'armor'->>'base' from public.guild_items where srd_id='chain-mail')='16','a cota ganha o efeito do SRD';
 assert (select count(*) from public.guild_events where action='item_import' and detail like 'Importado do SRD 5.1: %')=3,'cada importação vai para as atividades';
 reset role;
 begin
   update public.guild_items set srd_id='ring-of-protection' where srd_id='chain-mail';
   raise exception 'FAIL: srd_id repetido aceito';
 exception when unique_violation then null;
 end;
end $$;

do $$ begin raise notice 'Ciclo 21: PASS'; end $$;
rollback;
