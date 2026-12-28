-- Ciclo 23, dados na mesa: rolagem pela ficha, efeitos entre personagens. Liga junto
-- (interruptor "vtt_rolls").
--   * guild_vtt_rooms.effects: efeitos que um personagem põe em outro (Bênção, Orientação,
--     Escudo da Fé, Resistência e o efeito livre do mestre). Até 40 por mesa; somem quando a
--     mesa fecha e deixam de valer quando quem aplicou ou quem recebeu sai da reserva.
--   * private.guild_effect_presets(): a lista fechada de efeitos, igual a src/lib/effects.ts
--     (um teste compara as duas entre "presets:begin" e "presets:end").
--   * private.guild_vtt_play → novas ações da mesa: "roll_check" (atributo, perícia,
--     resistência e iniciativa), "roll_attack" (arma equipada ou magia de ataque),
--     "roll_damage" (dano do ataque, com crítico, ou dano e cura de magia), "effect_add",
--     "effect_remove" e "effect_clear". Os dados e os bônus saem da ficha no servidor: o
--     cliente só diz o que rola e se é normal, com vantagem ou com desvantagem.
--     Todo o resto passa para private.guild_vtt_marks (ciclo 18) sem mudar nada; "state" é
--     chamado antes de cada ação nova, com as regras de acesso de sempre.
--   * private.guild_stats_compute, versão 3 (mesma assinatura): com input->'effects', a CA
--     soma os efeitos (Escudo da Fé). Mesma conta de src/lib/stats.ts, conferida pelos
--     vetores de tests/vectors/stats.json.
--
-- Compatível com o front em produção: só acrescenta. A mesa responde como antes, com um campo
-- a mais ("effects") que o site atual ignora. A rolagem nova entra no mesmo registro de 20,
-- com os campos de sempre (sides, count, modifier, roll_mode, dice, result, name, at), então
-- o site atual mostra "1d20 + 7 · [14]"; os campos novos (label, breakdown, total, crit…)
-- ficam para o site novo. O dado livre continua igual.
-- A transação é controlada pelo executor.
-- Para desligar sem desfazer nada (a mesa volta a responder sem "effects" e recusa as ações
-- novas):
--   update private.guild_features set enabled=false where name='vtt_rolls';
-- Reversão: create or replace function public.guild_vtt(a text,b jsonb) returns jsonb
--  language sql security invoker set search_path to '' as $f$select private.guild_vtt_marks(a,b)$f$;

-- Se a mesa estiver ocupada, desiste logo em vez de parar o site; é só aplicar de novo.
set local lock_timeout='3s';

do $$
begin
 if to_regprocedure('private.guild_sheet(text,jsonb)') is null
    or to_regclass('private.guild_srd_spells') is null
    or not exists(select 1 from private.guild_features where name='sheet_build')
    or to_regprocedure('private.guild_vtt_marks(text,jsonb)') is null then
   raise exception 'Ciclo 23 não aplicado: falta a migração do ciclo 22 (20261228210000) ou a do ciclo 18. Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_vtt_play(text,jsonb)') is not null
    or to_regprocedure('private.guild_effect_presets()') is not null
    or exists(select 1 from private.guild_features where name='vtt_rolls')
    or exists(select 1 from pg_attribute where attrelid='public.guild_vtt_rooms'::regclass and attname='effects' and not attisdropped) then
   raise exception 'Ciclo 23 não aplicado: as rolagens pela ficha já existem neste banco. Nada foi alterado.';
 end if;
 -- A chamada pública é substituída abaixo: se não for a que só repassa, outra mudança se perderia.
 if (select regexp_replace(p.prosrc,'\s+','','g') from pg_proc p where p.oid='public.guild_vtt(text,jsonb)'::regprocedure)<>'selectprivate.guild_vtt_marks(a,b)' then
   raise exception 'Ciclo 23 não aplicado: a chamada da mesa não é a esperada. Nada foi alterado.';
 end if;
end $$;

insert into private.guild_features(name,enabled,enabled_at) values('vtt_rolls',true,now());

-- 1. Efeitos da mesa -----------------------------------------------------------
-- [{id, cast_id, preset, source_character, source_owner, target_character, label, mods, uses,
--   concentration, at}]. A forma é conferida em private.guild_vtt_play.
alter table public.guild_vtt_rooms add column effects jsonb not null default '[]'::jsonb
 constraint guild_vtt_rooms_effects check(jsonb_typeof(effects)='array' and jsonb_array_length(effects)<=40);

-- A lista fechada. "targets": quantos alvos por vez; "uses": some depois de N rolagens (null,
-- até acabar a concentração); "mods": dados em ataque, resistência e teste de atributo, e bônus
-- fixos na CA, no ataque e no dano. "gm": só o mestre, com nome e bônus dele (limitados).
create function private.guild_effect_presets() returns jsonb
 language sql immutable security definer set search_path='' as $f$
-- presets:begin
select '{"bencao":{"label":"Bênção","spell":"bless","level":1,"targets":3,"concentration":true,"uses":null,"gm":false,"mods":{"attack_dice":"1d4","save_dice":"1d4"}},"orientacao":{"label":"Orientação","spell":"guidance","level":0,"targets":1,"concentration":true,"uses":1,"gm":false,"mods":{"check_dice":"1d4"}},"escudo_da_fe":{"label":"Escudo da Fé","spell":"shield-of-faith","level":1,"targets":1,"concentration":true,"uses":null,"gm":false,"mods":{"ac":2}},"resistencia":{"label":"Resistência","spell":"resistance","level":0,"targets":1,"concentration":true,"uses":1,"gm":false,"mods":{"save_dice":"1d4"}},"gm":{"label":"Efeito do mestre","spell":null,"level":null,"targets":6,"concentration":false,"uses":null,"gm":true,"mods":{}}}'::jsonb
-- presets:end
$f$;

-- Efeito do mestre: mesmas mensagens de src/lib/effects.ts (gmEffectProblem).
create function private.guild_effect_check(label text,mods jsonb,uses jsonb) returns void
 language plpgsql immutable security definer set search_path='' as $$
declare k text;
begin
 if label is null or char_length(btrim(label)) not between 1 and 40 then raise exception 'Dê ao efeito um nome de 1 a 40 letras';end if;
 if mods is null or jsonb_typeof(mods)<>'object' or mods='{}'::jsonb then raise exception 'Escolha ao menos um bônus para o efeito';end if;
 for k in select jsonb_object_keys(mods) loop
   if k not in ('attack_dice','save_dice','check_dice','ac','attack','damage') then raise exception 'Bônus desconhecido no efeito: %',k;end if;
   if k like '%_dice' then
     if jsonb_typeof(mods->k) is distinct from 'string' or mods->>k not in ('1d4','1d6','-1d4','-1d6') then
       raise exception 'Dados do efeito: 1d4, 1d6, -1d4 ou -1d6';
     end if;
   elsif not private.guild_json_int(mods->k,-5,5) or (mods->>k)::int=0 then
     raise exception 'Bônus fixo do efeito: de -5 a +5, sem zero';
   end if;
 end loop;
 if uses is not null and jsonb_typeof(uses)<>'null' and not private.guild_json_int(uses,1,3) then
   raise exception 'Usos do efeito: de 1 a 3, ou sem limite';
 end if;
end $$;

-- Magias sempre preparadas da subclasse (Domínio da Vida, Juramento de Devoção), iguais às de
-- src/lib/srd/spellRules.ts (subclassSpells com always); um teste compara as duas.
create function private.guild_always_prepared(class_name text,subclass text,lvl int) returns jsonb
 language plpgsql immutable security definer set search_path='' as $$
declare cls text:=translate(lower(coalesce(class_name,'')),'áàâãéêíóôõúç','aaaaeeiooouc');
 sub text:=translate(lower(coalesce(subclass,'')),'áàâãéêíóôõúç','aaaaeeiooouc'); k text; t jsonb;
begin
 k:=case when cls in ('clerigo','cleric') and (sub like '%vida%' or sub like '%life%') then 'life'
         when cls in ('paladino','paladin') and (sub like '%devocao%' or sub like '%devotion%') then 'devotion' end;
 if k is null then return '[]'::jsonb;end if;
 t:=(
-- always:begin
'{"life":[[1,["bless","cure-wounds"]],[3,["lesser-restoration","spiritual-weapon"]],[5,["beacon-of-hope","revivify"]],[7,["death-ward","guardian-of-faith"]],[9,["mass-cure-wounds","raise-dead"]]],"devotion":[[3,["protection-from-evil-and-good","sanctuary"]],[5,["lesser-restoration","zone-of-truth"]],[9,["beacon-of-hope","dispel-magic"]],[13,["freedom-of-movement","guardian-of-faith"]],[17,["commune","flame-strike"]]]}'
-- always:end
 )::jsonb->k;
 return coalesce((select jsonb_agg(s order by e.o,s) from jsonb_array_elements(t) with ordinality e(v,o) cross join lateral jsonb_array_elements(e.v->1) s
   where (e.v->>0)::int<=coalesce(lvl,1)),'[]'::jsonb);
end $$;

-- 2. Dados ------------------------------------------------------------------------
-- "3d4+3", "4d6+4d6", "10d6+40", "-1d4" → [{n,sides,sign}|{flat}]. Fora do padrão ("1 raio"): [].
create function private.guild_dice_terms(expr text) returns jsonb
 language plpgsql immutable security definer set search_path='' as $$
declare t text; out jsonb:='[]'; m text[];
begin
 if expr is null or replace(expr,' ','') !~ '^-?\d{1,2}(d\d{1,3})?(\+\d{1,2}(d\d{1,3})?)*$' then return '[]'::jsonb;end if;
 foreach t in array regexp_split_to_array(replace(expr,' ',''),'\+') loop
   m:=regexp_match(t,'^(-?)(\d+)d(\d+)$');
   if m is not null then out:=out||jsonb_build_object('n',m[2]::int,'sides',m[3]::int,'sign',case when m[1]='-' then -1 else 1 end);
   else out:=out||jsonb_build_object('flat',t::int);end if;
 end loop;
 return out;
end $$;

create function private.guild_roll_dice(n int,sides int) returns jsonb
 language sql volatile security definer set search_path='' as
$$select coalesce(jsonb_agg(1+floor(random()*sides)::int),'[]'::jsonb) from generate_series(1,greatest(0,least(n,100)))$$;

-- Rola os termos: "mult" multiplica (círculo acima), "crit" dobra só os dados. Cada termo vira
-- uma parte da conta: {label:"3d6", value, dice, sides} ou {label:"", value} para o fixo.
create function private.guild_roll_terms(terms jsonb,mult int,crit boolean,suffix text) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare t jsonb; out jsonb:='[]'; n int; d jsonb; s int;
begin
 for t in select value from jsonb_array_elements(terms) with ordinality order by ordinality loop
   if t ? 'flat' then
     if (t->>'flat')::int*mult<>0 then out:=out||jsonb_build_object('label',btrim(suffix),'value',(t->>'flat')::int*mult);end if;
   else
     n:=(t->>'n')::int*mult*case when crit then 2 else 1 end;
     if n<=0 then continue;end if;
     d:=private.guild_roll_dice(n,(t->>'sides')::int);
     select sum(x::int) into s from jsonb_array_elements_text(d) x;
     out:=out||jsonb_build_object('label',n||'d'||(t->>'sides')||suffix,'value',s*(t->>'sign')::int,'dice',d,'sides',(t->>'sides')::int);
   end if;
 end loop;
 return out;
end $$;

-- Parte fixa da conta, só quando não é zero.
create function private.guild_part(label text,value int) returns jsonb
 language sql immutable security definer set search_path='' as
$$select case when coalesce(value,0)=0 then '[]'::jsonb else jsonb_build_array(jsonb_build_object('label',label,'value',value)) end$$;


-- 3. Conta da ficha, versão 3 ------------------------------------------------
-- Cópia da versão 2 (20261228210000), mesma assinatura. Acrescenta, com input->'effects'
-- ([{label, mods:{ac}}]), uma parte na CA por efeito, depois de "Outros bônus".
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
 is_atk boolean; is_save boolean; extra_mod int; init_b int:=0; fe record;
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
 -- Ciclo 23: efeitos da mesa na CA (Escudo da Fé ou efeito do mestre), na ordem da entrada.
 if jsonb_typeof(input->'effects')='array' then
   for fe in select value as v from jsonb_array_elements(input->'effects') with ordinality order by ordinality loop
     if private.guild_json_int(fe.v->'mods'->'ac',-5,5) and (fe.v->'mods'->>'ac')::int<>0 then
       parts:=parts||jsonb_build_object('label',coalesce(nullif(fe.v->>'label',''),'Efeito'),'value',(fe.v->'mods'->>'ac')::int);
     end if;
   end loop;
 end if;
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

-- 4. A mesa -----------------------------------------------------------------------
-- Efeitos que valem: quem recebeu e quem aplicou (o mestre não tem ficha) seguem na reserva.
create function private.guild_vtt_live_effects(mid uuid,effects jsonb) returns jsonb
 language sql stable security definer set search_path='' as $$
select coalesce(jsonb_agg(v order by o),'[]'::jsonb) from jsonb_array_elements(coalesce(effects,'[]'::jsonb)) with ordinality x(v,o)
 where exists(select 1 from public.guild_reservations r where r.mission_id=mid and r.status='reserved' and r.character_id::text=v->>'target_character')
   and (v->>'source_character' is null
        or exists(select 1 from public.guild_reservations r where r.mission_id=mid and r.status='reserved' and r.character_id::text=v->>'source_character'))
$$;

-- Círculo do maior espaço de magia: Paladino e Patrulheiro avançam na metade do ritmo e o Bruxo
-- para no 5º (do 6º em diante é Arcana Mística, no próprio círculo). As demais classes, e as que
-- não conjuram pelo SRD, seguem a tabela do conjurador completo.
create function private.guild_max_slot(class_name text,lvl int) returns int
 language sql immutable security definer set search_path='' as $$
select case when k in ('paladino','paladin','patrulheiro','ranger','guardiao') then case when n<2 then 0 else (n+3)/4 end
 when k in ('bruxo','warlock') then least(5,(n+1)/2) else least(9,(n+1)/2) end
from (select translate(lower(coalesce(class_name,'')),'áàâãéêíóôõúç','aaaaeeiooouc') k,greatest(1,least(20,coalesce(lvl,1))) n) x
$$;

-- O personagem como a mesa precisa dele: o que está equipado, as magias que rolam (prontas ou
-- não), os efeitos que recebeu (um por magia: duas Bênçãos não somam; os do mestre somam) e a
-- conta da ficha com eles. "effects" já vem filtrado por guild_vtt_live_effects.
create function private.guild_vtt_char(mid uuid,cid uuid,effects jsonb) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare c public.guild_characters%rowtype; b jsonb; items jsonb; spells jsonb; fx jsonb; st jsonb; prepares boolean;
 always jsonb; prepared jsonb; known jsonb; ready_presets jsonb; weapons jsonb; stealth boolean; shield boolean; cls text;
begin
 select * into c from public.guild_characters where id=cid;
 if not found then raise exception 'Personagem não encontrado';end if;
 b:=case when jsonb_typeof(c.sheet_build)='object' then c.sheet_build else '{}'::jsonb end;
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'effects',i.effects,'equipped',gi.equipped,'attuned',gi.attuned,'attunement',i.attunement) order by i.name,i.id),'[]'::jsonb)
   into items from public.guild_inventory gi join public.guild_items i on i.id=gi.item_id where gi.character_id=c.id and gi.equipped>0;
 cls:=translate(lower(coalesce(c.class_name,'')),'áàâãéêíóôõúç','aaaaeeiooouc');
 prepares:=cls in ('clerigo','cleric','druida','druid','paladino','paladin','mago','wizard');
 always:=private.guild_always_prepared(c.class_name,c.subclass,c.level);
 prepared:=case when jsonb_typeof(c.sheet_play->'prepared')='array' then c.sheet_play->'prepared' else '[]'::jsonb end;
 known:=case when jsonb_typeof(b->'spells_known')='array' then b->'spells_known' else '[]'::jsonb end;
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'level',s.level,'mode',s.mode,'save',s.save_ability,'dice',s.dice,
     'damage_type',s.damage_type,'add_mod',s.add_mod,'cantrip_scale',s.cantrip_scale,'upcast_dice',s.upcast_dice,
     'ready',s.level=0 or not prepares or prepared ? s.id or always ? s.id) order by k.o),'[]'::jsonb)
   into spells from jsonb_array_elements_text(known) with ordinality k(id,o) join private.guild_srd_spells s on s.id=k.id;
 select coalesce(jsonb_agg(q.v order by q.at,q.v->>'id'),'[]'::jsonb) into fx from (
   select distinct on (case when v->>'preset'='gm' then v->>'id' else v->>'preset' end) v,v->>'at' as at
   from jsonb_array_elements(coalesce(effects,'[]'::jsonb)) v where v->>'target_character'=cid::text
   order by case when v->>'preset'='gm' then v->>'id' else v->>'preset' end,v->>'at',v->>'id') q;
 st:=private.guild_stats_compute(jsonb_build_object('abilities',to_jsonb(c.abilities),'level',c.level,'items',items,'build',b,
   'spells',(select coalesce(jsonb_agg(x.v order by x.o),'[]'::jsonb) from jsonb_array_elements(spells) with ordinality x(v,o) where (x.v->>'ready')::boolean),
   'effects',fx));
 select coalesce(jsonb_agg(jsonb_build_object('item_id',x.v->>'id','name',x.v->>'name','versatile',nullif(x.v->'effects'->'weapon'->>'versatile','')) order by x.o),'[]'::jsonb)
   into weapons from jsonb_array_elements(items) with ordinality x(v,o) where x.v->'effects' ? 'weapon';
 select coalesce((x.v->'effects'->'armor'->>'stealth_dis')::boolean,false) into stealth
   from jsonb_array_elements(items) with ordinality x(v,o) where x.v->'effects' ? 'armor' order by x.o limit 1;
 shield:=exists(select 1 from jsonb_array_elements(items) x where x->'effects' ? 'shield');
 select coalesce(jsonb_agg(k order by k),'[]'::jsonb) into ready_presets from jsonb_each(private.guild_effect_presets()) x(k,v)
  where not (v->>'gm')::boolean and not coalesce((st->>'disadvantage')::boolean,false)
    and ((b='{}'::jsonb and (cls in ('clerigo','cleric') or (k in ('orientacao','resistencia') and cls in ('druida','druid'))
        or (k in ('bencao','escudo_da_fe') and cls in ('paladino','paladin') and c.level>=2))) or (known ? (v->>'spell') and ((v->>'level')::int=0 or not prepares or prepared ? (v->>'spell') or always ? (v->>'spell'))));
 return jsonb_build_object('id',c.id,'name',c.name,'level',c.level,'review',c.sheet_review,'build',b,'items',items,'spells',spells,
   'effects',fx,'stats',st,'prepares',prepares,'max_slot',private.guild_max_slot(c.class_name,c.level),'arcanum',cls in ('bruxo','warlock'),'weapons',weapons,
   'stealth_dis',coalesce(stealth,false),'shield',shield,'unarmored',not shield and not exists(select 1 from jsonb_array_elements(items) x where x->'effects' ? 'armor'),'presets_ready',ready_presets);
end $$;

-- Para a ficha da mesa ("sheet"): o necessário para os botões de rolar, sem a mochila inteira.
create function private.guild_vtt_play_sheet(ch jsonb) returns jsonb
 language sql stable security definer set search_path='' as $$
select jsonb_build_object('stats',ch->'stats','spells',(select coalesce(jsonb_agg(jsonb_build_object('id',s->'id','name',s->'name','level',s->'level',
   'mode',s->'mode','save',s->'save','dice',s->'dice','damage_type',s->'damage_type','upcast_dice',s->'upcast_dice','ready',s->'ready') order by o),'[]'::jsonb)
   from jsonb_array_elements(ch->'spells') with ordinality x(s,o)),
 'weapons',ch->'weapons','effects',(select coalesce(jsonb_agg((e-'source_owner'-'at')||jsonb_build_object('mine',e->>'source_owner'=auth.uid()::text) order by o),'[]'::jsonb)
   from jsonb_array_elements(ch->'effects') with ordinality x(e,o)),'prepares',ch->'prepares','max_slot',ch->'max_slot','presets_ready',ch->'presets_ready',
 'stealth_dis',ch->'stealth_dis','shield',ch->'shield','review',ch->'review','half_prof',coalesce(ch->'build'->'half_prof','false'::jsonb),
 'saves',coalesce(ch->'build'->'saves','[]'::jsonb),'skills',coalesce(ch->'build'->'skills','{}'::jsonb))
$$;

-- O que todos na mesa recebem: o registro sem a conta de quem rolou ("mine" no lugar) e, com o
-- interruptor ligado e a mesa aberta, os efeitos que valem ("mine" para quem aplicou).
create function private.guild_vtt_view(room jsonb,mid uuid) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); fx jsonb;
begin
 if jsonb_typeof(room->'rolls')='array' then
   room:=jsonb_set(room,'{rolls}',(select coalesce(jsonb_agg(
     case when e ? 'by' then (e-'by'-'ref'-'character_id')||jsonb_build_object('mine',e->>'by'=u::text) else e end order by o),'[]'::jsonb)
     from jsonb_array_elements(room->'rolls') with ordinality x(e,o)));
 end if;
 if not coalesce((room->>'open')::boolean,false) or not private.guild_feature('vtt_rolls') then return room;end if;
 select private.guild_vtt_live_effects(mid,v.effects) into fx from public.guild_vtt_rooms v where v.mission_id=mid;
 return room||jsonb_build_object('effects',(select coalesce(jsonb_agg((e-'source_owner'-'at')||jsonb_build_object('mine',e->>'source_owner'=u::text) order by o),'[]'::jsonb)
   from jsonb_array_elements(coalesce(fx,'[]'::jsonb)) with ordinality x(e,o)));
end $$;

-- As ações novas. Rolagem: o servidor monta a conta pela ficha (atributo, proficiência,
-- especialização, Faz-Tudo, itens, estilo de luta, efeitos) e junta a escolha de quem rola com o
-- que a regra já dá: condições (Envenenado, Amedrontado, Cego, Caído, Impedido, Invisível),
-- armadura sem proficiência (Força e Destreza) e armadura que atrapalha a Furtividade. Vantagem e
-- desvantagem juntas viram normal. Uma rolagem por segundo por pessoa.
-- Quem rola: o dono do personagem; no modo mestre, o mestre rola por qualquer personagem da mesa
-- (a ficha rápida já é dele; a rolagem sai como "Nome (pelo Mestre)").
create function private.guild_vtt_play(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); mid uuid; gm_mode boolean:=coalesce(b->>'mode','player')='gm';
 room jsonb; r public.guild_vtt_rooms%rowtype; live jsonb; kept jsonb; p jsonb; pk text;
 cid uuid; src uuid; ch jsonb; st jsonb; conds jsonb; kind text; key text; idx int; choice text; final text:='normal';
 adv jsonb:='[]'; dis jsonb:='[]'; d20 jsonb; top int; bd jsonb:='[]'; total int; label text; entry jsonb; used jsonb:='[]';
 abbr text[]:=array['FOR','DES','CON','INT','SAB','CAR'];
 names text[]:=array['Força','Destreza','Constituição','Inteligência','Sabedoria','Carisma'];
 skill_list text[]:=array['Acrobacia','Adestrar Animais','Arcanismo','Atletismo','Atuação','Enganação','Furtividade','História','Intimidação','Intuição','Investigação','Medicina','Natureza','Percepção','Persuasão','Prestidigitação','Religião','Sobrevivência'];
 skill_ab int[]:=array[1,4,3,0,5,5,1,3,5,4,3,4,3,4,5,1,3,4];
 pb int; t text; half int; fe record; dk text; die int; sides int; item jsonb; w jsonb; props jsonb; sp jsonb; slot int; lvl int;
 atk jsonb; crit boolean:=false; fumble boolean:=false; md int; md_label text; act boolean; style text; units int; two boolean:=false;
 ref jsonb; targets jsonb; mods jsonb; uses jsonb; conc boolean; cast_id uuid; new_fx jsonb:='[]'; x text; roller text; main jsonb;
 extra jsonb:='{}'; sa int; steps int; terms jsonb; dmg_type text; heal boolean:=false;
begin
 -- O resto da mesa segue como estava. Fechar a mesa encerra os efeitos.
 if a is null or a not in ('roll_check','roll_attack','roll_damage','effect_add','effect_remove','effect_clear') then
   room:=private.guild_vtt_marks(a,b);
   mid:=(b->>'mission_id')::uuid;
   if a='close' then update public.guild_vtt_rooms set effects='[]'::jsonb where mission_id=mid and effects<>'[]'::jsonb;end if;
   if a='sheet' and jsonb_typeof(room->'sheet')='object' and private.guild_feature('vtt_rolls') then
     select v.effects into live from public.guild_vtt_rooms v where v.mission_id=mid;
     ch:=private.guild_vtt_char(mid,(room->'sheet'->>'id')::uuid,private.guild_vtt_live_effects(mid,live));
     return jsonb_set(room,'{sheet,play}',private.guild_vtt_play_sheet(ch));
   end if;
   if room->>'open' is null then return room;end if;
   return private.guild_vtt_view(room,mid);
 end if;

 if not private.guild_feature('vtt_rolls') then raise exception 'As rolagens pela ficha ainda não estão disponíveis';end if;
 -- "state" recusa quem não tem acesso à mesa, com as mesmas regras de sempre.
 room:=private.guild_vtt_marks('state',b);
 mid:=(b->>'mission_id')::uuid;
 select * into r from public.guild_vtt_rooms where mission_id=mid for update;
 if not coalesce((room->>'open')::boolean,false) or not found or not r.is_open then raise exception 'A mesa está fechada';end if;
 live:=private.guild_vtt_live_effects(mid,r.effects);

 -- Efeitos -------------------------------------------------------------------------
 if a='effect_clear' then
   if not gm_mode then raise exception 'Só o mestre limpa os efeitos da mesa';end if;
   update public.guild_vtt_rooms set effects='[]'::jsonb,updated_at=now() where mission_id=mid;
   return private.guild_vtt_view(private.guild_vtt_marks('state',b),mid);
 end if;
 if a='effect_remove' then
   select v into p from jsonb_array_elements(live) v where v->>'id'=b->>'effect_id';
   if p is null then raise exception 'Efeito não encontrado';end if;
   if not gm_mode and p->>'source_owner' is distinct from u::text then raise exception 'Só quem aplicou ou o mestre retira o efeito';end if;
   update public.guild_vtt_rooms set effects=(select coalesce(jsonb_agg(v order by o),'[]'::jsonb) from jsonb_array_elements(live) with ordinality y(v,o)
     where v->>'id'<>p->>'id' and not (coalesce((b->>'all_targets')::boolean,false) and v->>'cast_id'=p->>'cast_id')),updated_at=now() where mission_id=mid;
   return private.guild_vtt_view(private.guild_vtt_marks('state',b),mid);
 end if;
 if a='effect_add' then
   pk:=b->>'preset';
   p:=private.guild_effect_presets()->pk;
   if pk is null or p is null then raise exception 'Efeito desconhecido';end if;
   targets:=b->'targets';
   if jsonb_typeof(targets) is distinct from 'array' or jsonb_array_length(targets) not between 1 and (p->>'targets')::int then
     raise exception '%',case when (p->>'targets')::int=1 then 'Escolha 1 alvo' else 'Escolha de 1 a '||(p->>'targets')||' alvos' end;
   end if;
   if exists(select 1 from jsonb_array_elements(targets) e where jsonb_typeof(e)<>'string')
      or (select count(distinct e) from jsonb_array_elements(targets) e)<>jsonb_array_length(targets) then
     raise exception 'Alvo repetido ou inválido';
   end if;
   if exists(select 1 from jsonb_array_elements_text(targets) e where not exists(
       select 1 from public.guild_reservations q where q.mission_id=mid and q.status='reserved' and q.character_id::text=e)) then
     raise exception 'Alvo fora da mesa';
   end if;
   if (p->>'gm')::boolean then
     if not gm_mode then raise exception 'Só o mestre cria um efeito próprio';end if;
     perform private.guild_effect_check(b->>'label',b->'mods',b->'uses');
     label:=btrim(b->>'label');mods:=b->'mods';uses:=coalesce(b->'uses','null'::jsonb);conc:=false;src:=null;
   else
     src:=(b->>'source_character')::uuid;
     if src is null or not exists(select 1 from public.guild_reservations q where q.mission_id=mid and q.character_id=src and q.status='reserved' and (gm_mode or q.owner_id=u)) then
       raise exception 'Ficha não autorizada';
     end if;
     ch:=private.guild_vtt_char(mid,src,live);
     if coalesce((ch->'stats'->>'disadvantage')::boolean,false) then
       raise exception 'Com armadura ou escudo sem proficiência, % não conjura',ch->>'name';
     end if;
     if not (ch->'presets_ready' ? pk) then raise exception '% não está entre as magias prontas de %',p->>'label',ch->>'name';end if;
     label:=p->>'label';mods:=p->'mods';uses:=p->'uses';conc:=(p->>'concentration')::boolean;
   end if;
   kept:=live;
   -- Concentração: a magia nova de quem conjura encerra a anterior.
   if conc then
     kept:=(select coalesce(jsonb_agg(v order by o),'[]'::jsonb) from jsonb_array_elements(kept) with ordinality y(v,o)
       where not (v->>'source_character'=src::text and coalesce((v->>'concentration')::boolean,false)));
   end if;
   if jsonb_array_length(kept)+jsonb_array_length(targets)>40 then raise exception 'A mesa já tem efeitos demais: retire alguns antes';end if;
   cast_id:=gen_random_uuid();
   for x in select e from jsonb_array_elements_text(targets) with ordinality t(e,o) order by o loop
     new_fx:=new_fx||jsonb_build_object('id',gen_random_uuid(),'cast_id',cast_id,'preset',pk,'source_character',src,'source_owner',u,
       'target_character',x,'label',label,'mods',mods,'uses',uses,'concentration',conc,'at',now());
   end loop;
   update public.guild_vtt_rooms set effects=kept||new_fx,updated_at=now() where mission_id=mid;
   return private.guild_vtt_view(private.guild_vtt_marks('state',b),mid);
 end if;

 -- Rolagens -------------------------------------------------------------------------
 if exists(select 1 from jsonb_array_elements(r.rolls) e where e->>'by'=u::text and (e->>'at')::timestamptz>now()-interval '1 second') then
   raise exception 'Aguarde um instante antes de rolar de novo';
 end if;
 if a='roll_damage' and b ? 'attack_roll_id' then
   select e into atk from jsonb_array_elements(r.rolls) e where e->>'id'=b->>'attack_roll_id';
   if atk is null or atk->>'kind' is distinct from 'attack' then raise exception 'Ataque não encontrado no registro da mesa';end if;
   if atk->>'by' is distinct from u::text then raise exception 'Só quem rolou o ataque rola o dano';end if;
   if coalesce((atk->>'damage_done')::boolean,false) then raise exception 'O dano deste ataque já foi rolado';end if;
   cid:=(atk->>'character_id')::uuid;crit:=coalesce((atk->>'crit')::boolean,false);ref:=atk->'ref';
 else
   cid:=(b->>'character_id')::uuid;
 end if;
 if cid is null or not exists(select 1 from public.guild_reservations q where q.mission_id=mid and q.character_id=cid and q.status='reserved' and (gm_mode or q.owner_id=u)) then
   raise exception 'Ficha não autorizada';
 end if;
 ch:=private.guild_vtt_char(mid,cid,live);
 st:=ch->'stats';
 pb:=(st->>'pb')::int;
 half:=case when ch->'build'->'half_prof'='true'::jsonb then pb/2 else 0 end;
 conds:=coalesce(r.conditions->cid::text,'[]'::jsonb);
 roller:=(ch->>'name')||case when gm_mode then ' (pelo Mestre)' else '' end;

 if a in ('roll_check','roll_attack') then
   choice:=coalesce(b->>'choice','normal');
   if choice not in ('normal','vantagem','desvantagem') then raise exception 'Escolha normal, vantagem ou desvantagem';end if;
   if choice='vantagem' then adv:=adv||'"Escolha: vantagem"'::jsonb;elsif choice='desvantagem' then dis:=dis||'"Escolha: desvantagem"'::jsonb;end if;
 end if;

 if a='roll_check' then
   kind:=b->>'kind';key:=b->>'key';
   if kind is null or kind not in ('ability','skill','save','initiative') then raise exception 'Teste desconhecido';end if;
   if kind in ('ability','save') then
     if key is null or key !~ '^[0-5]$' then raise exception 'Atributo desconhecido';end if;
     idx:=key::int;
     bd:=bd||private.guild_part(abbr[idx+1],(st->'mods'->>idx)::int);
     if kind='ability' then
       label:='Teste de '||names[idx+1];
       bd:=bd||private.guild_part('Faz-Tudo',half);
     else
       label:='Resistência de '||names[idx+1];
       if coalesce(ch->'build'->'saves','[]'::jsonb) @> to_jsonb(idx) then bd:=bd||private.guild_part('Proficiência',pb);end if;
       bd:=bd||private.guild_part('Itens mágicos',(st->>'saves')::int);
       -- A regra faz falhar sem olhar o dado: a mesa avisa, e o mestre aplica.
       if idx in (0,1) and conds ?| array['paralisado','atordoado','inconsciente','petrificado'] then label:=label||' (falha automática)';end if;
     end if;
   elsif kind='skill' then
     idx:=array_position(skill_list,key);
     if idx is null then raise exception 'Perícia desconhecida';end if;
     label:='Teste de '||key;
     t:=ch->'build'->'skills'->>key;
     bd:=bd||private.guild_part(abbr[skill_ab[idx]+1],(st->'mods'->>skill_ab[idx])::int);
     bd:=bd||case when t='expert' then private.guild_part('Especialização',2*pb) when t='proficient' then private.guild_part('Proficiência',pb) else private.guild_part('Faz-Tudo',half) end;
     bd:=bd||private.guild_part('Itens',coalesce((st->'skills'->>key)::int,0));
     idx:=skill_ab[idx];
     if key='Furtividade' and coalesce((ch->>'stealth_dis')::boolean,false) then dis:=dis||'"Armadura: desvantagem em Furtividade"'::jsonb;end if;
   else
     label:='Iniciativa';idx:=1;
     bd:=bd||private.guild_part('DES',(st->'mods'->>1)::int)||private.guild_part('Faz-Tudo',half)
       ||private.guild_part('Outros bônus',(st->>'initiative')::int-(st->'mods'->>1)::int-half);
   end if;
   if kind<>'save' then
     if conds ? 'envenenado' then dis:=dis||'"Envenenado: desvantagem"'::jsonb;end if;
     if conds ? 'amedrontado' then dis:=dis||'"Amedrontado: desvantagem"'::jsonb;end if;
   elsif idx=1 and conds ? 'impedido' then dis:=dis||'"Impedido: desvantagem"'::jsonb;
   end if;
   if idx in (0,1) and coalesce((st->>'disadvantage')::boolean,false) then dis:=dis||'"Armadura sem proficiência: desvantagem"'::jsonb;end if;
   kind:=case kind when 'ability' then 'check' when 'skill' then 'check' else kind end;
 elsif a='roll_attack' then
   kind:='attack';
   if b ? 'item_id' then
     select v into item from jsonb_array_elements(ch->'items') v where v->>'id'=b->>'item_id' and v->'effects' ? 'weapon';
     if item is null then raise exception 'Arma não equipada';end if;
     idx:=(select o-1 from jsonb_array_elements(ch->'weapons') with ordinality y(v,o) where v->>'item_id'=b->>'item_id');
     w:=item->'effects'->'weapon';
     props:=case when jsonb_typeof(w->'props')='array' then w->'props' else '[]'::jsonb end;
     two:=coalesce((b->>'two_handed')::boolean,false);
     if two and nullif(w->>'versatile','') is null then raise exception 'Esta arma não é versátil';end if;
     if two and coalesce((ch->>'shield')::boolean,false) then raise exception 'Com escudo, não dá para usar as duas mãos';end if;
     act:=not coalesce((item->>'attunement')::boolean,false) or coalesce((item->>'attuned')::int,0)>0;
     if private.guild_weapon_agile(item->'effects',ch->'build',(ch->>'unarmored')::boolean) then
       md:=greatest((st->'mods'->>0)::int,(st->'mods'->>1)::int);md_label:=case when (st->'mods'->>1)::int>(st->'mods'->>0)::int then 'DES' else 'FOR' end;
     elsif w->>'kind'='distancia' then md:=(st->'mods'->>1)::int;md_label:='DES';
     else md:=(st->'mods'->>0)::int;md_label:='FOR';end if;
     bd:=bd||private.guild_part(md_label,md);
     if coalesce((st->'attacks'->idx->>'proficient')::boolean,false) then bd:=bd||private.guild_part('Proficiência',pb);end if;
     if act then bd:=bd||private.guild_part(item->>'name',coalesce((item->'effects'->'magic'->>'attack')::int,0));end if;
     if ch->'build'->>'fighting_style'='arquearia' and w->>'kind'='distancia' then bd:=bd||private.guild_part('Arquearia',2);end if;
     label:='Ataque — '||(item->>'name')||case when two then ' (duas mãos)' else '' end;
     ref:=jsonb_build_object('item_id',item->>'id','two_handed',two);
     if coalesce((st->>'disadvantage')::boolean,false) then dis:=dis||'"Armadura sem proficiência: desvantagem"'::jsonb;end if;
   elsif b ? 'spell_id' then
     select v into sp from jsonb_array_elements(ch->'spells') v where v->>'id'=b->>'spell_id';
     if sp is null then raise exception 'Magia fora da ficha';end if;
     if not (sp->>'ready')::boolean then raise exception '% não está preparada hoje',sp->>'name';end if;
     if sp->>'mode' not in ('ataque_corpo','ataque_distancia') then raise exception 'Esta magia não rola ataque';end if;
     if st->'spell' is null or jsonb_typeof(st->'spell')<>'object' then raise exception 'Escolha o atributo de conjuração na ficha';end if;
     if coalesce((st->>'disadvantage')::boolean,false) then raise exception 'Com armadura ou escudo sem proficiência, % não conjura',ch->>'name';end if;
     lvl:=(sp->>'level')::int;
     slot:=case when lvl=0 then 0 else coalesce((b->>'slot')::int,lvl) end;
     if lvl>0 and slot not between lvl and (ch->>'max_slot')::int
        and not ((ch->>'arcanum')::boolean and slot=lvl and lvl between 6 and least(9,((ch->>'level')::int+1)/2)) then
       raise exception 'Espaço de magia do %º ao %º círculo',lvl,greatest(lvl,(ch->>'max_slot')::int);
     end if;
     sa:=(st->'spell'->>'ability')::int;
     bd:=bd||private.guild_part(abbr[sa+1],(st->'mods'->>sa)::int)||private.guild_part('Proficiência',pb);
     label:='Ataque — '||(sp->>'name')||case when slot>lvl then ' ('||slot||'º círculo)' else '' end;
     ref:=jsonb_build_object('spell_id',sp->>'id','slot',slot);
   else
     raise exception 'Escolha a arma ou a magia';
   end if;
   foreach x in array array['envenenado','amedrontado','cego','caido','impedido'] loop
     if conds ? x then dis:=dis||to_jsonb(case x when 'envenenado' then 'Envenenado' when 'amedrontado' then 'Amedrontado' when 'cego' then 'Cego' when 'caido' then 'Caído' else 'Impedido' end||': desvantagem');end if;
   end loop;
   if conds ? 'invisivel' then adv:=adv||'"Invisível: vantagem"'::jsonb;end if;
 end if;

 if a in ('roll_check','roll_attack') then
   final:=case when jsonb_array_length(adv)>0 and jsonb_array_length(dis)>0 then 'normal' when jsonb_array_length(adv)>0 then 'vantagem'
     when jsonb_array_length(dis)>0 then 'desvantagem' else 'normal' end;
   d20:=private.guild_roll_dice(case when final='normal' then 1 else 2 end,20);
   top:=case final when 'vantagem' then greatest((d20->>0)::int,(d20->>1)::int) when 'desvantagem' then least((d20->>0)::int,(d20->>1)::int) else (d20->>0)::int end;
   crit:=top=20;fumble:=top=1;
   bd:=jsonb_build_array(jsonb_build_object('label','d20','value',top,'dice',d20,'kept',top,'sides',20))||bd;
   -- Efeitos: dados no ataque, na resistência ou no teste de atributo (a iniciativa é de Destreza).
   for fe in select value as v from jsonb_array_elements(ch->'effects') with ordinality order by ordinality loop
     dk:=fe.v->'mods'->>(case when kind='attack' then 'attack_dice' when kind='save' then 'save_dice' else 'check_dice' end);
     if dk is not null then
       sides:=substring(dk from 'd(\d+)$')::int;
       die:=(private.guild_roll_dice(1,sides)->>0)::int;
       bd:=bd||jsonb_build_object('label',fe.v->>'label','value',case when dk like '-%' then -die else die end,'dice',jsonb_build_array(die),'sides',sides);
       if jsonb_typeof(fe.v->'uses')='number' then used:=used||to_jsonb(fe.v->>'id');end if;
     end if;
     if kind='attack' and private.guild_json_int(fe.v->'mods'->'attack',-5,5) then bd:=bd||private.guild_part(fe.v->>'label',(fe.v->'mods'->>'attack')::int);end if;
   end loop;
   if kind='attack' then extra:=jsonb_build_object('ref',ref,'damage_done',false);end if;
 else
   -- Dano: do ataque já rolado, ou de magia de resistência, cura ou automática.
   if ref is null then
     select v into sp from jsonb_array_elements(ch->'spells') v where v->>'id'=b->>'spell_id';
     if sp is null then raise exception 'Magia fora da ficha';end if;
     if not (sp->>'ready')::boolean then raise exception '% não está preparada hoje',sp->>'name';end if;
     if sp->>'mode' in ('ataque_corpo','ataque_distancia') then raise exception 'Role o ataque antes do dano';end if;
     if st->'spell' is null or jsonb_typeof(st->'spell')<>'object' then raise exception 'Escolha o atributo de conjuração na ficha';end if;
     if coalesce((st->>'disadvantage')::boolean,false) then raise exception 'Com armadura ou escudo sem proficiência, % não conjura',ch->>'name';end if;
     lvl:=(sp->>'level')::int;
     slot:=case when lvl=0 then 0 else coalesce((b->>'slot')::int,lvl) end;
     if lvl>0 and slot not between lvl and (ch->>'max_slot')::int
        and not ((ch->>'arcanum')::boolean and slot=lvl and lvl between 6 and least(9,((ch->>'level')::int+1)/2)) then
       raise exception 'Espaço de magia do %º ao %º círculo',lvl,greatest(lvl,(ch->>'max_slot')::int);
     end if;
     ref:=jsonb_build_object('spell_id',sp->>'id','slot',slot);
   elsif ref ? 'spell_id' then
     select v into sp from jsonb_array_elements(ch->'spells') v where v->>'id'=ref->>'spell_id';
     if sp is null then raise exception 'Magia fora da ficha';end if;
     lvl:=(sp->>'level')::int;slot:=coalesce((ref->>'slot')::int,lvl);
   end if;
   if ref ? 'item_id' then
     select v into item from jsonb_array_elements(ch->'items') v where v->>'id'=ref->>'item_id' and v->'effects' ? 'weapon';
     if item is null then raise exception 'A arma não está mais equipada';end if;
     w:=item->'effects'->'weapon';
     props:=case when jsonb_typeof(w->'props')='array' then w->'props' else '[]'::jsonb end;
     two:=coalesce((ref->>'two_handed')::boolean,false);
     act:=not coalesce((item->>'attunement')::boolean,false) or coalesce((item->>'attuned')::int,0)>0;
     if private.guild_weapon_agile(item->'effects',ch->'build',(ch->>'unarmored')::boolean) then
       md:=greatest((st->'mods'->>0)::int,(st->'mods'->>1)::int);md_label:=case when (st->'mods'->>1)::int>(st->'mods'->>0)::int then 'DES' else 'FOR' end;
     elsif w->>'kind'='distancia' then md:=(st->'mods'->>1)::int;md_label:='DES';
     else md:=(st->'mods'->>0)::int;md_label:='FOR';end if;
     t:=case when two and nullif(w->>'versatile','') is not null then w->>'versatile' else w->>'dice' end;
     if t='1' then bd:=private.guild_part('Golpe',1);
     else bd:=private.guild_roll_terms(private.guild_dice_terms(t),1,crit,'');end if;
     bd:=bd||private.guild_part(md_label,md);
     if act then bd:=bd||private.guild_part(item->>'name',coalesce((item->'effects'->'magic'->>'damage')::int,0));end if;
     select coalesce(sum(coalesce((y->>'equipped')::int,0)),0) into units from jsonb_array_elements(ch->'items') y where y->'effects' ? 'weapon';
     if ch->'build'->>'fighting_style'='duelismo' and w->>'kind'='corpo' and not (props ? 'duas_maos') and units=1 and not two then
       bd:=bd||private.guild_part('Duelismo',2);
     end if;
     dmg_type:=w->>'type';
     label:=item->>'name';
   else
     sa:=(st->'spell'->>'ability')::int;
     steps:=1+((ch->>'level')::int>=5)::int+((ch->>'level')::int>=11)::int+((ch->>'level')::int>=17)::int;
     terms:=private.guild_dice_terms(sp->>'dice');
     if lvl=0 and sp->>'cantrip_scale'='dados' and jsonb_array_length(terms)>0 and terms->0 ? 'n' then
       terms:=jsonb_set(terms,'{0,n}',to_jsonb((terms->0->>'n')::int*steps));
     end if;
     bd:=private.guild_roll_terms(terms,1,crit,'');
     if lvl>0 and slot>lvl then bd:=bd||private.guild_roll_terms(private.guild_dice_terms(sp->>'upcast_dice'),slot-lvl,crit,' do círculo');end if;
     if coalesce((sp->>'add_mod')::boolean,false) then
       bd:=bd||private.guild_part(abbr[sa+1],(st->'mods'->>sa)::int);
     end if;
     heal:=sp->>'mode'='cura';
     dmg_type:=sp->>'damage_type';
     label:=(sp->>'name')||case when slot>lvl then ' ('||slot||'º círculo)' else '' end;
     if sp->>'mode'='resistencia' then
       extra:=jsonb_build_object('dc',(st->'spell'->>'dc')::int,'save',abbr[(sp->>'save')::int+1]);
       label:=label||' · CD '||(st->'spell'->>'dc')||' '||abbr[(sp->>'save')::int+1];
     end if;
   end if;
   -- Bônus fixo de dano do mestre, só em ataque.
   if atk is not null then
     for fe in select value as v from jsonb_array_elements(ch->'effects') with ordinality order by ordinality loop
       if private.guild_json_int(fe.v->'mods'->'damage',-5,5) then bd:=bd||private.guild_part(fe.v->>'label',(fe.v->'mods'->>'damage')::int);end if;
     end loop;
   end if;
   kind:=case when heal then 'heal' else 'damage' end;
   label:=case when heal then 'Cura — ' when crit then 'Dano crítico — ' else 'Dano — ' end||label;
   extra:=extra||jsonb_build_object('damage_type',dmg_type)||case when atk is not null then jsonb_build_object('attack_id',atk->>'id') else '{}'::jsonb end;
   if atk is not null then
     r.rolls:=(select jsonb_agg(case when e->>'id'=atk->>'id' then e||'{"damage_done":true}'::jsonb else e end order by o) from jsonb_array_elements(r.rolls) with ordinality y(e,o));
   end if;
 end if;

 select coalesce(sum((v->>'value')::int),0) into total from jsonb_array_elements(bd) v;
 if kind in ('damage','heal') then total:=greatest(total,0);end if;
 select v into main from jsonb_array_elements(bd) with ordinality y(v,o) where v ? 'dice' order by o limit 1;
 entry:=jsonb_build_object('id',gen_random_uuid(),'name',roller,
   'sides',coalesce((main->>'sides')::int,1),
   'count',case when kind in ('damage','heal') then coalesce(jsonb_array_length(main->'dice'),0) else 1 end,
   'modifier',total-coalesce((main->>'value')::int,0),
   'roll_mode',case final when 'vantagem' then 'advantage' when 'desvantagem' then 'disadvantage' else 'normal' end,
   'dice',coalesce(main->'dice','[]'::jsonb),'result',total,'at',now(),
   'kind',kind,'label',label,'breakdown',bd,'total',total,'crit',crit,'fumble',fumble and kind not in ('damage','heal'),'review',ch->'review',
   'mode',final,'mode_reasons',adv||dis,'by',u,'character_id',cid)||extra;
 kept:=(select coalesce(jsonb_agg(case when used ? (v->>'id') then jsonb_set(v,'{uses}',to_jsonb((v->>'uses')::int-1)) else v end order by o),'[]'::jsonb)
   from jsonb_array_elements(live) with ordinality y(v,o) where not (used ? (v->>'id') and (v->>'uses')::int<=1));
 update public.guild_vtt_rooms set rolls=(select coalesce(jsonb_agg(value order by ord),'[]'::jsonb)
   from jsonb_array_elements(jsonb_build_array(entry)||r.rolls) with ordinality j(value,ord) where ord<=20),effects=kept,updated_at=now() where mission_id=mid;
 return private.guild_vtt_view(private.guild_vtt_marks('state',b),mid)||jsonb_build_object('roll_id',entry->>'id');
end $$;

revoke all on function private.guild_effect_presets() from public,anon,authenticated;
revoke all on function private.guild_effect_check(text,jsonb,jsonb) from public,anon,authenticated;
revoke all on function private.guild_always_prepared(text,text,int) from public,anon,authenticated;
revoke all on function private.guild_dice_terms(text) from public,anon,authenticated;
revoke all on function private.guild_roll_dice(int,int) from public,anon,authenticated;
revoke all on function private.guild_roll_terms(jsonb,int,boolean,text) from public,anon,authenticated;
revoke all on function private.guild_part(text,int) from public,anon,authenticated;
revoke all on function private.guild_vtt_live_effects(uuid,jsonb) from public,anon,authenticated;
revoke all on function private.guild_max_slot(text,int) from public,anon,authenticated;
revoke all on function private.guild_vtt_char(uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function private.guild_vtt_play_sheet(jsonb) from public,anon,authenticated;
revoke all on function private.guild_vtt_view(jsonb,uuid) from public,anon,authenticated;
revoke all on function private.guild_vtt_play(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_vtt_play(text,jsonb) to authenticated;

create or replace function public.guild_vtt(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_vtt_play(a,b)$$;
revoke all on function public.guild_vtt(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_vtt(text,jsonb) to authenticated;

notify pgrst,'reload schema';
