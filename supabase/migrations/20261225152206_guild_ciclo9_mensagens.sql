-- Ciclo 9, mensagens: duas funções prontas e DESLIGADAS, cada uma com o seu interruptor.
--   contract_chat  conversa do contrato, entre quem tem reserva e o mestre
--   support        chamados de suporte, entre quem abriu e a administração
-- Para ligar uma, só com o ok do Guilherme:
--   update private.guild_features set enabled=true,enabled_at=now() where name='contract_chat';
-- Para desligar (o que foi escrito fica guardado e volta ao ligar de novo):
--   update private.guild_features set enabled=false where name='contract_chat';
--
-- Compatível com o front em produção: só acrescenta, nenhuma função existente é copiada.
-- Independe da migração 20261225120000 (MFA). A transação é controlada pelo executor.
--
-- As tabelas guardam o identificador das contas; por isso ninguém as lê direto, nem com a
-- segurança por linha: só as funções abaixo respondem, sem conta, e-mail ou identificador.
-- Reversão: basta deixar tudo desligado.

do $$
begin
 if to_regprocedure('private.guild_player(text,jsonb)') is null or to_regclass('public.guild_terms') is null then
   raise exception 'Ciclo 9 não aplicado: falta a migração do ciclo 8 (20261225134935). Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_message(text,jsonb)') is not null or to_regclass('public.guild_chat_messages') is not null then
   raise exception 'Ciclo 9 não aplicado: as funções do ciclo 9 já existem neste banco. Nada foi alterado.';
 end if;
end $$;

insert into private.guild_features(name) values('contract_chat'),('support');

-- 1. Tabelas -----------------------------------------------------------------
-- client_key vem da tela, uma por envio: repetir a mesma não grava outra mensagem.
create table public.guild_chat_messages(
 id bigint generated always as identity primary key,
 mission_id uuid not null references public.guild_missions(id) on delete cascade,
 author_id uuid not null references public.profiles(id) on delete cascade,
 -- Com quem o autor estava inscrito ao escrever. Nulo: escrita pelo mestre do contrato.
 character_id uuid references public.guild_characters(id) on delete cascade,
 body text not null check(length(body) between 1 and 1000),
 client_key uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 deleted_at timestamptz,
 unique(author_id,client_key)
);
create index guild_chat_messages_mission on public.guild_chat_messages(mission_id,id desc);
-- Lido a cada consulta, para tirar das telas abertas o que foi apagado.
create index guild_chat_messages_deleted on public.guild_chat_messages(mission_id,id) where deleted_at is not null;
create index guild_chat_messages_character on public.guild_chat_messages(character_id);

create table public.guild_support_tickets(
 id uuid primary key default gen_random_uuid(),
 -- Número que a pessoa vê, e a posição na paginação.
 number bigint generated always as identity unique,
 owner_id uuid not null references public.profiles(id) on delete cascade,
 subject text not null check(length(subject) between 1 and 120),
 status text not null default 'open' check(status in ('open','closed')),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
create index guild_support_tickets_owner on public.guild_support_tickets(owner_id,number desc);
create table public.guild_support_messages(
 id bigint generated always as identity primary key,
 ticket_id uuid not null references public.guild_support_tickets(id) on delete cascade,
 -- Fica nulo se a conta de quem atendeu for excluída: a resposta continua no chamado.
 author_id uuid references public.profiles(id) on delete set null,
 from_staff boolean not null,
 body text not null check(length(body) between 1 and 4000),
 client_key uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 deleted_at timestamptz,
 unique(author_id,client_key)
);
create index guild_support_messages_ticket on public.guild_support_messages(ticket_id,id desc);
create index guild_support_messages_deleted on public.guild_support_messages(ticket_id,id) where deleted_at is not null;

do $$ declare t text; begin foreach t in array array['guild_chat_messages','guild_support_tickets','guild_support_messages'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
end loop;end $$;

-- 2. Regras internas ---------------------------------------------------------
-- O que quem chama pode na conversa: 'write', 'read' ou nulo. A administração não entra pelo
-- cargo: só se for o mestre do contrato ou tiver reserva nele.
create function private.guild_chat_access(mission uuid) returns text
 language sql stable security definer set search_path='' as $$
 select case when m.status='open' and (x.gm or x.booked='reserved') then 'write' when x.gm or x.booked is not null then 'read' end
 from public.guild_missions m cross join lateral (select
   m.gm_id=auth.uid() and private.guild_role() in ('gm','admin','super_admin') as gm,
   (select r.status from public.guild_reservations r where r.mission_id=m.id and r.owner_id=auth.uid() and r.status in ('reserved','attended','absent')) as booked) x
 where m.id=mission and private.guild_role() is not null
$$;
-- Dono do chamado ou administração.
create function private.guild_support_access(ticket_owner uuid) returns boolean
 language sql stable security definer set search_path='' as
 $$select coalesce(private.guild_role() in ('admin','super_admin') or (private.guild_role() is not null and ticket_owner=auth.uid()),false)$$;
-- Texto simples, aparado e dentro do limite. Só com espaço ou sinal invisível, conta como vazio;
-- junto de texto visível nada é retirado, porque emojis compostos usam U+200D e U+FE0F.
-- A lista é a mesma de "invisible" em src/lib/messages.ts.
create function private.guild_message_text(value jsonb,max_length int,label text) returns text
 language plpgsql immutable security definer set search_path='' as $$
declare v text:=btrim(value#>>'{}',E' \t\r\n');
begin
 if jsonb_typeof(value) is distinct from 'string' or v !~ '[^\u0001-\u0020\u007F-\u00A0\u00AD\u034F\u061C\u115F\u1160\u1680\u17B4\u17B5\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]' then raise exception 'Escreva %',label;end if;
 if length(v)>max_length then raise exception 'O limite é de % caracteres',max_length;end if;
 return v;
end $$;
-- Aviso sem repetir: quem ainda não leu o anterior, igual, não recebe outro. Quem chama segura
-- a trava do contrato ou do chamado, e por isso dois envios juntos não avisam em dobro.
create function private.guild_message_notice(recipient uuid,note text,target uuid) returns void
 language sql security definer set search_path='' as $$
 insert into public.guild_notifications(owner_id,kind,message,target_id)
 select recipient,'notice',private.guild_clip(note),target
 where not exists(select 1 from public.guild_notifications n where n.owner_id=recipient and n.kind='notice' and n.message=private.guild_clip(note) and n.target_id is not distinct from target and n.read_at is null)
$$;
revoke all on function private.guild_chat_access(uuid) from public,anon,authenticated;
revoke all on function private.guild_support_access(uuid) from public,anon,authenticated;
revoke all on function private.guild_message_text(jsonb,int,text) from public,anon,authenticated;
revoke all on function private.guild_message_notice(uuid,text,uuid) from public,anon,authenticated;

-- 3. Leitura -----------------------------------------------------------------
-- Página de 30, da mais nova para a mais antiga. "next" é o "before" da página seguinte.
-- "deleted" vem só na leitura mais nova (before nulo): os números de todas as apagadas da
-- conversa, para a tela apagá-las também nas páginas antigas que já abriu.
create function private.guild_chat(mission uuid,before bigint) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare access text; list jsonb; more boolean;
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 if not private.guild_feature('contract_chat') then raise exception 'Esta função ainda não está disponível';end if;
 access:=private.guild_chat_access(mission);
 if access is null then raise exception 'Só quem participa deste contrato vê a conversa';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'author',p.author,'from_gm',p.from_gm,'mine',p.mine,'body',p.body,'created_at',p.created_at,'deleted_at',p.deleted_at) order by p.id desc) filter(where p.n<=30),'[]'),count(*)>30 into list,more
 from (select x.id,coalesce(c.name,g.display_name) author,x.character_id is null from_gm,x.author_id=auth.uid() mine,case when x.deleted_at is null then x.body end body,x.created_at,x.deleted_at,row_number() over(order by x.id desc) n
   from public.guild_chat_messages x left join public.guild_characters c on c.id=x.character_id left join public.profiles g on g.id=x.author_id and x.character_id is null
   where x.mission_id=mission and (before is null or x.id<before) order by x.id desc limit 31) p;
 return jsonb_build_object('access',access,'messages',list,'next',case when more then list->-1->'id' end,
   'deleted',(select coalesce(jsonb_agg(x.id order by x.id),'[]') from public.guild_chat_messages x where before is null and x.mission_id=mission and x.deleted_at is not null));
end $$;

-- Os próprios chamados; a administração vê todos. O nome da conta só vai para a administração.
create function private.guild_support_tickets(state text,before bigint) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare staff boolean:=private.guild_role() in ('admin','super_admin'); list jsonb; more boolean;
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 if not private.guild_feature('support') then raise exception 'Esta função ainda não está disponível';end if;
 if state not in ('open','closed') then raise exception 'Situação inválida';end if;
 select coalesce(jsonb_agg(p.item order by p.number desc) filter(where p.n<=30),'[]'),count(*)>30 into list,more
 from (select t.number,row_number() over(order by t.number desc) n,private.guild_support_item(t) item
   from public.guild_support_tickets t where (staff or t.owner_id=auth.uid()) and (state is null or t.status=state) and (before is null or t.number<before) order by t.number desc limit 31) p;
 return jsonb_build_object('tickets',list,'next',case when more then list->-1->'number' end);
end $$;
-- "answered": a última mensagem não apagada é da administração.
create function private.guild_support_item(t public.guild_support_tickets) returns jsonb
 language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',t.id,'number',t.number,'subject',t.subject,'status',t.status,'mine',t.owner_id=auth.uid(),
   'author',case when private.guild_role() in ('admin','super_admin') then (select p.display_name from public.profiles p where p.id=t.owner_id) end,
   'answered',coalesce((select x.from_staff from public.guild_support_messages x where x.ticket_id=t.id and x.deleted_at is null order by x.id desc limit 1),false),
   'created_at',t.created_at,'updated_at',t.updated_at)
$$;
-- Para quem abriu, toda resposta é da "Administração", sem dizer qual conta respondeu.
create function private.guild_support_ticket(ticket uuid,before bigint) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare staff boolean:=private.guild_role() in ('admin','super_admin'); t public.guild_support_tickets%rowtype; list jsonb; more boolean;
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 if not private.guild_feature('support') then raise exception 'Esta função ainda não está disponível';end if;
 select * into t from public.guild_support_tickets where id=ticket;
 if not found or not private.guild_support_access(t.owner_id) then raise exception 'Chamado não encontrado';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'author',p.author,'from_staff',p.from_staff,'mine',p.mine,'body',p.body,'created_at',p.created_at,'deleted_at',p.deleted_at) order by p.id desc) filter(where p.n<=30),'[]'),count(*)>30 into list,more
 from (select x.id,case when x.from_staff and not staff then 'Administração' else coalesce(a.display_name,'Administração') end author,x.from_staff,coalesce(x.author_id=auth.uid(),false) mine,case when x.deleted_at is null then x.body end body,x.created_at,x.deleted_at,row_number() over(order by x.id desc) n
   from public.guild_support_messages x left join public.profiles a on a.id=x.author_id
   where x.ticket_id=t.id and (before is null or x.id<before) order by x.id desc limit 31) p;
 return jsonb_build_object('ticket',private.guild_support_item(t),'messages',list,'next',case when more then list->-1->'id' end,
   'deleted',(select coalesce(jsonb_agg(x.id order by x.id),'[]') from public.guild_support_messages x where before is null and x.ticket_id=t.id and x.deleted_at is not null));
end $$;
revoke all on function private.guild_chat(uuid,bigint) from public,anon,authenticated;
revoke all on function private.guild_support_tickets(text,bigint) from public,anon,authenticated;
revoke all on function private.guild_support_item(public.guild_support_tickets) from public,anon,authenticated;
revoke all on function private.guild_support_ticket(uuid,bigint) from public,anon,authenticated;
grant execute on function private.guild_chat(uuid,bigint) to authenticated;
grant execute on function private.guild_support_tickets(text,bigint) to authenticated;
grant execute on function private.guild_support_ticket(uuid,bigint) to authenticated;

-- 4. Ações -------------------------------------------------------------------
-- Nada vai para guild_events: a administração lê os eventos, e não deve saber quem conversa.
create function private.guild_message(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); staff boolean:=rn in ('admin','super_admin'); feature text; key uuid; txt text; title text; hero uuid; sent bigint;
 m public.guild_missions%rowtype; t public.guild_support_tickets%rowtype; c public.guild_chat_messages%rowtype; s public.guild_support_messages%rowtype;
 again constant text:='Esta chave de envio já foi usada em outra mensagem';
 fast constant text:='Muitas mensagens em pouco tempo. Espere um minuto e tente de novo.';
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 feature:=case when a in ('chat_send','chat_delete') then 'contract_chat' when a in ('support_open','support_reply','support_close','support_delete') then 'support' end;
 if feature is null then raise exception 'Operação desconhecida';end if;
 if not private.guild_feature(feature) then raise exception 'Esta função ainda não está disponível';end if;
 if a in ('chat_send','support_open','support_reply') then
   key:=(b->>'key')::uuid;
   if key is null then raise exception 'Envio sem chave: atualize a página e tente de novo';end if;
   if a='support_open' then title:=private.guild_message_text(b->'subject',120,'o assunto');end if;
   txt:=private.guild_message_text(b->'body',case when a='chat_send' then 1000 else 4000 end,'a mensagem');
 end if;
 -- Travas na ordem do resto do sistema: contrato (ou chamado) e depois a conta. A do contrato
 -- espera um cancelamento em andamento; a da conta põe em fila os envios da mesma pessoa.
 if a='chat_send' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for no key update;
   perform 1 from public.profiles where id=u for no key update;
   select * into c from public.guild_chat_messages where author_id=u and client_key=key;
   if found then
     if (c.mission_id,c.body) is distinct from (m.id,txt) then raise exception '%',again;end if;
     return jsonb_build_object('ok',true,'id',c.id);
   end if;
   if private.guild_chat_access(m.id) is null then raise exception 'Só quem participa deste contrato vê a conversa';end if;
   if private.guild_chat_access(m.id)<>'write' then raise exception 'Este contrato terminou: a conversa fica só para leitura';end if;
   if (select count(*) from public.guild_chat_messages x where x.author_id=u and x.created_at>clock_timestamp()-interval '1 minute')>=10 then raise exception '%',fast;end if;
   if m.gm_id<>u then select r.character_id into hero from public.guild_reservations r where r.mission_id=m.id and r.owner_id=u and r.status='reserved';end if;
   insert into public.guild_chat_messages(mission_id,author_id,character_id,body,client_key) values(m.id,u,hero,txt,key) returning id into sent;
   -- O mestre que perdeu o cargo não abre mais a conversa, e por isso não é avisado.
   perform private.guild_message_notice(p.id,'Há mensagens novas na conversa de '||m.title||'.',m.id)
   from (select g.id from public.profiles g where g.id=m.gm_id and g.role in ('gm','admin','super_admin') union select r.owner_id from public.guild_reservations r where r.mission_id=m.id and r.status='reserved') p where p.id<>u;
 elsif a='chat_delete' then
   select * into c from public.guild_chat_messages where id=(b->>'id')::bigint and author_id=u;
   if not found then raise exception 'Mensagem não encontrada';end if;
   perform 1 from public.guild_missions where id=c.mission_id for no key update;
   if private.guild_chat_access(c.mission_id) is null then raise exception 'Só quem participa deste contrato vê a conversa';end if;
   if private.guild_chat_access(c.mission_id)<>'write' then raise exception 'Este contrato terminou: a conversa fica só para leitura';end if;
   update public.guild_chat_messages set deleted_at=clock_timestamp() where id=c.id and deleted_at is null;
   sent:=c.id;
 elsif a='support_open' then
   perform 1 from public.profiles where id=u for no key update;
   select * into s from public.guild_support_messages where author_id=u and client_key=key;
   if found then
     select * into t from public.guild_support_tickets where id=s.ticket_id;
     if (t.owner_id,t.subject,s.body) is distinct from (u,title,txt) then raise exception '%',again;end if;
     return jsonb_build_object('ok',true,'id',t.id);
   end if;
   if (select count(*) from public.guild_support_tickets x where x.owner_id=u and x.created_at>clock_timestamp()-interval '24 hours')>=5 then raise exception 'Você já abriu 5 chamados nas últimas 24 horas. Continue por um deles.';end if;
   insert into public.guild_support_tickets(owner_id,subject) values(u,title) returning * into t;
   insert into public.guild_support_messages(ticket_id,author_id,from_staff,body,client_key) values(t.id,u,false,txt,key);
 elsif a in ('support_reply','support_close') then
   select * into t from public.guild_support_tickets where id=(b->>'ticket_id')::uuid for update;
   if not found or not private.guild_support_access(t.owner_id) then raise exception 'Chamado não encontrado';end if;
   if a='support_close' then
     if t.status='open' then
       update public.guild_support_tickets set status='closed',updated_at=clock_timestamp() where id=t.id;
       if t.owner_id<>u then perform private.guild_message_notice(t.owner_id,'Seu chamado nº '||t.number||' foi encerrado. Para reabrir, responda nele.',null);end if;
     end if;
     return jsonb_build_object('ok',true,'id',t.id);
   end if;
   perform 1 from public.profiles where id=u for no key update;
   select * into s from public.guild_support_messages where author_id=u and client_key=key;
   if found then
     if (s.ticket_id,s.body) is distinct from (t.id,txt) then raise exception '%',again;end if;
     return jsonb_build_object('ok',true,'id',s.id);
   end if;
   if t.status='closed' and t.owner_id<>u then raise exception 'Este chamado foi encerrado: só quem abriu pode reabrir';end if;
   if (select count(*) from public.guild_support_messages x where x.author_id=u and x.created_at>clock_timestamp()-interval '1 minute')>=10 then raise exception '%',fast;end if;
   insert into public.guild_support_messages(ticket_id,author_id,from_staff,body,client_key) values(t.id,u,t.owner_id<>u,txt,key) returning id into sent;
   update public.guild_support_tickets set status='open',updated_at=clock_timestamp() where id=t.id;
 else
   select x.* into s from public.guild_support_messages x join public.guild_support_tickets k on k.id=x.ticket_id where x.id=(b->>'id')::bigint and x.author_id=u and private.guild_support_access(k.owner_id);
   if not found then raise exception 'Mensagem não encontrada';end if;
   update public.guild_support_messages set deleted_at=clock_timestamp() where id=s.id and deleted_at is null;
   sent:=s.id;
 end if;
 -- Sem target_id: o site no ar trata o alvo de um aviso como contrato.
 if a in ('support_open','support_reply') then
   if t.owner_id=u then
     perform private.guild_message_notice(p.id,'O chamado nº '||t.number||' espera resposta da administração.',null) from public.profiles p where p.role in ('admin','super_admin') and p.id<>u;
   else
     perform private.guild_message_notice(t.owner_id,'A administração respondeu ao seu chamado nº '||t.number||': '||t.subject,null);
   end if;
 end if;
 return jsonb_build_object('ok',true,'id',case when a='support_open' then to_jsonb(t.id) else to_jsonb(sent) end);
end $$;
revoke all on function private.guild_message(text,jsonb) from public,anon,authenticated;
grant execute on function private.guild_message(text,jsonb) to authenticated;

-- 5. Versões públicas --------------------------------------------------------
create function public.guild_chat(mission uuid,before bigint default null) returns jsonb
 language sql stable security invoker set search_path='' as $$select private.guild_chat(mission,before)$$;
create function public.guild_support_tickets(state text default null,before bigint default null) returns jsonb
 language sql stable security invoker set search_path='' as $$select private.guild_support_tickets(state,before)$$;
create function public.guild_support_ticket(ticket uuid,before bigint default null) returns jsonb
 language sql stable security invoker set search_path='' as $$select private.guild_support_ticket(ticket,before)$$;
create function public.guild_message(a text,b jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.guild_message(a,b)$$;
revoke all on function public.guild_chat(uuid,bigint) from public,anon,authenticated;
revoke all on function public.guild_support_tickets(text,bigint) from public,anon,authenticated;
revoke all on function public.guild_support_ticket(uuid,bigint) from public,anon,authenticated;
revoke all on function public.guild_message(text,jsonb) from public,anon,authenticated;
grant execute on function public.guild_chat(uuid,bigint) to authenticated;
grant execute on function public.guild_support_tickets(text,bigint) to authenticated;
grant execute on function public.guild_support_ticket(uuid,bigint) to authenticated;
grant execute on function public.guild_message(text,jsonb) to authenticated;

notify pgrst,'reload schema';
