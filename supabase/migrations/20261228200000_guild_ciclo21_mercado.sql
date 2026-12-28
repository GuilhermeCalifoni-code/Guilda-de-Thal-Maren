-- Ciclo 21, mercado: venda, raridade e itens mágicos. Liga junto (interruptor "sell").
--   * "sell": o dono vende uma unidade guardada (não equipada) de um item da mochila. O balcão
--     paga private.guild_sell_percent() (50%) do que foi pago. Só contam as compras mais novas,
--     tantas quantas as unidades na mochila: usar ou descartar não deixa um preço antigo para
--     trás. Sem compra (presente, lançamento manual), do preço de catálogo sem promoção.
--     Compra que ainda pode ser devolvida pelo valor cheio não é vendida: a tela oferece
--     "Devolver".
--   * "item_import": ADM e Super ADM trazem um item do SRD 5.1 para o catálogo. A tela monta
--     nome, descrição, categoria e regras a partir dos dados do SRD que vêm com o site; aqui
--     tudo é conferido de novo, e o identificador do SRD não se repete no catálogo.
--   * Extrato com o motivo "venda"; compra vendida não é devolvida (gatilho na tabela, sem
--     recopiar guild_action).
--
-- Compatível com o front em produção: só acrescenta. A lista de motivos do extrato só cresce,
-- as colunas novas são opcionais, e guild_action, guild_gear e as demais não são recopiadas.
-- A transação é controlada pelo executor.
-- Para desligar a venda sem desfazer nada:
--   update private.guild_features set enabled=false where name='sell';

-- Se uma tabela estiver ocupada, desiste logo em vez de parar o site; é só aplicar de novo.
set local lock_timeout='3s';

do $$
begin
 if to_regprocedure('private.guild_gear(text,jsonb)') is null or to_regclass('public.guild_item_exits') is null
    or to_regprocedure('private.guild_item_effects_check(jsonb,text,boolean,boolean)') is null
    or not exists(select 1 from private.guild_features where name='gear') then
   raise exception 'Ciclo 21 não aplicado: falta a migração do ciclo 20 (20261228190000). Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_gold_text(bigint)') is null
    or not exists(select 1 from pg_attribute where attrelid='public.guild_purchases'::regclass and attname='item_name' and not attisdropped) then
   raise exception 'Ciclo 21 não aplicado: falta a migração do ciclo 17 (20261226011359). Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_trade(text,jsonb)') is not null
    or exists(select 1 from private.guild_features where name='sell')
    or exists(select 1 from pg_attribute where attrelid='public.guild_purchases'::regclass and attname='sold_at' and not attisdropped)
    or exists(select 1 from pg_attribute where attrelid='public.guild_items'::regclass and attname='srd_id' and not attisdropped) then
   raise exception 'Ciclo 21 não aplicado: a venda no mercado já existe neste banco. Nada foi alterado.';
 end if;
 -- A troca abaixo recria a lista inteira: só segue se ela for exatamente a do ciclo 6.
 if (select array_agg(t.v order by t.v) from pg_constraint k,
       lateral (select x[1] as v from regexp_matches(pg_get_constraintdef(k.oid),'''([^'']*)''','g') x) t
     where k.conrelid='public.guild_ledger'::regclass and k.contype='c' and k.conname='guild_ledger_kind_check')
    is distinct from array['ajuste','compra','devolucao','inicial','recompensa'] then
   raise exception 'Ciclo 21 não aplicado: a restrição guild_ledger_kind_check não é a esperada (cinco motivos). Nada foi alterado.';
 end if;
end $$;

insert into private.guild_features(name,enabled,enabled_at) values('sell',true,now());

-- 1. Colunas -----------------------------------------------------------------
-- reference_id em "venda": a saída da mochila (guild_item_exits.id).
-- Só acrescenta um motivo: as linhas de hoje continuam valendo; a conferência usa a trava leve.
alter table public.guild_ledger drop constraint guild_ledger_kind_check;
alter table public.guild_ledger add constraint guild_ledger_kind_check
 check(kind in ('inicial','recompensa','compra','devolucao','ajuste','venda')) not valid;
alter table public.guild_ledger validate constraint guild_ledger_kind_check;

-- Quando a compra foi vendida ao balcão. Vendida não volta pela devolução.
alter table public.guild_purchases add column sold_at timestamptz;
create index guild_purchases_open on public.guild_purchases(character_id,item_id,created_at) where refunded_at is null and sold_at is null;

-- Item trazido do SRD 5.1: o identificador não se repete no catálogo.
alter table public.guild_items add column srd_id text check(srd_id ~ '^[a-z0-9][a-z0-9_-]{0,59}$');
create unique index guild_items_srd_id on public.guild_items(srd_id) where srd_id is not null;

-- 2. Regras --------------------------------------------------------------------
-- Quanto o balcão paga, em porcentagem do valor de base. Pelo menos 45% de desconto: a
-- verificação recusa acima de 55. O front usa a mesma constante (src/lib/market.ts), e um teste
-- confere as duas.
create function private.guild_sell_percent() returns int
 language sql immutable security definer set search_path='' as $$select 50$$;

-- Compra vendida não é devolvida, por qualquer caminho: vale para o "purchase_refund" de hoje
-- sem recopiar guild_action. A exceção desfaz a devolução inteira.
create function private.guild_purchase_sold_guard() returns trigger
 language plpgsql set search_path='' as $$
begin
 if new.refunded_at is not null and old.refunded_at is null and new.sold_at is not null then
   raise exception 'Esta compra já foi vendida ao balcão e não pode ser devolvida';
 end if;
 if new.sold_at is not null and old.sold_at is null and new.refunded_at is not null then
   raise exception 'Esta compra já foi devolvida';
 end if;
 return new;
end $$;
create trigger guild_purchase_sold_guard before update of refunded_at,sold_at on public.guild_purchases
 for each row execute function private.guild_purchase_sold_guard();

-- 3. Ações do mercado --------------------------------------------------------
create function private.guild_trade(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); i public.guild_items%rowtype; c public.guild_characters%rowtype;
 inv public.guild_inventory%rowtype; bought public.guild_purchases%rowtype; base bigint; price bigint; exit_id uuid;
 target uuid; nm text; cat text; rar text; fx jsonb; cons boolean; mag boolean; att boolean; sid text; refund_on boolean;
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 if a is null or a not in ('sell','item_import') then raise exception 'Operação desconhecida';end if;

 if a='item_import' then
   if rn not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
   sid:=b->>'srd_id';nm:=btrim(coalesce(b->>'name',''));cat:=b->>'category';rar:=coalesce(b->>'rarity','comum');
   fx:=coalesce(b->'effects','{}'::jsonb);
   if sid is null or sid !~ '^[a-z0-9][a-z0-9_-]{0,59}$' then raise exception 'Identificador do SRD inválido';end if;
   if length(nm) not between 1 and 100 then raise exception 'O nome do item vai de 1 a 100 caracteres';end if;
   if cat is null or cat not in ('Armas','Armaduras','Consumíveis','Equipamentos','Itens mágicos','Materiais') then raise exception 'Categoria inválida';end if;
   if jsonb_typeof(b->'price_cp') is distinct from 'number' or (b->>'price_cp')::numeric<>trunc((b->>'price_cp')::numeric)
      or (b->>'price_cp')::numeric not between 1 and 100000000 then
     raise exception 'O preço vai de 0,01 a 1.000.000 PO';
   end if;
   if jsonb_typeof(b->'stock') is distinct from 'number' or (b->>'stock')::numeric<>trunc((b->>'stock')::numeric)
      or (b->>'stock')::numeric not between 0 and 1000000 then
     raise exception 'O estoque vai de 0 a 1.000.000';
   end if;
   if jsonb_typeof(b->'consumable') is distinct from 'boolean' or jsonb_typeof(b->'magic') is distinct from 'boolean' or jsonb_typeof(b->'attunement') is distinct from 'boolean' then
     raise exception 'Informe sim ou não em consumível, mágico e sintonia';
   end if;
   cons:=(b->>'consumable')::boolean;mag:=(b->>'magic')::boolean;att:=(b->>'attunement')::boolean;
   if rar not in ('comum','incomum','raro','muito raro','lendário','artefato') then raise exception 'Raridade inválida';end if;
   if att and not mag then raise exception 'Só item mágico pede sintonia';end if;
   if att and cons then raise exception 'Item consumível não pede sintonia';end if;
   if cat='Itens mágicos' and not mag then raise exception 'Item da categoria Itens mágicos é mágico';end if;
   if cat='Consumíveis' and not cons then raise exception 'Item da categoria Consumíveis se gasta';end if;
   perform private.guild_item_effects_check(fx,cat,cons,mag);
   if exists(select 1 from public.guild_items where srd_id=sid) then
     raise exception '% já está no catálogo',(select name from public.guild_items where srd_id=sid limit 1);
   end if;
   begin
     insert into public.guild_items(name,description,category,price_cp,stock,discount,consumable,rarity,magic,attunement,effects,srd_id)
     values(nm,left(coalesce(b->>'description',''),5000),cat,(b->>'price_cp')::bigint,(b->>'stock')::int,0,cons,rar,mag,att,fx,sid)
     returning id into target;
   exception when unique_violation then
     -- Duas importações ao mesmo tempo: a segunda espera a primeira e é recusada aqui.
     raise exception '% já está no catálogo',nm;
   end;
   insert into public.guild_events(actor_id,action,target_id,detail) values(u,a,target,left('Importado do SRD 5.1: '||nm||', '||private.guild_gold_text((b->>'price_cp')::bigint),500));
   return jsonb_build_object('ok',true,'id',target);
 end if;

 -- Venda ao balcão.
 if not private.guild_feature('sell') then raise exception 'A venda no mercado ainda não está disponível';end if;
 -- Mesma ordem de travas de "buy", "purchase_refund" e da mochila: item, personagem, mochila, compra.
 select * into i from public.guild_items where id=(b->>'item_id')::uuid for update;
 if not found then raise exception 'Item não encontrado';end if;
 select * into c from public.guild_characters where id=(b->>'character_id')::uuid and owner_id=u for update;
 if not found then raise exception 'Personagem não encontrado';end if;
 select * into inv from public.guild_inventory where character_id=c.id and item_id=i.id for update;
 if not found then raise exception 'Este item não está na mochila de %',c.name;end if;
 -- Sai primeiro uma unidade guardada; o que está no corpo não vai ao balcão.
 if inv.quantity-inv.equipped<1 then raise exception 'Desequipe antes de vender: % está no corpo de %',i.name,c.name;end if;

 -- Contam as compras em aberto mais novas, uma por unidade na mochila: a de um item já usado ou
 -- descartado não serve de base para o que foi comprado depois, mais barato. Entre elas, sai
 -- primeiro a mais antiga cujo prazo de devolução já passou (ou que nunca teve prazo).
 refund_on:=private.guild_feature('purchase_refund');
 select * into bought from public.guild_purchases p
 where p.id in (select q.id from public.guild_purchases q where q.character_id=c.id and q.item_id=i.id and q.refunded_at is null and q.sold_at is null
     order by q.created_at desc,q.id desc limit inv.quantity)
   and not (refund_on and p.refund_until is not null and p.refund_until>now())
 order by p.created_at,p.id limit 1 for update;
 if found then
   base:=bought.price_cp;
 else
   if refund_on and exists(select 1 from public.guild_purchases p where p.character_id=c.id and p.item_id=i.id
        and p.refunded_at is null and p.sold_at is null and p.refund_until>now()) then
     raise exception 'Esta compra ainda pode ser devolvida pelo valor cheio — use Devolver';
   end if;
   -- Presente ou lançamento manual: o preço de catálogo, sem promoção nem desconto.
   base:=i.price_cp;
 end if;
 price:=(base*private.guild_sell_percent())/100;
 if (b->>'expected_gold_cp')::bigint is distinct from price then
   raise exception 'O valor de venda mudou: o balcão agora paga %. Confira e tente de novo.',private.guild_gold_text(price);
 end if;

 exit_id:=gen_random_uuid();
 perform private.guild_ledger_reason('venda',exit_id);
 update public.guild_characters set gold_cp=gold_cp+price where id=c.id;
 perform private.guild_ledger_reason(null,null);
 -- No limite de estoque da tabela, a venda vale e o estoque fica no limite.
 update public.guild_items set stock=least(stock+1,1000000) where id=i.id;
 if bought.id is not null then update public.guild_purchases set sold_at=now() where id=bought.id;end if;
 if inv.quantity=1 then
   delete from public.guild_inventory where character_id=c.id and item_id=i.id;
 else
   update public.guild_inventory set quantity=quantity-1 where character_id=c.id and item_id=i.id;
 end if;
 insert into public.guild_item_exits(id,character_id,owner_id,item_id,kind,purchase_id,gold_cp) values(exit_id,c.id,u,i.id,'venda',bought.id,price);
 insert into public.guild_events(actor_id,action,target_id,detail) values(u,a,i.id,left(c.name||' vendeu '||i.name||' por '||private.guild_gold_text(price),500));
 insert into public.guild_notifications(owner_id,kind,message,target_id)
 values(u,'purchase',left('O comerciante comprou '||i.name||' de '||c.name||' por '||private.guild_gold_text(price)||'.',300),c.id);
 return jsonb_build_object('ok',true,'id',exit_id,'gold_cp',price);
end $$;

-- 4. Permissões --------------------------------------------------------------
revoke all on function private.guild_sell_percent() from public,anon,authenticated;
revoke all on function private.guild_purchase_sold_guard() from public,anon,authenticated;
revoke all on function private.guild_trade(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_trade(text,jsonb) to authenticated;

create function public.guild_trade(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_trade(a,b)$$;
revoke all on function public.guild_trade(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_trade(text,jsonb) to authenticated;

notify pgrst,'reload schema';
