-- Ciclo 22, ficha automática: listas do SRD 5.1 no lugar do texto livre. Liga junto
-- (interruptor "sheet_build").
--   * guild_characters.sheet_build: o que a ficha montada guarda (resistências, perícias,
--     proficiências, conta da CA, estilo de luta, atributo de conjuração, magias e bônus).
--     Vai para a revisão do mestre, como a ficha de hoje.
--   * guild_characters.sheet_play: o dia a dia da mesa (espaços de magia gastos e magias
--     preparadas). Não passa por revisão.
--   * public.guild_sheet → private.guild_sheet: "build_save" e "play_save", só o dono.
--   * private.guild_srd_spells: as magias do SRD que rolam dano ou cura, para as rolagens do
--     servidor (ciclo 23). Gerada de src/lib/srd/spells.ts; um teste confere as duas.
--   * private.guild_stats_compute, versão 2 (mesma assinatura): soma a ficha montada. Sem ela
--     (sheet_build vazio), a conta é a do ciclo 20. Mesma conta de src/lib/stats.ts, conferida
--     pelos vetores de tests/vectors/stats.json.
--
-- Compatível com o front em produção: só acrescenta. As colunas novas têm valor padrão, o
-- site atual lê com select * e ignora o que não conhece; sheet_details, guild_sheet_check e
-- "sheet_save" continuam iguais, e a mesa virtual segue lendo sheet_details. A conta do ciclo
-- 20 só ganha chaves novas na resposta.
-- A transação é controlada pelo executor.
-- Para desligar sem desfazer nada:
--   update private.guild_features set enabled=false where name='sheet_build';

-- Se uma tabela estiver ocupada, desiste logo em vez de parar o site; é só aplicar de novo.
set local lock_timeout='3s';

do $$
begin
 if to_regprocedure('private.guild_trade(text,jsonb)') is null
    or not exists(select 1 from private.guild_features where name='sell')
    or to_regprocedure('private.guild_stats_compute(jsonb)') is null then
   raise exception 'Ciclo 22 não aplicado: falta a migração do ciclo 21 (20261228200000) ou a do ciclo 20. Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_sheet(text,jsonb)') is not null
    or to_regclass('private.guild_srd_spells') is not null
    or exists(select 1 from private.guild_features where name='sheet_build')
    or exists(select 1 from pg_attribute where attrelid='public.guild_characters'::regclass and attname in ('sheet_build','sheet_play') and not attisdropped) then
   raise exception 'Ciclo 22 não aplicado: a ficha automática já existe neste banco. Nada foi alterado.';
 end if;
end $$;

insert into private.guild_features(name,enabled,enabled_at) values('sheet_build',true,now());

-- 1. Colunas -----------------------------------------------------------------
-- A forma é conferida nas funções abaixo; as restrições só garantem objeto e tamanho.
alter table public.guild_characters
 add column sheet_build jsonb not null default '{}'::jsonb
  constraint guild_characters_sheet_build check(jsonb_typeof(sheet_build)='object' and octet_length(sheet_build::text)<=16000),
 add column sheet_play jsonb not null default '{}'::jsonb
  constraint guild_characters_sheet_play check(jsonb_typeof(sheet_play)='object' and octet_length(sheet_play::text)<=4000);

-- 2. Validação ---------------------------------------------------------------
-- Mesmas mensagens de src/lib/sheetBuild.ts.
-- Lista de textos: até "max", cada um no padrão, sem repetir.
create function private.guild_json_ids(v jsonb,max int) returns boolean
 language plpgsql immutable security definer set search_path='' as $$
begin
 if v is null or jsonb_typeof(v)<>'array' then return false;end if;
 if jsonb_array_length(v)>max then return false;end if;
 if exists(select 1 from jsonb_array_elements(v) e where jsonb_typeof(e)<>'string' or e#>>'{}' !~ '^[a-z0-9-]{1,60}$') then return false;end if;
 return (select count(distinct e) from jsonb_array_elements(v) e)=jsonb_array_length(v);
end $$;

create function private.guild_sheet_build_check(build jsonb) returns void
 language plpgsql immutable security definer set search_path='' as $$
declare k text; v jsonb; sk record;
 skill_list text[]:=array['Acrobacia','Adestrar Animais','Arcanismo','Atletismo','Atuação','Enganação','Furtividade','História','Intimidação','Intuição','Investigação','Medicina','Natureza','Percepção','Persuasão','Prestidigitação','Religião','Sobrevivência'];
begin
 if build is null or jsonb_typeof(build)<>'object' then raise exception 'A ficha montada está em formato inválido';end if;
 if octet_length(build::text)>16000 then raise exception 'A ficha montada passa do limite de 16000 bytes';end if;
 for k in select jsonb_object_keys(build) loop
   if k not in ('saves','skills','half_prof','weapon_prof','armor_prof','ac_formula','fighting_style','spell_ability','spells_known','bonus') then
     raise exception 'Campo desconhecido na ficha: %',k;
   end if;
 end loop;
 if build ? 'saves' then
   v:=build->'saves';
   if jsonb_typeof(v)<>'array' then raise exception 'Resistências: atributos de 0 a 5, sem repetir';end if;
   if jsonb_array_length(v)>6 or exists(select 1 from jsonb_array_elements(v) e where not private.guild_json_int(e,0,5))
      or (select count(distinct e) from jsonb_array_elements(v) e)<>jsonb_array_length(v) then
     raise exception 'Resistências: atributos de 0 a 5, sem repetir';
   end if;
 end if;
 if build ? 'skills' then
   if jsonb_typeof(build->'skills')<>'object' then raise exception 'Perícias em formato inválido';end if;
   for sk in select key,value from jsonb_each(build->'skills') loop
     if not sk.key=any(skill_list) then raise exception 'Perícia desconhecida: %',sk.key;end if;
     if jsonb_typeof(sk.value)<>'string' or sk.value#>>'{}' not in ('proficient','expert') then
       raise exception 'Perícia %: proficiente ou especialista',sk.key;
     end if;
   end loop;
 end if;
 if build ? 'half_prof' and jsonb_typeof(build->'half_prof')<>'boolean' then raise exception 'Faz-Tudo é sim ou não';end if;
 if build ? 'weapon_prof' and not private.guild_json_ids(build->'weapon_prof',40) then
   raise exception 'Proficiência em armas: até 40 grupos ou armas do SRD, sem repetir';
 end if;
 if build ? 'armor_prof' then
   v:=build->'armor_prof';
   if jsonb_typeof(v)<>'array' then raise exception 'Proficiência em armaduras: leve, média, pesada e escudo';end if;
   if exists(select 1 from jsonb_array_elements(v) e where jsonb_typeof(e)<>'string' or e#>>'{}' not in ('leve','media','pesada','escudo'))
      or (select count(distinct e) from jsonb_array_elements(v) e)<>jsonb_array_length(v) then
     raise exception 'Proficiência em armaduras: leve, média, pesada e escudo';
   end if;
 end if;
 if build ? 'ac_formula' and (jsonb_typeof(build->'ac_formula') is distinct from 'string' or build->>'ac_formula' not in ('armadura','barbaro','monge','draconico')) then
   raise exception 'Conta da CA desconhecida';
 end if;
 if build ? 'fighting_style' and jsonb_typeof(build->'fighting_style')<>'null'
    and (jsonb_typeof(build->'fighting_style')<>'string' or build->>'fighting_style' not in ('arquearia','defesa','duelismo','duas_armas')) then
   raise exception 'Estilo de luta desconhecido';
 end if;
 if build ? 'spell_ability' and jsonb_typeof(build->'spell_ability')<>'null' and not private.guild_json_int(build->'spell_ability',0,5) then
   raise exception 'Atributo de conjuração: de 0 a 5, ou nenhum';
 end if;
 if build ? 'spells_known' and not private.guild_json_ids(build->'spells_known',100) then
   raise exception 'Magias: até 100, pelo identificador do SRD, sem repetir';
 end if;
 if build ? 'bonus' then
   if jsonb_typeof(build->'bonus')<>'object' then raise exception 'Bônus em formato inválido';end if;
   for sk in select key,value from jsonb_each(build->'bonus') loop
     if sk.key not in ('initiative','ac') then raise exception 'Bônus desconhecido: %',sk.key;end if;
     if not private.guild_json_int(sk.value,-5,10) then raise exception 'Os bônus vão de −5 a +10';end if;
   end loop;
 end if;
end $$;

-- Preparadas só entre as magias da ficha montada.
create function private.guild_sheet_play_check(play jsonb,build jsonb) returns void
 language plpgsql immutable security definer set search_path='' as $$
declare k text; v jsonb; missing text;
begin
 if play is null or jsonb_typeof(play)<>'object' then raise exception 'O estado de jogo está em formato inválido';end if;
 if octet_length(play::text)>4000 then raise exception 'O estado de jogo passa do limite de 4000 bytes';end if;
 for k in select jsonb_object_keys(play) loop
   if k not in ('slots_used','prepared') then raise exception 'Campo desconhecido no estado de jogo: %',k;end if;
 end loop;
 if play ? 'slots_used' then
   v:=play->'slots_used';
   if jsonb_typeof(v)<>'array' then raise exception 'Espaços gastos: nove números de 0 a 4';end if;
   if jsonb_array_length(v)<>9 or exists(select 1 from jsonb_array_elements(v) e where not private.guild_json_int(e,0,4)) then
     raise exception 'Espaços gastos: nove números de 0 a 4';
   end if;
 end if;
 if play ? 'prepared' then
   if not private.guild_json_ids(play->'prepared',60) then raise exception 'Preparadas: até 60 magias, sem repetir';end if;
   select e#>>'{}' into missing from jsonb_array_elements(play->'prepared') with ordinality p(e,o)
    where not coalesce(case when jsonb_typeof(build->'spells_known')='array' then build->'spells_known' end,'[]'::jsonb) @> jsonb_build_array(e)
    order by o limit 1;
   if missing is not null then raise exception 'Só prepara magia da ficha: % não está nela',missing;end if;
 end if;
end $$;

-- 3. Ações da ficha ----------------------------------------------------------
-- "build_save": como "sheet_save", a ficha volta para a revisão do mestre. "expected" (opcional)
-- é a ficha montada que a tela leu: se mudou no meio, recusa. Magia que sai da ficha deixa de
-- estar preparada. "play_save": espaços gastos e preparadas, sem revisão.
create function private.guild_sheet(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); c public.guild_characters%rowtype; nb jsonb; np jsonb; kept jsonb;
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 if a is null or a not in ('build_save','play_save') then raise exception 'Operação desconhecida';end if;
 if not private.guild_feature('sheet_build') then raise exception 'A ficha automática ainda não está disponível';end if;
 select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
 if not found then raise exception 'Personagem não encontrado';end if;

 if a='build_save' then
   nb:=b->'build';
   perform private.guild_sheet_build_check(nb);
   if b ? 'expected' and b->'expected' is distinct from c.sheet_build then
     raise exception 'A ficha mudou enquanto você editava. Abra de novo para ver a versão atual.';
   end if;
   if nb=c.sheet_build then return jsonb_build_object('ok',true,'id',c.id,'unchanged',true);end if;
   kept:=c.sheet_play;
   if jsonb_typeof(kept->'prepared')='array' then
     kept:=jsonb_set(kept,'{prepared}',coalesce((select jsonb_agg(p.e order by p.o) from jsonb_array_elements(kept->'prepared') with ordinality p(e,o)
       where coalesce(case when jsonb_typeof(nb->'spells_known')='array' then nb->'spells_known' end,'[]'::jsonb) @> jsonb_build_array(p.e)),'[]'::jsonb));
   end if;
   update public.guild_characters set sheet_build=nb,sheet_play=kept,sheet_review='pending' where id=c.id;
   insert into public.guild_events(actor_id,action,target_id) values(u,a,c.id);
   return jsonb_build_object('ok',true,'id',c.id);
 end if;

 np:=b->'play';
 perform private.guild_sheet_play_check(np,c.sheet_build);
 update public.guild_characters set sheet_play=np where id=c.id;
 return jsonb_build_object('ok',true,'id',c.id);
end $$;

revoke all on function private.guild_json_ids(jsonb,int) from public,anon,authenticated;
revoke all on function private.guild_sheet_build_check(jsonb) from public,anon,authenticated;
revoke all on function private.guild_sheet_play_check(jsonb,jsonb) from public,anon,authenticated;
revoke all on function private.guild_sheet(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_sheet(text,jsonb) to authenticated;

create function public.guild_sheet(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_sheet(a,b)$$;
revoke all on function public.guild_sheet(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_sheet(text,jsonb) to authenticated;

-- 4. Magias que rolam ----------------------------------------------------------
-- Só para funções do servidor (rolagens do ciclo 23): nenhum cliente lê esta tabela.
create table private.guild_srd_spells(
 id text primary key check(id ~ '^[a-z0-9-]{1,60}$'),
 name text not null check(length(name) between 1 and 80),
 level int not null check(level between 0 and 9),
 mode text not null check(mode in ('ataque_corpo','ataque_distancia','resistencia','cura','automatico')),
 save_ability int check(save_ability between 0 and 5),
 dice text not null check(dice ~ '^\d{1,2}d\d{1,2}(\+\d{1,2}d\d{1,2})?(\+\d{1,2})?$'),
 damage_type text check(length(damage_type) between 1 and 40),
 add_mod boolean not null default false,
 cantrip_scale text check(cantrip_scale in ('dados','raios')),
 upcast_dice text check(length(upcast_dice) between 1 and 20),
 constraint guild_srd_spells_save check((mode='resistencia')=(save_ability is not null)),
 constraint guild_srd_spells_scale check(cantrip_scale is null or level=0)
);
alter table private.guild_srd_spells enable row level security;
revoke all on private.guild_srd_spells from public,anon,authenticated;

-- srd:begin (gerado por scripts/srd-spells-sql.mjs; não edite à mão)
insert into private.guild_srd_spells(id,name,level,mode,save_ability,dice,damage_type,add_mod,cantrip_scale,upcast_dice) values
('acid-splash','Respingo Ácido',0,'resistencia',1,'1d6','ácido',false,'dados',null),
('chill-touch','Toque Arrepiante',0,'ataque_distancia',null,'1d8','necrótico',false,'dados',null),
('eldritch-blast','Rajada Mística',0,'ataque_distancia',null,'1d10','força',false,'raios',null),
('fire-bolt','Raio de Fogo',0,'ataque_distancia',null,'1d10','fogo',false,'dados',null),
('poison-spray','Rajada de Veneno',0,'resistencia',2,'1d12','veneno',false,'dados',null),
('produce-flame','Criar Chamas',0,'ataque_distancia',null,'1d8','fogo',false,'dados',null),
('ray-of-frost','Raio de Gelo',0,'ataque_distancia',null,'1d8','frio',false,'dados',null),
('sacred-flame','Chama Sagrada',0,'resistencia',1,'1d8','radiante',false,'dados',null),
('shocking-grasp','Toque Chocante',0,'ataque_corpo',null,'1d8','elétrico',false,'dados',null),
('vicious-mockery','Zombaria Viciosa',0,'resistencia',4,'1d4','psíquico',false,'dados',null),
('burning-hands','Mãos Flamejantes',1,'resistencia',1,'3d6','fogo',false,null,'1d6'),
('cure-wounds','Curar Ferimentos',1,'cura',null,'1d8',null,true,null,'1d8'),
('guiding-bolt','Raio Guiador',1,'ataque_distancia',null,'4d6','radiante',false,null,'1d6'),
('healing-word','Palavra Curativa',1,'cura',null,'1d4',null,true,null,'1d4'),
('hellish-rebuke','Repreensão Infernal',1,'resistencia',1,'2d10','fogo',false,null,'1d10'),
('inflict-wounds','Infligir Ferimentos',1,'ataque_corpo',null,'3d10','necrótico',false,null,'1d10'),
('magic-missile','Mísseis Mágicos',1,'automatico',null,'3d4+3','força',false,null,'1d4+1'),
('thunderwave','Onda Trovejante',1,'resistencia',2,'2d8','trovejante',false,null,'1d8'),
('acid-arrow','Flecha Ácida',2,'ataque_distancia',null,'4d4','ácido',false,null,'1d4'),
('flame-blade','Lâmina Flamejante',2,'ataque_corpo',null,'3d6','fogo',false,null,null),
('flaming-sphere','Esfera Flamejante',2,'resistencia',1,'2d6','fogo',false,null,'1d6'),
('heat-metal','Esquentar Metal',2,'automatico',null,'2d8','fogo',false,null,'1d8'),
('moonbeam','Raio Lunar',2,'resistencia',2,'2d10','radiante',false,null,'1d10'),
('prayer-of-healing','Oração de Cura',2,'cura',null,'2d8',null,true,null,'1d8'),
('scorching-ray','Raio Ardente',2,'ataque_distancia',null,'2d6','fogo',false,null,'1 raio'),
('shatter','Despedaçar',2,'resistencia',2,'3d8','trovejante',false,null,'1d8'),
('spiritual-weapon','Arma Espiritual',2,'ataque_corpo',null,'1d8','força',true,null,null),
('call-lightning','Convocar Relâmpagos',3,'resistencia',1,'3d10','elétrico',false,null,'1d10'),
('fireball','Bola de Fogo',3,'resistencia',1,'8d6','fogo',false,null,'1d6'),
('lightning-bolt','Relâmpago',3,'resistencia',1,'8d6','elétrico',false,null,'1d6'),
('mass-healing-word','Palavra Curativa em Massa',3,'cura',null,'1d4',null,true,null,'1d4'),
('spirit-guardians','Guardiões Espirituais',3,'resistencia',4,'3d8','radiante',false,null,'1d8'),
('vampiric-touch','Toque Vampírico',3,'ataque_corpo',null,'3d6','necrótico',false,null,'1d6'),
('wind-wall','Muralha de Vento',3,'resistencia',0,'3d8','concussão',false,null,null),
('blight','Praga',4,'resistencia',2,'8d8','necrótico',false,null,'1d8'),
('phantasmal-killer','Assassino Fantasmagórico',4,'resistencia',4,'4d10','psíquico',false,null,'1d10'),
('wall-of-fire','Muralha de Fogo',4,'resistencia',1,'5d8','fogo',false,null,'1d8'),
('cloudkill','Névoa Mortal',5,'resistencia',2,'5d8','veneno',false,null,'1d8'),
('cone-of-cold','Cone de Frio',5,'resistencia',2,'8d8','frio',false,null,'1d8'),
('flame-strike','Coluna de Chamas',5,'resistencia',1,'4d6+4d6','fogo e radiante',false,null,'1d6'),
('insect-plague','Praga de Insetos',5,'resistencia',2,'4d10','perfurante',false,null,'1d10'),
('mass-cure-wounds','Curar Ferimentos em Massa',5,'cura',null,'3d8',null,true,null,'1d8'),
('blade-barrier','Barreira de Lâminas',6,'resistencia',1,'6d10','cortante',false,null,null),
('chain-lightning','Corrente de Relâmpagos',6,'resistencia',1,'10d8','elétrico',false,null,null),
('circle-of-death','Círculo da Morte',6,'resistencia',2,'8d6','necrótico',false,null,'2d6'),
('disintegrate','Desintegrar',6,'resistencia',1,'10d6+40','força',false,null,'3d6'),
('freezing-sphere','Esfera Congelante',6,'resistencia',2,'10d6','frio',false,null,'1d6'),
('harm','Ferimento',6,'resistencia',2,'14d6','necrótico',false,null,null),
('sunbeam','Raio de Sol',6,'resistencia',2,'6d8','radiante',false,null,null),
('wall-of-ice','Muralha de Gelo',6,'resistencia',1,'10d6','frio',false,null,'2d6'),
('wall-of-thorns','Muralha de Espinhos',6,'resistencia',1,'7d8','perfurante',false,null,'1d8'),
('arcane-sword','Espada Arcana',7,'ataque_corpo',null,'3d10','força',false,null,null),
('delayed-blast-fireball','Bola de Fogo Controlável',7,'resistencia',1,'12d6','fogo',false,null,'1d6'),
('finger-of-death','Dedo da Morte',7,'resistencia',2,'7d8+30','necrótico',false,null,null),
('fire-storm','Tempestade de Fogo',7,'resistencia',1,'7d10','fogo',false,null,null),
('feeblemind','Enfraquecer o Intelecto',8,'resistencia',3,'4d6','psíquico',false,null,null),
('incendiary-cloud','Nuvem Incendiária',8,'resistencia',1,'10d8','fogo',false,null,null),
('sunburst','Explosão Solar',8,'resistencia',2,'12d6','radiante',false,null,null),
('meteor-swarm','Chuva de Meteoros',9,'resistencia',1,'20d6+20d6','fogo e concussão',false,null,null),
('weird','Pesadelo Coletivo',9,'resistencia',4,'4d10','psíquico',false,null,null);
-- srd:end

-- 5. Conta da ficha, versão 2 ------------------------------------------------
-- Cópia da definição do ciclo 20 (20261228190000), mesma assinatura. Acrescenta, com a ficha
-- montada em input->'build': proficiência só nas armas da lista, resistências e perícias com
-- proficiência, especialização e Faz-Tudo, iniciativa, CA sem armadura do Bárbaro, do Monge e
-- dracônica, estilos de luta, armadura sem proficiência, bônus, e o ataque e a CD de magia com
-- as magias de input->'spells'. Sem ficha montada, as chaves antigas saem como antes.
-- Usa o maior entre Força e Destreza: arma com acuidade, ou arma de monge (simples, corpo a
-- corpo, sem ser pesada nem de duas mãos) nas mãos de um Monge sem armadura nem escudo.
create function private.guild_weapon_agile(effects jsonb,build jsonb,unarmored boolean) returns boolean
 language sql immutable security definer set search_path='' as $$
select coalesce(effects->'weapon'->'props' ? 'acuidade',false) or (unarmored and coalesce(build->>'ac_formula'='monge',false)
 and effects->'weapon'->>'kind'='corpo' and effects->'weapon'->>'group'='simples'
 and not coalesce(effects->'weapon'->'props' ?| array['pesada','duas_maos'],false))
$$;
revoke all on function private.guild_weapon_agile(jsonb,jsonb,boolean) from public,anon,authenticated;

create or replace function private.guild_stats_compute(input jsonb) returns jsonb
 language plpgsql immutable security definer set search_path='' as $$
declare
 ab int[]:=array[10,10,10,10,10,10]; mods int[]:=array[0,0,0,0,0,0]; lvl int; pb int; n int;
 list jsonb; x record; e jsonb; nm text; act boolean; armor_i int; shield_i int;
 parts jsonb:='[]'; extra jsonb:='[]'; attacks jsonb:='[]'; warnings jsonb:='[]'; skills jsonb:='{}'; saves int:=0;
 a jsonb; cap int; dex int; w jsonb; props jsonb; md int; bonus int; hit int; dmg text; vers text; sk record; total int;
 b jsonb; built boolean; wprof jsonb; aprof jsonb; style text; half int:=0; dis boolean:=false; slow boolean:=false;
 units int:=0; prof boolean; duel int; formula text; acb int:=0; save_list jsonb; trained jsonb; t text; sa int; spell jsonb;
 save_bonus jsonb:='[]'; skill_bonus jsonb:='{}'; steps int; spell_attacks jsonb:='[]'; s jsonb; scale text; sdice text;
 is_atk boolean; is_save boolean; extra_mod int; init_b int:=0;
 skill_list text[]:=array['Acrobacia','Adestrar Animais','Arcanismo','Atletismo','Atuação','Enganação','Furtividade','História','Intimidação','Intuição','Investigação','Medicina','Natureza','Percepção','Persuasão','Prestidigitação','Religião','Sobrevivência'];
 skill_ab int[]:=array[1,4,3,0,5,5,1,3,5,4,3,4,3,4,5,1,3,4];
 unproficient text:=': sem proficiência, desvantagem em Força e Destreza e não dá para conjurar.';
begin
 for n in 1..6 loop
   if jsonb_typeof(input->'abilities'->(n-1))='number' then ab[n]:=(input->'abilities'->>(n-1))::int;end if;
   mods[n]:=floor((ab[n]-10)/2.0)::int;
 end loop;
 lvl:=greatest(1,least(20,coalesce(case when jsonb_typeof(input->'level')='number' then (input->>'level')::int end,1)));
 pb:=2+(lvl-1)/4;
 list:=case when jsonb_typeof(input->'items')='array' then input->'items' else '[]'::jsonb end;

 b:=case when jsonb_typeof(input->'build')='object' then input->'build' else '{}'::jsonb end;
 built:=b<>'{}'::jsonb;
 wprof:=case when jsonb_typeof(b->'weapon_prof')='array' then b->'weapon_prof' else '[]'::jsonb end;
 aprof:=case when jsonb_typeof(b->'armor_prof')='array' then b->'armor_prof' else '[]'::jsonb end;
 style:=case when built and jsonb_typeof(b->'fighting_style')='string' then b->>'fighting_style' end;
 if built and b->'half_prof'='true'::jsonb then half:=pb/2;end if;

 -- Vale a primeira armadura e o primeiro escudo equipados, na ordem da entrada.
 for x in select value as v,ordinality as o from jsonb_array_elements(list) with ordinality loop
   e:=case when jsonb_typeof(x.v->'effects')='object' then x.v->'effects' else '{}'::jsonb end;
   if coalesce((x.v->>'equipped')::int,0)>0 then
     if armor_i is null and e ? 'armor' then armor_i:=x.o;end if;
     if shield_i is null and e ? 'shield' then shield_i:=x.o;end if;
     -- Duelismo: uma arma só, de uma mão, corpo a corpo.
     if e ? 'weapon' then units:=units+(x.v->>'equipped')::int;end if;
   end if;
 end loop;

 for x in select value as v,ordinality as o from jsonb_array_elements(list) with ordinality loop
   if coalesce((x.v->>'equipped')::int,0)<=0 then continue;end if;
   e:=case when jsonb_typeof(x.v->'effects')='object' then x.v->'effects' else '{}'::jsonb end;
   nm:=coalesce(nullif(x.v->>'name',''),'Item');
   act:=not coalesce((x.v->>'attunement')::boolean,false) or coalesce((x.v->>'attuned')::int,0)>0;
   if not act then warnings:=warnings||to_jsonb(nm||' precisa de sintonia para dar o bônus mágico.');end if;
   if e ? 'armor' then
     if x.o<>armor_i then
       warnings:=warnings||to_jsonb('Só uma armadura vale: '||nm||' ficou de fora.');continue;
     end if;
     a:=e->'armor';
     cap:=case when jsonb_typeof(a->'dex_cap')='number' then (a->>'dex_cap')::int when a->>'type'='media' then 2 when a->>'type'='pesada' then 0 end;
     dex:=case when cap is null then mods[2] else least(mods[2],cap) end;
     parts:=parts||jsonb_build_object('label',nm,'value',coalesce((a->>'base')::int,10)+case when act then coalesce((e->'magic'->>'ac')::int,0) else 0 end);
     if dex<>0 then parts:=parts||jsonb_build_object('label','Destreza','value',dex);end if;
     if coalesce((a->>'stealth_dis')::boolean,false) then warnings:=warnings||to_jsonb(nm||': desvantagem em Furtividade.');end if;
     if jsonb_typeof(a->'str_req')='number' and ab[1]<(a->>'str_req')::int then
       slow:=true;
       warnings:=warnings||to_jsonb(nm||' pede Força '||(a->>'str_req')||': o deslocamento cai 3 m.');
     end if;
     if built and not coalesce(aprof ? (a->>'type'),false) then dis:=true;warnings:=warnings||to_jsonb(nm||unproficient);end if;
   elsif e ? 'shield' then
     if x.o<>shield_i then
       warnings:=warnings||to_jsonb('Só um escudo vale: '||nm||' ficou de fora.');continue;
     end if;
     if built and not (aprof ? 'escudo') then dis:=true;warnings:=warnings||to_jsonb(nm||unproficient);end if;
   elsif act and coalesce((e->'magic'->>'ac')::int,0)>0 then
     extra:=extra||jsonb_build_object('label',nm,'value',(e->'magic'->>'ac')::int);
   end if;
   if e ? 'weapon' then
     w:=e->'weapon';
     props:=case when jsonb_typeof(w->'props')='array' then w->'props' else '[]'::jsonb end;
     if props ? 'duas_maos' and shield_i is not null then
       warnings:=warnings||to_jsonb(nm||' pede as duas mãos: com escudo, não dá para usar os dois.');
     end if;
     md:=case when private.guild_weapon_agile(e,b,armor_i is null and shield_i is null) then greatest(mods[1],mods[2]) when w->>'kind'='distancia' then mods[2] else mods[1] end;
     prof:=(not built) or coalesce(wprof ? (w->>'group'),false)
       or coalesce(jsonb_typeof(e->'srd_id')='string' and wprof ? (e->>'srd_id'),false);
     duel:=case when style='duelismo' and w->>'kind'='corpo' and not (props ? 'duas_maos') and units=1 then 2 else 0 end;
     hit:=md+case when prof then pb else 0 end+case when act then coalesce((e->'magic'->>'attack')::int,0) else 0 end
       +case when style='arquearia' and w->>'kind'='distancia' then 2 else 0 end;
     bonus:=md+case when act then coalesce((e->'magic'->>'damage')::int,0) else 0 end;
     dmg:=case when w->>'dice'='1' then greatest(0,1+bonus+duel)::text else (w->>'dice')||case when bonus+duel>0 then '+'||(bonus+duel) when bonus+duel<0 then (bonus+duel)::text else '' end end;
     vers:=case when nullif(w->>'versatile','') is not null then (w->>'versatile')||case when bonus>0 then '+'||bonus when bonus<0 then bonus::text else '' end end;
     attacks:=attacks||jsonb_build_object('name',nm,'to_hit',hit,'damage',dmg,'type',w->>'type',
       'range',case when jsonb_typeof(w->'range')='array' then jsonb_build_array((w->'range'->>0)::int,(w->'range'->>1)::int) end,
       'versatile',vers,'proficient',prof);
   end if;
   if act then
     saves:=saves+coalesce((e->'magic'->>'saves')::int,0);
     if jsonb_typeof(e->'skills')='object' then
       for sk in select key,value from jsonb_each(e->'skills') loop
         skills:=jsonb_set(skills,array[sk.key],to_jsonb(coalesce((skills->>sk.key)::int,0)+(sk.value#>>'{}')::int));
       end loop;
     end if;
   end if;
 end loop;

 if armor_i is null then
   formula:=case when built then b->>'ac_formula' end;
   if formula='barbaro' then
     parts:=jsonb_build_array(jsonb_build_object('label','Defesa sem Armadura','value',10));
     if mods[2]<>0 then parts:=parts||jsonb_build_object('label','Destreza','value',mods[2]);end if;
     if mods[3]<>0 then parts:=parts||jsonb_build_object('label','Constituição','value',mods[3]);end if;
   elsif formula='monge' and shield_i is null then
     parts:=jsonb_build_array(jsonb_build_object('label','Defesa sem Armadura','value',10));
     if mods[2]<>0 then parts:=parts||jsonb_build_object('label','Destreza','value',mods[2]);end if;
     if mods[5]<>0 then parts:=parts||jsonb_build_object('label','Sabedoria','value',mods[5]);end if;
   elsif formula='draconico' then
     parts:=jsonb_build_array(jsonb_build_object('label','Resiliência Dracônica','value',13));
     if mods[2]<>0 then parts:=parts||jsonb_build_object('label','Destreza','value',mods[2]);end if;
   else
     parts:=jsonb_build_array(jsonb_build_object('label','Sem armadura','value',10));
     if mods[2]<>0 then parts:=parts||jsonb_build_object('label','Destreza','value',mods[2]);end if;
   end if;
 end if;
 if shield_i is not null then
   select value as v into a from jsonb_array_elements(list) with ordinality where ordinality=shield_i;
   e:=a->'effects';
   act:=not coalesce((a->>'attunement')::boolean,false) or coalesce((a->>'attuned')::int,0)>0;
   parts:=parts||jsonb_build_object('label',coalesce(nullif(a->>'name',''),'Item'),'value',(e->'shield'->>'ac')::int+case when act then coalesce((e->'magic'->>'ac')::int,0) else 0 end);
 end if;
 if armor_i is not null and style='defesa' then parts:=parts||jsonb_build_object('label','Estilo Defesa','value',1);end if;
 parts:=parts||extra;
 if built and jsonb_typeof(b->'bonus'->'ac')='number' and (b->'bonus'->>'ac')::numeric=trunc((b->'bonus'->>'ac')::numeric) then
   acb:=(b->'bonus'->>'ac')::int;
 end if;
 if acb<>0 then parts:=parts||jsonb_build_object('label','Outros bônus','value',acb);end if;
 select coalesce(sum((p->>'value')::int),0) into total from jsonb_array_elements(parts) p;
 select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into skills from jsonb_each(skills) where (value#>>'{}')::int<>0;

 -- Resistências e perícias.
 save_list:=case when built and jsonb_typeof(b->'saves')='array' then b->'saves' else '[]'::jsonb end;
 for n in 1..6 loop
   save_bonus:=save_bonus||to_jsonb(mods[n]+case when save_list @> jsonb_build_array(n-1) then pb else 0 end+saves);
 end loop;
 trained:=case when built and jsonb_typeof(b->'skills')='object' then b->'skills' else '{}'::jsonb end;
 for n in 1..18 loop
   t:=trained->>skill_list[n];
   skill_bonus:=skill_bonus||jsonb_build_object(skill_list[n],mods[skill_ab[n]+1]
     +case when t='expert' then 2*pb when t='proficient' then pb else half end+coalesce((skills->>skill_list[n])::int,0));
 end loop;
 if built and jsonb_typeof(b->'bonus'->'initiative')='number' and (b->'bonus'->>'initiative')::numeric=trunc((b->'bonus'->>'initiative')::numeric) then
   init_b:=(b->'bonus'->>'initiative')::int;
 end if;

 -- Magia: ataque, CD e as magias que rolam.
 if built and private.guild_json_int(b->'spell_ability',0,5) then
   sa:=(b->>'spell_ability')::int;
   spell:=jsonb_build_object('ability',sa,'attack',pb+mods[sa+1],'dc',8+pb+mods[sa+1]);
   steps:=1+(lvl>=5)::int+(lvl>=11)::int+(lvl>=17)::int;
   if jsonb_typeof(input->'spells')='array' then
     for s in select value from jsonb_array_elements(input->'spells') with ordinality order by ordinality loop
       scale:=case when (s->>'level')::int=0 then s->>'cantrip_scale' end;
       sdice:=s->>'dice';
       if scale='dados' and sdice ~ '^\d+d' then
         sdice:=((substring(sdice from '^(\d+)d'))::int*steps)::text||substring(sdice from '^\d+(d.*)$');
       end if;
       is_atk:=s->>'mode' in ('ataque_corpo','ataque_distancia');
       is_save:=s->>'mode'='resistencia';
       extra_mod:=case when s->'add_mod'='true'::jsonb then mods[sa+1] else 0 end;
       spell_attacks:=spell_attacks||jsonb_build_object('name',s->'name','level',s->'level','mode',s->'mode',
         'to_hit',case when is_atk then pb+mods[sa+1] end,'dc',case when is_save then 8+pb+mods[sa+1] end,
         'save',case when is_save then coalesce(s->'save','null'::jsonb) else 'null'::jsonb end,
         'damage',sdice||case when extra_mod>0 then '+'||extra_mod when extra_mod<0 then extra_mod::text else '' end,
         'type',coalesce(s->'damage_type','null'::jsonb),'beams',case when scale='raios' then steps else 1 end);
     end loop;
   end if;
 end if;

 return jsonb_build_object('pb',pb,'mods',to_jsonb(mods),'ac',jsonb_build_object('total',total,'parts',parts),
   'attacks',attacks,'saves',saves,'skills',skills,'warnings',warnings,
   'save_bonus',save_bonus,'skill_bonus',skill_bonus,'initiative',mods[2]+half+init_b,'spell',spell,
   'spell_attacks',spell_attacks,'disadvantage',dis,'slowed',slow);
end $$;
