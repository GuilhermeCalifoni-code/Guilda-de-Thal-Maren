import {createClient} from 'npm:@supabase/supabase-js@2.78.0';
const roles=['player','gm','admin','super_admin'];
const allowed=new Set(['https://guilda-thalmaren.vercel.app','http://localhost:5173']);
Deno.serve(async(req)=>{
 const origin=req.headers.get('origin')||'';
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':allowed.has(origin)?origin:'https://guilda-thalmaren.vercel.app','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
 const reply=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!allowed.has(origin))return reply(403,{error:'Origem não autorizada.'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405,{error:'Método inválido.'});
 try{
 const url=Deno.env.get('SUPABASE_URL')!;
 const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}').default;
 if(!url||!secret)return reply(503,{error:'Serviço indisponível.'});
 const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
 const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return reply(401,{error:'Sessão obrigatória.'});
 const {data:{user},error:authError}=await db.auth.getUser(token);
 if(authError||!user||!user.email_confirmed_at)return reply(401,{error:'Sessão inválida ou e-mail não confirmado.'});
 const {data:actor,error:roleError}=await db.from('profiles').select('role').eq('id',user.id).single();
 if(roleError||!['admin','super_admin'].includes(actor?.role))return reply(403,{error:'Acesso exclusivo da administração.'});
 const accountCheck=await db.auth.admin.getUserById(user.id);
 if(accountCheck.error||!accountCheck.data.user)return reply(503,{error:'Não foi possível verificar a conta.'});
 if(accountCheck.data.user.banned_until&&Date.parse(accountCheck.data.user.banned_until)>Date.now())return reply(403,{error:'Acesso indisponível.'});
 const factorCheck=await db.auth.admin.mfa.listFactors({userId:user.id});
 if(factorCheck.error||!factorCheck.data)return reply(503,{error:'Não foi possível verificar o segundo fator.'});
 // Decode only after getUser(token) has verified the JWT with Auth.
 const part=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
 const claims=JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,'=')));
 if(factorCheck.data.factors.some(f=>f.status==='verified')){
 if(claims.aal!=='aal2')return reply(403,{error:'Confirme o segundo fator para administrar a Guilda.'});
 }else{
 // PGRST202: a migração do segundo fator obrigatório ainda não foi aplicada, então nada muda. Outra falha recusa.
 const required=await db.rpc('guild_mfa_required');
 if(required.error&&required.error.code!=='PGRST202')return reply(503,{error:'Não foi possível verificar o segundo fator.'});
 if(!required.error&&required.data!==false)return reply(403,{error:'Cadastre o segundo fator no seu perfil para administrar a Guilda.'});
 }

 const raw=await req.text();
 if(raw.length>8192)return reply(413,{error:'Solicitação muito grande.'});
 let b;try{b=JSON.parse(raw)}catch{return reply(400,{error:'Dados inválidos.'})}
 if(!b||typeof b!=='object')return reply(400,{error:'Dados inválidos.'});
 // O ADM só cria conta de jogador. O segundo fator, conferido acima, é o mesmo do Super ADM.
 if(actor?.role!=='super_admin'){
 if(b.action!=='create')return reply(403,{error:'Acesso exclusivo do Super ADM.'});
 if(b.role!=='player')return reply(403,{error:'O ADM cria só contas de jogador.'});
 }
 const audit=async(action:string,target_id:string)=>{const {error}=await db.from('account_admin_audit').insert({actor_id:user.id,target_id,action});return !error};
 if(b.action==='list'){
 const page=Number.isInteger(b.page)&&b.page>=1?b.page:1;
 const {data,error}=await db.auth.admin.listUsers({page,perPage:50});
 if(error)return reply(502,{error:'Não foi possível consultar usuários.'});
 const ids=data.users.map(u=>u.id);
 const {data:profiles,error:pe}=ids.length?await db.from('profiles').select('id,display_name,role').in('id',ids):{data:[],error:null};
 if(pe)return reply(502,{error:'Não foi possível consultar perfis.'});
 const accounts=data.users.flatMap(u=>{const p=profiles?.find(p=>p.id===u.id);return p?[{id:u.id,email:u.email,display_name:p.display_name,role:p.role,confirmed:!!u.email_confirmed_at}]:[]});
 return reply(200,{accounts,hasMore:data.users.length===50});
 }
 if(b.action==='create'||b.action==='password_reset'){
 if(typeof b.password!=='string'||b.password.length<12||new TextEncoder().encode(b.password).length>72)return reply(400,{error:'Use uma senha de pelo menos 12 caracteres e até 72 bytes.'});
 }
 if(b.action==='create'){
 const email=typeof b.email==='string'?b.email.trim().toLowerCase():'';
 const name=typeof b.display_name==='string'?b.display_name.trim():'';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!name||name.length>80||!roles.includes(b.role))return reply(400,{error:'Preencha nome, e-mail e cargo válidos.'});
 const {data,error}=await db.auth.admin.createUser({email,password:b.password,email_confirm:true,user_metadata:{display_name:name},app_metadata:{guild_managed:true,guild_role:b.role}});
 if(error||!data.user)return reply(400,{error:'Não foi possível criar a conta. Verifique se o e-mail já existe e se a senha atende aos requisitos.'});
 const logged=await audit('create',data.user.id);
 return reply(200,{ok:true,audit:logged});
 }
 if(b.action==='password_reset'||b.action==='role_change'){
 if(typeof b.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.id))return reply(400,{error:'Conta inválida.'});
 const {data:target,error:te}=await db.from('profiles').select('id,role').eq('id',b.id).single();
 if(te||!target)return reply(404,{error:'Conta não encontrada.'});
 if(b.action==='password_reset'){
 const {error}=await db.auth.admin.updateUserById(b.id,{password:b.password});
 if(error)return reply(400,{error:'Não foi possível redefinir a senha.'});
 return reply(200,{ok:true,audit:await audit('password_reset',b.id)});
 }
 if(!roles.includes(b.role)||b.id===user.id)return reply(400,{error:'Cargo inválido ou alteração do próprio cargo não permitida.'});
 const refused=(e:{code?:string;message:string})=>reply(400,{error:e.code==='P0001'?e.message:'Não foi possível alterar o cargo.'});
 const {error:re}=await db.rpc('guild_role_change',{actor:user.id,target:b.id,new_role:b.role});
 if(!re)return reply(200,{ok:true,audit:true});
 // PGRST202: o banco ainda não tem a função (migração do ciclo 3). Só nesse caso usa o caminho antigo.
 if(re.code!=='PGRST202')return refused(re);
 const {error}=await db.from('profiles').update({role:b.role}).eq('id',b.id);
 if(error)return refused(error);
 return reply(200,{ok:true,audit:await audit('role_change',b.id)});
 }
 return reply(400,{error:'Ação inválida.'});
 }catch{return reply(500,{error:'Falha ao processar a solicitação.'})}
});