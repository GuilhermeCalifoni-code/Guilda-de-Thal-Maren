import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
const base='http://127.0.0.1:4175';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4175','--strictPort'],{env:{...process.env,VITE_MOCK:'1'},stdio:'ignore'});
let browser;
try {
 for(let i=0;i<100;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const ready=async()=>{await page.locator('.ln-header,.vtt-grid').first().waitFor();await page.locator('.portal-loading').waitFor({state:'hidden'});};
 for(const [url,scenario,selector] of [
 ['/', 'player','.ln-hall'],['/mensagens','player','.ln-r3-message'],['/contratos','player','.ln-contracts'],['/contratos/mock-mission-2','player','.ln-contract-detail'],['/personagens','player','.ln-character-layout'],['/personagens/mock-char-2','player','.ln-character-layout'],['/mercado','player','.ln-r3-item'],['/biblioteca','player','.ln-r3-lore-list'],['/biblioteca/mock-lore-1','player','.ln-r3-record'],['/boatos','player','.ln-r3-rumor'],['/cronicas','player','.ln-r3-chronicle-card'],['/mestres','gm','.portal-banner'],['/admin','admin','.portal-banner'],['/acessos','super_admin','.account-page'],['/mesa/mock-mission-1','player','.vtt-grid']]){
  await page.goto(base+url+'?mock='+scenario);await ready();await expect(page.locator(selector).first()).toBeVisible();
  await page.reload();await ready();await expect(page.locator(selector).first()).toBeVisible();
  if(url.includes('mock-mission-2'))await expect(page.locator('.ln-contract-detail')).toContainText('Ecos da Floresta');
  if(url.includes('mock-char-2'))await expect(page.locator('.ln-sheet-heading h1')).toHaveText('Lyra Brumavento');
  if(url.includes('mock-lore-1'))await expect(page.locator('.ln-r3-record')).toContainText('Eridan, o Vigia');
  console.log('URL e F5:',url);
 }
 for(const path of ['/mestres','/admin','/acessos']){const guard=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});try{await guard.goto(base+path+'?mock=player');await expect(guard).toHaveURL(base+'/');await expect(guard.locator('.ln-hall')).toBeVisible();}finally{await guard.close();}}
 console.log('guarda de cargos: OK');
 await page.goto(base+'/contratos?mock=player');await ready();
 await expect(page.locator('.ln-contract-card').first()).toBeVisible();
 await page.locator('.ln-nav').getByRole('link',{name:'Personagens'}).click();
 await expect(page).toHaveURL(base+'/personagens');
 await expect(page.locator('.ln-character-layout')).toBeVisible();await ready();
 // Observe the destination's settled fixture requests, not the previous screen's header.
 await expect.poll(()=>page.evaluate(()=>window.__guildMockRequests.includes('guild_inventory')&&window.__guildMockRequests.includes('guild_items'))).toBe(true);
 const count=async()=>page.evaluate(()=>window.__guildMockRequests.filter(n=>n.startsWith('guild_')).length);
 const before=await count();
 await page.goBack();await ready();await expect(page).toHaveURL(base+'/contratos?mock=player');
 await expect(page.locator('.ln-contracts')).toBeVisible();await page.waitForTimeout(200);
 if(await count()!==before)throw Error('Cache refetched: '+before+' -> '+await count());
 console.log('Voltar e cache sem novas consultas: OK');
 await page.locator('.ln-contract-card').filter({hasText:'Ecos da Floresta'}).click();
 await expect(page).toHaveURL(base+'/contratos/mock-mission-2');
 await page.goBack();await expect(page).toHaveURL(base+'/contratos?mock=player');
 await page.getByRole('button',{name:'Minhas reservas'}).click();
 await page.locator('.ln-contract-card').filter({hasText:'A Ponte das Sombras'}).click();
 await page.getByRole('link',{name:'Entrar na mesa',exact:true}).click();
 await expect(page).toHaveURL(base+'/mesa/mock-mission-1');
 await expect(page.locator('.vtt-grid')).toBeVisible();console.log('VTT: reserva confirmada OK');
 {const b=await page.locator('.vtt-token.mine').boundingBox(),c=await page.locator('.vtt-cell').nth(68).boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(c.x+c.width/2,c.y+c.height/2,{steps:4});await page.mouse.up();}
 await expect(page.getByRole('button',{name:'Casa 5, 5 · Aldric Vale',exact:true})).toBeVisible();console.log('VTT: movimento do token OK');
 await page.getByRole('button',{name:'Régua',exact:true}).click();
 await page.getByRole('button',{name:'Casa 1, 1',exact:true}).click();await page.getByRole('button',{name:'Casa 4, 4',exact:true}).click();
 await expect(page.locator('.vtt-measure-readout')).toContainText('4,5 m');console.log('VTT: régua OK');
 await page.getByRole('button',{name:'Aumentar zoom',exact:true}).click();
 await expect(page.getByLabel('Redefinir zoom')).toHaveText('125%');console.log('VTT: zoom OK');
 await page.getByLabel('Modificador').fill('3');
 await page.getByRole('button',{name:'d20',exact:true}).click();
 await expect(page.locator('.vtt-rolls')).toContainText('1d20 + 3');
 await page.locator('.vtt-roll-mode select').selectOption('advantage');await page.getByRole('button',{name:'d20',exact:true}).click();
 await expect(page.locator('.vtt-rolls')).toContainText('vantagem');
 await page.locator('.vtt-roll-mode select').selectOption('disadvantage');await page.getByRole('button',{name:'d20',exact:true}).click();
 await expect(page.locator('.vtt-rolls')).toContainText('desvantagem');console.log('VTT: modificador, vantagem e desvantagem OK');
 await page.getByRole('button',{name:'Chat',exact:true}).click();await page.getByLabel('Mensagem',{exact:true}).fill('Vamos explorar a ponte.');
 await page.getByRole('button',{name:'Enviar',exact:true}).click();
 await expect(page.locator('.vtt-chat-messages')).toContainText('Vamos explorar a ponte.');console.log('VTT: chat OK');
 const hp=page.getByRole('progressbar',{name:'Pontos de vida'});
 await expect(hp).toHaveAttribute('aria-valuenow','18');await page.getByLabel('Quantidade de dano ou cura').fill('3');
 await page.getByRole('button',{name:'Dano',exact:true}).click();await expect(hp).toHaveAttribute('aria-valuenow','15');
 await page.getByRole('button',{name:'Curar',exact:true}).click();await expect(hp).toHaveAttribute('aria-valuenow','18');console.log('VTT: dano e cura OK');
 await page.getByRole('button',{name:/Consultar ficha completa/}).click();
 await expect(page.getByRole('dialog')).toBeVisible();await expect(page.getByRole('dialog')).toContainText('Aldric Vale');await page.getByRole('button',{name:'Fechar ficha'}).click();
 console.log('VTT: ficha completa OK');
 await page.getByRole('button',{name:'Gerenciar condições'}).click();await page.getByRole('button',{name:'Caído',exact:true}).click();
 await expect(page.getByRole('button',{name:'Caído',exact:true})).toHaveAttribute('aria-pressed','true');console.log('VTT: condições OK');
 await expect(page.locator('.ln-header,.game-hud,.reader-nav')).toHaveCount(0);
 await page.getByRole('button',{name:/Sair da mesa/}).click();
 await expect(page).toHaveURL(base+'/contratos/mock-mission-1');
 await expect(page.locator('.ln-header')).toBeVisible();console.log('VTT: foco sem cabeçalho e saída para o contrato OK');
 if(errors.length)throw Error(errors.join('\n'));
 console.log('Etapa A: verificações funcionais concluídas.');
} finally{await browser?.close();server.kill();}
