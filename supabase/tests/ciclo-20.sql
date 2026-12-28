-- Ciclo 20, mochila: executar em banco local/de teste com a migração 20261228190000 aplicada
-- (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção. Contas e itens fictícios; tudo
-- é revertido no fim. As corridas entre duas conexões não cabem numa transação só: aqui se
-- confere a regra que a trava do personagem protege (3 sintonias, 1 armadura, 1 escudo).
-- Os vetores do cálculo da ficha estão em stats-vectors.sql, gerado por scripts/vectors-sql.mjs.
begin;
set constraints all immediate;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c2000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
-- aal2 para valer também com a migração do MFA.
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
create function pg_temp.err(fn text,a text,b jsonb) returns text language plpgsql as $$
begin execute format('select public.%I($1,$2)',fn) using a,b; return null;
exception when others then return sqlerrm; end $$;
create function pg_temp.g(a text,item int,heroi int default 111,extra jsonb default '{}') returns text language sql as
$$ select pg_temp.err('guild_gear',a,jsonb_build_object('item_id',pg_temp.id(item),'character_id',pg_temp.id(heroi))||extra) $$;
-- "quantidade/equipadas/sintonizado" do item na mochila, ou "-" se não está.
create function pg_temp.m(item int,heroi int default 111) returns text language sql security definer as
$$ select coalesce((select quantity||'/'||equipped||'/'||attuned from public.guild_inventory where character_id=pg_temp.id(heroi) and item_id=pg_temp.id(item)),'-') $$;
create function pg_temp.ligar(nome text,ligado boolean) returns void language sql security definer as
$$ update private.guild_features set enabled=ligado,enabled_at=case when ligado then now() end where name=nome $$;
create function pg_temp.regras(item int) returns jsonb language sql security definer as
$$ select jsonb_build_object('consumable',consumable,'rarity',rarity,'magic',magic,'attunement',attunement,'effects',effects) from public.guild_items where id=pg_temp.id(item) $$;

do $$ begin
 assert (select enabled from private.guild_features where name='gear'),'a migração entrega "gear" ligado';
 assert (select regexp_replace(prosrc,'\s+','','g') from pg_proc where oid='public.guild_player(text,jsonb)'::regprocedure)='selectprivate.guild_player_gate(a,b)','guild_player passa pelo porteiro';
 assert not exists(select 1 from public.guild_items where category='Consumíveis' and not consumable),'todo consumível do catálogo se gasta';
 assert not exists(select 1 from public.guild_items where category='Itens mágicos' and not magic),'todo item mágico do catálogo está marcado';
end $$;
do $$ begin perform pg_temp.ligar('item_use',true);perform pg_temp.ligar('purchase_refund',true);end $$;

-- 2 ADM, 11 e 12 jogadores. Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c20-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case n when 2 then 'admin' else 'player' end),jsonb_build_object('display_name','Conta '||n)
from unnest(array[2,11,12]) n;
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,gold_cp,sheet_details)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro',100000,'{"hp_max":"10","hp_current":"9"}' from unnest(array[11,12]) n;
-- Itens novos: a categoria e o nome do SRD preenchem as regras, como na criação da administração.
insert into public.guild_items(id,name,category,price_cp,stock) values
 (pg_temp.id(301),'Cota de malha','Armaduras',7500,9),(pg_temp.id(302),'Escudo','Armaduras',1000,9),
 (pg_temp.id(303),'Peitoral','Armaduras',40000,9),(pg_temp.id(304),'Escudo de carvalho','Armaduras',1000,9),
 (pg_temp.id(305),'Espada longa','Armas',1500,9),(pg_temp.id(306),'Poção de cura','Consumíveis',5000,9),
 (pg_temp.id(307),'Anel A','Itens mágicos',1000,9),(pg_temp.id(308),'Anel B','Itens mágicos',1000,9),
 (pg_temp.id(309),'Anel C','Itens mágicos',1000,9),(pg_temp.id(310),'Anel D','Itens mágicos',1000,9),
 (pg_temp.id(311),'Corda de seda','Equipamentos',100,9),(pg_temp.id(312),'Espada longa','Itens mágicos',1000,9);
update public.guild_items set attunement=true where id in (pg_temp.id(307),pg_temp.id(308),pg_temp.id(309),pg_temp.id(310));
insert into public.guild_inventory(character_id,item_id,quantity)
select pg_temp.id(111),pg_temp.id(n),case n when 305 then 2 when 306 then 3 else 1 end from generate_series(301,311) n;
insert into public.guild_inventory(character_id,item_id,quantity) values(pg_temp.id(112),pg_temp.id(305),1);

do $$
declare r jsonb; c text;
begin
 -- 1. Valores padrão dos itens novos.
 assert pg_temp.regras(301)->'effects'->'armor'->>'base'='16' and pg_temp.regras(301)->'effects'->'armor'->>'str_req'='13','cota de malha vem do SRD';
 assert pg_temp.regras(302)->'effects'='{"v":1,"srd_id":"shield","shield":{"ac":2}}' and pg_temp.regras(304)->'effects'->'shield'->>'ac'='2','escudos dão +2';
 assert pg_temp.regras(305)->'effects'->'weapon'->>'versatile'='1d10','espada longa é versátil';
 assert pg_temp.regras(306)->>'consumable'='true' and pg_temp.regras(306)->'effects'='{}','poção se gasta e não tem efeito de equipamento';
 assert pg_temp.regras(307)->>'magic'='true' and pg_temp.regras(307)->>'rarity'='incomum','item mágico novo começa incomum';
 assert pg_temp.regras(311)='{"consumable":false,"rarity":"comum","magic":false,"attunement":false,"effects":{}}','corda não tem regra nenhuma';
 assert pg_temp.regras(312)->'effects'->>'srd_id' is null,'nome de arma fora da categoria Armas não ganha efeito';
 assert pg_temp.m(305)='2/0/0','mochila começa sem nada equipado';

 -- 2. Equipar e tirar.
 perform pg_temp.entrar(11);
 set local role authenticated;
 assert pg_temp.g('equip',301) is null and pg_temp.m(301)='1/1/0','veste a cota';
 assert pg_temp.g('equip',301)='Todas as unidades de Cota de malha já estão equipadas','uma cota só tem uma unidade';
 assert pg_temp.g('equip',303)='P11 já está com Cota de malha. Tire antes de equipar outro.','uma armadura por vez';
 assert pg_temp.g('equip',302) is null and pg_temp.g('equip',304)='P11 já está com Escudo. Tire antes de equipar outro.','um escudo por vez';
 assert pg_temp.g('equip',305) is null and pg_temp.g('equip',305) is null and pg_temp.m(305)='2/2/0','armas sem limite';
 assert pg_temp.g('equip',306)='Item consumível não se equipa: use-o quando precisar','consumível não se equipa';
 assert pg_temp.g('equip',311) is null and pg_temp.m(311)='1/1/0','item sem efeito também se carrega no corpo';
 assert pg_temp.g('unequip',301) is null and pg_temp.m(301)='1/0/0' and pg_temp.g('unequip',301)='Cota de malha não está equipado','tira a cota';
 assert pg_temp.g('equip',303) is null,'tirada a cota, veste o peitoral';
 assert pg_temp.g('equip',305,112)='Personagem não encontrado' and pg_temp.g('equip',312)='Este item não está na mochila de P11','só o dono, e só o que está na mochila';
 assert pg_temp.err('guild_gear','voar','{}')='Operação desconhecida','ação desconhecida';
 perform pg_temp.entrar(12);
 assert pg_temp.g('equip',305)='Personagem não encontrado','outro jogador não mexe na mochila de P11';
 assert pg_temp.g('equip',305,112) is null,'cada um na sua';

 -- 3. Sintonia: só quando pede, até 3 por personagem.
 perform pg_temp.entrar(11);
 assert pg_temp.g('attune',305)='Espada longa não pede sintonia','sem sintonia';
 assert pg_temp.g('attune',307) is null and pg_temp.g('attune',307)='Anel A já está sintonizado','sintoniza uma vez';
 assert pg_temp.g('attune',308) is null and pg_temp.g('attune',309) is null,'segunda e terceira';
 assert pg_temp.g('attune',310)='P11 já tem 3 itens sintonizados: desfaça uma sintonia antes','quarta não';
 assert pg_temp.g('unattune',308) is null and pg_temp.g('attune',310) is null and pg_temp.g('unattune',308)='Anel B não está sintonizado','troca de sintonia';

 -- 4. Uso: só consumível.
 assert pg_temp.err('guild_player','item_use',jsonb_build_object('character_id',pg_temp.id(111),'item_id',pg_temp.id(305),'quantity',1))='Este item não se gasta: equipe ou descarte.','espada não se gasta';
 assert pg_temp.err('guild_player','item_use',jsonb_build_object('character_id',pg_temp.id(111),'item_id',pg_temp.id(306),'quantity',1)) is null and pg_temp.m(306)='2/0/0','poção se gasta como antes';

 -- 5. Descarte: sai uma unidade guardada primeiro; o ouro não volta e a compra fica.
 c:=(select gold_cp::text from public.guild_characters where id=pg_temp.id(111));
 perform pg_temp.g('unequip',305);
 assert pg_temp.m(305)='2/1/0','uma espada guardada, outra na mão';
 assert pg_temp.g('discard',305,111,'{"expected_quantity":3}')='A mochila mudou enquanto você mexia. Confira e tente de novo.','confere a quantidade vista';
 assert pg_temp.g('discard',305,111,'{"expected_quantity":2}') is null and pg_temp.m(305)='1/1/0','sai a guardada';
 assert pg_temp.g('discard',305) is null and pg_temp.m(305)='-','depois a da mão, e a linha some';
 assert pg_temp.g('discard',305)='Este item não está na mochila de P11','não descarta o que não tem';
 assert pg_temp.g('discard',307) is null and pg_temp.m(307)='-','descartar o anel desfaz a sintonia';
 assert pg_temp.g('attune',308) is null,'a vaga de sintonia voltou';
 assert (select gold_cp::text from public.guild_characters where id=pg_temp.id(111))=c,'ouro não volta';
 assert (select count(*) from public.guild_item_exits where character_id=pg_temp.id(111) and kind='descarte' and gold_cp=0 and purchase_id is null)=3,'três descartes registrados';
 assert (select count(*) from public.guild_item_exits)=3,'o jogador lê os próprios descartes';
 perform pg_temp.entrar(12);
 assert (select count(*) from public.guild_item_exits)=0,'outro jogador não lê';
 perform pg_temp.entrar(2);
 assert (select count(*) from public.guild_item_exits)=3,'a administração lê';
 assert (select count(*) from public.guild_events where action='discard' and actor_id=pg_temp.id(11) and detail='P11 descartou Espada longa')=2,'descarte vai para as atividades';
 assert (select count(*) from public.guild_events where action in ('equip','unequip','attune','unattune') and actor_id=pg_temp.id(11))>0,'as outras ações também';

 -- 6. Compra e devolução continuam funcionando com item equipado.
 perform pg_temp.entrar(11);
 r:=public.guild_action('buy',jsonb_build_object('item_id',pg_temp.id(302),'character_id',pg_temp.id(111),'expected_price_cp',1000));
 assert pg_temp.m(302)='2/1/0','compra mantém o que estava equipado';
 assert pg_temp.g('equip',302)='P11 já está com Escudo. Tire antes de equipar outro.','o segundo escudo igual também não';
 perform public.guild_action('purchase_refund',jsonb_build_object('purchase_id',r->'id'));
 assert pg_temp.m(302)='1/1/0','devolve a guardada e o escudo segue no braço';
 perform pg_temp.g('discard',306);perform pg_temp.g('discard',306);
 assert pg_temp.m(306)='-','poções acabaram';
 reset role;
 -- Mesmo mexendo direto na quantidade, o equipado acompanha; a sintonia passa de 1 nunca.
 update public.guild_inventory set quantity=3,equipped=5 where character_id=pg_temp.id(111) and item_id=pg_temp.id(311);
 assert pg_temp.m(311)='3/3/0','equipado não passa da quantidade';
 begin
   update public.guild_inventory set attuned=2 where character_id=pg_temp.id(111) and item_id=pg_temp.id(311);
   raise exception 'FAIL: sintonia 2 aceita';
 exception when check_violation then null;
 end;
end $$;

do $$
declare r jsonb; antes jsonb;
begin
 -- 7. O gatilho só encolhe: nunca recusa compra, devolução ou uso.
 update public.guild_inventory set equipped=1 where character_id=pg_temp.id(112) and item_id=pg_temp.id(305);
 update public.guild_inventory set quantity=quantity where character_id=pg_temp.id(112) and item_id=pg_temp.id(305);
 assert pg_temp.m(305,112)='1/1/0','gatilho mantém valor válido';

 -- 8. Regras do item pela administração.
 perform pg_temp.entrar(11);
 set local role authenticated;
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305)))='Acesso administrativo necessário','jogador não muda regras';
 perform pg_temp.g('equip',305,112);
 perform pg_temp.entrar(12);
 perform pg_temp.g('equip',305,112);
 perform pg_temp.entrar(2);
 antes:=pg_temp.regras(305);
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305),'expected',antes||'{"rarity":"raro"}')||antes)='O item mudou enquanto você editava. Confira os valores atuais e tente de novo.','confere o que a tela mostrou';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305),'expected',antes)||antes)='O item já tem essas regras','nada mudou';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||'{"rarity":"épico"}')='Raridade inválida','raridade da lista';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||'{"attunement":true}')='Só item mágico pede sintonia','sintonia pede mágico';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||'{"magic":"sim"}')='Informe sim ou não em consumível, mágico e sintonia','sim ou não';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||jsonb_build_object('effects',antes->'effects'||'{"magic":{"attack":1}}'))='Bônus mágico só em item mágico','bônus pede mágico';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||'{"effects":{"armor":{"type":"leve","base":11}}}')='Armadura e escudo só nas categorias Armaduras ou Itens mágicos','categoria certa';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||'{"effects":{"weapon":{"group":"marciais","kind":"corpo","dice":"1d7","type":"cortante"}}}')='Dado de dano inválido','dado da lista';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||'{"effects":{"weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"cortante","props":["leve","pesada"]}}}')='Uma arma não é leve e pesada ao mesmo tempo','leve ou pesada';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||'{"effects":{"weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"cortante","props":["versatil"]}}}')='Arma versátil precisa do dado de dano com as duas mãos','versátil com dado';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||'{"effects":{"weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"cortante","props":["arremesso"],"range":[60,20]}}}')='Informe a distância normal e a máxima, até 600 pés, com a normal menor ou igual','distância em ordem';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||'{"effects":{"skills":{"Voar":1}}}')='Perícia desconhecida: Voar','perícias da ficha';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305))||antes||'{"effects":{"brilho":1}}')='Efeito desconhecido: brilho','só os efeitos conhecidos';
 assert pg_temp.err('guild_gear','item_rules_edit',jsonb_build_object('item_id',pg_temp.id(306))||pg_temp.regras(306)||'{"effects":{"shield":{"ac":2}}}')='Item consumível não tem efeito de equipamento: o efeito é resolvido na mesa','consumível sem efeito de equipamento';
 -- Muda só a raridade: quem estava equipado continua.
 r:=public.guild_gear('item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305),'expected',antes)||antes||'{"rarity":"raro"}');
 assert r->>'unequipped'='0' and pg_temp.m(305,112)='1/1/0','raridade não mexe na mochila';
 -- Vira consumível: sai do corpo de todo mundo.
 r:=public.guild_gear('item_rules_edit',jsonb_build_object('item_id',pg_temp.id(305),'consumable',true,'rarity','raro','magic',false,'attunement',false,'effects','{}'::jsonb));
 assert r->>'unequipped'='1' and pg_temp.m(305,112)='1/0/0','consumível sai do corpo';
 assert (select detail from public.guild_events where action='item_rules_edit' order by id desc limit 1)='Espada longa: regras de uso atualizadas, e tirado de 1 mochila','registro da mudança';
 -- Sintonia desligada desfaz as sintonias.
 r:=public.guild_gear('item_rules_edit',jsonb_build_object('item_id',pg_temp.id(308))||pg_temp.regras(308)||'{"attunement":false}');
 assert pg_temp.m(308)='1/0/0','sem sintonia, ninguém fica sintonizado';

 -- 9. Interruptor: desligado, nada novo vale e "item_use" volta a ser o de antes.
 reset role;
 perform pg_temp.ligar('gear',false);
 set local role authenticated;
 perform pg_temp.entrar(11);
 assert pg_temp.g('equip',303)='Esta função ainda não está disponível','desligado não equipa';
 assert pg_temp.err('guild_player','item_use',jsonb_build_object('character_id',pg_temp.id(111),'item_id',pg_temp.id(311),'quantity',1)) is null and pg_temp.m(311)='2/2/0','desligado, a corda se gasta como antes, e o equipado acompanha';
 reset role;
 perform pg_temp.ligar('gear',true);

 -- 10. Cálculo da ficha a partir da mochila de verdade.
 set local role authenticated;
 r:=private.guild_stats_compute(jsonb_build_object('abilities',array[16,12,14,10,10,8],'level',1,'items',
   (select jsonb_agg(jsonb_build_object('name',i.name,'effects',i.effects,'equipped',v.equipped,'attuned',v.attuned,'attunement',i.attunement) order by i.name)
    from public.guild_inventory v join public.guild_items i on i.id=v.item_id where v.character_id=pg_temp.id(111))));
 assert r->'ac'->>'total'='17','peitoral 14 + Destreza 1 + escudo 2 = 17, deu %',r->'ac';
 reset role;
end $$;

do $$ begin raise notice 'Ciclo 20: PASS'; end $$;
rollback;
