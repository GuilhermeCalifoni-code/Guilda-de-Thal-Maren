-- Ciclo 23, dados na mesa: executar em banco local/de teste com a migração 20261228220000
-- aplicada (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção. Contas e personagens
-- fictícios; tudo é revertido no fim.
begin;
set constraints all immediate;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c2300000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
create function pg_temp.mesa(a text,extra jsonb default '{}',modo text default 'player') returns jsonb language sql as
$$ select public.guild_vtt(a,jsonb_build_object('mission_id',pg_temp.id(201),'mode',modo)||extra) $$;
create function pg_temp.erro_ja(a text,extra jsonb default '{}',modo text default 'player') returns text language plpgsql as $$
begin perform pg_temp.mesa(a,extra,modo);return null;exception when others then return sqlerrm;end $$;
-- A rolagem que acabou de entrar, como a mesa mostra.
create function pg_temp.rolar(a text,extra jsonb,modo text default 'player') returns jsonb language plpgsql as $$
declare r jsonb;
begin
 perform pg_temp.esperar();
 r:=pg_temp.mesa(a,extra,modo);
 return (select e from jsonb_array_elements(r->'rolls') e where e->>'id'=r->>'roll_id');
end $$;
create function pg_temp.partes(roll jsonb) returns text language sql as
$$ select string_agg(case when e ? 'dice' then e->>'label' else (e->>'label')||' '||(e->>'value') end,' | ' order by o) from jsonb_array_elements(roll->'breakdown') with ordinality x(e,o) $$;
-- Uma rolagem por segundo: os testes envelhecem o registro em vez de esperar.
create function pg_temp.esperar() returns void language sql security definer as
$$ update public.guild_vtt_rooms set rolls=(select coalesce(jsonb_agg(e||jsonb_build_object('at',(e->>'at')::timestamptz-interval '2 seconds') order by o),'[]')
   from jsonb_array_elements(rolls) with ordinality x(e,o)) where mission_id=pg_temp.id(201) $$;
-- Recusa esperada (o registro envelhece antes, para a regra de uma por segundo não se meter).
create function pg_temp.erro(a text,extra jsonb default '{}',modo text default 'player') returns text language plpgsql as $$
begin perform pg_temp.esperar();return pg_temp.erro_ja(a,extra,modo);end $$;
create function pg_temp.critico(roll text) returns void language sql security definer as
$$ update public.guild_vtt_rooms set rolls=(select jsonb_agg(case when e->>'id'=roll then e||'{"crit":true}' else e end order by o)
   from jsonb_array_elements(rolls) with ordinality x(e,o)) where mission_id=pg_temp.id(201) $$;
create function pg_temp.sala() returns public.guild_vtt_rooms language sql security definer as
$$ select * from public.guild_vtt_rooms where mission_id=pg_temp.id(201) $$;
create function pg_temp.ligar(nome text,ligado boolean) returns void language sql security definer as
$$ update private.guild_features set enabled=ligado where name=nome $$;
create function pg_temp.ficha(heroi int,build jsonb) returns void language sql security definer as
$$ update public.guild_characters set sheet_build=build where id=pg_temp.id(heroi) $$;
create function pg_temp.classe(heroi int,classe text,nivel int) returns void language sql security definer as
$$ update public.guild_characters set class_name=classe,level=nivel where id=pg_temp.id(heroi) $$;
create function pg_temp.cancelar(n int) returns void language sql security definer as
$$ update public.guild_reservations set status='canceled' where character_id=pg_temp.id(n) $$;
create function pg_temp.lotar(alvo int,qtd int) returns void language sql security definer as
$$ update public.guild_vtt_rooms set effects=(select jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'cast_id',gen_random_uuid(),'preset','gm','source_character',null,
   'source_owner',pg_temp.id(1),'target_character',pg_temp.id(alvo),'label','E'||g,'mods','{"attack":1}'::jsonb,'uses',null,'concentration',false,'at',now())) from generate_series(1,qtd) g)
   where mission_id=pg_temp.id(201) $$;
create function pg_temp.efeitos(r jsonb) returns text language sql as
$$ select coalesce(string_agg((e->>'label')||'>'||right(e->>'target_character',3)||case when (e->>'mine')::boolean then '*' else '' end,' | ' order by e->>'label',e->>'target_character'),'')
   from jsonb_array_elements(r->'effects') e $$;

-- 0. O que a migração entrega.
do $$ begin
 assert (select enabled from private.guild_features where name='vtt_rolls'),'a migração entrega "vtt_rolls" ligado';
 assert (select regexp_replace(prosrc,'\s+','','g') from pg_proc where oid='public.guild_vtt(text,jsonb)'::regprocedure)='selectprivate.guild_vtt_play(a,b)','a pública só repassa para a nova';
 assert has_function_privilege('authenticated','public.guild_vtt(text,jsonb)','execute') and not has_function_privilege('anon','public.guild_vtt(text,jsonb)','execute'),'só quem entrou chama a mesa';
 assert has_function_privilege('authenticated','private.guild_vtt_play(text,jsonb)','execute') and not has_function_privilege('anon','private.guild_vtt_play(text,jsonb)','execute'),'a privada segue o padrão';
 assert not has_function_privilege('authenticated','private.guild_vtt_char(uuid,uuid,jsonb)','execute')
    and not has_function_privilege('authenticated','private.guild_roll_dice(int,int)','execute')
    and not has_function_privilege('authenticated','private.guild_effect_presets()','execute')
    and not has_function_privilege('authenticated','private.guild_vtt_view(jsonb,uuid)','execute')
    and not has_function_privilege('authenticated','private.guild_effect_check(text,jsonb,jsonb)','execute'),'as peças são internas';
 assert (select column_default from information_schema.columns where table_schema='public' and table_name='guild_vtt_rooms' and column_name='effects')='''[]''::jsonb','efeitos nascem vazios';
 assert (select count(*) from jsonb_object_keys(private.guild_effect_presets()))=5,'cinco efeitos na lista';
 assert private.guild_dice_terms('3d4+3')='[{"n":3,"sides":4,"sign":1},{"flat":3}]','dados com fixo';
 assert private.guild_dice_terms('-1d4')='[{"n":1,"sides":4,"sign":-1}]','dado negativo';
 assert private.guild_dice_terms('1 raio')='[]','raio não é dado';
 assert private.guild_always_prepared('Clérigo','Domínio da Vida',3)='["bless","cure-wounds","lesser-restoration","spiritual-weapon"]','Domínio da Vida no 3º nível';
 assert private.guild_always_prepared('Mago','Domínio da Vida',3)='[]','só clérigo';
 -- Maior espaço de magia por classe.
 assert (select array_agg(private.guild_max_slot('Paladino',n) order by n) from unnest(array[1,2,4,5,9,13,17,20]) n)='{0,1,1,2,3,4,5,5}','paladino na metade do ritmo';
 assert (select array_agg(private.guild_max_slot('Bruxo',n) order by n) from unnest(array[1,3,9,11,20]) n)='{1,2,5,5,5}','bruxo para no 5º';
 assert (select array_agg(private.guild_max_slot('Mago',n) order by n) from unnest(array[1,3,9,17,20]) n)='{1,2,5,9,9}','conjurador completo';
 -- Conta v3: CA com efeito, sem efeito igual à v2.
 assert private.guild_stats_compute('{"abilities":[10,14,10,10,10,10],"level":1,"items":[],"effects":[{"label":"Escudo da Fé","mods":{"ac":2}}]}')->'ac'
   ='{"total":14,"parts":[{"label":"Sem armadura","value":10},{"label":"Destreza","value":2},{"label":"Escudo da Fé","value":2}]}','Escudo da Fé na CA';
end $$;

-- 1 mestre do contrato, 6 outro mestre, 11 clérigo, 12 guerreiro, 13 de fora, 14 ficha antiga.
-- Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c23-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case when n in (1,6) then 'gm' else 'player' end),jsonb_build_object('display_name','Conta '||n)
from unnest(array[1,6,11,12,13,14]) n;
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,subclass,level,abilities,sheet_details,sheet_review)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano',case n when 11 then 'Clérigo' else 'Guerreiro' end,case n when 11 then 'Domínio da Vida' else '' end,
  case n when 11 then 3 else 1 end,case n when 11 then array[14,10,14,10,16,12] else array[16,14,14,10,12,8] end,'{"hp_max":"10","hp_current":"9"}','approved'
from unnest(array[11,12,13,14]) n;
update public.guild_characters set sheet_build='{"saves":[4,5],"skills":{"Intuição":"proficient","Medicina":"expert"},"half_prof":false,"weapon_prof":["simples"],
  "armor_prof":["leve","media","escudo"],"ac_formula":"armadura","fighting_style":null,"spell_ability":4,
  "spells_known":["sacred-flame","guidance","resistance","bless","cure-wounds","guiding-bolt","shield-of-faith","inflict-wounds"],"bonus":{"initiative":0,"ac":0}}',
  sheet_play='{"slots_used":[0,0,0,0,0,0,0,0,0],"prepared":["guiding-bolt","shield-of-faith"]}' where id=pg_temp.id(111);
update public.guild_characters set sheet_build='{"saves":[0,2],"skills":{"Atletismo":"proficient"},"half_prof":false,"weapon_prof":["simples","marciais"],
  "armor_prof":["leve","media","pesada","escudo"],"ac_formula":"armadura","fighting_style":"duelismo","spell_ability":null,"spells_known":[],"bonus":{"initiative":1,"ac":0}}'
 where id=pg_temp.id(112);
insert into public.guild_items(id,name,category,price_cp,stock) values
 (pg_temp.id(301),'Maça','Armas',500,9),(pg_temp.id(302),'Cota de escamas','Armaduras',5000,9),(pg_temp.id(303),'Escudo','Armaduras',1000,9),
 (pg_temp.id(304),'Espada longa','Armas',1500,9),(pg_temp.id(305),'Arco longo','Armas',5000,9);
insert into public.guild_inventory(character_id,item_id,quantity,equipped) values
 (pg_temp.id(111),pg_temp.id(301),1,1),(pg_temp.id(111),pg_temp.id(302),1,1),(pg_temp.id(111),pg_temp.id(303),1,1),
 (pg_temp.id(112),pg_temp.id(304),1,1),(pg_temp.id(112),pg_temp.id(305),1,0);
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty,status) values
 (pg_temp.id(201),pg_temp.id(1),'M201','F',now()+interval '30 hours',120,6,3,1,2,'open');
insert into public.guild_reservations(mission_id,owner_id,character_id,cycle,spent,status)
select pg_temp.id(201),pg_temp.id(n),pg_temp.id(n+100),date_trunc('month',now())::date,false,'reserved' from unnest(array[11,12,14]) n;

set local role authenticated;

-- 1. Mesa fechada, abertura, interruptor e acesso.
do $$
declare r jsonb; before int;
begin
 perform pg_temp.entrar(11);
 r:=pg_temp.mesa('state');
 assert r->>'open'='false' and r->'effects' is null,'mesa fechada responde como antes';
 assert pg_temp.erro('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"ability","key":"0"}')='A mesa está fechada','não rola com a mesa fechada';
 perform pg_temp.entrar(1);
 r:=pg_temp.mesa('open','{}','gm');
 assert r->'effects'='[]'::jsonb,'mesa aberta traz os efeitos';
 perform pg_temp.entrar(11);
 perform pg_temp.ligar('vtt_rolls',false);
 r:=pg_temp.mesa('state');
 assert r->>'open'='true' and r->'effects' is null,'desligado: a mesa responde sem efeitos';
 assert (pg_temp.mesa('sheet','{"character_id":"c2300000-0000-4000-8000-000000000111"}')->'sheet'->'play') is null,'desligado: a ficha vem como antes';
 assert pg_temp.erro('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"ability","key":"0"}')='As rolagens pela ficha ainda não estão disponíveis','desligado: recusa';
 perform pg_temp.ligar('vtt_rolls',true);
 before:=octet_length(r::text);
 raise notice 'Tamanho da leitura da mesa sem efeitos: % bytes',before;
 -- Acesso.
 perform pg_temp.entrar(13);
 assert pg_temp.erro('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000113","kind":"ability","key":"0"}')='Você não tem acesso a esta mesa','de fora não rola';
 assert pg_temp.erro('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000113","targets":["c2300000-0000-4000-8000-000000000113"]}')='Você não tem acesso a esta mesa','de fora não aplica';
 perform pg_temp.entrar(6);
 assert pg_temp.erro('effect_clear','{}','gm')='Você não tem acesso a esta mesa','mestre de outro contrato não entra';
 perform pg_temp.entrar(11);
 assert pg_temp.erro('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"ability","key":"0"}')='Ficha não autorizada','não rola com a ficha dos outros';
 assert pg_temp.erro('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"ability","key":"0"}','gm')='Você não tem acesso a esta mesa','jogador não rola como mestre';
end $$;

-- 2. Testes: perícia, resistência, iniciativa e as recusas.
do $$
declare x jsonb; r jsonb; d20 int;
begin
 perform pg_temp.entrar(11);
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"skill","key":"Intuição","choice":"normal"}');
 assert pg_temp.partes(x)='d20 | SAB 3 | Proficiência 2','perícia proficiente: '||(pg_temp.partes(x))::text;
 d20:=(x->'breakdown'->0->>'value')::int;
 assert x->>'label'='Teste de Intuição' and x->>'kind'='check' and (x->>'total')::int=d20+5 and (x->>'result')::int=d20+5,'conta da perícia';
 assert (x->>'sides')::int=20 and (x->>'count')::int=1 and (x->>'modifier')::int=5 and x->>'roll_mode'='normal' and jsonb_array_length(x->'dice')=1 and x->>'name'='P11','campos de sempre para o site atual';
 assert x->>'review'='approved' and (x->>'mine')::boolean and not x ? 'by' and not x ? 'character_id','sem a conta de quem rolou';
 assert (x->>'crit')::boolean=(d20=20) and (x->>'fumble')::boolean=(d20=1),'20 e 1 naturais marcados';
 -- Uma por segundo.
 assert pg_temp.erro_ja('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"skill","key":"Intuição"}')='Aguarde um instante antes de rolar de novo','uma rolagem por segundo';
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"skill","key":"Medicina"}');
 assert pg_temp.partes(x)='d20 | SAB 3 | Especialização 4','especialização dobra';
 -- Armadura de escamas: desvantagem em Furtividade; escolher vantagem anula.
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"skill","key":"Furtividade","choice":"normal"}');
 assert x->>'mode'='desvantagem' and jsonb_array_length(x->'breakdown'->0->'dice')=2 and x->>'roll_mode'='disadvantage','Furtividade com escamas';
 assert x->'mode_reasons'='["Armadura: desvantagem em Furtividade"]','motivo: '||(x->'mode_reasons')::text;
 assert (x->'breakdown'->0->>'value')::int=least((x->'breakdown'->0->'dice'->>0)::int,(x->'breakdown'->0->'dice'->>1)::int),'fica o menor';
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"skill","key":"Furtividade","choice":"vantagem"}');
 assert x->>'mode'='normal' and jsonb_array_length(x->'breakdown'->0->'dice')=1,'vantagem e desvantagem se anulam';
 assert x->'mode_reasons'='["Escolha: vantagem","Armadura: desvantagem em Furtividade"]','os dois motivos';
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"save","key":"4","choice":"vantagem"}');
 assert pg_temp.partes(x)='d20 | SAB 3 | Proficiência 2' and x->>'label'='Resistência de Sabedoria' and x->>'mode'='vantagem','resistência com vantagem';
 assert (x->'breakdown'->0->>'value')::int=greatest((x->'breakdown'->0->'dice'->>0)::int,(x->'breakdown'->0->'dice'->>1)::int),'fica o maior';
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"ability","key":"0"}');
 assert pg_temp.partes(x)='d20 | FOR 2' and x->>'label'='Teste de Força','teste de atributo';
 perform pg_temp.entrar(12);
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"initiative"}');
 assert pg_temp.partes(x)='d20 | DES 2 | Outros bônus 1' and x->>'kind'='initiative','iniciativa com bônus da ficha';
 -- Recusas.
 assert pg_temp.erro('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"voar","key":"0"}')='Teste desconhecido','tipo desconhecido';
 assert pg_temp.erro('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"save","key":"7"}')='Atributo desconhecido','atributo fora';
 assert pg_temp.erro('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"skill","key":"Voar"}')='Perícia desconhecida','perícia desconhecida';
 assert pg_temp.erro('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"skill","key":"Atletismo","choice":"super"}')='Escolha normal, vantagem ou desvantagem','modo desconhecido';
 -- Condições: Envenenado atrapalha testes e ataques, não resistências; Invisível ajuda no ataque.
 perform pg_temp.mesa('condition','{"character_id":"c2300000-0000-4000-8000-000000000112","condition":"envenenado","enabled":true}');
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"skill","key":"Atletismo"}');
 assert x->>'mode'='desvantagem' and x->'mode_reasons'='["Envenenado: desvantagem"]','envenenado no teste';
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"save","key":"2"}');
 assert x->>'mode'='normal','envenenado não mexe na resistência';
 perform pg_temp.mesa('condition','{"character_id":"c2300000-0000-4000-8000-000000000112","condition":"envenenado","enabled":false}');
 perform pg_temp.mesa('condition','{"character_id":"c2300000-0000-4000-8000-000000000112","condition":"invisivel","enabled":true}');
 x:=pg_temp.rolar('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000112","item_id":"c2300000-0000-4000-8000-000000000304"}');
 assert x->>'mode'='vantagem' and x->'mode_reasons'='["Invisível: vantagem"]','invisível no ataque';
 perform pg_temp.mesa('condition','{"character_id":"c2300000-0000-4000-8000-000000000112","condition":"invisivel","enabled":false}');
 perform pg_temp.mesa('condition','{"character_id":"c2300000-0000-4000-8000-000000000112","condition":"impedido","enabled":true}');
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"save","key":"1"}');
 assert x->>'mode'='desvantagem' and x->'mode_reasons'='["Impedido: desvantagem"]','impedido na resistência de Destreza';
 perform pg_temp.mesa('condition','{"character_id":"c2300000-0000-4000-8000-000000000112","condition":"impedido","enabled":false}');
end $$;

-- 3. Ataques e dano.
do $$
declare x jsonb; y jsonb; r jsonb;
begin
 perform pg_temp.entrar(12);
 x:=pg_temp.rolar('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000112","item_id":"c2300000-0000-4000-8000-000000000304","choice":"normal"}');
 assert pg_temp.partes(x)='d20 | FOR 3 | Proficiência 2' and x->>'label'='Ataque — Espada longa' and x->>'kind'='attack','ataque com espada';
 assert not x ? 'ref' and x->>'damage_done'='false','sem a referência interna; dano por rolar';
 assert pg_temp.erro('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000112","item_id":"c2300000-0000-4000-8000-000000000305"}') ='Arma não equipada','arco guardado';
 assert pg_temp.erro('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000112","item_id":"c2300000-0000-4000-8000-000000000305"}')='Arma não equipada','arco guardado não ataca';
 assert pg_temp.erro('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000112"}')='Escolha a arma ou a magia','sem arma nem magia';
 -- Dano do crítico: dobra os dados, não o modificador; uma vez só, só quem rolou.
 perform pg_temp.critico(x->>'id');
 perform pg_temp.entrar(11);
 assert pg_temp.erro('roll_damage',jsonb_build_object('attack_roll_id',x->>'id'))='Só quem rolou o ataque rola o dano','dano é de quem rolou';
 perform pg_temp.entrar(12);
 y:=pg_temp.rolar('roll_damage',jsonb_build_object('attack_roll_id',x->>'id'));
 assert pg_temp.partes(y)='2d8 | FOR 3 | Duelismo 2' and y->>'label'='Dano crítico — Espada longa' and y->>'kind'='damage' and y->>'damage_type'='cortante','crítico dobra os dados: '||(pg_temp.partes(y))::text;
 assert jsonb_array_length(y->'breakdown'->0->'dice')=2 and (y->>'count')::int=2 and (y->>'sides')::int=8,'dois dados de 8';
 assert not (y->>'fumble')::boolean,'dano não tem falha crítica';
 perform pg_temp.esperar();
 assert pg_temp.erro('roll_damage',jsonb_build_object('attack_roll_id',x->>'id'))='O dano deste ataque já foi rolado','dano uma vez só';
 assert pg_temp.erro('roll_damage','{"attack_roll_id":"nada"}')='Ataque não encontrado no registro da mesa','ataque desconhecido';
 r:=pg_temp.mesa('state');
 assert (select e->>'damage_done' from jsonb_array_elements(r->'rolls') e where e->>'id'=x->>'id')='true','o ataque fica marcado';
 -- Duas mãos: dado versátil, sem Duelismo.
 x:=pg_temp.rolar('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000112","item_id":"c2300000-0000-4000-8000-000000000304","two_handed":true}');
 assert x->>'label'='Ataque — Espada longa (duas mãos)','duas mãos';
 y:=pg_temp.rolar('roll_damage',jsonb_build_object('attack_roll_id',x->>'id'));
 assert pg_temp.partes(y) in ('1d10 | FOR 3','2d10 | FOR 3'),'versátil sem Duelismo: '||(pg_temp.partes(y))::text;
 -- Clérigo com escudo.
 perform pg_temp.entrar(11);
 assert pg_temp.erro('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000111","item_id":"c2300000-0000-4000-8000-000000000301","two_handed":true}')='Esta arma não é versátil','maça não é versátil';
 x:=pg_temp.rolar('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000111","item_id":"c2300000-0000-4000-8000-000000000301"}');
 assert pg_temp.partes(x)='d20 | FOR 2 | Proficiência 2','maça';
end $$;

-- 4. Magias: só as da ficha, preparadas quando a classe prepara, espaço dentro do nível.
do $$
declare x jsonb; y jsonb;
begin
 perform pg_temp.entrar(11);
 perform pg_temp.esperar();
 assert pg_temp.erro('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000111","spell_id":"inflict-wounds"}')='Infligir Ferimentos não está preparada hoje','não preparada';
 assert pg_temp.erro('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000111","spell_id":"fire-bolt"}')='Magia fora da ficha','fora da ficha';
 assert pg_temp.erro('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000111","spell_id":"sacred-flame"}')='Esta magia não rola ataque','resistência não rola ataque';
 assert pg_temp.erro('roll_damage','{"character_id":"c2300000-0000-4000-8000-000000000111","spell_id":"guiding-bolt"}')='Role o ataque antes do dano','ataque antes do dano';
 assert pg_temp.erro('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000111","spell_id":"guiding-bolt","slot":3}')='Espaço de magia do 1º ao 2º círculo','espaço acima do nível';
 x:=pg_temp.rolar('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000111","spell_id":"guiding-bolt","slot":2}');
 assert pg_temp.partes(x)='d20 | SAB 3 | Proficiência 2' and x->>'label'='Ataque — Raio Guiador (2º círculo)','ataque de magia';
 y:=pg_temp.rolar('roll_damage',jsonb_build_object('attack_roll_id',x->>'id'));
 assert pg_temp.partes(y) in ('4d6 | 1d6 do círculo','8d6 | 2d6 do círculo') and y->>'label' in ('Dano — Raio Guiador (2º círculo)','Dano crítico — Raio Guiador (2º círculo)') and y->>'damage_type'='radiante','dano com o círculo acima: '||(pg_temp.partes(y))::text;
 y:=pg_temp.rolar('roll_damage','{"character_id":"c2300000-0000-4000-8000-000000000111","spell_id":"sacred-flame"}');
 assert pg_temp.partes(y)='1d8' and y->>'label'='Dano — Chama Sagrada · CD 13 DES' and (y->>'dc')::int=13 and y->>'save'='DES','truque de resistência';
 -- Curar Ferimentos: sempre preparada no Domínio da Vida.
 y:=pg_temp.rolar('roll_damage','{"character_id":"c2300000-0000-4000-8000-000000000111","spell_id":"cure-wounds","slot":2}');
 assert pg_temp.partes(y)='1d8 | 1d8 do círculo | SAB 3' and y->>'kind'='heal' and y->>'label'='Cura — Curar Ferimentos (2º círculo)','cura: '||(pg_temp.partes(y))::text;
 perform pg_temp.entrar(14);
 assert pg_temp.erro('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000114","spell_id":"guiding-bolt"}')='Magia fora da ficha','ficha antiga não tem magias montadas';
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000114","kind":"skill","key":"Atletismo"}');
 assert pg_temp.partes(x)='d20 | FOR 3','ficha antiga rola pelos atributos';
end $$;

-- 5. Efeitos.
do $$
declare x jsonb; r jsonb; s jsonb; fx text; n int;
begin
 perform pg_temp.entrar(11);
 r:=pg_temp.mesa('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000111","c2300000-0000-4000-8000-000000000112"]}');
 assert pg_temp.efeitos(r)='Bênção>111* | Bênção>112*','Bênção em dois: '||(pg_temp.efeitos(r))::text;
 assert not (r->'effects'->0) ? 'source_owner','sem a conta de quem aplicou';
 perform pg_temp.entrar(12);
 r:=pg_temp.mesa('state');
 assert pg_temp.efeitos(r)='Bênção>111 | Bênção>112','todos veem, mas o efeito não é do guerreiro';
 x:=pg_temp.rolar('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000112","item_id":"c2300000-0000-4000-8000-000000000304"}');
 assert pg_temp.partes(x)='d20 | FOR 3 | Proficiência 2 | Bênção' and (x->'breakdown'->3->>'sides')::int=4,'Bênção no ataque';
 assert (x->>'total')::int=(select sum((e->>'value')::int) from jsonb_array_elements(x->'breakdown') e),'total soma as partes';
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"save","key":"0"}');
 assert pg_temp.partes(x)='d20 | FOR 3 | Proficiência 2 | Bênção','Bênção na resistência';
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"skill","key":"Atletismo"}');
 assert pg_temp.partes(x)='d20 | FOR 3 | Proficiência 2','Bênção não entra no teste de atributo';
 assert pg_temp.erro('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000112","targets":["c2300000-0000-4000-8000-000000000112"]}')='Bênção não está entre as magias prontas de P12','guerreiro não conjura Bênção';
 assert pg_temp.erro('effect_remove',jsonb_build_object('effect_id',r->'effects'->0->>'id'))='Só quem aplicou ou o mestre retira o efeito','alvo não retira o efeito dos outros';
 assert pg_temp.erro('effect_add','{"preset":"gm","targets":["c2300000-0000-4000-8000-000000000112"],"label":"X","mods":{"ac":1}}')='Só o mestre cria um efeito próprio','jogador não cria efeito livre';
 assert pg_temp.erro('effect_add','{"preset":"voar","source_character":"c2300000-0000-4000-8000-000000000112","targets":[]}')='Efeito desconhecido','efeito desconhecido';
 -- Concentração: o Escudo da Fé encerra a Bênção do mesmo clérigo.
 perform pg_temp.entrar(11);
 r:=pg_temp.mesa('effect_add','{"preset":"escudo_da_fe","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000112"]}');
 assert pg_temp.efeitos(r)='Escudo da Fé>112*','concentração troca a magia';
 s:=pg_temp.mesa('sheet','{"character_id":"c2300000-0000-4000-8000-000000000111"}')->'sheet'->'play';
 assert s->'presets_ready'='["bencao","escudo_da_fe","orientacao","resistencia"]','prontas do clérigo: '||(s->'presets_ready')::text;
 assert (select string_agg((e->>'id')||':'||(e->>'ready'),',' order by e->>'id') from jsonb_array_elements(s->'spells') e)
   ='cure-wounds:true,guiding-bolt:true,inflict-wounds:false,sacred-flame:true','magias que rolam e prontas';
 assert (s->>'max_slot')::int=2 and (s->>'stealth_dis')::boolean and (s->>'shield')::boolean and jsonb_array_length(s->'weapons')=1,'ficha da mesa';
 perform pg_temp.entrar(12);
 s:=pg_temp.mesa('sheet','{"character_id":"c2300000-0000-4000-8000-000000000112"}')->'sheet'->'play';
 assert s->'stats'->'ac'->'parts' @> '[{"label":"Escudo da Fé","value":2}]' and (s->'stats'->'ac'->>'total')::int=14,'Escudo da Fé na CA: '||(s->'stats'->'ac')::text;
 assert s->'presets_ready'='[]' and jsonb_array_length(s->'effects')=1,'guerreiro sem magias, com o efeito recebido';
 assert pg_temp.erro('sheet','{"character_id":"c2300000-0000-4000-8000-000000000111"}')='Ficha não autorizada','ficha dos outros continua fechada';
 -- Orientação: some depois de um teste.
 perform pg_temp.entrar(11);
 perform pg_temp.mesa('effect_add','{"preset":"orientacao","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000112"]}');
 perform pg_temp.entrar(12);
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"skill","key":"Atletismo"}');
 assert pg_temp.partes(x)='d20 | FOR 3 | Proficiência 2 | Orientação','Orientação no teste';
 r:=pg_temp.mesa('state');
 assert pg_temp.efeitos(r)='','Orientação gasta; a nova concentração encerrou o Escudo da Fé';
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"skill","key":"Atletismo"}');
 assert pg_temp.partes(x)='d20 | FOR 3 | Proficiência 2','Orientação usada uma vez só';
 -- Alvos.
 perform pg_temp.entrar(11);
 assert pg_temp.erro('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000111","c2300000-0000-4000-8000-000000000112","c2300000-0000-4000-8000-000000000114","c2300000-0000-4000-8000-000000000113"]}')='Escolha de 1 a 3 alvos','até três alvos';
 assert pg_temp.erro('effect_add','{"preset":"orientacao","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000111","c2300000-0000-4000-8000-000000000112"]}')='Escolha 1 alvo','um alvo';
 assert pg_temp.erro('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000112","c2300000-0000-4000-8000-000000000112"]}')='Alvo repetido ou inválido','alvo repetido';
 assert pg_temp.erro('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000113"]}')='Alvo fora da mesa','alvo de fora';
 assert pg_temp.erro('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000112","targets":["c2300000-0000-4000-8000-000000000112"]}')='Ficha não autorizada','conjura só com a própria ficha';
 -- Duas Bênçãos no mesmo alvo não somam; a ficha antiga, sem magias montadas,
 -- aplica só o que a classe dela tem no SRD (a P14 vira Clériga para isso).
 perform pg_temp.mesa('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000112"]}');
 perform pg_temp.entrar(14);
 assert pg_temp.erro('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000114","targets":["c2300000-0000-4000-8000-000000000112"]}') is not null,'Guerreiro de ficha antiga não aplica Bênção';
 assert pg_temp.mesa('sheet','{"character_id":"c2300000-0000-4000-8000-000000000114"}')->'sheet'->'play'->'presets_ready'='[]','nem vê o efeito';
 perform pg_temp.classe(114,'Druida',1);
 assert pg_temp.mesa('sheet','{"character_id":"c2300000-0000-4000-8000-000000000114"}')->'sheet'->'play'->'presets_ready'='["orientacao","resistencia"]','druida';
 perform pg_temp.classe(114,'Paladino',1);
 assert pg_temp.mesa('sheet','{"character_id":"c2300000-0000-4000-8000-000000000114"}')->'sheet'->'play'->'presets_ready'='[]','paladino de nível 1';
 perform pg_temp.classe(114,'Paladino',2);
 assert pg_temp.mesa('sheet','{"character_id":"c2300000-0000-4000-8000-000000000114"}')->'sheet'->'play'->'presets_ready'='["bencao","escudo_da_fe"]','paladino de nível 2';
 perform pg_temp.classe(114,'Clérigo',1);
 r:=pg_temp.mesa('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000114","targets":["c2300000-0000-4000-8000-000000000112"]}');
 assert pg_temp.efeitos(r)='Bênção>112 | Bênção>112*','duas Bênçãos na lista';
 -- A ficha não entrega a conta de quem aplicou.
 perform pg_temp.entrar(12);
 r:=pg_temp.mesa('sheet','{"character_id":"c2300000-0000-4000-8000-000000000112"}')->'sheet'->'play'->'effects';
 assert jsonb_array_length(r)=1 and not r->0 ? 'source_owner' and not r->0 ? 'at' and r->0->>'mine'='false','efeito na ficha sem a conta de quem aplicou';
 perform pg_temp.entrar(12);
 x:=pg_temp.rolar('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000112","item_id":"c2300000-0000-4000-8000-000000000304"}');
 assert pg_temp.partes(x)='d20 | FOR 3 | Proficiência 2 | Bênção','uma Bênção só conta';
 -- Quem sai da reserva leva o efeito junto.
 reset role;
 perform pg_temp.cancelar(114);
 set local role authenticated;
 r:=pg_temp.mesa('state');
 assert pg_temp.efeitos(r)='Bênção>112','o efeito de quem saiu deixa de valer';
 -- Mestre: efeito livre, limitado, e limpa tudo.
 perform pg_temp.entrar(1);
 assert pg_temp.erro('effect_add','{"preset":"gm","targets":["c2300000-0000-4000-8000-000000000112"],"label":"X","mods":{}}','gm')='Escolha ao menos um bônus para o efeito','sem bônus';
 assert pg_temp.erro('effect_add','{"preset":"gm","targets":["c2300000-0000-4000-8000-000000000112"],"label":"X","mods":{"attack_dice":"2d6"}}','gm')='Dados do efeito: 1d4, 1d6, -1d4 ou -1d6','dado grande';
 assert pg_temp.erro('effect_add','{"preset":"gm","targets":["c2300000-0000-4000-8000-000000000112"],"label":"X","mods":{"ac":9}}','gm')='Bônus fixo do efeito: de -5 a +5, sem zero','fixo grande';
 assert pg_temp.erro('effect_add','{"preset":"gm","targets":["c2300000-0000-4000-8000-000000000112"],"label":"X","mods":{"voar":1}}','gm')='Bônus desconhecido no efeito: voar','bônus desconhecido';
 assert pg_temp.erro('effect_add','{"preset":"gm","targets":["c2300000-0000-4000-8000-000000000112"],"label":" ","mods":{"ac":1}}','gm')='Dê ao efeito um nome de 1 a 40 letras','sem nome';
 assert pg_temp.erro('effect_add','{"preset":"gm","targets":["c2300000-0000-4000-8000-000000000112"],"label":"X","mods":{"ac":1},"uses":5}','gm')='Usos do efeito: de 1 a 3, ou sem limite','usos demais';
 r:=pg_temp.mesa('effect_add','{"preset":"gm","targets":["c2300000-0000-4000-8000-000000000112"],"label":"Perdição","mods":{"attack_dice":"-1d4","damage":2},"uses":1}','gm');
 assert pg_temp.efeitos(r)='Bênção>112 | Perdição>112*','efeito do mestre';
 -- O mestre rola pelo guerreiro.
 x:=pg_temp.rolar('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000112","item_id":"c2300000-0000-4000-8000-000000000304"}','gm');
 assert x->>'name'='P12 (pelo Mestre)' and (x->>'mine')::boolean,'mestre rola por qualquer ficha da mesa';
 assert pg_temp.partes(x) in ('d20 | FOR 3 | Proficiência 2 | Bênção | Perdição','d20 | FOR 3 | Proficiência 2 | Perdição | Bênção')
   and (select (e->>'value')::int from jsonb_array_elements(x->'breakdown') e where e->>'label'='Perdição')<0,'dado negativo do mestre: '||(x->'breakdown')::text;
 r:=pg_temp.mesa('state','{}','gm');
 assert pg_temp.efeitos(r)='Bênção>112','Perdição gasta com um uso';
 perform pg_temp.entrar(12);
 assert pg_temp.erro('effect_clear')='Só o mestre limpa os efeitos da mesa','só o mestre limpa';
 perform pg_temp.entrar(11);
 r:=pg_temp.mesa('effect_remove',jsonb_build_object('effect_id',r->'effects'->0->>'id','all_targets',true));
 assert pg_temp.efeitos(r)='','quem aplicou retira';
 -- Limite de 40.
 reset role;
 perform pg_temp.lotar(112,40);
 begin
   perform pg_temp.lotar(112,41);
   assert false,'a coluna recusa o 41º efeito';
 exception when check_violation then null; end;
 set local role authenticated;
 assert pg_temp.erro('effect_add','{"preset":"orientacao","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000111"]}')='A mesa já tem efeitos demais: retire alguns antes','até 40 efeitos';
 perform pg_temp.entrar(1);
 r:=pg_temp.mesa('effect_clear','{}','gm');
 assert r->'effects'='[]'::jsonb,'mestre limpa tudo';
 -- Armadura sem proficiência: desvantagem em Força e Destreza, sem conjurar.
 reset role;
 perform pg_temp.ficha(111,(select sheet_build||'{"armor_prof":["leve","media"]}' from public.guild_characters where id=pg_temp.id(111)));
 set local role authenticated;
 perform pg_temp.entrar(11);
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"ability","key":"1"}');
 assert x->>'mode'='desvantagem' and x->'mode_reasons'='["Armadura sem proficiência: desvantagem"]','escudo sem proficiência';
 x:=pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000111","kind":"ability","key":"4"}');
 assert x->>'mode'='normal','Sabedoria não é afetada';
 perform pg_temp.esperar();
 assert pg_temp.erro('roll_attack','{"character_id":"c2300000-0000-4000-8000-000000000111","spell_id":"guiding-bolt"}')='Com armadura ou escudo sem proficiência, P11 não conjura','não conjura';
 assert pg_temp.erro('effect_add','{"preset":"orientacao","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000111"]}')='Com armadura ou escudo sem proficiência, P11 não conjura','não aplica efeito de magia';
 reset role;
 perform pg_temp.ficha(111,(select sheet_build||'{"armor_prof":["leve","media","escudo"]}' from public.guild_characters where id=pg_temp.id(111)));
 set local role authenticated;
end $$;

-- 6. Registro: o dado livre segue igual, até 20 rolagens, e fechar a mesa encerra os efeitos.
do $$
declare r jsonb; x jsonb; n int;
begin
 perform pg_temp.entrar(12);
 r:=pg_temp.mesa('roll','{"sides":6,"count":2,"modifier":1,"roll_mode":"normal"}');
 x:=r->'rolls'->0;
 assert (x->>'sides')::int=6 and jsonb_array_length(x->'dice')=2 and not x ? 'breakdown' and not x ? 'mine' and not x ? 'kind','dado livre como antes';
 for n in 1..22 loop perform pg_temp.rolar('roll_check','{"character_id":"c2300000-0000-4000-8000-000000000112","kind":"ability","key":"0"}');end loop;
 r:=pg_temp.mesa('state');
 assert jsonb_array_length(r->'rolls')=20,'o registro guarda 20';
 assert (select count(*) from jsonb_array_elements(r->'rolls') e where e ? 'by' or e ? 'character_id' or e ? 'ref')=0,'nada interno sai para a mesa';
 raise notice 'Tamanho da leitura da mesa com 20 rolagens pela ficha: % bytes (rolagem: % bytes)',octet_length(r::text),octet_length((r->'rolls'->0)::text);
 perform pg_temp.entrar(11);
 perform pg_temp.mesa('effect_add','{"preset":"bencao","source_character":"c2300000-0000-4000-8000-000000000111","targets":["c2300000-0000-4000-8000-000000000112"]}');
 r:=pg_temp.mesa('state');
 raise notice 'Efeito na leitura da mesa: % bytes',octet_length((r->'effects')::text);
 perform pg_temp.entrar(1);
 perform pg_temp.mesa('close','{}','gm');
 assert (pg_temp.sala()).effects='[]'::jsonb,'fechar a mesa encerra os efeitos';
 r:=pg_temp.mesa('open','{}','gm');
 assert r->'effects'='[]'::jsonb,'a mesa reabre sem efeitos';
end $$;

do $$ begin raise notice 'Ciclo 23: PASS'; end $$;
rollback;
