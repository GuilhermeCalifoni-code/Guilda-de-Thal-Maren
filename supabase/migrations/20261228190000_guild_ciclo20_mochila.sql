-- Ciclo 20, mochila: equipado, consumível e descarte. Liga junto (interruptor "gear"), com o ok
-- do Guilherme para entregar ligado.
--   * Itens ganham regras de uso: consumível, raridade, mágico, sintonia e efeitos (armadura,
--     escudo, arma, bônus mágico e de perícia), validados no servidor.
--   * A mochila guarda quantas unidades estão equipadas e se o item está sintonizado.
--   * Ações novas em public.guild_gear: equip, unequip, attune, unattune, discard e, para a
--     administração, item_rules_edit.
--   * "item_use" (guild_player) passa a recusar item que não se gasta, só com "gear" ligado.
--   * private.guild_stats_compute: CA e ataques a partir do que está equipado. É a mesma conta
--     de src/lib/stats.ts; os vetores de tests/vectors/stats.json conferem as duas.
--
-- Compatível com o front em produção: só acrescenta. As colunas novas têm valor padrão, o site
-- atual lê com select * e ignora o que não conhece, e "item_use" continua igual para
-- consumíveis. guild_action, guild_player e as demais não são recopiadas: public.guild_player
-- passa a chamar um porteiro que repassa para private.guild_player sem mudá-la.
-- A transação é controlada pelo executor.
-- Para desligar sem desfazer nada:
--   update private.guild_features set enabled=false where name='gear';
-- Reversão do porteiro:
--   create or replace function public.guild_player(a text,b jsonb) returns jsonb
--    language sql security invoker set search_path to '' as $f$ select private.guild_player(a,b) $f$;

-- Se uma tabela estiver ocupada, desiste logo em vez de parar o site; é só aplicar de novo.
set local lock_timeout='3s';

do $$
begin
 if to_regclass('public.guild_item_uses') is null or to_regprocedure('private.guild_player(text,jsonb)') is null then
   raise exception 'Ciclo 20 não aplicado: falta a migração do ciclo 8 (20261225134935). Nada foi alterado.';
 end if;
 if not exists(select 1 from pg_attribute where attrelid='public.guild_events'::regclass and attname='detail' and not attisdropped) then
   raise exception 'Ciclo 20 não aplicado: falta a coluna detail de guild_events (ciclo 17). Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_gear(text,jsonb)') is not null
    or exists(select 1 from private.guild_features where name='gear')
    or exists(select 1 from pg_attribute where attrelid='public.guild_items'::regclass and attname='effects' and not attisdropped) then
   raise exception 'Ciclo 20 não aplicado: a mochila nova já existe neste banco. Nada foi alterado.';
 end if;
 -- public.guild_player é substituída abaixo: se não for a que só repassa, outra mudança se perderia.
 if (select regexp_replace(p.prosrc,'\s+','','g') from pg_proc p where p.oid='public.guild_player(text,jsonb)'::regprocedure)<>'selectprivate.guild_player(a,b)' then
   raise exception 'Ciclo 20 não aplicado: a chamada do jogador não é a esperada. Nada foi alterado.';
 end if;
end $$;

insert into private.guild_features(name,enabled,enabled_at) values('gear',true,now());

-- 1. Colunas -----------------------------------------------------------------
alter table public.guild_items
 add column consumable boolean not null default false,
 add column rarity text not null default 'comum' check(rarity in ('comum','incomum','raro','muito raro','lendário','artefato')),
 add column magic boolean not null default false,
 add column attunement boolean not null default false,
 add column effects jsonb not null default '{}'::jsonb check(jsonb_typeof(effects)='object' and octet_length(effects::text)<=4000),
 add constraint guild_items_attunement_magic check(not attunement or magic);

alter table public.guild_inventory
 add column equipped int not null default 0,
 add column attuned int not null default 0,
 add constraint guild_inventory_equipped check(equipped between 0 and quantity),
 add constraint guild_inventory_attuned check(attuned between 0 and least(quantity,1));

-- Compra, devolução e uso só mexem na quantidade: o que estava equipado acompanha, e a
-- restrição nunca recusa essas ações.
create function private.guild_inventory_clamp() returns trigger
 language plpgsql set search_path='' as $$
begin
 new.equipped:=least(new.equipped,new.quantity);
 new.attuned:=least(new.attuned,new.quantity);
 return new;
end $$;
create trigger guild_inventory_clamp before insert or update on public.guild_inventory for each row execute function private.guild_inventory_clamp();

-- Saídas da mochila que não são uso: descarte agora, venda no ciclo do mercado.
create table public.guild_item_exits(
 id uuid primary key default gen_random_uuid(),
 character_id uuid not null references public.guild_characters(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete cascade,
 item_id uuid not null references public.guild_items(id),
 kind text not null check(kind in ('descarte','venda')),
 purchase_id uuid references public.guild_purchases(id),
 gold_cp bigint not null default 0 check(gold_cp>=0),
 created_at timestamptz not null default now()
);
create index guild_item_exits_character on public.guild_item_exits(character_id,created_at desc);
create index guild_item_exits_owner on public.guild_item_exits(owner_id);
create index guild_item_exits_item on public.guild_item_exits(item_id);
create index guild_item_exits_purchase on public.guild_item_exits(purchase_id) where purchase_id is not null;
alter table public.guild_item_exits enable row level security;
revoke all on public.guild_item_exits from public,anon,authenticated,service_role;
grant select on public.guild_item_exits to authenticated;
create policy item_exits_read on public.guild_item_exits for select to authenticated
 using ((select private.guild_role()) is not null and (owner_id=(select auth.uid()) or (select private.guild_role()) in ('admin','super_admin')));

-- 2. Validação dos efeitos ---------------------------------------------------
-- Mesmas mensagens de src/lib/itemEffects.ts.
create function private.guild_json_int(v jsonb,lo int,hi int) returns boolean
 language sql immutable security definer set search_path='' as
$$select coalesce(jsonb_typeof(v)='number' and (v::text)::numeric between lo and hi and (v::text)::numeric=trunc((v::text)::numeric),false)$$;

create function private.guild_item_effects_check(effects jsonb,category text,consumable boolean,magic boolean) returns void
 language plpgsql immutable security definer set search_path='' as $$
declare k text; a jsonb; s jsonb; w jsonb; m jsonb; r jsonb; props text[]:='{}'; p text;
 damage_types text[]:=array['ácido','concussão','cortante','elétrico','fogo','força','frio','necrótico','perfurante','psíquico','radiante','trovejante','veneno'];
 prop_list text[]:=array['acuidade','leve','pesada','duas_maos','versatil','alcance','arremesso','municao','recarga'];
 skill_list text[]:=array['Acrobacia','Adestrar Animais','Arcanismo','Atletismo','Atuação','Enganação','Furtividade','História','Intimidação','Intuição','Investigação','Medicina','Natureza','Percepção','Persuasão','Prestidigitação','Religião','Sobrevivência'];
 dice text:='^[1-4]d(4|6|8|10|12)$';
begin
 if effects is null or jsonb_typeof(effects)<>'object' then raise exception 'Os efeitos do item estão em formato inválido';end if;
 if octet_length(effects::text)>4000 then raise exception 'Os efeitos do item passam do limite de 4000 bytes';end if;
 for k in select jsonb_object_keys(effects) loop
   if k not in ('v','srd_id','armor','shield','weapon','magic','skills') then raise exception 'Efeito desconhecido: %',k;end if;
 end loop;
 if effects ? 'v' and effects->'v' is distinct from '1'::jsonb then raise exception 'Versão de efeitos desconhecida';end if;
 if effects ? 'srd_id' and (jsonb_typeof(effects->'srd_id') is distinct from 'string' or effects->>'srd_id' !~ '^[a-z0-9][a-z0-9_-]{0,59}$') then raise exception 'Identificador do SRD inválido';end if;
 if (effects ? 'armor')::int+(effects ? 'shield')::int+(effects ? 'weapon')::int>1 then raise exception 'Um item é armadura, escudo ou arma: só um dos três';end if;
 if consumable and effects ?| array['armor','shield','weapon','magic','skills'] then raise exception 'Item consumível não tem efeito de equipamento: o efeito é resolvido na mesa';end if;
 if (effects ? 'armor' or effects ? 'shield') and category is distinct from 'Armaduras' and category is distinct from 'Itens mágicos' then raise exception 'Armadura e escudo só nas categorias Armaduras ou Itens mágicos';end if;
 if effects ? 'weapon' and category is distinct from 'Armas' and category is distinct from 'Itens mágicos' then raise exception 'Arma só nas categorias Armas ou Itens mágicos';end if;

 if effects ? 'armor' then
   a:=effects->'armor';
   if jsonb_typeof(a) is distinct from 'object' then raise exception 'Armadura em formato inválido';end if;
   for k in select jsonb_object_keys(a) loop
     if k not in ('type','base','dex_cap','stealth_dis','str_req') then raise exception 'Campo desconhecido na armadura: %',k;end if;
   end loop;
   if jsonb_typeof(a->'type') is distinct from 'string' or a->>'type' not in ('leve','media','pesada') then raise exception 'Tipo de armadura inválido: leve, média ou pesada';end if;
   if not private.guild_json_int(a->'base',10,20) then raise exception 'A CA base da armadura vai de 10 a 20';end if;
   if a ? 'dex_cap' and jsonb_typeof(a->'dex_cap')<>'null' and not private.guild_json_int(a->'dex_cap',0,5) then raise exception 'O limite de Destreza vai de 0 a 5, ou fica sem limite';end if;
   if a ? 'stealth_dis' and jsonb_typeof(a->'stealth_dis')<>'boolean' then raise exception 'Desvantagem em Furtividade é sim ou não';end if;
   if a ? 'str_req' and jsonb_typeof(a->'str_req')<>'null' and not private.guild_json_int(a->'str_req',13,20) then raise exception 'A Força exigida vai de 13 a 20, ou fica sem exigência';end if;
 end if;

 if effects ? 'shield' then
   s:=effects->'shield';
   if jsonb_typeof(s) is distinct from 'object' then raise exception 'Escudo em formato inválido';end if;
   for k in select jsonb_object_keys(s) loop
     if k<>'ac' then raise exception 'Campo desconhecido no escudo: %',k;end if;
   end loop;
   if not private.guild_json_int(s->'ac',1,5) then raise exception 'O bônus do escudo vai de 1 a 5';end if;
 end if;

 if effects ? 'weapon' then
   w:=effects->'weapon';
   if jsonb_typeof(w) is distinct from 'object' then raise exception 'Arma em formato inválido';end if;
   for k in select jsonb_object_keys(w) loop
     if k not in ('group','kind','dice','type','props','versatile','range') then raise exception 'Campo desconhecido na arma: %',k;end if;
   end loop;
   if jsonb_typeof(w->'group') is distinct from 'string' or w->>'group' not in ('simples','marciais') then raise exception 'Grupo de arma inválido: simples ou marciais';end if;
   if jsonb_typeof(w->'kind') is distinct from 'string' or w->>'kind' not in ('corpo','distancia') then raise exception 'Tipo de arma inválido: corpo a corpo ou à distância';end if;
   if jsonb_typeof(w->'dice') is distinct from 'string' or (w->>'dice' !~ dice and w->>'dice'<>'1') then raise exception 'Dado de dano inválido';end if;
   if jsonb_typeof(w->'type') is distinct from 'string' or not (w->>'type'=any(damage_types)) then raise exception 'Tipo de dano inválido';end if;
   if w ? 'props' then
     if jsonb_typeof(w->'props')<>'array' then raise exception 'Propriedades da arma em formato inválido';end if;
     for r in select value from jsonb_array_elements(w->'props') loop
       if jsonb_typeof(r)<>'string' or not ((r#>>'{}')=any(prop_list)) then raise exception 'Propriedade de arma desconhecida';end if;
       p:=r#>>'{}';
       if p=any(props) then raise exception 'Propriedade de arma repetida: %',p;end if;
       props:=props||p;
     end loop;
   end if;
   if 'leve'=any(props) and 'pesada'=any(props) then raise exception 'Uma arma não é leve e pesada ao mesmo tempo';end if;
   if 'duas_maos'=any(props) and 'versatil'=any(props) then raise exception 'Uma arma não é de duas mãos e versátil ao mesmo tempo';end if;
   if 'versatil'=any(props) and (jsonb_typeof(w->'versatile') is distinct from 'string' or w->>'versatile' !~ dice) then raise exception 'Arma versátil precisa do dado de dano com as duas mãos';end if;
   if w ? 'versatile' and not 'versatil'=any(props) then raise exception 'Dano com as duas mãos só para arma versátil';end if;
   if 'municao'=any(props) and w->>'kind'<>'distancia' then raise exception 'Munição só para arma à distância';end if;
   if 'alcance'=any(props) and w->>'kind'<>'corpo' then raise exception 'Alcance só para arma corpo a corpo';end if;
   if 'arremesso'=any(props) or w->>'kind'='distancia' then
     if jsonb_typeof(w->'range') is distinct from 'array' or jsonb_array_length(w->'range')<>2
        or not private.guild_json_int(w->'range'->0,1,600) or not private.guild_json_int(w->'range'->1,1,600)
        or (w->'range'->>0)::int>(w->'range'->>1)::int then
       raise exception 'Informe a distância normal e a máxima, até 600 pés, com a normal menor ou igual';
     end if;
   elsif w ? 'range' then raise exception 'Distância só para arma de arremesso ou à distância';
   end if;
 end if;

 if effects ? 'magic' then
   m:=effects->'magic';
   if jsonb_typeof(m) is distinct from 'object' then raise exception 'Bônus mágico em formato inválido';end if;
   for k in select jsonb_object_keys(m) loop
     if k not in ('attack','damage','ac','saves') then raise exception 'Campo desconhecido no bônus mágico: %',k;end if;
     if not private.guild_json_int(m->k,0,3) then raise exception 'Cada bônus mágico vai de 0 a 3';end if;
     if (m->>k)::int<>0 and not magic then raise exception 'Bônus mágico só em item mágico';end if;
   end loop;
 end if;

 if effects ? 'skills' then
   if jsonb_typeof(effects->'skills') is distinct from 'object' then raise exception 'Bônus de perícia em formato inválido';end if;
   for k in select jsonb_object_keys(effects->'skills') loop
     if not (k=any(skill_list)) then raise exception 'Perícia desconhecida: %',k;end if;
     if not private.guild_json_int(effects->'skills'->k,-5,10) then raise exception 'O bônus de perícia vai de -5 a 10';end if;
   end loop;
 end if;
end $$;

-- 3. Valores dos itens ---------------------------------------------------------
-- Efeitos do SRD 5.1 só onde o nome não deixa dúvida, e na categoria certa. Distâncias em pés.
-- Todo escudo comum dá +2 na CA. Usada no preenchimento abaixo e em cada item novo.
create function private.guild_item_srd(item_name text,item_category text) returns jsonb
 language sql immutable security definer set search_path='' as $$
select coalesce((select s.fx from (values
 -- Armas simples corpo a corpo
 (array['adaga'],'Armas','{"v":1,"srd_id":"dagger","weapon":{"group":"simples","kind":"corpo","dice":"1d4","type":"perfurante","props":["acuidade","leve","arremesso"],"range":[20,60]}}'::jsonb),
 (array['azagaia'],'Armas','{"v":1,"srd_id":"javelin","weapon":{"group":"simples","kind":"corpo","dice":"1d6","type":"perfurante","props":["arremesso"],"range":[30,120]}}'),
 (array['bordão','cajado'],'Armas','{"v":1,"srd_id":"quarterstaff","weapon":{"group":"simples","kind":"corpo","dice":"1d6","type":"concussão","props":["versatil"],"versatile":"1d8"}}'),
 (array['clava'],'Armas','{"v":1,"srd_id":"club","weapon":{"group":"simples","kind":"corpo","dice":"1d4","type":"concussão","props":["leve"]}}'),
 (array['clava grande'],'Armas','{"v":1,"srd_id":"greatclub","weapon":{"group":"simples","kind":"corpo","dice":"1d8","type":"concussão","props":["duas_maos"]}}'),
 (array['foice curta','foice'],'Armas','{"v":1,"srd_id":"sickle","weapon":{"group":"simples","kind":"corpo","dice":"1d4","type":"cortante","props":["leve"]}}'),
 (array['lança'],'Armas','{"v":1,"srd_id":"spear","weapon":{"group":"simples","kind":"corpo","dice":"1d6","type":"perfurante","props":["arremesso","versatil"],"versatile":"1d8","range":[20,60]}}'),
 (array['maça'],'Armas','{"v":1,"srd_id":"mace","weapon":{"group":"simples","kind":"corpo","dice":"1d6","type":"concussão"}}'),
 (array['machadinha'],'Armas','{"v":1,"srd_id":"handaxe","weapon":{"group":"simples","kind":"corpo","dice":"1d6","type":"cortante","props":["leve","arremesso"],"range":[20,60]}}'),
 (array['martelo leve'],'Armas','{"v":1,"srd_id":"light-hammer","weapon":{"group":"simples","kind":"corpo","dice":"1d4","type":"concussão","props":["leve","arremesso"],"range":[20,60]}}'),
 -- Armas simples à distância
 (array['arco curto'],'Armas','{"v":1,"srd_id":"shortbow","weapon":{"group":"simples","kind":"distancia","dice":"1d6","type":"perfurante","props":["municao","duas_maos"],"range":[80,320]}}'),
 (array['besta leve'],'Armas','{"v":1,"srd_id":"light-crossbow","weapon":{"group":"simples","kind":"distancia","dice":"1d8","type":"perfurante","props":["municao","recarga","duas_maos"],"range":[80,320]}}'),
 (array['dardo'],'Armas','{"v":1,"srd_id":"dart","weapon":{"group":"simples","kind":"distancia","dice":"1d4","type":"perfurante","props":["acuidade","arremesso"],"range":[20,60]}}'),
 (array['funda'],'Armas','{"v":1,"srd_id":"sling","weapon":{"group":"simples","kind":"distancia","dice":"1d4","type":"concussão","props":["municao"],"range":[30,120]}}'),
 -- Armas marciais corpo a corpo
 (array['alabarda'],'Armas','{"v":1,"srd_id":"halberd","weapon":{"group":"marciais","kind":"corpo","dice":"1d10","type":"cortante","props":["pesada","alcance","duas_maos"]}}'),
 (array['chicote'],'Armas','{"v":1,"srd_id":"whip","weapon":{"group":"marciais","kind":"corpo","dice":"1d4","type":"cortante","props":["acuidade","alcance"]}}'),
 (array['cimitarra'],'Armas','{"v":1,"srd_id":"scimitar","weapon":{"group":"marciais","kind":"corpo","dice":"1d6","type":"cortante","props":["acuidade","leve"]}}'),
 (array['espada curta'],'Armas','{"v":1,"srd_id":"shortsword","weapon":{"group":"marciais","kind":"corpo","dice":"1d6","type":"perfurante","props":["acuidade","leve"]}}'),
 (array['espada grande','montante'],'Armas','{"v":1,"srd_id":"greatsword","weapon":{"group":"marciais","kind":"corpo","dice":"2d6","type":"cortante","props":["pesada","duas_maos"]}}'),
 (array['espada longa'],'Armas','{"v":1,"srd_id":"longsword","weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"cortante","props":["versatil"],"versatile":"1d10"}}'),
 (array['glaive'],'Armas','{"v":1,"srd_id":"glaive","weapon":{"group":"marciais","kind":"corpo","dice":"1d10","type":"cortante","props":["pesada","alcance","duas_maos"]}}'),
 (array['lança de montaria'],'Armas','{"v":1,"srd_id":"lance","weapon":{"group":"marciais","kind":"corpo","dice":"1d12","type":"perfurante","props":["alcance"]}}'),
 (array['maça estrela','maça-estrela'],'Armas','{"v":1,"srd_id":"morningstar","weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"perfurante"}}'),
 (array['machado de batalha'],'Armas','{"v":1,"srd_id":"battleaxe","weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"cortante","props":["versatil"],"versatile":"1d10"}}'),
 (array['machado grande'],'Armas','{"v":1,"srd_id":"greataxe","weapon":{"group":"marciais","kind":"corpo","dice":"1d12","type":"cortante","props":["pesada","duas_maos"]}}'),
 (array['malho'],'Armas','{"v":1,"srd_id":"maul","weapon":{"group":"marciais","kind":"corpo","dice":"2d6","type":"concussão","props":["pesada","duas_maos"]}}'),
 (array['mangual'],'Armas','{"v":1,"srd_id":"flail","weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"concussão"}}'),
 (array['martelo de guerra'],'Armas','{"v":1,"srd_id":"warhammer","weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"concussão","props":["versatil"],"versatile":"1d10"}}'),
 (array['picareta de guerra'],'Armas','{"v":1,"srd_id":"war-pick","weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"perfurante"}}'),
 (array['pique'],'Armas','{"v":1,"srd_id":"pike","weapon":{"group":"marciais","kind":"corpo","dice":"1d10","type":"perfurante","props":["pesada","alcance","duas_maos"]}}'),
 (array['rapieira','florete'],'Armas','{"v":1,"srd_id":"rapier","weapon":{"group":"marciais","kind":"corpo","dice":"1d8","type":"perfurante","props":["acuidade"]}}'),
 (array['tridente'],'Armas','{"v":1,"srd_id":"trident","weapon":{"group":"marciais","kind":"corpo","dice":"1d6","type":"perfurante","props":["arremesso","versatil"],"versatile":"1d8","range":[20,60]}}'),
 -- Armas marciais à distância
 (array['arco longo'],'Armas','{"v":1,"srd_id":"longbow","weapon":{"group":"marciais","kind":"distancia","dice":"1d8","type":"perfurante","props":["municao","pesada","duas_maos"],"range":[150,600]}}'),
 (array['besta de mão'],'Armas','{"v":1,"srd_id":"hand-crossbow","weapon":{"group":"marciais","kind":"distancia","dice":"1d6","type":"perfurante","props":["municao","leve","recarga"],"range":[30,120]}}'),
 (array['besta pesada'],'Armas','{"v":1,"srd_id":"heavy-crossbow","weapon":{"group":"marciais","kind":"distancia","dice":"1d10","type":"perfurante","props":["municao","pesada","recarga","duas_maos"],"range":[100,400]}}'),
 (array['zarabatana'],'Armas','{"v":1,"srd_id":"blowgun","weapon":{"group":"marciais","kind":"distancia","dice":"1","type":"perfurante","props":["municao","recarga"],"range":[25,100]}}'),
 -- Armaduras
 (array['acolchoada','armadura acolchoada'],'Armaduras','{"v":1,"srd_id":"padded","armor":{"type":"leve","base":11,"dex_cap":null,"stealth_dis":true,"str_req":null}}'),
 (array['couro','armadura de couro'],'Armaduras','{"v":1,"srd_id":"leather","armor":{"type":"leve","base":11,"dex_cap":null,"stealth_dis":false,"str_req":null}}'),
 (array['couro batido','armadura de couro batido'],'Armaduras','{"v":1,"srd_id":"studded-leather","armor":{"type":"leve","base":12,"dex_cap":null,"stealth_dis":false,"str_req":null}}'),
 (array['gibão de peles','gibão de pele'],'Armaduras','{"v":1,"srd_id":"hide","armor":{"type":"media","base":12,"dex_cap":2,"stealth_dis":false,"str_req":null}}'),
 (array['camisão de malha','camisa de malha'],'Armaduras','{"v":1,"srd_id":"chain-shirt","armor":{"type":"media","base":13,"dex_cap":2,"stealth_dis":false,"str_req":null}}'),
 (array['brunea','brunéa','cota de escamas'],'Armaduras','{"v":1,"srd_id":"scale-mail","armor":{"type":"media","base":14,"dex_cap":2,"stealth_dis":true,"str_req":null}}'),
 (array['peitoral'],'Armaduras','{"v":1,"srd_id":"breastplate","armor":{"type":"media","base":14,"dex_cap":2,"stealth_dis":false,"str_req":null}}'),
 (array['meia-armadura','meia armadura'],'Armaduras','{"v":1,"srd_id":"half-plate","armor":{"type":"media","base":15,"dex_cap":2,"stealth_dis":true,"str_req":null}}'),
 (array['cota de anéis','cota de aneis'],'Armaduras','{"v":1,"srd_id":"ring-mail","armor":{"type":"pesada","base":14,"dex_cap":0,"stealth_dis":true,"str_req":null}}'),
 (array['cota de malha'],'Armaduras','{"v":1,"srd_id":"chain-mail","armor":{"type":"pesada","base":16,"dex_cap":0,"stealth_dis":true,"str_req":13}}'),
 (array['cota de talas'],'Armaduras','{"v":1,"srd_id":"splint","armor":{"type":"pesada","base":17,"dex_cap":0,"stealth_dis":true,"str_req":15}}'),
 (array['placas','armadura de placas','armadura completa'],'Armaduras','{"v":1,"srd_id":"plate","armor":{"type":"pesada","base":18,"dex_cap":0,"stealth_dis":true,"str_req":15}}')
 ) s(names,cat,fx) where s.cat=item_category and lower(btrim(item_name))=any(s.names)),
 case when item_category='Armaduras' and lower(btrim(item_name)) like 'escudo%' then '{"v":1,"srd_id":"shield","shield":{"ac":2}}'::jsonb end)
$$;

-- Item novo: a criação da administração não manda as regras, então a categoria decide o
-- começo e o nome do SRD preenche os efeitos. Tudo se ajusta depois em item_rules_edit.
create function private.guild_item_defaults() returns trigger
 language plpgsql set search_path='' as $$
begin
 new.consumable:=new.consumable or new.category='Consumíveis';
 if new.category='Itens mágicos' then
   new.magic:=true;
   if new.rarity='comum' then new.rarity:='incomum';end if;
 end if;
 if new.effects='{}'::jsonb and not new.consumable then
   new.effects:=coalesce(private.guild_item_srd(new.name,new.category),'{}'::jsonb);
 end if;
 return new;
end $$;

update public.guild_items set consumable=(category='Consumíveis'),magic=(category='Itens mágicos'),
 rarity=case when category='Itens mágicos' then 'incomum' else 'comum' end;
update public.guild_items set effects=private.guild_item_srd(name,category)
where effects='{}'::jsonb and not consumable and private.guild_item_srd(name,category) is not null;
create trigger guild_item_defaults before insert on public.guild_items for each row execute function private.guild_item_defaults();

-- O que foi preenchido acima passa pela mesma validação das edições.
do $$
declare i public.guild_items%rowtype;
begin
 for i in select * from public.guild_items where effects<>'{}'::jsonb loop
   perform private.guild_item_effects_check(i.effects,i.category,i.consumable,i.magic);
 end loop;
end $$;

-- 4. Cálculo da ficha ----------------------------------------------------------
-- Entrada: {"abilities":[6 valores],"level":n,"items":[{"name","effects","equipped","attuned","attunement"}]}.
-- Saída: {"pb","mods","ac":{"total","parts":[{"label","value"}]},"attacks":[...],"saves","skills","warnings"}.
-- Sem leitura de tabela: o mesmo resultado de computeStats (src/lib/stats.ts) para a mesma entrada.
create function private.guild_stats_compute(input jsonb) returns jsonb
 language plpgsql immutable security definer set search_path='' as $$
declare
 ab int[]:=array[10,10,10,10,10,10]; mods int[]:=array[0,0,0,0,0,0]; lvl int; pb int; n int;
 list jsonb; x record; e jsonb; nm text; act boolean; armor_i int; shield_i int;
 parts jsonb:='[]'; extra jsonb:='[]'; attacks jsonb:='[]'; warnings jsonb:='[]'; skills jsonb:='{}'; saves int:=0;
 a jsonb; cap int; dex int; w jsonb; props jsonb; md int; bonus int; hit int; dmg text; vers text; sk record; total int;
begin
 for n in 1..6 loop
   if jsonb_typeof(input->'abilities'->(n-1))='number' then ab[n]:=(input->'abilities'->>(n-1))::int;end if;
   mods[n]:=floor((ab[n]-10)/2.0)::int;
 end loop;
 lvl:=greatest(1,least(20,coalesce(case when jsonb_typeof(input->'level')='number' then (input->>'level')::int end,1)));
 pb:=2+(lvl-1)/4;
 list:=case when jsonb_typeof(input->'items')='array' then input->'items' else '[]'::jsonb end;

 -- Vale a primeira armadura e o primeiro escudo equipados, na ordem da entrada.
 for x in select value as v,ordinality as o from jsonb_array_elements(list) with ordinality loop
   e:=case when jsonb_typeof(x.v->'effects')='object' then x.v->'effects' else '{}'::jsonb end;
   if coalesce((x.v->>'equipped')::int,0)>0 then
     if armor_i is null and e ? 'armor' then armor_i:=x.o;end if;
     if shield_i is null and e ? 'shield' then shield_i:=x.o;end if;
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
       warnings:=warnings||to_jsonb(nm||' pede Força '||(a->>'str_req')||': o deslocamento cai 3 m.');
     end if;
   elsif e ? 'shield' then
     if x.o<>shield_i then
       warnings:=warnings||to_jsonb('Só um escudo vale: '||nm||' ficou de fora.');continue;
     end if;
   elsif act and coalesce((e->'magic'->>'ac')::int,0)>0 then
     extra:=extra||jsonb_build_object('label',nm,'value',(e->'magic'->>'ac')::int);
   end if;
   if e ? 'weapon' then
     w:=e->'weapon';
     props:=case when jsonb_typeof(w->'props')='array' then w->'props' else '[]'::jsonb end;
     if props ? 'duas_maos' and shield_i is not null then
       warnings:=warnings||to_jsonb(nm||' pede as duas mãos: com escudo, não dá para usar os dois.');
     end if;
     md:=case when props ? 'acuidade' then greatest(mods[1],mods[2]) when w->>'kind'='distancia' then mods[2] else mods[1] end;
     hit:=md+pb+case when act then coalesce((e->'magic'->>'attack')::int,0) else 0 end;
     bonus:=md+case when act then coalesce((e->'magic'->>'damage')::int,0) else 0 end;
     dmg:=case when w->>'dice'='1' then greatest(0,1+bonus)::text else (w->>'dice')||case when bonus>0 then '+'||bonus when bonus<0 then bonus::text else '' end end;
     vers:=case when nullif(w->>'versatile','') is not null then (w->>'versatile')||case when bonus>0 then '+'||bonus when bonus<0 then bonus::text else '' end end;
     attacks:=attacks||jsonb_build_object('name',nm,'to_hit',hit,'damage',dmg,'type',w->>'type',
       'range',case when jsonb_typeof(w->'range')='array' then jsonb_build_array((w->'range'->>0)::int,(w->'range'->>1)::int) end,
       'versatile',vers);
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
   parts:=jsonb_build_array(jsonb_build_object('label','Sem armadura','value',10));
   if mods[2]<>0 then parts:=parts||jsonb_build_object('label','Destreza','value',mods[2]);end if;
 end if;
 if shield_i is not null then
   select value as v into a from jsonb_array_elements(list) with ordinality where ordinality=shield_i;
   e:=a->'effects';
   act:=not coalesce((a->>'attunement')::boolean,false) or coalesce((a->>'attuned')::int,0)>0;
   parts:=parts||jsonb_build_object('label',coalesce(nullif(a->>'name',''),'Item'),'value',(e->'shield'->>'ac')::int+case when act then coalesce((e->'magic'->>'ac')::int,0) else 0 end);
 end if;
 parts:=parts||extra;
 select coalesce(sum((p->>'value')::int),0) into total from jsonb_array_elements(parts) p;
 select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into skills from jsonb_each(skills) where (value#>>'{}')::int<>0;
 return jsonb_build_object('pb',pb,'mods',to_jsonb(mods),'ac',jsonb_build_object('total',total,'parts',parts),
   'attacks',attacks,'saves',saves,'skills',skills,'warnings',warnings);
end $$;

-- 5. Ações da mochila --------------------------------------------------------
create function private.guild_gear(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); i public.guild_items%rowtype; c public.guild_characters%rowtype; inv public.guild_inventory%rowtype;
 other text; n int; detail text; slot_before text; slot_after text; fx jsonb; rar text; cons boolean; mag boolean; att boolean; before jsonb; after jsonb;
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 if a is null or a not in ('equip','unequip','attune','unattune','discard','item_rules_edit') then raise exception 'Operação desconhecida';end if;
 if not private.guild_feature('gear') then raise exception 'Esta função ainda não está disponível';end if;

 if a='item_rules_edit' then
   if rn not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   select * into i from public.guild_items where id=(b->>'item_id')::uuid for update;
   if not found then raise exception 'Item não encontrado';end if;
   before:=jsonb_build_object('consumable',i.consumable,'rarity',i.rarity,'magic',i.magic,'attunement',i.attunement,'effects',i.effects);
   if b ? 'expected' and b->'expected' is distinct from before then
     raise exception 'O item mudou enquanto você editava. Confira os valores atuais e tente de novo.';
   end if;
   if jsonb_typeof(b->'consumable') is distinct from 'boolean' or jsonb_typeof(b->'magic') is distinct from 'boolean' or jsonb_typeof(b->'attunement') is distinct from 'boolean' then
     raise exception 'Informe sim ou não em consumível, mágico e sintonia';
   end if;
   cons:=(b->>'consumable')::boolean;mag:=(b->>'magic')::boolean;att:=(b->>'attunement')::boolean;rar:=b->>'rarity';
   fx:=coalesce(b->'effects','{}'::jsonb);
   if rar is null or rar not in ('comum','incomum','raro','muito raro','lendário','artefato') then raise exception 'Raridade inválida';end if;
   if att and not mag then raise exception 'Só item mágico pede sintonia';end if;
   if att and cons then raise exception 'Item consumível não pede sintonia';end if;
   perform private.guild_item_effects_check(fx,i.category,cons,mag);
   after:=jsonb_build_object('consumable',cons,'rarity',rar,'magic',mag,'attunement',att,'effects',fx);
   if after=before then raise exception 'O item já tem essas regras';end if;
   slot_before:=case when i.effects ? 'armor' then 'armor' when i.effects ? 'shield' then 'shield' when i.effects ? 'weapon' then 'weapon' end;
   slot_after:=case when fx ? 'armor' then 'armor' when fx ? 'shield' then 'shield' when fx ? 'weapon' then 'weapon' end;
   update public.guild_items set consumable=cons,rarity=rar,magic=mag,attunement=att,effects=fx where id=i.id;
   -- Quem estava usando o item não fica com algo que as regras novas não permitem.
   update public.guild_inventory set equipped=case when cons or slot_before is distinct from slot_after then 0 else equipped end,
     attuned=case when cons or not att then 0 else attuned end
   where item_id=i.id and ((equipped>0 and (cons or slot_before is distinct from slot_after)) or (attuned>0 and (cons or not att)));
   get diagnostics n=row_count;
   detail:=left(i.name||': regras de uso atualizadas'||case when n>0 then ', e tirado de '||n||case when n=1 then ' mochila' else ' mochilas' end else '' end,500);
   insert into public.guild_events(actor_id,action,target_id,detail) values(u,a,i.id,detail);
   return jsonb_build_object('ok',true,'id',i.id,'unequipped',n);
 end if;

 -- Mesma ordem de travas de "buy", "purchase_refund" e "item_use": item, personagem, mochila.
 select * into i from public.guild_items where id=(b->>'item_id')::uuid for share;
 if not found then raise exception 'Item não encontrado';end if;
 select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
 if not found then raise exception 'Personagem não encontrado';end if;
 select * into inv from public.guild_inventory where character_id=c.id and item_id=i.id for update;
 if not found then raise exception 'Este item não está na mochila de %',c.name;end if;

 if a='equip' then
   if i.consumable then raise exception 'Item consumível não se equipa: use-o quando precisar';end if;
   if inv.equipped>=inv.quantity then raise exception 'Todas as unidades de % já estão equipadas',i.name;end if;
   if i.effects ? 'armor' or i.effects ? 'shield' then
     select it.name into other from public.guild_inventory x join public.guild_items it on it.id=x.item_id
     where x.character_id=c.id and x.equipped>0 and it.effects ? case when i.effects ? 'armor' then 'armor' else 'shield' end
     order by it.name limit 1;
     if other is not null then
       raise exception '% já está com %. Tire antes de equipar outro.',c.name,other;
     end if;
   end if;
   update public.guild_inventory set equipped=equipped+1 where character_id=c.id and item_id=i.id;
   detail:=c.name||' equipou '||i.name;
 elsif a='unequip' then
   if inv.equipped<=0 then raise exception '% não está equipado',i.name;end if;
   update public.guild_inventory set equipped=equipped-1 where character_id=c.id and item_id=i.id;
   detail:=c.name||' tirou '||i.name;
 elsif a='attune' then
   if not i.attunement then raise exception '% não pede sintonia',i.name;end if;
   if inv.attuned>0 then raise exception '% já está sintonizado',i.name;end if;
   -- O personagem está travado: duas sintonias ao mesmo tempo não passam de 3.
   select count(*) into n from public.guild_inventory where character_id=c.id and attuned>0;
   if n>=3 then raise exception '% já tem 3 itens sintonizados: desfaça uma sintonia antes',c.name;end if;
   update public.guild_inventory set attuned=1 where character_id=c.id and item_id=i.id;
   detail:=c.name||' sintonizou '||i.name;
 elsif a='unattune' then
   if inv.attuned<=0 then raise exception '% não está sintonizado',i.name;end if;
   update public.guild_inventory set attuned=0 where character_id=c.id and item_id=i.id;
   detail:=c.name||' desfez a sintonia com '||i.name;
 else
   if b ? 'expected_quantity' and (b->>'expected_quantity')::int is distinct from inv.quantity then
     raise exception 'A mochila mudou enquanto você mexia. Confira e tente de novo.';
   end if;
   -- Sai primeiro uma unidade guardada; se todas estiverem equipadas, uma sai do corpo.
   if inv.quantity=1 then
     delete from public.guild_inventory where character_id=c.id and item_id=i.id;
   else
     update public.guild_inventory set quantity=quantity-1 where character_id=c.id and item_id=i.id;
   end if;
   insert into public.guild_item_exits(character_id,owner_id,item_id,kind) values(c.id,u,i.id,'descarte');
   detail:=c.name||' descartou '||i.name;
 end if;
 insert into public.guild_events(actor_id,action,target_id,detail) values(u,a,i.id,left(detail,500));
 return jsonb_build_object('ok',true,'id',i.id);
end $$;

-- 6. Consumível: só ele se gasta ---------------------------------------------
-- Desligado "gear", "item_use" volta a ser o de antes, para nada ficar preso na mochila.
create function private.guild_player_gate(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
begin
 if a='item_use' and private.guild_role() is not null and private.guild_feature('gear') and private.guild_feature('item_use')
    and exists(select 1 from public.guild_items i where i.id=(b->>'item_id')::uuid and not i.consumable) then
   raise exception 'Este item não se gasta: equipe ou descarte.';
 end if;
 return private.guild_player(a,b);
end $$;

-- 7. Permissões --------------------------------------------------------------
revoke all on function private.guild_inventory_clamp() from public,anon,authenticated;
revoke all on function private.guild_item_defaults() from public,anon,authenticated;
revoke all on function private.guild_item_srd(text,text) from public,anon,authenticated;
revoke all on function private.guild_json_int(jsonb,int,int) from public,anon,authenticated;
revoke all on function private.guild_item_effects_check(jsonb,text,boolean,boolean) from public,anon,authenticated;
revoke all on function private.guild_stats_compute(jsonb) from public,anon,authenticated;
grant execute on function private.guild_stats_compute(jsonb) to authenticated;
revoke all on function private.guild_gear(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_gear(text,jsonb) to authenticated;
revoke all on function private.guild_player_gate(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_player_gate(text,jsonb) to authenticated;

create function public.guild_gear(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_gear(a,b)$$;
revoke all on function public.guild_gear(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_gear(text,jsonb) to authenticated;
create or replace function public.guild_player(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_player_gate(a,b)$$;
revoke all on function public.guild_player(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_player(text,jsonb) to authenticated;

notify pgrst,'reload schema';
