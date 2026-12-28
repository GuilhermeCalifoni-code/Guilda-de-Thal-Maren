-- Ciclo 22, ficha automática: executar em banco local/de teste com a migração 20261228210000
-- aplicada (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção. Contas e personagens
-- fictícios; tudo é revertido no fim.
begin;
set constraints all immediate;

create function pg_temp.id(n int) returns uuid language sql as
$$ select ('c2200000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
create function pg_temp.err(fn text,a text,b jsonb) returns text language plpgsql as $$
begin execute format('select public.%I($1,$2)',fn) using a,b; return null;
exception when others then return sqlerrm; end $$;
create function pg_temp.montar(build jsonb,heroi int default 111,extra jsonb default '{}') returns text language sql as
$$ select pg_temp.err('guild_sheet','build_save',jsonb_build_object('character_id',pg_temp.id(heroi),'build',build)||extra) $$;
create function pg_temp.jogar(play jsonb,heroi int default 111) returns text language sql as
$$ select pg_temp.err('guild_sheet','play_save',jsonb_build_object('character_id',pg_temp.id(heroi),'play',play)) $$;
create function pg_temp.ficha(heroi int default 111) returns public.guild_characters language sql security definer as
$$ select * from public.guild_characters where id=pg_temp.id(heroi) $$;
create function pg_temp.ligar(nome text,ligado boolean) returns void language sql security definer as
$$ update private.guild_features set enabled=ligado,enabled_at=case when ligado then now() end where name=nome $$;
create function pg_temp.revisar(heroi int,estado text) returns void language sql security definer as
$$ update public.guild_characters set sheet_review=estado where id=pg_temp.id(heroi) $$;

-- 0. O que a migração entrega.
do $$ begin
 assert (select enabled from private.guild_features where name='sheet_build'),'a migração entrega "sheet_build" ligado';
 assert (select regexp_replace(prosrc,'\s+','','g') from pg_proc where oid='public.guild_sheet(text,jsonb)'::regprocedure)='selectprivate.guild_sheet(a,b)','a pública só repassa';
 assert has_function_privilege('authenticated','public.guild_sheet(text,jsonb)','execute') and not has_function_privilege('anon','public.guild_sheet(text,jsonb)','execute'),'só quem entrou chama';
 assert not has_function_privilege('authenticated','private.guild_sheet_build_check(jsonb)','execute'),'a validação é interna';
 assert not has_table_privilege('authenticated','private.guild_srd_spells','select'),'nenhum cliente lê as magias do servidor';
 assert (select count(*) from private.guild_srd_spells)=60,'60 magias que rolam, deu %',(select count(*) from private.guild_srd_spells);
 assert (select mode||'/'||dice||'/'||cantrip_scale from private.guild_srd_spells where id='fire-bolt')='ataque_distancia/1d10/dados','Raio de Fogo';
 assert (select save_ability from private.guild_srd_spells where id='fireball')=1,'Bola de Fogo pede Destreza';
 assert (select add_mod from private.guild_srd_spells where id='cure-wounds'),'Curar Ferimentos soma o modificador';
 assert (select column_default from information_schema.columns where table_schema='public' and table_name='guild_characters' and column_name='sheet_build')='''{}''::jsonb','sheet_build nasce vazio';
 assert has_function_privilege('authenticated','private.guild_stats_compute(jsonb)','execute'),'a conta segue liberada como no ciclo 20';
 assert private.guild_stats_compute('{"abilities":[16,12,14,10,10,8],"level":1,"items":[]}')->'initiative'='1'::jsonb,'a conta nova responde';
end $$;

-- 2 ADM, 11 e 12 jogadores, 13 mestre. Personagem = conta + 100.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'c22-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case n when 2 then 'admin' when 13 then 'gm' else 'player' end),jsonb_build_object('display_name','Conta '||n)
from unnest(array[2,11,12,13]) n;
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,gold_cp,sheet_details,sheet_review)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Mago',100,'{"hp_max":"10","hp_current":"9"}','approved' from unnest(array[11,12,13]) n;

-- 1. Colunas: velhas fichas seguem iguais.
do $$ declare c public.guild_characters; begin
 c:=pg_temp.ficha();
 assert c.sheet_build='{}'::jsonb and c.sheet_play='{}'::jsonb,'personagem antigo sem ficha montada';
 begin
   update public.guild_characters set sheet_build='[]' where id=c.id;
   assert false,'a coluna recusa o que não é objeto';
 exception when check_violation then null; end;
 begin
   update public.guild_characters set sheet_play=jsonb_build_object('x',repeat('a',4100)) where id=c.id;
   assert false,'a coluna recusa estado de jogo grande';
 exception when check_violation then null; end;
end $$;

-- 2. build_save.
do $$
declare r text; c public.guild_characters; ev int;
 good jsonb:='{"saves":[3,4],"skills":{"Arcanismo":"proficient","História":"expert"},"half_prof":false,
  "weapon_prof":["dagger","dart","sling","quarterstaff","light-crossbow"],"armor_prof":[],"ac_formula":"armadura",
  "fighting_style":null,"spell_ability":3,"spells_known":["fire-bolt","mage-hand","light","magic-missile","shield","sleep"],
  "bonus":{"initiative":0,"ac":0}}';
begin
 perform pg_temp.entrar(11);
 set local role authenticated;
 -- Recusas, com as mesmas mensagens de src/lib/sheetBuild.ts.
 assert pg_temp.montar('[]') ='A ficha montada está em formato inválido','não objeto: %',pg_temp.montar('[]');
 assert pg_temp.montar('{"cor":"azul"}')='Campo desconhecido na ficha: cor','chave desconhecida';
 assert pg_temp.montar('{"saves":[0,0]}')='Resistências: atributos de 0 a 5, sem repetir','resistência repetida';
 assert pg_temp.montar('{"saves":[6]}')='Resistências: atributos de 0 a 5, sem repetir','resistência fora';
 assert pg_temp.montar('{"saves":"FOR"}')='Resistências: atributos de 0 a 5, sem repetir','resistência texto';
 assert pg_temp.montar('{"skills":{"Voar":"proficient"}}')='Perícia desconhecida: Voar','perícia desconhecida';
 assert pg_temp.montar('{"skills":{"Arcanismo":"mestre"}}')='Perícia Arcanismo: proficiente ou especialista','grau desconhecido';
 assert pg_temp.montar('{"half_prof":1}')='Faz-Tudo é sim ou não','faz-tudo';
 assert pg_temp.montar('{"weapon_prof":["Espada Longa"]}')='Proficiência em armas: até 40 grupos ou armas do SRD, sem repetir','arma fora do padrão';
 assert pg_temp.montar('{"weapon_prof":["dagger","dagger"]}')='Proficiência em armas: até 40 grupos ou armas do SRD, sem repetir','arma repetida';
 assert pg_temp.montar(jsonb_build_object('weapon_prof',(select jsonb_agg('w'||n) from generate_series(1,41) n)))='Proficiência em armas: até 40 grupos ou armas do SRD, sem repetir','41 armas';
 assert pg_temp.montar('{"armor_prof":["completa"]}')='Proficiência em armaduras: leve, média, pesada e escudo','armadura desconhecida';
 assert pg_temp.montar('{"ac_formula":"mago"}')='Conta da CA desconhecida','fórmula';
 assert pg_temp.montar('{"fighting_style":"proteção"}')='Estilo de luta desconhecido','estilo';
 assert pg_temp.montar('{"spell_ability":6}')='Atributo de conjuração: de 0 a 5, ou nenhum','atributo';
 assert pg_temp.montar('{"spells_known":["Bola de Fogo"]}')='Magias: até 100, pelo identificador do SRD, sem repetir','magia fora do padrão';
 assert pg_temp.montar(jsonb_build_object('spells_known',(select jsonb_agg('m'||n) from generate_series(1,101) n)))='Magias: até 100, pelo identificador do SRD, sem repetir','101 magias';
 assert pg_temp.montar('{"bonus":{"ac":11}}')='Os bônus vão de −5 a +10','bônus alto';
 assert pg_temp.montar('{"bonus":{"speed":1}}')='Bônus desconhecido: speed','bônus desconhecido';
 assert pg_temp.montar(jsonb_build_object('spells_known',to_jsonb(array['a']),'skills',jsonb_build_object('Arcanismo',repeat('x',17000))))='A ficha montada passa do limite de 16000 bytes','tamanho';
 -- Outro dono, nenhum personagem.
 assert pg_temp.montar(good,112)='Personagem não encontrado','ficha de outra conta';
 assert pg_temp.montar(good,199)='Personagem não encontrado','personagem que não existe';
 assert pg_temp.err('guild_sheet','apagar',jsonb_build_object('character_id',pg_temp.id(111)))='Operação desconhecida','operação desconhecida';
 reset role;
 c:=pg_temp.ficha();
 assert c.sheet_build='{}'::jsonb and c.sheet_review='approved','recusa não muda nada';

 -- Grava: volta para revisão e fica no histórico.
 ev:=(select count(*) from public.guild_events where action='build_save');
 set local role authenticated;
 r:=pg_temp.montar(good);
 assert r is null,'ficha montada válida: %',r;
 reset role;
 c:=pg_temp.ficha();
 assert c.sheet_build=good and c.sheet_review='pending','gravou e voltou para revisão';
 assert c.sheet_details->>'hp_current'='9','a ficha antiga fica intacta';
 assert (select count(*) from public.guild_events where action='build_save')=ev+1,'fica no histórico da administração';

 -- A mesma ficha de novo não muda a revisão.
 perform pg_temp.revisar(111,'approved');
 set local role authenticated;
 assert pg_temp.montar(good) is null,'repetir não recusa';
 reset role;
 assert (pg_temp.ficha()).sheet_review='approved','sem mudança, a revisão fica';

 -- Conferência do que a tela leu.
 set local role authenticated;
 assert pg_temp.montar(good||'{"bonus":{"ac":1}}',111,'{"expected":{}}')='A ficha mudou enquanto você editava. Abra de novo para ver a versão atual.','expected velho';
 assert pg_temp.montar(good||'{"bonus":{"ac":1}}',111,jsonb_build_object('expected',good)) is null,'expected em dia';
 reset role;
 assert (pg_temp.ficha()).sheet_build->'bonus'->'ac'='1'::jsonb,'gravou o bônus';
end $$;

-- 3. play_save.
do $$
declare r text; c public.guild_characters; ev int;
begin
 perform pg_temp.entrar(11);
 perform pg_temp.revisar(111,'approved');
 ev:=(select count(*) from public.guild_events);
 set local role authenticated;
 assert pg_temp.jogar('[]')='O estado de jogo está em formato inválido','não objeto';
 assert pg_temp.jogar('{"hp":3}')='Campo desconhecido no estado de jogo: hp','chave desconhecida';
 assert pg_temp.jogar('{"slots_used":[1,0,0]}')='Espaços gastos: nove números de 0 a 4','espaços curtos';
 assert pg_temp.jogar('{"slots_used":[5,0,0,0,0,0,0,0,0]}')='Espaços gastos: nove números de 0 a 4','espaço demais';
 assert pg_temp.jogar('{"prepared":["fireball"]}')='Só prepara magia da ficha: fireball não está nela','preparada fora da ficha';
 assert pg_temp.jogar('{"prepared":["shield","shield"]}')='Preparadas: até 60 magias, sem repetir','preparada repetida';
 assert pg_temp.jogar('{"slots_used":[1,0,0,0,0,0,0,0,0]}',112)='Personagem não encontrado','outra conta';
 r:=pg_temp.jogar('{"slots_used":[2,0,0,0,0,0,0,0,0],"prepared":["magic-missile","shield","sleep"]}');
 assert r is null,'estado válido: %',r;
 reset role;
 c:=pg_temp.ficha();
 assert c.sheet_play->'slots_used'->0='2'::jsonb and c.sheet_review='approved','gravou sem mandar para revisão';
 assert (select count(*) from public.guild_events)=ev,'o dia a dia da mesa não enche o histórico';

 -- Tirar uma magia da ficha desprepara.
 set local role authenticated;
 r:=pg_temp.montar((pg_temp.ficha()).sheet_build||'{"spells_known":["fire-bolt","mage-hand","light","magic-missile","sleep"]}');
 assert r is null,'tirar Escudo Arcano: %',r;
 reset role;
 c:=pg_temp.ficha();
 assert c.sheet_play->'prepared'='["magic-missile","sleep"]'::jsonb,'Escudo Arcano saiu das preparadas, na ordem: %',c.sheet_play->'prepared';
 assert c.sheet_play->'slots_used'->0='2'::jsonb,'os espaços gastos ficam';
end $$;

-- 4. Interruptor e cargos.
do $$ begin
 perform pg_temp.ligar('sheet_build',false);
 perform pg_temp.entrar(11);
 set local role authenticated;
 assert pg_temp.montar('{}')='A ficha automática ainda não está disponível','desligada recusa a ficha montada';
 assert pg_temp.jogar('{}')='A ficha automática ainda não está disponível','desligada recusa o estado de jogo';
 reset role;
 perform pg_temp.ligar('sheet_build',true);
 -- O mestre monta a própria ficha como qualquer jogador, mas não a de outro.
 perform pg_temp.entrar(13);
 set local role authenticated;
 assert pg_temp.montar('{"saves":[0]}',113) is null,'mestre monta a própria ficha';
 assert pg_temp.montar('{"saves":[0]}',111)='Personagem não encontrado','mestre não monta a ficha do jogador';
 reset role;
 perform pg_temp.entrar(2);
 set local role authenticated;
 assert pg_temp.montar('{"saves":[0]}',111)='Personagem não encontrado','ADM não monta a ficha do jogador';
 reset role;
 perform set_config('request.jwt.claims','',true);
 set local role authenticated;
 assert pg_temp.montar('{}')='Acesso não autorizado','sem login';
 reset role;
end $$;

-- 5. Leitura: o dono lê a ficha montada; outra conta não.
do $$ begin
 perform pg_temp.entrar(12);
 set local role authenticated;
 assert not exists(select 1 from public.guild_characters where id=pg_temp.id(111)),'outra conta não vê o personagem';
 reset role;
 perform pg_temp.entrar(11);
 set local role authenticated;
 assert (select sheet_build->>'spell_ability' from public.guild_characters where id=pg_temp.id(111))='3','o dono lê a ficha montada';
 reset role;
end $$;

-- 6. A conta nova com a ficha montada e as magias do servidor.
do $$ declare s jsonb; begin
 s:=private.guild_stats_compute(jsonb_build_object('abilities',jsonb_build_array(8,14,12,16,10,10),'level',5,'items','[]'::jsonb,
   'build',(pg_temp.ficha()).sheet_build,
   'spells',(select jsonb_agg(jsonb_build_object('name',name,'level',level,'mode',mode,'save',save_ability,'dice',dice,'damage_type',damage_type,'add_mod',add_mod,'cantrip_scale',cantrip_scale) order by id)
     from private.guild_srd_spells where id in ('fire-bolt','magic-missile'))));
 assert s->'spell'='{"ability":3,"attack":6,"dc":14}'::jsonb,'ataque e CD de magia: %',s->'spell';
 assert s->'spell_attacks'->0->>'damage'='2d10','Raio de Fogo no nível 5: %',s->'spell_attacks'->0;
 assert s->'save_bonus'->3='6'::jsonb and s->'skill_bonus'->'História'='9'::jsonb,'resistência e especialização: %',s;
 assert s->'ac'->>'total'='13','CA com o bônus de +1';
end $$;

-- As guardas da migração (sem o ciclo 21, ou aplicada duas vezes) são conferidas fora desta
-- transação: veja docs/redesign-ciclo-22.md.

do $$ begin raise notice 'Ciclo 22: PASS'; end $$;
rollback;
