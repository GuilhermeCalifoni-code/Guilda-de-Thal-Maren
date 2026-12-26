-- Ciclo 18, marcações da mesa: executar em banco local/de teste com a migração aplicada
-- (psql -v ON_ERROR_STOP=1 -f ...). Não executar em produção. Tudo é revertido no fim.
begin;
set constraints all immediate;
create function pg_temp.id(n int) returns uuid language sql as
$$ select ('d8000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.entrar(n int) returns void language sql as
$$ select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.id(n),'role','authenticated','aal','aal2')::text,true) $$;
create function pg_temp.mesa(a text,extra jsonb default '{}',modo text default 'player') returns jsonb language sql as
$$ select public.guild_vtt(a,jsonb_build_object('mission_id',pg_temp.id(201),'mode',modo)||extra) $$;
create function pg_temp.erro(a text,extra jsonb default '{}',modo text default 'player') returns text language plpgsql as $$
begin perform pg_temp.mesa(a,extra,modo);return null;exception when others then return sqlerrm;end $$;
create function pg_temp.marcas(r jsonb) returns text language sql as
$$ select coalesce(string_agg(e->>'name'||' '||(e->>'x')||','||(e->>'y')||case when (e->>'mine')::boolean then '*' else '' end,' | ' order by e->>'name'),'') from jsonb_array_elements(r->'marks') e $$;
create function pg_temp.vencer(n int) returns void language sql security definer as
$$ update public.guild_vtt_rooms set marks=jsonb_set(marks,array['d8000000-0000-4000-8000-'||lpad(n::text,12,'0'),'at'],to_jsonb(now()-interval '6 minutes')) $$;

-- 1 mestre, 6 outro mestre, 11 e 12 inscritos, 13 de fora.
insert into auth.users(id,email,aud,role,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
select pg_temp.id(n),'d8-'||n||'@example.invalid','authenticated','authenticated',now(),
  jsonb_build_object('guild_managed',true,'guild_role',case when n in (1,6) then 'gm' else 'player' end),jsonb_build_object('display_name','Conta '||n)
from unnest(array[1,6,11,12,13]) n;
insert into public.guild_characters(id,owner_id,name,ancestry,class_name,sheet_details)
select pg_temp.id(n+100),pg_temp.id(n),'P'||n,'Humano','Guerreiro','{"hp_max":"10","hp_current":"9"}' from unnest(array[11,12,13]) n;
insert into public.guild_missions(id,gm_id,title,description,starts_at,duration_minutes,capacity,booked,band,difficulty,status) values
 (pg_temp.id(201),pg_temp.id(1),'M201','F',now()+interval '30 hours',120,6,2,1,2,'open');
insert into public.guild_reservations(mission_id,owner_id,character_id,cycle,spent,status)
select pg_temp.id(201),pg_temp.id(n),pg_temp.id(n+100),date_trunc('month',now())::date,false,'reserved' from unnest(array[11,12]) n;

set local role authenticated;
do $$
declare r jsonb;
begin
 perform pg_temp.entrar(11);
 r:=pg_temp.mesa('state');
 assert r->>'open'='false' and r->'marks' is null,'mesa fechada responde como antes';
 assert pg_temp.erro('mark','{"x":1,"y":1}')='A mesa está fechada','não marca em mesa fechada';
 assert pg_temp.erro('mark_clear')='A mesa está fechada','não limpa mesa fechada';
 perform pg_temp.entrar(1);
 assert pg_temp.marcas(pg_temp.mesa('open','{}','gm'))='','mesa abre sem marcações';

 perform pg_temp.entrar(11);
 assert pg_temp.marcas(pg_temp.mesa('mark','{"x":0,"y":0}'))='P11 0,0*','marca no canto';
 assert pg_temp.marcas(pg_temp.mesa('mark','{"x":15,"y":9}'))='P11 15,9*','uma por pessoa: a nova troca a antiga';
 assert pg_temp.erro('mark','{"x":16,"y":0}')='Posição inválida' and pg_temp.erro('mark','{"x":0,"y":-1}')='Posição inválida' and pg_temp.erro('mark','{"x":0}')='Posição inválida','fora do mapa';
 perform pg_temp.entrar(12);
 r:=pg_temp.mesa('mark','{"x":3,"y":4}');
 assert pg_temp.marcas(r)='P11 15,9 | P12 3,4*','todos veem, e cada um sabe qual é a sua';
 assert position('d8000000-0000-4000-8000-000000000011' in (r->'marks')::text)=0,'a conta dos outros não aparece';
 perform pg_temp.entrar(1);
 assert pg_temp.marcas(pg_temp.mesa('mark','{"x":7,"y":7}','gm'))='Mestre 7,7* | P11 15,9 | P12 3,4','mestre marca como Mestre';

 perform pg_temp.entrar(13);
 assert pg_temp.erro('mark','{"x":1,"y":1}')='Você não tem acesso a esta mesa' and pg_temp.erro('mark_clear')='Você não tem acesso a esta mesa' and pg_temp.erro('state')='Você não tem acesso a esta mesa','quem não está inscrito não entra';
 assert pg_temp.erro('mark_clear','{}','gm')='Você não tem acesso a esta mesa','jogador não limpa como mestre';
 perform pg_temp.entrar(6);
 assert pg_temp.erro('mark','{"x":1,"y":1}','gm')='Você não tem acesso a esta mesa','mestre de outro contrato não entra';
 perform pg_temp.entrar(11);
 assert pg_temp.erro('mark_clear','{}','gm')='Você não tem acesso a esta mesa','inscrito não limpa como mestre';
 assert pg_temp.marcas(pg_temp.mesa('mark_clear'))='Mestre 7,7 | P12 3,4','jogador tira só a sua';
 assert pg_temp.erro('nada')='Operação inválida','ação desconhecida continua recusada';

 -- O que a mesa já fazia, agora pela função nova.
 r:=pg_temp.mesa('move',jsonb_build_object('character_id',pg_temp.id(111),'x',9,'y',4));
 assert (select (t->>'x')||','||(t->>'y') from jsonb_array_elements(r->'tokens') t where (t->>'mine')::boolean)='9,4','mover segue igual';
 assert pg_temp.marcas(r)='Mestre 7,7 | P12 3,4','mover traz as marcações';
 assert pg_temp.erro('move',jsonb_build_object('character_id',pg_temp.id(112),'x',1,'y',1))='Token não autorizado','não move o boneco dos outros';
 assert pg_temp.mesa('sheet',jsonb_build_object('character_id',pg_temp.id(111)))->'sheet'->>'name'='P11','ficha completa segue igual';
 assert jsonb_array_length(pg_temp.mesa('roll','{"sides":20}')->'rolls')=1,'dados seguem iguais';

 perform pg_temp.vencer(12);
 assert pg_temp.marcas(pg_temp.mesa('state'))='Mestre 7,7','a marcação vence em 5 minutos';
 perform pg_temp.entrar(1);
 perform pg_temp.entrar(11);
 perform pg_temp.mesa('mark','{"x":2,"y":2}');
 assert pg_temp.marcas(pg_temp.mesa('mark_clear','{"all":true}'))='Mestre 7,7','jogador não limpa o mapa nem pedindo';
 perform pg_temp.mesa('mark','{"x":2,"y":2}');
 perform pg_temp.entrar(1);
 assert pg_temp.marcas(pg_temp.mesa('mark_clear','{}','gm'))='P11 2,2','mestre tira só a dele';
 perform pg_temp.mesa('mark','{"x":7,"y":7}','gm');
 assert pg_temp.marcas(pg_temp.mesa('mark_clear','{"all":true}','gm'))='','mestre limpa o mapa';
 perform pg_temp.mesa('mark','{"x":7,"y":7}','gm');
 assert pg_temp.mesa('close','{}','gm')->>'open'='false','fechar segue igual';
 assert pg_temp.marcas(pg_temp.mesa('open','{}','gm'))='','reabrir não traz marcações antigas';
end $$;
reset role;
do $$ begin
 assert not has_function_privilege('anon','public.guild_vtt(text,jsonb)','execute') and not has_function_privilege('anon','private.guild_vtt_marks(text,jsonb)','execute'),'visitante não chama a mesa';
 raise notice 'Ciclo 18: PASS';
end $$;
rollback;
