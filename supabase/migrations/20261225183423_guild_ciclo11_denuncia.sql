-- Ciclo 11, denúncia na conversa do contrato: função pronta e DESLIGADA.
--   chat_complaints  quem participou da conversa denuncia; a administração lê só aquela conversa
-- A denúncia só abre com contract_chat e support também ligados. Para ligar, só com o ok do
-- Guilherme, com as telas do ciclo 11 no ar, e ANTES de contract_chat:
--   update private.guild_features set enabled=true,enabled_at=now() where name='chat_complaints';
-- Para desligar (o que foi denunciado e o registro de leitura ficam guardados):
--   update private.guild_features set enabled=false where name='chat_complaints';
--
-- Regras:
--   * A administração lê a conversa enquanto o chamado da denúncia está aberto. Encerrado, o
--     motivo do acesso acabou; se quem denunciou reabre, o acesso volta.
--   * Quem participou do contrato (o mestre, ou quem teve reserva, mesmo cancelada) denuncia,
--     e nunca atende: ADM que participou não vê que a denúncia existe nem quem a fez.
--   * Sem outro ADM para atender, a denúncia fica guardada e "staffed" vem falso só para quem
--     denunciou. Quando houver outro ADM, ele a encontra na lista de chamados.
--   * Cada leitura fica registrada, uma linha por pessoa, denúncia e período de 15 minutos. São
--     dois pedidos: "complaint_read" grava o registro e não devolve conteúdo; só depois de ele
--     confirmado, e por 15 minutos, guild_complaint_chat entrega a conversa.
--
-- Compatível com o front em produção: só acrescenta (o chamado ganha os campos "complaint"
-- e "author_email").
-- Independe da migração 20261225120000 (MFA). A transação é controlada pelo executor.
-- Reversão: basta deixar desligado. Não reaplique as funções do ciclo 9 se já houver denúncia:
-- elas a mostrariam a toda a administração.

-- Se uma tabela estiver ocupada, desiste logo em vez de parar o site; é só aplicar de novo.
set local lock_timeout='3s';

do $$
begin
 if to_regprocedure('private.guild_message(text,jsonb)') is null then
   raise exception 'Ciclo 11 não aplicado: falta a migração do ciclo 9 (20261225152206). Nada foi alterado.';
 end if;
 if to_regprocedure('private.guild_promotion(text,jsonb)') is null then
   raise exception 'Ciclo 11 não aplicado: falta a migração do ciclo 10 (20261225152412). Nada foi alterado.';
 end if;
 if to_regclass('public.guild_complaints') is not null then
   raise exception 'Ciclo 11 não aplicado: as denúncias já existem neste banco. Nada foi alterado.';
 end if;
end $$;

insert into private.guild_features(name) values('chat_complaints');

-- 1. Tabelas -----------------------------------------------------------------
-- Sem "on delete cascade": denúncia e registro impedem que se exclua aquilo que provam.
create table public.guild_complaints(
 ticket_id uuid primary key references public.guild_support_tickets(id),
 mission_id uuid not null references public.guild_missions(id),
 message_id bigint references public.guild_chat_messages(id),
 created_at timestamptz not null default clock_timestamp()
);
create index guild_complaints_mission on public.guild_complaints(mission_id);
create index guild_complaints_message on public.guild_complaints(message_id);
-- "period" é o começo do período de 15 minutos: a chave única agrupa sem trava e sem alterar linha.
create table public.guild_complaint_reads(
 id bigint generated always as identity primary key,
 ticket_id uuid not null references public.guild_complaints(ticket_id),
 reader_id uuid not null references public.profiles(id),
 period timestamptz not null,
 read_at timestamptz not null default clock_timestamp(),
 -- Transação que gravou a linha: a leitura só aceita registro de outra, já confirmada.
 recorded_by xid8 not null default pg_current_xact_id(),
 unique(ticket_id,reader_id,period)
);
create index guild_complaint_reads_reader on public.guild_complaint_reads(reader_id);
do $$ declare t text; begin foreach t in array array['guild_complaints','guild_complaint_reads'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
end loop;end $$;
create function private.guild_complaint_reads_frozen() returns trigger
 language plpgsql security definer set search_path='' as
 $$begin raise exception 'O registro de leitura não pode ser alterado nem apagado';end $$;
create trigger guild_complaint_reads_frozen before update or delete on public.guild_complaint_reads for each row execute function private.guild_complaint_reads_frozen();
create trigger guild_complaint_reads_kept before truncate on public.guild_complaint_reads for each statement execute function private.guild_complaint_reads_frozen();

-- 2. Regras internas ---------------------------------------------------------
-- Participou da conversa: mestre do contrato ou quem teve reserva, em qualquer situação. Fila
-- de espera não conta. O mestre não muda e reserva não se apaga, então isso nunca deixa de valer.
create function private.guild_complaint_party(mission uuid,account uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.guild_missions m where m.id=mission and m.gm_id=account)
   or exists(select 1 from public.guild_reservations r where r.mission_id=mission and r.owner_id=account)
$$;
-- O chamado é uma denúncia sobre uma conversa de que a conta participou.
create function private.guild_complaint_conflict(ticket uuid,account uuid) returns boolean
 language sql stable security definer set search_path='' as
 $$select exists(select 1 from public.guild_complaints x where x.ticket_id=ticket and private.guild_complaint_party(x.mission_id,account))$$;
-- Quem chama atende este chamado como administração.
create function private.guild_ticket_staff(ticket uuid) returns boolean
 language sql stable security definer set search_path='' as
 $$select coalesce(private.guild_role() in ('admin','super_admin'),false) and not private.guild_complaint_conflict(ticket,auth.uid())$$;
create function private.guild_ticket_access(ticket uuid,ticket_owner uuid) returns boolean
 language sql stable security definer set search_path='' as
 $$select private.guild_support_access(ticket_owner) and (ticket_owner=auth.uid() or private.guild_ticket_staff(ticket))$$;
-- Existe conta da administração, não suspensa, que possa atender.
create function private.guild_complaint_staffed(ticket uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p join auth.users a on a.id=p.id
   where p.role in ('admin','super_admin') and (a.banned_until is null or a.banned_until<=now()) and not private.guild_complaint_conflict(ticket,p.id))
$$;
-- Nulo em chamado comum. Só chega a quem já pode ler o chamado.
create function private.guild_complaint_item(t public.guild_support_tickets) returns jsonb
 language sql stable security definer set search_path='' as $$
 select jsonb_build_object('mission_id',m.id,'mission',m.title,'message_id',x.message_id,'staffed',private.guild_complaint_staffed(t.id),
   'can_read',t.status='open' and private.guild_feature('chat_complaints') and private.guild_ticket_staff(t.id))
 from public.guild_complaints x join public.guild_missions m on m.id=x.mission_id where x.ticket_id=t.id
$$;
-- Só para a administração: com a conta de quem escreveu e com o texto apagado, a qualquer tempo.
create function private.guild_complaint_message(x public.guild_chat_messages,reported bigint) returns jsonb
 language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',x.id,'author',coalesce((select c.name from public.guild_characters c where c.id=x.character_id),p.display_name),'account',p.display_name,'account_email',a.email,
   'from_gm',x.character_id is null,'mine',false,'body',x.body,'created_at',x.created_at,'deleted_at',x.deleted_at,'reported',x.id is not distinct from reported)
 from public.profiles p join auth.users a on a.id=p.id where p.id=x.author_id
$$;

-- 3. Leitura pela administração ----------------------------------------------
-- Até quando vale o registro de leitura de quem chama; nulo se nunca houve. Com "confirmed", só
-- conta o de outra transação: as linhas de outra só aparecem depois de confirmadas, e as desta
-- ainda podem ser desfeitas. A hora sozinha não distinguiria as duas.
create function private.guild_complaint_until(ticket uuid,confirmed boolean) returns timestamptz
 language sql stable security definer set search_path='' as $$
 select max(r.read_at)+interval '15 minutes' from public.guild_complaint_reads r
 where r.ticket_id=ticket and r.reader_id=auth.uid() and (not confirmed or r.recorded_by is distinct from pg_current_xact_id_if_assigned())
$$;
-- A denúncia que quem chama pode ler agora, ou o motivo da recusa.
create function private.guild_complaint_open(ticket uuid) returns public.guild_complaints
 language plpgsql stable security definer set search_path='' as $$
declare t public.guild_support_tickets%rowtype; x public.guild_complaints%rowtype;
begin
 select * into t from public.guild_support_tickets k where k.id=ticket and private.guild_ticket_staff(k.id);
 if not found then raise exception 'Chamado não encontrado';end if;
 select * into x from public.guild_complaints k where k.ticket_id=t.id;
 if not found then raise exception 'Este chamado não é uma denúncia';end if;
 if t.status<>'open' then raise exception 'Esta denúncia foi encerrada: a conversa não pode mais ser lida';end if;
 return x;
end $$;
-- Não grava nada. Página de 30, como na conversa. "erased" traz as apagadas da conversa, só na
-- leitura mais nova, para marcar as páginas antigas já abertas.
create function private.guild_complaint_chat(ticket uuid,before bigint) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare t public.guild_support_tickets%rowtype; x public.guild_complaints%rowtype; list jsonb; more boolean; valid_until timestamptz;
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 if not private.guild_feature('chat_complaints') or not private.guild_feature('support') then raise exception 'Esta função ainda não está disponível';end if;
 x:=private.guild_complaint_open(ticket);
 valid_until:=private.guild_complaint_until(x.ticket_id,true);
 if valid_until is null or valid_until<=clock_timestamp() then raise exception 'Registre a leitura para abrir esta conversa';end if;
 select * into t from public.guild_support_tickets k where k.id=x.ticket_id;
 select coalesce(jsonb_agg(p.item order by p.id desc) filter(where p.n<=30),'[]'),count(*)>30 into list,more
 from (select c.id,row_number() over(order by c.id desc) n,private.guild_complaint_message(c,x.message_id) item
   from public.guild_chat_messages c where c.mission_id=x.mission_id and (before is null or c.id<before) order by c.id desc limit 31) p;
 return jsonb_build_object('ticket',private.guild_support_item(t),'until',valid_until,'messages',list,'next',case when more then list->-1->'id' end,
   'reported',(select private.guild_complaint_message(c,c.id) from public.guild_chat_messages c where c.id=x.message_id),
   'erased',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'deleted_at',c.deleted_at) order by c.id),'[]') from public.guild_chat_messages c where before is null and c.mission_id=x.mission_id and c.deleted_at is not null));
end $$;
-- Quem leu e quando, de uma denúncia ou de todas. Quem participou da conversa não vê as dela.
create function private.guild_complaint_reads(ticket uuid,before bigint) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare list jsonb; more boolean;
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 if private.guild_role() not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
 if not private.guild_feature('chat_complaints') then raise exception 'Esta função ainda não está disponível';end if;
 select coalesce(jsonb_agg(p.item order by p.id desc) filter(where p.n<=30),'[]'),count(*)>30 into list,more
 from (select r.id,row_number() over(order by r.id desc) n,jsonb_build_object('id',r.id,'reader',a.display_name,'reader_email',l.email,'mine',r.reader_id=auth.uid(),'read_at',r.read_at,'ticket_id',k.id,'number',k.number,'mission',m.title) item
   from public.guild_complaint_reads r join public.guild_support_tickets k on k.id=r.ticket_id join public.guild_complaints x on x.ticket_id=k.id join public.guild_missions m on m.id=x.mission_id join public.profiles a on a.id=r.reader_id join auth.users l on l.id=a.id
   where (ticket is null or k.id=ticket) and private.guild_ticket_staff(k.id) and (before is null or r.id<before) order by r.id desc limit 31) p;
 return jsonb_build_object('reads',list,'next',case when more then list->-1->'id' end);
end $$;

-- 4. Chamados e ações --------------------------------------------------------
-- Cópias das definições do ciclo 9 (20261225152206). Muda quem é administração em cada chamado,
-- os campos "complaint" e "author_email" (identifica a conta mesmo que a pessoa troque de nome;
-- só para a administração), e em guild_message as ações "chat_complaint" e "complaint_read" e quem é avisado.
create or replace function private.guild_support_item(t public.guild_support_tickets) returns jsonb
 language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',t.id,'number',t.number,'subject',t.subject,'status',t.status,'mine',t.owner_id=auth.uid(),
   'author',case when private.guild_ticket_staff(t.id) then (select p.display_name from public.profiles p where p.id=t.owner_id) end,
   'answered',coalesce((select x.from_staff from public.guild_support_messages x where x.ticket_id=t.id and x.deleted_at is null order by x.id desc limit 1),false),
   'created_at',t.created_at,'updated_at',t.updated_at,'complaint',private.guild_complaint_item(t),
   'author_email',case when private.guild_ticket_staff(t.id) then (select a.email from auth.users a where a.id=t.owner_id) end)
$$;
create or replace function private.guild_support_tickets(state text,before bigint) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare staff boolean:=private.guild_role() in ('admin','super_admin'); list jsonb; more boolean;
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 if not private.guild_feature('support') then raise exception 'Esta função ainda não está disponível';end if;
 if state not in ('open','closed') then raise exception 'Situação inválida';end if;
 select coalesce(jsonb_agg(p.item order by p.number desc) filter(where p.n<=30),'[]'),count(*)>30 into list,more
 from (select t.number,row_number() over(order by t.number desc) n,private.guild_support_item(t) item
   from public.guild_support_tickets t where (t.owner_id=auth.uid() or (staff and private.guild_ticket_staff(t.id))) and (state is null or t.status=state) and (before is null or t.number<before) order by t.number desc limit 31) p;
 return jsonb_build_object('tickets',list,'next',case when more then list->-1->'number' end);
end $$;
create or replace function private.guild_support_ticket(ticket uuid,before bigint) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare staff boolean:=private.guild_ticket_staff(ticket); t public.guild_support_tickets%rowtype; list jsonb; more boolean;
begin
 if auth.uid() is null or private.guild_role() is null then raise exception 'Acesso não autorizado';end if;
 if not private.guild_feature('support') then raise exception 'Esta função ainda não está disponível';end if;
 select * into t from public.guild_support_tickets where id=ticket;
 if not found or not private.guild_ticket_access(t.id,t.owner_id) then raise exception 'Chamado não encontrado';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'author',p.author,'from_staff',p.from_staff,'mine',p.mine,'body',p.body,'created_at',p.created_at,'deleted_at',p.deleted_at) order by p.id desc) filter(where p.n<=30),'[]'),count(*)>30 into list,more
 from (select x.id,case when x.from_staff and not staff then 'Administração' else coalesce(a.display_name,'Administração') end author,x.from_staff,coalesce(x.author_id=auth.uid(),false) mine,case when x.deleted_at is null then x.body end body,x.created_at,x.deleted_at,row_number() over(order by x.id desc) n
   from public.guild_support_messages x left join public.profiles a on a.id=x.author_id
   where x.ticket_id=t.id and (before is null or x.id<before) order by x.id desc limit 31) p;
 return jsonb_build_object('ticket',private.guild_support_item(t),'messages',list,'next',case when more then list->-1->'id' end,
   'deleted',(select coalesce(jsonb_agg(x.id order by x.id),'[]') from public.guild_support_messages x where before is null and x.ticket_id=t.id and x.deleted_at is not null));
end $$;
create or replace function private.guild_message(a text,b jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rn text:=private.guild_role(); staff boolean:=rn in ('admin','super_admin'); feature text; key uuid; txt text; title text; hero uuid; sent bigint;
 m public.guild_missions%rowtype; t public.guild_support_tickets%rowtype; c public.guild_chat_messages%rowtype; s public.guild_support_messages%rowtype;
 again constant text:='Esta chave de envio já foi usada em outra mensagem';
 fast constant text:='Muitas mensagens em pouco tempo. Espere um minuto e tente de novo.';
begin
 if u is null or rn is null then raise exception 'Acesso não autorizado';end if;
 feature:=case when a in ('chat_send','chat_delete') then 'contract_chat' when a in ('support_open','support_reply','support_close','support_delete') then 'support' when a in ('chat_complaint','complaint_read') then 'chat_complaints' end;
 if feature is null then raise exception 'Operação desconhecida';end if;
 if not private.guild_feature(feature) or (a='chat_complaint' and not private.guild_feature('contract_chat')) or (feature='chat_complaints' and not private.guild_feature('support')) then raise exception 'Esta função ainda não está disponível';end if;
 if a in ('chat_send','support_open','support_reply') then
   key:=(b->>'key')::uuid;
   if key is null then raise exception 'Envio sem chave: atualize a página e tente de novo';end if;
   if a='support_open' then title:=private.guild_message_text(b->'subject',120,'o assunto');end if;
   txt:=private.guild_message_text(b->'body',case when a='chat_send' then 1000 else 4000 end,'a mensagem');
 elsif a='chat_complaint' then
   key:=(b->>'key')::uuid;
   if key is null then raise exception 'Envio sem chave: atualize a página e tente de novo';end if;
   txt:=private.guild_message_text(b->'reason',4000,'o motivo');
 end if;
 -- Só registra: quem lê a conversa é guild_complaint_chat, em outro pedido.
 if a='complaint_read' then
   t.id:=(private.guild_complaint_open((b->>'ticket_id')::uuid)).ticket_id;
   insert into public.guild_complaint_reads(ticket_id,reader_id,period) values(t.id,u,date_bin('15 minutes',clock_timestamp(),'2000-01-01 00:00+00')) on conflict do nothing;
   return jsonb_build_object('ok',true,'until',private.guild_complaint_until(t.id,false));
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
 elsif a='chat_complaint' then
   select * into m from public.guild_missions where id=(b->>'mission_id')::uuid for no key update;
   perform 1 from public.profiles where id=u for no key update;
   select * into s from public.guild_support_messages where author_id=u and client_key=key;
   if found then
     if s.body<>txt or not exists(select 1 from public.guild_complaints x where x.ticket_id=s.ticket_id and x.mission_id=m.id and x.message_id is not distinct from (b->>'message_id')::bigint) then raise exception '%',again;end if;
     return jsonb_build_object('ok',true,'id',s.ticket_id,'staffed',private.guild_complaint_staffed(s.ticket_id));
   end if;
   if m.id is null or not private.guild_complaint_party(m.id,u) then raise exception 'Só quem participou deste contrato denuncia a conversa';end if;
   if b->>'message_id' is not null then
     select * into c from public.guild_chat_messages where id=(b->>'message_id')::bigint and mission_id=m.id;
     if not found then raise exception 'Mensagem não encontrada';end if;
     if c.author_id=u then raise exception 'Escolha a mensagem de outra pessoa';end if;
   end if;
   if (select count(*) from public.guild_complaints x join public.guild_support_tickets k on k.id=x.ticket_id where k.owner_id=u and x.created_at>clock_timestamp()-interval '24 hours')>=5 then raise exception 'Você já fez 5 denúncias nas últimas 24 horas. Continue por um dos chamados.';end if;
   insert into public.guild_support_tickets(owner_id,subject) values(u,left('Denúncia na conversa de '||m.title,120)) returning * into t;
   insert into public.guild_complaints(ticket_id,mission_id,message_id) values(t.id,m.id,c.id);
   insert into public.guild_support_messages(ticket_id,author_id,from_staff,body,client_key) values(t.id,u,false,txt,key);
 elsif a in ('support_reply','support_close') then
   select * into t from public.guild_support_tickets where id=(b->>'ticket_id')::uuid for update;
   if not found or not private.guild_ticket_access(t.id,t.owner_id) then raise exception 'Chamado não encontrado';end if;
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
   select x.* into s from public.guild_support_messages x join public.guild_support_tickets k on k.id=x.ticket_id where x.id=(b->>'id')::bigint and x.author_id=u and private.guild_ticket_access(k.id,k.owner_id);
   if not found then raise exception 'Mensagem não encontrada';end if;
   update public.guild_support_messages set deleted_at=clock_timestamp() where id=s.id and deleted_at is null;
   sent:=s.id;
 end if;
 -- Sem target_id: o site no ar trata o alvo de um aviso como contrato.
 if a in ('support_open','support_reply','chat_complaint') then
   if t.owner_id=u then
     perform private.guild_message_notice(p.id,'O chamado nº '||t.number||' espera resposta da administração.',null) from public.profiles p where p.role in ('admin','super_admin') and p.id<>u and not private.guild_complaint_conflict(t.id,p.id);
   else
     perform private.guild_message_notice(t.owner_id,'A administração respondeu ao seu chamado nº '||t.number||': '||t.subject,null);
   end if;
 end if;
 if a='chat_complaint' then return jsonb_build_object('ok',true,'id',t.id,'staffed',private.guild_complaint_staffed(t.id));end if;
 return jsonb_build_object('ok',true,'id',case when a='support_open' then to_jsonb(t.id) else to_jsonb(sent) end);
end $$;

do $$ declare f text; begin
 foreach f in array array['guild_complaint_reads_frozen()','guild_complaint_party(uuid,uuid)','guild_complaint_conflict(uuid,uuid)','guild_ticket_staff(uuid)','guild_ticket_access(uuid,uuid)','guild_complaint_staffed(uuid)','guild_complaint_item(public.guild_support_tickets)','guild_complaint_message(public.guild_chat_messages,bigint)','guild_complaint_until(uuid,boolean)','guild_complaint_open(uuid)','guild_complaint_chat(uuid,bigint)','guild_complaint_reads(uuid,bigint)'] loop
   execute 'revoke all on function private.'||f||' from public,anon,authenticated';
 end loop;end $$;
grant execute on function private.guild_complaint_chat(uuid,bigint) to authenticated;
grant execute on function private.guild_complaint_reads(uuid,bigint) to authenticated;

-- 5. Versões públicas --------------------------------------------------------
create function public.guild_complaint_chat(ticket uuid,before bigint default null) returns jsonb
 language sql stable security invoker set search_path='' as $$select private.guild_complaint_chat(ticket,before)$$;
create function public.guild_complaint_reads(ticket uuid default null,before bigint default null) returns jsonb
 language sql stable security invoker set search_path='' as $$select private.guild_complaint_reads(ticket,before)$$;
revoke all on function public.guild_complaint_chat(uuid,bigint) from public,anon,authenticated;
revoke all on function public.guild_complaint_reads(uuid,bigint) from public,anon,authenticated;
grant execute on function public.guild_complaint_chat(uuid,bigint) to authenticated;
grant execute on function public.guild_complaint_reads(uuid,bigint) to authenticated;

notify pgrst,'reload schema';
