-- Ciclo 8, jogador: oito funções prontas e DESLIGADAS, cada uma com o seu interruptor.
--   cancel_24h     cancelar com devolução do crédito até 24 horas antes, em vez de 48
--   late_withdraw  desistir depois do prazo: libera a vaga, sem devolução e sem falta
--   session_info   link da chamada e instruções da sessão, só para quem participa
--   no_overlap     ninguém reserva duas mesas no mesmo horário
--   party          inscritos veem personagem, classe e nível uns dos outros
--   item_use       marcar item da mochila como usado
--   hp_no_review   mudar só os PV atuais não manda a ficha para revisão
--   terms          regras e política de privacidade com aceite registrado
-- Para ligar uma, só com o ok do Guilherme:
--   update private.guild_features set enabled=true,enabled_at=now() where name='cancel_24h';
-- Para desligar:
--   update private.guild_features set enabled=false where name='cancel_24h';
-- "terms": publique os dois textos aprovados ANTES de ligar. Ligada sem texto publicado, não
-- pede nem bloqueia nada.
--
-- Compatível com o front em produção: só acrescenta. Independe da migração 20261225120000 (MFA).
-- A transação é controlada pelo executor da migração.
--
-- Reversão: basta deixar tudo desligado. Para voltar o código, reaplicar private.guild_action,
-- private.guild_extra e private.guild_reservation_notice do ciclo 7 (20261225131122) e
-- private.guild_features() do ciclo 6 (20261225124603). Tabelas e colunas podem ficar; os
-- aceites já registrados não devem ser apagados.

-- As funções são copiadas inteiras abaixo: fora de ordem, reverteriam outro ciclo.
do $$
begin
 if to_regprocedure('private.guild_sheet_check(jsonb)') is null
    or position('ability_apply' in pg_get_functiondef('private.guild_action(text,jsonb)'::regprocedure))=0 then
   raise exception 'Ciclo 8 não aplicado: falta a migração do ciclo 7 (20261225131122). Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_cancel_hours()') is not null or to_regclass('public.guild_terms') is not null then
   raise exception 'Ciclo 8 não aplicado: as funções do ciclo 8 já existem neste banco. Nada foi alterado.';
 end if;
end $$;

insert into private.guild_features(name) values('cancel_24h'),('late_withdraw'),('session_info'),('no_overlap'),('party'),('item_use'),('hp_no_review'),('terms');

-- 1. Tabelas -----------------------------------------------------------------
-- Desistência: continua "canceled", como todo o resto do sistema espera, com a hora marcada.
alter table public.guild_reservations add column withdrawn_at timestamptz,
 add constraint guild_reservations_withdrawn check(withdrawn_at is null or status='canceled');

-- Fora de guild_missions porque os contratos são lidos por todos os membros.
create table public.guild_session_info(
 mission_id uuid primary key references public.guild_missions(id) on delete cascade,
 -- Só https, sem espaço e sem "usuário@", que esconde o endereço verdadeiro.
 call_url text check(length(call_url)<=500 and call_url ~* '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?([/?#][^[:space:]]*)?$'),
 instructions text check(length(instructions) between 1 and 4000),
 updated_at timestamptz not null default now()
);

create table public.guild_item_uses(
 id bigint generated always as identity primary key,
 character_id uuid not null references public.guild_characters(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete cascade,
 item_id uuid not null references public.guild_items(id),
 quantity int not null check(quantity>0),
 created_at timestamptz not null default now()
);
create index guild_item_uses_character on public.guild_item_uses(character_id,id desc);
create index guild_item_uses_owner on public.guild_item_uses(owner_id);
create index guild_item_uses_item on public.guild_item_uses(item_id);

create table public.guild_terms(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('regulamento','privacidade')),
 version int not null check(version>0),
 body text not null check(length(body) between 1 and 200000),
 hash text not null check(hash=encode(sha256(convert_to(body,'UTF8')),'hex')),
 published_at timestamptz not null default now(),
 unique(kind,version)
);
-- owner_id sem chave estrangeira de propósito: o aceite sobrevive à exclusão da conta e não a
-- impede. Não guarda IP nem navegador.
create table public.guild_terms_acceptances(
 id bigint generated always as identity primary key,
 owner_id uuid not null,
 terms_id uuid not null references public.guild_terms(id),
 kind text not null,
 version int not null,
 hash text not null,
 age_confirmed boolean not null check(age_confirmed),
 accepted_at timestamptz not null default now(),
 unique(owner_id,terms_id)
);
create index guild_terms_acceptances_terms on public.guild_terms_acceptances(terms_id);

-- Texto publicado e aceite são prova: nem por engano alguém edita ou apaga.
create function private.guild_locked_record() returns trigger
 language plpgsql security definer set search_path='' as $$
begin raise exception 'Este registro não pode ser alterado nem apagado';end $$;
revoke all on function private.guild_locked_record() from public,anon,authenticated;
create trigger guild_terms_locked before update or delete or truncate on public.guild_terms for each statement execute function private.guild_locked_record();
create trigger guild_terms_acceptances_locked before update or delete or truncate on public.guild_terms_acceptances for each statement execute function private.guild_locked_record();

-- 2. Regras ------------------------------------------------------------------
-- Funções internas: só as funções do servidor chamam.
create function private.guild_cancel_hours() returns int
 language sql stable security definer set search_path='' as
 $$select case when private.guild_feature('cancel_24h') then 24 else 48 end$$;
-- O compromisso de "target" que ocupa o horário deste contrato: reserva ativa ou mesa que ele
-- mestra. Terminar na hora em que o outro começa não é choque.
create function private.guild_overlap(target uuid,mission uuid) returns text
 language sql stable security definer set search_path='' as $$
 select left(case when o.gm_id=target then 'Você mestra ' else 'Você já tem reserva em ' end||o.title
   ||' nesse horário ('||to_char(o.starts_at at time zone 'America/Sao_Paulo','DD/MM "às" HH24:MI')||')',300)
 from public.guild_missions m join public.guild_missions o on o.id<>m.id and o.status='open'
   and o.starts_at<m.starts_at+make_interval(mins=>m.duration_minutes)
   and m.starts_at<o.starts_at+make_interval(mins=>o.duration_minutes)
 where m.id=mission and (o.gm_id=target or exists(select 1 from public.guild_reservations r where r.mission_id=o.id and r.owner_id=target and r.status='reserved'))
 order by o.starts_at,o.id limit 1
$$;
-- Mudou de fato, e só, o PV atual, para um número: qualquer outra diferença vai para revisão.
create function private.guild_only_hp(old_details jsonb,new_details jsonb) returns boolean
 language sql immutable security definer set search_path='' as
 $$select old_details-'hp_current'=new_details-'hp_current' and new_details->'hp_current' is distinct from old_details->'hp_current' and coalesce(new_details->>'hp_current','') ~ '^[0-9]{1,4}$'$$;
-- Versão que vale de cada texto: a última publicada.
create function private.guild_terms_current() returns setof public.guild_terms
 language sql stable security definer set search_path='' as
 $$select distinct on (t.kind) t.* from public.guild_terms t order by t.kind,t.version desc$$;
create function private.guild_terms_missing(target uuid) returns boolean
 language sql stable security definer set search_path='' as
 $$select private.guild_feature('terms') and exists(select 1 from private.guild_terms_current() t where not exists(select 1 from public.guild_terms_acceptances a where a.owner_id=target and a.terms_id=t.id))$$;
revoke all on function private.guild_cancel_hours() from public,anon,authenticated;
revoke all on function private.guild_overlap(uuid,uuid) from public,anon,authenticated;
revoke all on function private.guild_only_hp(jsonb,jsonb) from public,anon,authenticated;
revoke all on function private.guild_terms_current() from public,anon,authenticated;
revoke all on function private.guild_terms_missing(uuid) from public,anon,authenticated;

-- 3. Leitura -----------------------------------------------------------------
-- Usadas pelas políticas abaixo, que rodam como quem consulta: por isso o grant.
create function private.guild_session_member(mission uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select private.guild_role() is not null and (private.guild_role() in ('admin','super_admin')
   or exists(select 1 from public.guild_missions m where m.id=mission and m.gm_id=auth.uid() and private.guild_role()='gm')
   or exists(select 1 from public.guild_reservations r where r.mission_id=mission and r.owner_id=auth.uid() and r.status='reserved'))
$$;
create function private.guild_session_info_read(mission uuid) returns boolean
 language sql stable security definer set search_path='' as
 $$select private.guild_feature('session_info') and private.guild_session_member(mission)$$;
create function private.guild_terms_read() returns boolean
 language sql stable security definer set search_path='' as
 $$select private.guild_role()='super_admin' or (private.guild_role() is not null and private.guild_feature('terms'))$$;
revoke all on function private.guild_session_member(uuid) from public,anon,authenticated;
revoke all on function private.guild_session_info_read(uuid) from public,anon,authenticated;
revoke all on function private.guild_terms_read() from public,anon,authenticated;
grant execute on function private.guild_session_info_read(uuid) to authenticated;
grant execute on function private.guild_terms_read() to authenticated;

do $$ declare t text; begin foreach t in array array['guild_session_info','guild_item_uses','guild_terms','guild_terms_acceptances'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select on public.%I to authenticated',t);
end loop;end $$;
create policy session_info_read on public.guild_session_info for select to authenticated using (private.guild_session_info_read(mission_id));
create policy item_uses_read on public.guild_item_uses for select to authenticated using ((select private.guild_role()) is not null and owner_id=(select auth.uid()));
create policy terms_read on public.guild_terms for select to authenticated using ((select private.guild_terms_read()));
create policy terms_acceptances_read on public.guild_terms_acceptances for select to authenticated using ((select private.guild_role()) is not null and (owner_id=(select auth.uid()) or (select private.guild_role()) in ('admin','super_admin')));

-- Para a tela: acrescenta o prazo de cancelamento em vigor, em horas.
-- Cópia da definição do ciclo 6 (20261225124603).
create or replace function private.guild_features() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 return (select coalesce(jsonb_object_agg(f.name,f.enabled),'{}'::jsonb) from private.guild_features f)||jsonb_build_object('cancel_hours',private.guild_cancel_hours());
end $$;

-- Quem vai à mesa: só personagem, classe e nível. Sem identificador de conta nem de ficha.
create function private.guild_party(mission uuid) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 if not private.guild_feature('party') then raise exception 'Esta função ainda não está disponível';end if;
 if not private.guild_session_member(mission) then raise exception 'Só quem tem reserva neste contrato vê a companhia';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('name',c.name,'class_name',c.class_name,'level',c.level,'mine',r.owner_id=auth.uid()) order by c.name,c.id),'[]'::jsonb)
   from public.guild_reservations r join public.guild_characters c on c.id=r.character_id where r.mission_id=mission and r.status='reserved');
end $$;
revoke all on function private.guild_party(uuid) from public,anon,authenticated;
grant execute on function private.guild_party(uuid) to authenticated;
create function public.guild_party(mission uuid) returns jsonb
 language sql stable security invoker set search_path='' as $$select private.guild_party(mission)$$;
revoke all on function public.guild_party(uuid) from public,anon,authenticated;
grant execute on function public.guild_party(uuid) to authenticated;

-- O que falta a quem chama aceitar. O texto se lê em guild_terms, pelo id. "blocks" diz se a
-- pendência impede reservar: a staff também pode aceitar, mas não é impedida.
create function private.guild_terms_status() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); pending jsonb:='[]';
begin
 if u is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 if private.guild_feature('terms') then
   select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'kind',t.kind,'version',t.version,'hash',t.hash,'published_at',t.published_at) order by t.kind desc),'[]') into pending
   from private.guild_terms_current() t where not exists(select 1 from public.guild_terms_acceptances a where a.owner_id=u and a.terms_id=t.id);
 end if;
 return jsonb_build_object('pending',pending,'blocks',private.guild_role()='player' and pending<>'[]');
end $$;
revoke all on function private.guild_terms_status() from public,anon,authenticated;
grant execute on function private.guild_terms_status() to authenticated;
create function public.guild_terms_status() returns jsonb
 language sql stable security invoker set search_path='' as $$select private.guild_terms_status()$$;
revoke all on function public.guild_terms_status() from public,anon,authenticated;
grant execute on function public.guild_terms_status() to authenticated;

-- 4. Ações novas -------------------------------------------------------------
create function private.guild_player(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); target uuid; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; c public.guild_characters%rowtype; t public.guild_terms%rowtype; s public.guild_session_info%rowtype; url text; note text; doc jsonb; amount int; feature text;
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 feature:=case a when 'withdraw' then 'late_withdraw' when 'session_info_set' then 'session_info' when 'item_use' then 'item_use' when 'terms_accept' then 'terms' end;
 -- "terms_publish" funciona desligado: o texto precisa existir antes de a exigência ligar.
 if feature is null and a is distinct from 'terms_publish' then raise exception 'Operação desconhecida';end if;
 if feature is not null and not private.guild_feature(feature) then raise exception 'Esta função ainda não está disponível';end if;
 if a='withdraw' then
   select * into r from public.guild_reservations where id=(b->>'reservation_id')::uuid and owner_id=u;
   if not found then raise exception 'Reserva não encontrada';end if;
   -- Mesma ordem de travas de "cancel": contrato, reserva.
   select * into m from public.guild_missions where id=r.mission_id for update;
   select * into r from public.guild_reservations where id=r.id for update;
   if r.status<>'reserved' or m.status<>'open' then raise exception 'Esta reserva não está mais ativa';end if;
   if m.starts_at<=now() then raise exception 'A sessão já começou: não dá mais para desistir';end if;
   if m.starts_at>=now()+make_interval(hours=>private.guild_cancel_hours()) then raise exception 'Ainda dá tempo de cancelar com o crédito de volta';end if;
   update public.guild_reservations set status='canceled',withdrawn_at=now() where id=r.id;
   -- Libera a vaga; guild_mission_notice avisa a fila.
   update public.guild_missions set booked=booked-1 where id=m.id;
   target:=r.id;
 elsif a='session_info_set' then
   -- O contrato travado põe duas edições em fila.
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for update;
   if not found or not (rn in ('admin','super_admin') or (rn='gm' and m.gm_id=u)) then raise exception 'Só o mestre do contrato e a administração mudam as informações da sessão';end if;
   if m.status<>'open' then raise exception 'Este contrato já foi encerrado ou cancelado';end if;
   url:=nullif(btrim(b->>'call_url',E' \t\r\n'),'');note:=nullif(btrim(b->>'instructions',E' \t\r\n'),'');
   if length(url)>500 or url !~* '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?([/?#][^[:space:]]*)?$' then raise exception 'Informe um link completo, começando com https://';end if;
   if length(note)>4000 then raise exception 'As instruções vão até 4000 caracteres';end if;
   select * into s from public.guild_session_info where mission_id=m.id;
   if (url,note) is not distinct from (s.call_url,s.instructions) then return jsonb_build_object('ok',true,'id',m.id);end if;
   insert into public.guild_session_info(mission_id,call_url,instructions) values(m.id,url,note)
   on conflict(mission_id) do update set call_url=excluded.call_url,instructions=excluded.instructions,updated_at=now();
   -- Quem ainda não leu o aviso anterior não recebe outro: ao abrir, já vê a última versão.
   note:=left('As informações da sessão de '||m.title||' mudaram. Confira no contrato.',300);
   insert into public.guild_notifications(owner_id,kind,message,target_id)
   select res.owner_id,'notice',note,m.id from public.guild_reservations res
   where res.mission_id=m.id and res.status='reserved' and res.owner_id<>u
     and not exists(select 1 from public.guild_notifications n where n.owner_id=res.owner_id and n.target_id=m.id and n.kind='notice' and n.message=note and n.read_at is null);
   target:=m.id;
 elsif a='item_use' then
   if jsonb_typeof(b->'quantity') is distinct from 'number' or (b->>'quantity')::numeric not between 1 and 1000000 or (b->>'quantity')::numeric<>trunc((b->>'quantity')::numeric) then raise exception 'Informe uma quantidade inteira a partir de 1';end if;
   amount:=(b->>'quantity')::int;
   -- Mesma ordem de travas de "buy" e "purchase_refund": item, personagem, mochila.
   perform 1 from public.guild_items where id=(b->>'item_id')::uuid for key share;
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found then raise exception 'Personagem não encontrado';end if;
   delete from public.guild_inventory where character_id=c.id and item_id=(b->>'item_id')::uuid and quantity=amount;
   if not found then
     update public.guild_inventory set quantity=quantity-amount where character_id=c.id and item_id=(b->>'item_id')::uuid and quantity>amount;
     if not found then raise exception 'A mochila de % não tem essa quantidade do item',c.name;end if;
   end if;
   insert into public.guild_item_uses(character_id,owner_id,item_id,quantity) values(c.id,u,(b->>'item_id')::uuid,amount);
   target:=(b->>'item_id')::uuid;
 elsif a='terms_accept' then
   if b->'age_confirmed' is distinct from 'true'::jsonb then raise exception 'Confirme a sua idade para aceitar';end if;
   if jsonb_typeof(b->'documents') is distinct from 'array' or jsonb_array_length(b->'documents') not between 1 and 2 then raise exception 'Informe os textos aceitos';end if;
   for doc in select value from jsonb_array_elements(b->'documents') loop
     -- Só vale o texto em vigor e o que a tela mostrou: o hash prova qual era.
     select * into t from private.guild_terms_current() x where x.id=(doc->>'id')::uuid and x.hash=doc->>'hash';
     if not found then raise exception 'O texto mudou. Leia a versão atual antes de aceitar';end if;
     insert into public.guild_terms_acceptances(owner_id,terms_id,kind,version,hash,age_confirmed) values(u,t.id,t.kind,t.version,t.hash,true) on conflict(owner_id,terms_id) do nothing;
   end loop;
   target:=u;
 else
   if rn<>'super_admin' then raise exception 'Somente Super ADM publica as regras e a política';end if;
   if b->>'kind' is null or b->>'kind' not in ('regulamento','privacidade') then raise exception 'Tipo de texto inválido';end if;
   note:=b->>'body';
   if note is null or btrim(note,E' \t\r\n')='' or length(note)>200000 then raise exception 'Informe o texto completo, com até 200000 caracteres';end if;
   -- Duas publicações ao mesmo tempo não disputam o número da versão.
   lock table public.guild_terms in share row exclusive mode;
   select * into t from private.guild_terms_current() x where x.kind=b->>'kind';
   if t.body=note then raise exception 'Este texto já é a versão em vigor';end if;
   insert into public.guild_terms(kind,version,body,hash) values(b->>'kind',coalesce(t.version,0)+1,note,encode(sha256(convert_to(note,'UTF8')),'hex')) returning id into target;
 end if;
 insert into public.guild_events(actor_id,action,target_id) values(u,a,target);
 return jsonb_build_object('ok',true,'id',target);
end $$;
revoke all on function private.guild_player(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_player(text,jsonb) to authenticated;
create function public.guild_player(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_player(a,b)$$;
revoke all on function public.guild_player(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_player(text,jsonb) to authenticated;

-- 5. Reservar, cancelar e devolver compra ------------------------------------
-- Cópia da definição do ciclo 7 (20261225131122); muda só "reserve" (aceite e choque de
-- horário), "cancel" (prazo) e, em "purchase_refund", o texto quando o item foi usado.
CREATE OR REPLACE FUNCTION private.guild_action(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); role_name text:=private.guild_role(); c public.guild_characters%rowtype; m public.guild_missions%rowtype; r public.guild_reservations%rowtype; w public.guild_credits%rowtype; i public.guild_items%rowtype; bought public.guild_purchases%rowtype; cycle_date date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date; target uuid; spent_credit boolean:=false; amount bigint; p int; present boolean; rewards jsonb; rr jsonb; lvl int; missing text; note text; attrs integer[]; bonus integer[]; source text; thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
begin
 if u is null or role_name is null then raise exception 'Acesso não autorizado';end if;
 if a='character_create' then
   select array_agg(value::int order by ord) into attrs from jsonb_array_elements_text(b->'abilities') with ordinality x(value,ord);
   if attrs is null or (select array_agg(x order by x) from unnest(attrs) x)<>array[8,10,12,13,14,15] then raise exception 'Use os valores da matriz padrão 15,14,13,12,10,8';end if;
   -- Opcionais: sem "bonus" e "details", a criação é a de sempre.
   if coalesce(b->'bonus','null')<>'null' then bonus:=private.guild_ability_bonus('race',b->'bonus');end if;
   if coalesce(b->'details','null')<>'null' then perform private.guild_sheet_check(b->'details');end if;
   insert into public.guild_characters(owner_id,name,ancestry,class_name,bio,abilities,ability_increases,sheet_details) values(u,trim(b->>'name'),trim(b->>'ancestry'),trim(b->>'class_name'),left(coalesce(b->>'bio',''),5000),private.guild_ability_sum(attrs,bonus),case when bonus is null then '{}' else jsonb_build_object('race',bonus) end,coalesce(nullif(b->'details','null'),'{}')) returning id into target;
 elsif a='ability_apply' then
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found then raise exception 'Personagem não encontrado';end if;
   source:=b->>'source';
   -- Níveis em que alguma classe do SRD 5.1 ganha aumento. Se a classe é a certa, a revisão confere.
   if source is null or source not in ('race','4','6','8','10','12','14','16','19') then raise exception 'Origem do aumento inválida';end if;
   if c.ability_increases ? source then
     if source='race' then raise exception 'O bônus de raça de % já foi aplicado',c.name;end if;
     raise exception 'O aumento do nível % de % já foi aplicado',source,c.name;
   end if;
   if source<>'race' and source::int>c.level then raise exception '% ainda não chegou ao nível %',c.name,source;end if;
   bonus:=private.guild_ability_bonus(source,b->'bonus');
   attrs:=private.guild_ability_sum(c.abilities,bonus);
   if 20<any(attrs) then raise exception 'Nenhum atributo pode passar de 20';end if;
   update public.guild_characters set abilities=attrs,ability_increases=ability_increases||jsonb_build_object(source,bonus),sheet_review='pending' where id=c.id;
   target:=c.id;
 elsif a='mission_create' then
   if role_name not in ('gm','admin','super_admin') then raise exception 'Acesso restrito aos mestres';end if;
   if (b->>'starts_at')::timestamptz<=now() then raise exception 'Escolha uma data futura';end if;
   lvl:=private.guild_session_level(b);
   insert into public.guild_missions(gm_id,title,description,starts_at,duration_minutes,capacity,band,session_level,difficulty,theme,hotmart_url,art) values(u,trim(b->>'title'),trim(b->>'description'),(b->>'starts_at')::timestamptz,(b->>'duration_minutes')::int,(b->>'capacity')::int,coalesce(private.guild_level_band(lvl),(b->>'band')::int),lvl,(b->>'difficulty')::int,left(coalesce(b->>'theme','Exploração'),80),nullif(trim(coalesce(b->>'hotmart_url','')),''),coalesce((b->>'art')::int,1)) returning id into target;
 elsif a='credit_set' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   target:=(b->>'owner_id')::uuid; amount:=(b->>'balance')::int;
   if amount not between 0 and 100 then raise exception 'Saldo inválido';end if;
   -- Opcional: chave presente com null significa "vi que não havia lançamento neste ciclo".
   if b ?| array['expected_balance','expected_unlimited'] then
     select * into w from public.guild_credits where owner_id=target and cycle=cycle_date for update;
     if (b ? 'expected_balance' and w.balance is distinct from (b->>'expected_balance')::int)
        or (b ? 'expected_unlimited' and w.unlimited is distinct from (b->>'expected_unlimited')::boolean) then
       raise exception 'O saldo mudou enquanto você editava. Confira o valor atual e tente de novo.';
     end if;
     if w.owner_id is null then
       -- Sem linha não há o que travar: a chave primária faz a segunda gravação esperar e ser recusada.
       insert into public.guild_credits(owner_id,cycle,balance,unlimited) values(target,cycle_date,amount,coalesce((b->>'unlimited')::boolean,false)) on conflict(owner_id,cycle) do nothing;
       if not found then raise exception 'O saldo mudou enquanto você editava. Confira o valor atual e tente de novo.';end if;
     end if;
   end if;
   insert into public.guild_credits(owner_id,cycle,balance,unlimited) values(target,cycle_date,amount,coalesce((b->>'unlimited')::boolean,false)) on conflict(owner_id,cycle) do update set balance=excluded.balance,unlimited=excluded.unlimited;
 elsif a='subscription_set' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   target:=(b->>'owner_id')::uuid;
   insert into public.guild_subscriptions(owner_id,plan,status,current_period_end,updated_at)
   values(target,b->>'plan',b->>'status',(b->>'current_period_end')::timestamptz,now())
   on conflict(owner_id) do update set
      plan=excluded.plan,status=excluded.status,current_period_end=excluded.current_period_end,updated_at=excluded.updated_at,
      -- Quem deixou a staff e recebe um plano da administração não está mais na cortesia.
      provider=case when guild_subscriptions.provider='staff' and exists(select 1 from public.profiles pr where pr.id=excluded.owner_id and pr.role='player')
                    then null else guild_subscriptions.provider end;
 elsif a='reserve' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for update;
   if found and m.gm_id=u then raise exception 'Você mestra este contrato';end if;
   if not found or m.status<>'open' or m.starts_at<=now() or m.booked>=m.capacity then raise exception 'Missão indisponível';end if;
   if role_name not in ('gm','admin','super_admin') then
     if private.guild_terms_missing(u) then raise exception 'Aceite as regras da Guilda e a política de privacidade antes de reservar';end if;
     -- Um encerramento simultâneo que registre uma falta entra antes ou depois, nunca no meio.
     perform 1 from public.profiles where id=u for no key update;
     perform 1 from public.guild_subscriptions where owner_id=u and status='active' for share;
     if not found then raise exception 'Assinatura inativa: regularize para fazer novas reservas';end if;
     if private.guild_absence_count(u)>=private.guild_absence_limit() then raise exception 'Você teve % ou mais faltas neste mês. Novas reservas voltam a partir de %.',private.guild_absence_limit(),to_char(private.guild_absence_release(),'DD/MM/YYYY');end if;
   end if;
   if private.guild_feature('no_overlap') then
     -- Duas reservas simultâneas da mesma conta, também da staff, entram uma depois da outra.
     perform 1 from public.profiles where id=u for no key update;
     note:=private.guild_overlap(u,m.id);
     if note is not null then raise exception '%',note;end if;
   end if;
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found or not private.guild_level_fits(m.session_level,m.band,c.level) then
     if c.id is null or m.session_level is null then raise exception 'Personagem incompatível com a faixa de nível';end if;
     raise exception 'Este contrato aceita personagens de nível %',private.guild_level_range(m.session_level,m.band);
   end if;
   if exists(select 1 from public.guild_reservations where mission_id=m.id and owner_id=u and status<>'canceled') then raise exception 'Você já possui uma reserva';end if;
   missing:=private.guild_sheet_missing(c.sheet_details);
   if missing is not null then raise exception 'A ficha de % ainda não está pronta para jogar. Falta preencher: %.',c.name,missing;end if;
   -- A cortesia é determinada pelo cargo autorizado nesta ação, não pela assinatura.
   if role_name not in ('gm','admin','super_admin') then
     perform private.guild_credit_grant(u);
     select * into w from public.guild_credits where owner_id=u and cycle=cycle_date for update;
     if not found or (not w.unlimited and w.balance<1) then raise exception 'Sem créditos no ciclo atual';end if;
     spent_credit:=not w.unlimited;
     if spent_credit then update public.guild_credits set balance=balance-1 where owner_id=u and cycle=cycle_date;end if;
   end if;
   insert into public.guild_reservations(mission_id,owner_id,character_id,cycle,spent) values(m.id,u,c.id,cycle_date,spent_credit) returning id into target;
   update public.guild_missions set booked=booked+1 where id=m.id;
 elsif a='cancel' then
   select * into r from public.guild_reservations where id=(b->>'reservation_id')::uuid and owner_id=u;
   if not found then raise exception 'Reserva não encontrada';end if;
   select * into m from public.guild_missions where id=r.mission_id for update;
   select * into r from public.guild_reservations where id=r.id for update;
   if r.status<>'reserved' or m.status<>'open' or m.starts_at<now()+make_interval(hours=>private.guild_cancel_hours()) then raise exception 'Cancelamento permitido até % horas antes da missão',private.guild_cancel_hours();end if;
   update public.guild_reservations set status='canceled' where id=r.id;
   update public.guild_missions set booked=booked-1 where id=m.id;
   if r.spent and r.cycle=cycle_date then update public.guild_credits set balance=balance+1 where owner_id=u and cycle=r.cycle;end if;
   target:=r.id;
 elsif a='mission_close' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for update;
   if not found or m.status<>'open' or m.starts_at>now() or (m.gm_id<>u and role_name not in ('admin','super_admin')) or role_name not in ('gm','admin','super_admin') then raise exception 'Missão não pode ser encerrada';end if;
   if exists(select 1 from public.guild_reservations where mission_id=m.id and status='reserved' and owner_id=u) then
      raise exception 'Você não pode registrar recompensa do próprio personagem';
   end if;
   rewards:=b->'rewards';
   if jsonb_typeof(rewards) is distinct from 'object' then raise exception 'Informe as recompensas';end if;
   -- Mesma trava de "reserve" e "wait_join", em ordem fixa: a contagem de faltas não se perde.
   perform 1 from public.profiles pr where pr.id in (select res.owner_id from public.guild_reservations res where res.mission_id=m.id and res.status='reserved') order by pr.id for no key update;
   for r in select * from public.guild_reservations where mission_id=m.id and status='reserved' order by character_id for update loop
      rr:=rewards->r.id::text;
      if rr is null then raise exception 'Informe presença e recompensa de todos';end if;
      p:=(rr->>'peg')::int;amount:=coalesce((rr->>'gold_cp')::bigint,0);
      if p is null or p not between 0 and m.difficulty or amount not between 0 and 100000000 then raise exception 'Recompensa inválida';end if;
      -- Opcional: sem "present", 0 PEG continua significando ausência.
      if rr ? 'present' and jsonb_typeof(rr->'present')<>'boolean' then raise exception 'Recompensa inválida';end if;
      present:=coalesce((rr->>'present')::boolean,p>0);
      if not present and (p<>0 or amount<>0) then raise exception 'Recompensa inválida';end if;
      perform private.guild_ledger_reason('recompensa',m.id);
      update public.guild_characters set peg=peg+p,gold_cp=gold_cp+amount where id=r.character_id;
      perform private.guild_ledger_reason(null,null);
      update public.guild_reservations set status=case when present then 'attended' else 'absent' end,absent_at=case when present then null else now() end,peg_awarded=p,gold_awarded_cp=amount where id=r.id;
   end loop;
   insert into public.guild_reports(mission_id,result,narrative,author_id) values(m.id,b->>'result',trim(b->>'narrative'),u);
   update public.guild_missions set status='closed' where id=m.id;target:=m.id;
 elsif a='absence_fix' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   note:=trim(coalesce(b->>'reason',''));
   if length(note) not between 1 and 500 then raise exception 'Informe o motivo da correção, com até 500 caracteres';end if;
   select * into r from public.guild_reservations where id=(b->>'reservation_id')::uuid;
   if not found then raise exception 'Reserva não encontrada';end if;
   if r.owner_id=u then raise exception 'Você não pode corrigir a própria falta';end if;
   -- Mesma ordem de travas do encerramento: contrato, jogador, reserva.
   perform 1 from public.guild_missions where id=r.mission_id for update;
   perform 1 from public.profiles where id=r.owner_id for no key update;
   select * into r from public.guild_reservations where id=r.id for update;
   if r.status<>'absent' then raise exception 'Esta reserva não tem falta para corrigir';end if;
   update public.guild_reservations set status='attended',peg_awarded=0,gold_awarded_cp=0,absent_at=null where id=r.id;
   target:=r.id;
 elsif a='level_up' then
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found or c.level>=20 or c.peg<thresholds[c.level+1] then raise exception 'Evolução indisponível';end if;
   update public.guild_characters set level=level+1 where id=c.id;target:=c.id;
 elsif a='item_create' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   insert into public.guild_items(name,description,category,price_cp,stock,discount) values(trim(b->>'name'),left(coalesce(b->>'description',''),5000),b->>'category',(b->>'price_cp')::bigint,(b->>'stock')::int,coalesce((b->>'discount')::int,0)) returning id into target;
 elsif a='item_offer' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   -- Opcional: estoque que a tela mostrou. A linha travada impede uma compra entre a conferência e a gravação.
   if b ? 'expected_stock' then
     select * into i from public.guild_items where id=(b->>'item_id')::uuid for update;
     if found and i.stock is distinct from (b->>'expected_stock')::int then raise exception 'O estoque mudou enquanto você editava. Confira o valor atual e tente de novo.';end if;
   end if;
   update public.guild_items set discount=(b->>'discount')::int,stock=(b->>'stock')::int where id=(b->>'item_id')::uuid returning id into target;
   if target is null then raise exception 'Item não encontrado';end if;
 elsif a='buy' then
   select * into i from public.guild_items where id=(b->>'item_id')::uuid for update;
   if not found or i.stock<1 then raise exception 'Item indisponível';end if;
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
   if not found then raise exception 'Personagem inválido';end if;
   amount:=(i.price_cp*(100-i.discount)+99)/100;
   if c.gold_cp<amount then raise exception 'Ouro insuficiente';end if;
   if (b->>'expected_price_cp')::bigint is distinct from amount then raise exception 'Preço alterado; atualize o mercado';end if;
   target:=gen_random_uuid();
   perform private.guild_ledger_reason('compra',target);
   update public.guild_characters set gold_cp=gold_cp-amount where id=c.id;
   perform private.guild_ledger_reason(null,null);
   update public.guild_items set stock=stock-1 where id=i.id;
   insert into public.guild_inventory(character_id,item_id,quantity) values(c.id,i.id,1) on conflict(character_id,item_id) do update set quantity=guild_inventory.quantity+1;
   insert into public.guild_purchases(id,owner_id,character_id,item_id,price_cp,refund_until) values(target,u,c.id,i.id,amount,case when private.guild_feature('purchase_refund') then now()+interval '24 hours' end);
 elsif a='purchase_refund' then
   if not private.guild_feature('purchase_refund') then raise exception 'A devolução de compras ainda não está disponível';end if;
   select * into bought from public.guild_purchases where id=(b->>'purchase_id')::uuid and owner_id=u;
   if not found then raise exception 'Compra não encontrada';end if;
   -- Mesma ordem de travas de "buy": item, personagem, compra.
   select * into i from public.guild_items where id=bought.item_id for update;
   select * into c from public.guild_characters where id=bought.character_id and owner_id=u for update;
   if not found then raise exception 'Personagem inválido';end if;
   select * into bought from public.guild_purchases where id=bought.id for update;
   if bought.refunded_at is not null then raise exception 'Esta compra já foi devolvida';end if;
   if bought.refund_until is null then raise exception 'Esta compra é anterior à regra de devolução';end if;
   if bought.refund_until<now() then raise exception 'O prazo de 24 horas para devolver esta compra terminou';end if;
   -- Sessão já iniciada cujo fim previsto passa da hora da compra: cobre a que começou depois
   -- e a que estava em andamento. Falta também conta; só reserva cancelada não.
   if exists(select 1 from public.guild_reservations res join public.guild_missions mis on mis.id=res.mission_id
      where res.character_id=c.id and res.status<>'canceled' and mis.starts_at<=now() and mis.starts_at+make_interval(mins=>mis.duration_minutes)>bought.created_at) then
     raise exception 'Esta compra não pode ser devolvida: % teve uma sessão durante ou depois dela',c.name;
   end if;
   delete from public.guild_inventory where character_id=c.id and item_id=i.id and quantity=1;
   if not found then
     update public.guild_inventory set quantity=quantity-1 where character_id=c.id and item_id=i.id;
     if not found then
       if exists(select 1 from public.guild_item_uses s where s.character_id=c.id and s.item_id=i.id and s.created_at>=bought.created_at) then raise exception 'Este item já foi usado e não pode ser devolvido';end if;
       raise exception 'O item não está mais na mochila de %',c.name;
     end if;
   end if;
   perform private.guild_ledger_reason('devolucao',bought.id);
   update public.guild_characters set gold_cp=gold_cp+bought.price_cp where id=c.id;
   perform private.guild_ledger_reason(null,null);
   -- No limite de estoque da tabela, a devolução vale e o estoque fica no limite.
   update public.guild_items set stock=least(stock+1,1000000) where id=i.id;
   update public.guild_purchases set refunded_at=now() where id=bought.id;
   target:=bought.id;
 elsif a='lore_create' then
   if role_name not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   insert into public.guild_lore(author_id,title,category,body,art) values(u,trim(b->>'title'),b->>'category',trim(b->>'body'),coalesce((b->>'art')::int,3)) returning id into target;
 elsif a='rumor_create' then
   insert into public.guild_rumors(author_id,title,body) values(u,trim(b->>'title'),trim(b->>'body')) returning id into target;
 elsif a='rumor_review' then
   if role_name<>'super_admin' then raise exception 'Somente Super ADM pode validar o cânone';end if;
   update public.guild_rumors set status=b->>'status' where id=(b->>'id')::uuid returning id into target;
   if target is null then raise exception 'Boato não encontrado';end if;
 else raise exception 'Operação desconhecida';end if;
 insert into public.guild_events(actor_id,action,target_id,detail) values(u,a,target,note);
 return jsonb_build_object('ok',true,'id',target);
end $function$;

-- 6. Ficha e fila de espera --------------------------------------------------
-- Cópia da definição do ciclo 7 (20261225131122); muda só "sheet_save" (PV atuais) e
-- "wait_join" (aceite e aviso de choque de horário).
CREATE OR REPLACE FUNCTION private.guild_extra(a text, b jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); target uuid; c public.guild_characters%rowtype; m public.guild_missions%rowtype; details jsonb; note text; missing text; warning text;
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 if a='sheet_save' then
   select * into c from public.guild_characters where id=(b->>'id')::uuid and owner_id=u for update;
   if not found then raise exception 'Personagem não encontrado';end if;
   details:=b->'details';
   perform private.guild_sheet_check(details);
   -- Só os PV atuais mudaram, para um número: a situação da revisão e o comentário ficam.
   update public.guild_characters set sheet_details=details,sheet_review=case when private.guild_feature('hp_no_review') and private.guild_only_hp(c.sheet_details,details) then c.sheet_review else 'pending' end where id=c.id;target:=c.id;
 elsif a='sheet_review' then
   if rn not in ('admin','super_admin','gm') then raise exception 'Acesso restrito';end if;
   select * into c from public.guild_characters where id=(b->>'id')::uuid for update;
   if found and c.owner_id=u then raise exception 'Você não pode revisar a ficha do próprio personagem';end if;
   if not found or (rn='gm' and not exists(select 1 from public.guild_reservations r join public.guild_missions assigned_mission on assigned_mission.id=r.mission_id where r.character_id=c.id and assigned_mission.gm_id=u and r.status in ('reserved','attended'))) then raise exception 'Ficha não disponível para revisão';end if;
   if b->>'status' not in ('approved','changes_requested') then raise exception 'Revisão inválida';end if;
   -- Opcional. Pedido de ajuste guarda o comentário na ficha; aprovação só o leva na mensagem.
   note:=nullif(btrim(b->>'comment',E' \t\r\n'),'');
   if length(note)>500 then raise exception 'O comentário da revisão vai até 500 caracteres';end if;
   update public.guild_characters set sheet_review=b->>'status',review_comment=case when b->>'status'='changes_requested' then note end where id=c.id;
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(c.owner_id,'sheet',private.guild_clip(case when b->>'status'='approved' then 'Seu registro de ficha foi aprovado.' else 'Seu mestre solicitou uma revisão da ficha.' end||coalesce(' Comentário: '||note,'')),c.id);
   target:=c.id;
 elsif a='wait_join' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for update;
   if found and m.gm_id=u then raise exception 'Você mestra este contrato';end if;
   if not found or m.status<>'open' or m.starts_at<=now() or m.booked<m.capacity then raise exception 'A lista de espera só está disponível para mesas lotadas';end if;
   if rn not in ('gm','admin','super_admin') then
     if private.guild_terms_missing(u) then raise exception 'Aceite as regras da Guilda e a política de privacidade antes de entrar na lista de espera';end if;
     -- Um encerramento simultâneo que registre uma falta entra antes ou depois, nunca no meio.
     perform 1 from public.profiles where id=u for no key update;
     perform 1 from public.guild_subscriptions where owner_id=u and status='active' for share;
     if not found then raise exception 'Assinatura inativa: regularize para fazer novas reservas';end if;
     if private.guild_absence_count(u)>=private.guild_absence_limit() then raise exception 'Você teve % ou mais faltas neste mês. Novas reservas voltam a partir de %.',private.guild_absence_limit(),to_char(private.guild_absence_release(),'DD/MM/YYYY');end if;
   end if;
   select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u;
   if not found or not private.guild_level_fits(m.session_level,m.band,c.level) then
     if c.id is null or m.session_level is null then raise exception 'Personagem incompatível';end if;
     raise exception 'Este contrato aceita personagens de nível %',private.guild_level_range(m.session_level,m.band);
   end if;
   if exists(select 1 from public.guild_reservations where mission_id=m.id and owner_id=u and status<>'canceled') then raise exception 'Você já possui uma reserva';end if;
   if exists(select 1 from public.guild_waitlist where mission_id=m.id and owner_id=u and status='waiting') then raise exception 'Você já está na lista de espera';end if;
   missing:=private.guild_sheet_missing(c.sheet_details);
   if missing is not null then raise exception 'A ficha de % ainda não está pronta para jogar. Falta preencher: %.',c.name,missing;end if;
   insert into public.guild_waitlist(mission_id,owner_id,character_id) values(m.id,u,c.id) returning id into target;
   -- A fila só avisa do choque de horário: a outra sessão ainda pode ser cancelada.
   if private.guild_feature('no_overlap') then warning:=private.guild_overlap(u,m.id);end if;
 elsif a='wait_leave' then
   update public.guild_waitlist set status='left' where id=(b->>'id')::uuid and owner_id=u and status='waiting' returning id into target;
   if target is null then raise exception 'Inscrição não encontrada';end if;
 elsif a='notifications_read' then
   update public.guild_notifications set read_at=now() where owner_id=u and read_at is null;
   return jsonb_build_object('ok',true);
 else raise exception 'Operação desconhecida';end if;
 insert into public.guild_events(actor_id,action,target_id) values(u,a,target);
 return jsonb_build_object('ok',true,'id',target)||case when warning is null then '{}'::jsonb else jsonb_build_object('warning',warning) end;
end $function$;

-- 7. Mensagem da desistência -------------------------------------------------
-- Cópia da definição do ciclo 7 (20261225131122); acrescenta a desistência.
create or replace function private.guild_reservation_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare title text; gold text; started boolean; this_month boolean; absences int; lim int:=private.guild_absence_limit();
begin
 select m.title,m.starts_at<=now(),private.guild_month(m.starts_at)=private.guild_month(now()) into title,started,this_month from public.guild_missions m where m.id=new.mission_id;
 if tg_op='INSERT' then
  update public.guild_waitlist set status='fulfilled' where mission_id=new.mission_id and owner_id=new.owner_id and status='waiting';
  insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reservation',left('Seu nome foi inscrito em '||title||'.',300),new.mission_id);
 elsif new.status is distinct from old.status then
  -- O jogador não cancela depois do início: aqui só chega a sessão que não aconteceu.
  if new.status='canceled' and started then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('A sessão de '||title||' não aconteceu e foi cancelada.'
    ||case when new.spent and new.cycle=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date then ' Seu crédito foi devolvido.' else '' end,300),new.mission_id);
  elsif new.status='canceled' and new.withdrawn_at is not null then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('Você desistiu de '||title||' e a vaga foi liberada.'||case when new.spent then ' O crédito desta reserva não volta.' else '' end,300),new.mission_id);
  elsif new.status='canceled' then insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'cancellation',left('Sua reserva em '||title||' foi cancelada.',300),new.mission_id);
  -- Só a correção ("absence_fix") leva de ausente a presente: não é recompensa.
  elsif old.status='absent' and new.status='attended' then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'notice',left('Sua falta em '||title||' foi corrigida: a presença está registrada.',300),new.mission_id);
  elsif new.status='attended' and new.peg_awarded=0 and new.gold_awarded_cp=0 then
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reward',left('Presença registrada em '||title||', sem recompensas.',300),new.character_id);
  elsif new.status='attended' then
   gold:=replace(to_char(new.gold_awarded_cp/100,'FM999,999,999,999,999,990'),',','.')
    ||case when new.gold_awarded_cp%100=0 then '' else ','||rtrim(to_char(new.gold_awarded_cp%100,'FM00'),'0') end;
   insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'reward',left('Recompensas registradas: '||new.peg_awarded||' PEG e '||gold||' PO em '||title||'.',300),new.character_id);
  elsif new.status='absent' then
   -- Sessão de outro mês, encerrada com atraso, não muda a contagem deste mês.
   if this_month then absences:=private.guild_absence_count(new.owner_id);end if;
   if absences=lim-1 then
    insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'notice',left('Falta registrada em '||title||'. É a '||absences||'ª neste mês: com mais uma, novas reservas ficam bloqueadas até '||to_char(private.guild_absence_release(),'DD/MM/YYYY')||'.',300),new.mission_id);
   elsif absences=lim then
    insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'notice',left('Falta registrada em '||title||'. É a '||absences||'ª neste mês: novas reservas voltam a partir de '||to_char(private.guild_absence_release(),'DD/MM/YYYY')||'. As que você já tem continuam valendo.',300),new.mission_id);
   -- Um aviso só por falta: este sai quando nenhum dos dois acima se aplica.
   else
    insert into public.guild_notifications(owner_id,kind,message,target_id) values(new.owner_id,'notice',left('Falta registrada em '||title||'.'||case when new.spent then ' O crédito desta reserva não volta.' else '' end||' Se foi engano, fale com a administração da Guilda.',300),new.mission_id);
   end if;
  end if;
 end if;
 return new;
end $$;

notify pgrst,'reload schema';
