-- Ciclo 19, ajustes pedidos pelo Guilherme em 28/12/2026. Aprovados, sem interruptor:
--   ledger_adjust  ADM e Super ADM lançam ouro e PEG à mão em qualquer personagem, fora de
--                  sessão, com motivo. O mestre (cargo 'gm') não lança.
--   Biblioteca     só o Super ADM cria e edita verbetes. A ADM continua lendo.
--   Mural          o nome de quem contou cada boato, para o mural da taverna.
--
-- Compatível com o front em produção: só acrescenta. Não recopia guild_action nem guild_edit:
-- a regra da Biblioteca entra por um gatilho na tabela, como no ciclo 17. Quem chama lore_create
-- e lore_edit sem ser ADM continua recebendo a recusa de antes; o ADM recebe a nova.
-- A linha 'ledger_adjust' em private.guild_features só mostra à tela que esta entrega chegou ao
-- banco: o servidor não a consulta.
-- Exige o ciclo 17 (20261226011359). A transação é controlada pelo executor.
-- Reversão:
--   drop trigger guild_lore_writer on public.guild_lore;
--   drop function public.guild_adjust(text,jsonb); drop function private.guild_adjust(text,jsonb);
--   drop function public.guild_rumor_authors(); drop function private.guild_rumor_authors();
--   drop function private.guild_lore_writer(); delete from private.guild_features where name='ledger_adjust';
-- Os lançamentos já feitos ficam no extrato, com o motivo.

-- Se uma tabela estiver ocupada, desiste logo em vez de parar o site; é só aplicar de novo.
set local lock_timeout='3s';

do $$
begin
 if to_regprocedure('private.guild_manage(text,jsonb)') is null
    or to_regprocedure('private.guild_gold_text(bigint)') is null
    or not exists(select 1 from pg_attribute where attrelid='public.guild_ledger'::regclass and attname='note' and not attisdropped) then
   raise exception 'Ciclo 19 não aplicado: falta a migração do ciclo 17 (20261226011359). Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_adjust(text,jsonb)') is not null
    or to_regprocedure('private.guild_rumor_authors()') is not null
    or exists(select 1 from private.guild_features where name='ledger_adjust') then
   raise exception 'Ciclo 19 não aplicado: as funções do ciclo 19 já existem neste banco. Nada foi alterado.';
 end if;
end $$;

insert into private.guild_features(name,enabled,enabled_at) values('ledger_adjust',true,now());

-- 1. Lançamento manual -------------------------------------------------------
-- Segue a correção de recompensa (ciclo 17): trava, motivo no extrato e mensagem ao dono.
-- Só trava o personagem: o encerramento e a compra também o travam, e nenhum dos dois espera
-- por outra trava depois dele que este lançamento segure.
create function private.guild_adjust(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); c public.guild_characters%rowtype;
 why text; dg bigint; dp int; detail text;
 thresholds int[]:=array[0,6,14,24,36,50,66,84,104,126,150,176,204,234,266,300,336,374,414,456];
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 if a is distinct from 'ledger_adjust' then raise exception 'Operação desconhecida';end if;
 if rn not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
 why:=btrim(coalesce(b->>'reason',''),E' \t\r\n');
 if length(why) not between 3 and 500 then raise exception 'Informe o motivo, de 3 a 500 caracteres';end if;
 -- Números inteiros: o ouro em centavos de PO. "12.5" em gold_cp é recusado pelo cast.
 if jsonb_typeof(coalesce(b->'gold_cp','0'::jsonb))<>'number' or jsonb_typeof(coalesce(b->'peg','0'::jsonb))<>'number' then
   raise exception 'Informe o ouro e o PEG em números';
 end if;
 dg:=coalesce((b->>'gold_cp')::bigint,0);dp:=coalesce((b->>'peg')::int,0);
 if dg not between -100000000 and 100000000 then raise exception 'O ouro de um lançamento vai de −1.000.000 a +1.000.000 PO';end if;
 if dp not between -456 and 456 then raise exception 'O PEG de um lançamento vai de −456 a +456';end if;
 if dg=0 and dp=0 then raise exception 'Informe quanto de ouro ou de PEG dar ou tirar';end if;
 select * into c from public.guild_characters where id=(b->>'character_id')::uuid;
 if not found then raise exception 'Personagem não encontrado';end if;
 if c.owner_id=u then raise exception 'Você não pode lançar ouro ou PEG no próprio personagem';end if;
 select * into c from public.guild_characters where id=c.id for update;
 -- Conferência opcional: o saldo que a tela mostrava.
 if (b ? 'expected_gold_cp' and (b->>'expected_gold_cp')::bigint is distinct from c.gold_cp)
    or (b ? 'expected_peg' and (b->>'expected_peg')::int is distinct from c.peg) then
   raise exception 'O saldo de % mudou enquanto você editava. Confira o valor atual e tente de novo.',c.name;
 end if;
 if c.gold_cp+dg<0 then raise exception '% tem %: não dá para tirar %',c.name,private.guild_gold_text(c.gold_cp),private.guild_gold_text(-dg);end if;
 if c.gold_cp+dg>100000000000 then raise exception 'O saldo de % passaria de 1.000.000.000 PO',c.name;end if;
 if c.peg+dp<0 then raise exception '% tem % PEG: não dá para tirar %',c.name,c.peg,-dp;end if;
 if dp<0 and c.peg+dp<thresholds[c.level] then
   raise exception '% já está no nível %, que pede % PEG, e ficaria com %. O nível não desce, então este lançamento não pode ser feito.',c.name,c.level,thresholds[c.level],c.peg+dp;
 end if;
 -- Como na recompensa: o PEG soma e a evolução continua sendo do jogador, pela ficha.
 perform private.guild_ledger_reason('ajuste',null);
 update public.guild_characters set peg=peg+dp,gold_cp=gold_cp+dg where id=c.id;
 perform private.guild_ledger_reason(null,null);
 -- O personagem está travado: a última linha do extrato dele é a que o gatilho acabou de gravar.
 update public.guild_ledger l set note=why where l.id=(select max(x.id) from public.guild_ledger x where x.character_id=c.id);
 detail:=concat_ws(' e ',
   case when dg>0 then '+'||private.guild_gold_text(dg) when dg<0 then '−'||private.guild_gold_text(-dg) end,
   case when dp>0 then '+'||dp||' PEG' when dp<0 then '−'||(-dp)||' PEG' end);
 insert into public.guild_notifications(owner_id,kind,message,target_id)
 values(c.owner_id,'reward',private.guild_clip('A Guilda fez um lançamento manual em '||c.name||': '||detail||'. Motivo: '||why),c.id);
 insert into public.guild_events(actor_id,action,target_id,detail) values(u,a,c.id,left(c.name||': '||detail||'. Motivo: '||why,500));
 return jsonb_build_object('ok',true,'id',c.id,'gold_cp',c.gold_cp+dg,'peg',c.peg+dp);
end $$;

-- 2. Biblioteca só do Super ADM ----------------------------------------------
-- Vale para lore_create, lore_edit e qualquer outro caminho com conta. Sem conta (migração,
-- painel do Supabase) não bloqueia, para não travar manutenção.
create function private.guild_lore_writer() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and private.guild_role() is distinct from 'super_admin' then
   raise exception 'Só o Super ADM escreve na Biblioteca. A administração continua lendo todos os verbetes.';
 end if;
 return coalesce(new,old);
end $$;
create trigger guild_lore_writer before insert or update or delete on public.guild_lore
 for each row execute function private.guild_lore_writer();

-- 3. Autores dos boatos ------------------------------------------------------
-- Só o nome de quem já contou algum boato, que é público para todo membro.
create function private.guild_rumor_authors() returns table(id uuid,display_name text)
 language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado' using errcode='42501';end if;
 return query select p.id,p.display_name from public.profiles p
   where exists(select 1 from public.guild_rumors r where r.author_id=p.id);
end $$;

-- 4. Permissões --------------------------------------------------------------
revoke all on function private.guild_adjust(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_adjust(text,jsonb) to authenticated;
revoke all on function private.guild_lore_writer() from public,anon,authenticated;
revoke all on function private.guild_rumor_authors() from public,anon,authenticated;
grant execute on function private.guild_rumor_authors() to authenticated;
create function public.guild_adjust(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_adjust(a,b)$$;
revoke all on function public.guild_adjust(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_adjust(text,jsonb) to authenticated;
create function public.guild_rumor_authors() returns table(id uuid,display_name text)
 language sql stable security invoker set search_path='' as $$select * from private.guild_rumor_authors()$$;
revoke all on function public.guild_rumor_authors() from public,anon,authenticated;
grant execute on function public.guild_rumor_authors() to authenticated;

notify pgrst,'reload schema';
