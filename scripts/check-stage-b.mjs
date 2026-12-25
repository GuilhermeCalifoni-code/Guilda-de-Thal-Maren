import {chromium,expect} from '@playwright/test';
import {spawn} from 'node:child_process';
const base='http://127.0.0.1:4176';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4176','--strictPort'],{env:{...process.env,VITE_MOCK:'1'},stdio:'ignore'});
let browser;
try {
 for(let i=0;i<100;i++){try{if((await fetch(base)).ok)break;}catch{} await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({args:['--no-sandbox']});
 const errors=[];
 const newPage=async(viewport={width:1440,height:900})=>{const p=await browser.newPage({viewport,reducedMotion:'reduce'});p.on('pageerror',e=>errors.push(e.message));return p;};
 const p=await newPage();
 await p.goto(base+'/?mock=login');
 await expect(p.getByRole('heading',{name:'Bem-vindo de volta, aventureiro.'})).toBeVisible();
 await expect(p.locator('.ln-login-painting')).toBeVisible();
 const pass=p.locator('#guild-password');
 await p.getByRole('button',{name:'Mostrar senha'}).click();await expect(pass).toHaveAttribute('type','text');
 await p.getByRole('button',{name:'Ocultar senha'}).click();await expect(pass).toHaveAttribute('type','password');
 await pass.focus();await pass.evaluate(e=>{const event=new KeyboardEvent('keydown',{bubbles:true,key:'A'});Object.defineProperty(event,'getModifierState',{value:k=>k==='CapsLock'});e.dispatchEvent(event);});
 await expect(p.getByText('Caps Lock ativado.')).toBeVisible();await p.locator('#guild-email').focus();await expect(p.locator('#caps-warning')).toHaveCount(0);
 const remember=p.getByRole('checkbox',{name:'Manter-me conectado'});await expect(remember).toBeChecked();await remember.uncheck();await expect(remember).not.toBeChecked();await remember.check();
 for(const name of ['Esqueci a senha','Fale com a administração.']){await p.getByRole('button',{name,exact:true}).click();await expect(p.getByRole('dialog')).toContainText('Recuperar acesso');await p.getByRole('button',{name:'Voltar',exact:true}).click();await expect(p.getByRole('dialog')).toHaveCount(0);}
 await p.locator('#guild-email').fill('invalid@example.test');await pass.fill('invalid');
 await p.getByRole('button',{name:'Entrar no salão'}).click();await expect(p.getByRole('button',{name:/Entrando/})).toBeDisabled();
 await expect(p.getByRole('alert')).toContainText('E-mail ou senha incorretos');
 await p.locator('#guild-email').fill('player@example.test');await pass.fill('Mock-test-password');
 await p.getByRole('button',{name:'Entrar no salão'}).click();await expect(p.locator('.ln-hall')).toBeVisible();
 console.log('Login: máscara da senha, Caps Lock, manter conectado, recuperação/contato, carregamento, erro e sucesso OK');
 await p.getByRole('button',{name:'Menu da conta'}).click();await expect(p.locator('.ln-avatar-menu')).toContainText('Jogador');
 await expect(p.locator('.ln-avatar-menu').getByText('Sala dos Mestres')).toHaveCount(0);
 await p.getByRole('link',{name:'Meu perfil'}).click();const dialog=p.locator('.ln-profile-security');await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'Trocar senha'}).click();
 await dialog.locator('[name=newPassword]').fill('Mock-New-password-1');await dialog.locator('[name=confirmPassword]').fill('Mock-New-password-1');await dialog.getByRole('button',{name:'Salvar nova senha'}).click();
 await expect(dialog.getByRole('status')).toContainText('Senha alterada com sucesso');
 await dialog.getByRole('button',{name:'Ligar'}).click();await expect(dialog.getByText('Inserir chave manualmente')).toBeVisible();
 await dialog.getByRole('button',{name:'Cancelar configuração'}).click();await expect(dialog.getByRole('status')).toContainText('Configuração cancelada');
 await dialog.getByRole('button',{name:'Ligar'}).click();await dialog.getByLabel('Código de seis dígitos').fill('123456');await dialog.getByRole('button',{name:'Confirmar proteção'}).click();
 await expect(dialog.getByRole('status')).toContainText('Segundo fator ativado');await expect(dialog).toContainText('Ligada');
 await dialog.getByText('Outros dispositivos',{exact:true}).click();p.once('dialog',d=>d.accept());await dialog.getByRole('button',{name:'Encerrar outras sessões'}).click();await expect(dialog.getByRole('status')).toContainText('Sessões dos outros dispositivos revogadas');
 await expect(p.locator('.ln-header')).toBeVisible();
 await p.getByRole('button',{name:'Menu da conta'}).click();await p.getByRole('button',{name:'Sair',exact:true}).click();await expect(p.locator('#guild-email')).toBeVisible();
 console.log('Segurança: menu, senha, ativação/cancelamento de MFA, outras sessões e saída OK (fixture)');
 await p.goto(base+'/?mock=mfa');await expect(p.getByRole('heading',{name:'Segundo fator'})).toBeVisible();await p.getByRole('button',{name:'Perdi meu autenticador'}).click();await expect(p.getByRole('dialog')).toBeVisible();await p.getByRole('button',{name:'Voltar',exact:true}).click();
 await p.getByLabel('Código de seis dígitos').fill('000000');await p.getByRole('button',{name:'Verificar código'}).click();await expect(p.getByRole('alert')).toContainText('Código inválido');
 await p.getByLabel('Código de seis dígitos').fill('123456');await p.getByRole('button',{name:'Verificar código'}).click();await expect(p.locator('.ln-header')).toBeVisible();
 console.log('MFA: recuperação, código inválido e código correto OK');
 await p.goto(base+'/?mock=invalid_profile');await expect(p.getByRole('heading',{name:'Acesso não validado'})).toBeVisible();await p.getByRole('button',{name:'Tentar novamente'}).click();await expect(p.getByRole('heading',{name:'Acesso não validado'})).toBeVisible();await p.getByRole('button',{name:'Sair da conta'}).click();await expect(p.locator('#guild-email')).toBeVisible();
 console.log('Perfil não validado: erro, repetição e saída OK');
 const expected=['Salão','Contratos','Personagens','Mercado','Biblioteca','Boatos','Crônicas'];
 for(const [scenario,allowed] of [['player',[]],['gm',['Sala dos Mestres']],['admin',['Sala dos Mestres','Administração']],['super_admin',['Sala dos Mestres','Administração','Gestão de acessos']]]){
  await p.goto(base+'/?mock='+scenario);await expect(p.locator('.ln-nav')).toBeVisible();await expect(p.locator('.ln-nav a')).toHaveText(expected);
  await p.getByRole('button',{name:'Menu da conta'}).click();
  for(const name of ['Sala dos Mestres','Administração','Gestão de acessos'])await expect(p.locator('.ln-avatar-menu').getByRole('link',{name,exact:true})).toHaveCount(0);
  await p.keyboard.press('Escape');await expect(p.locator('.ln-avatar-menu')).toHaveCount(0);
  if(allowed.length){await p.locator('.ln-mode-desktop').getByRole('button',{name:'Mestre',exact:true}).click();await expect(p).toHaveURL(base+'/mestres');for(const name of ['Sala dos Mestres','Administração','Gestão de acessos'])await expect(p.locator('.ln-nav').getByRole('link',{name,exact:true})).toHaveCount(allowed.includes(name)?1:0);await p.locator('.ln-mode-desktop').getByRole('button',{name:'Jogador',exact:true}).click();await expect(p).toHaveURL(base+'/');}
 }
 console.log('Cabeçalho: sete lugares e menu por cargo OK');
 await p.goto(base+'/?mock=player');await expect(p.locator('.ln-unread')).toHaveText('2');await expect(p.locator('.ln-message')).toHaveAttribute('aria-label','Mensagens, 2 não lidas');
 for(const [cls,route] of [['characters','/personagens'],['missions','/contratos'],['archive','/cronicas'],['market','/mercado'],['rumors','/boatos'],['library','/biblioteca']])await expect(p.locator('.ln-place-'+cls)).toHaveAttribute('href',route);
 await expect(p.locator('.ln-place-characters')).toContainText('Aldric Vale · Nível 2');
 await expect(p.locator('.ln-place-missions')).toContainText('2 contratos abertos para você');
 await expect(p.locator('.ln-place-archive')).toContainText('1 aventura registrada');
 await expect(p.locator('.ln-place-market')).toContainText('125 PO');
 await expect(p.locator('.ln-place-rumors')).toContainText('1 boato novo');
 await expect(p.locator('.ln-character-pill')).toContainText('8/14 PEG · 125 PO · 20 créditos');
 await expect(p.locator('.ln-next-table')).toContainText('Mestre Eridan');
 await expect(p.locator('.ln-next-table a')).toHaveAttribute('href','/mesa/mock-mission-1');
 await p.locator('.ln-next-table a').click();await expect(p.locator('.vtt-grid')).toBeVisible();await expect(p.locator('.ln-header')).toHaveCount(0);
 await p.getByRole('button',{name:/Sair da mesa/}).click();await expect(p).toHaveURL(base+'/contratos/mock-mission-1');
 await p.goto(base+'/?mock=closed');await expect(p.locator('.ln-next-table a')).toHaveText('Ver contrato');await expect(p.locator('.ln-next-table a')).toHaveAttribute('href','/contratos/mock-mission-1');
 await p.goto(base+'/?mock=empty');await expect(p.locator('.ln-next-table h2')).toHaveText('Sua entrada na Guilda');await expect(p.locator('.ln-next-table .ln-primary-link')).toHaveAttribute('href','/personagens');await expect(p.locator('.ln-next-table .ln-steps-help')).toHaveAttribute('href','/como-funciona');await expect(p.locator('.ln-character-pill')).toContainText('Crie seu primeiro personagem');await expect(p.locator('.ln-character-pill')).toHaveAttribute('href','/personagens');
 await expect(p.locator('.ln-place-missions small')).toHaveText('Nenhum contrato aberto');
 await expect(p.locator('.ln-place-archive small')).toHaveText('Nenhuma aventura registrada');
 await expect(p.locator('.ln-place-rumors small')).toHaveText('Nenhum boato novo');
 console.log('Salão: links, seis dados vivos, personagem, mesa aberta/fechada/ausente e estado vazio OK');
 const mobile=await newPage({width:390,height:844});await mobile.goto(base+'/?mock=login');await expect(mobile.locator('.ln-login-painting')).not.toBeVisible();await expect(mobile.locator('#guild-email')).toBeVisible();
 await mobile.goto(base+'/?mock=player');await expect(mobile.locator('.ln-hall-scene')).toHaveCSS('height','220px');await expect(mobile.locator('.ln-nav')).not.toBeVisible();
 await mobile.getByRole('button',{name:'Abrir navegação'}).click();await expect(mobile.locator('.ln-nav-menu a')).toHaveText(expected);
 await mobile.getByRole('button',{name:'Menu da conta'}).click();await expect(mobile.locator('.ln-nav-menu')).toHaveCount(0);await expect(mobile.locator('.ln-avatar-menu')).toBeVisible();
 await mobile.getByRole('button',{name:'Abrir navegação'}).click();await expect(mobile.locator('.ln-avatar-menu')).toHaveCount(0);await mobile.locator('.ln-nav-menu').getByRole('link',{name:'Contratos'}).click();await expect(mobile).toHaveURL(base+'/contratos');await expect(mobile.locator('.ln-nav-menu')).toHaveCount(0);
 console.log('Mobile: arte do login oculta, faixa 220 px, navegação única, menus mutuamente exclusivos OK');
 // No duplicate legacy shell; header and panels never overlap a pin at the 3 prescribed desktop sizes.
 for(const [width,height] of [[1280,800],[1440,900],[1920,1080]]){
  await p.setViewportSize({width,height});await p.goto(base+'/?mock=player');await expect(p.locator('.ln-next-table')).toContainText('Mestre Eridan');await p.evaluate(()=>document.fonts.ready);
  const geometry=await p.evaluate(()=>{const panels=[...document.querySelectorAll('.ln-next-table,.ln-character-pill')].map(e=>e.getBoundingClientRect());const points=[...document.querySelectorAll('.ln-place')].map(e=>e.getBoundingClientRect());return {overlap:panels.some(a=>points.some(b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)),outside:points.some(b=>b.left<0||b.right>innerWidth||b.top<72||b.bottom>innerHeight)};});
  if(geometry.overlap||geometry.outside)throw Error(JSON.stringify({width,height,geometry}));
  await expect(p.locator('.ln-header')).toHaveCount(1);await expect(p.locator('.game-hud,.reader-nav,.game-menu')).toHaveCount(0);
  console.log('Salão sem sobreposição:',width+'x'+height);
 }
 if(errors.length)throw Error(errors.join('\n'));
 console.log('Etapa B: verificações funcionais concluídas.');
} finally{await browser?.close();server.kill();}
