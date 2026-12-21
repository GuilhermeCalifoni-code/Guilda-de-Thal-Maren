import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir,writeFile } from 'node:fs/promises';
import {collectRasterMasks} from './raster-masks.mjs';
const stage=process.env.SHOTS_STAGE || 'b';
const baseline=stage==='a-antes';
const cleanup=stage==='c-antes'||stage==='c-depois';
const lanterna=stage==='b'||cleanup;
const viaMenu=baseline;
const port=process.env.SHOTS_PORT || '4174';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',port,'--strictPort'],{env:{...process.env,VITE_MOCK:'1'},stdio:'ignore'});
const base='http://127.0.0.1:'+port;
let browser;
try {
 for(let i=0;i<100;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({args:['--no-sandbox','--disable-lcd-text']});
 for(const [width,height] of (lanterna?[[1440,900],[390,844],[1280,800],[1920,1080]]:[[1440,900],[390,844]])){
 const dir=(process.env.SHOTS_DIR || 'shots/'+stage)+'/'+width+'x'+height;await mkdir(dir,{recursive:true});
 const routes=[['login','/','login'],['salao','/','player'],['mensagens','/mensagens','player','Mensageiros'],['contratos','/contratos','player','Mural de missões'],['contrato','/contratos/mock-mission-1','player','Mural de missões'],['personagens','/personagens','player','Meus personagens'],['personagem','/personagens/mock-char-1','player','Meus personagens'],['mercado','/mercado','player','Mercado'],['biblioteca','/biblioteca','player','Biblioteca do mundo'],['boatos','/boatos','player','Quadro de boatos'],['cronicas','/cronicas','player','Arquivo da Guilda'],['mestres','/mestres',process.env.SHOTS_STAFF_DEPTH==='1'?'admin':'gm','Sala dos Mestres'],['admin','/admin','admin','Administração'],['acessos','/acessos','super_admin','Gestão de acessos'],['mesa','/mesa/mock-mission-1','player','Mural de missões']];
 if(cleanup)routes.push(['mesa-mestre','/mesa/mock-mission-1?modo=gm','gm']);
 for(const [name,path,scenario,nav] of routes.filter(r=>width===1280||width===1920? r[0]==='salao':true)){
 if(process.env.SHOTS_ONLY&&!process.env.SHOTS_ONLY.split(',').includes(name))continue;
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',timezoneId:'America/Sao_Paulo'});
 page.on('pageerror',e=>console.error(name,e.message));
 await page.clock.setFixedTime(new Date('2026-12-20T21:00:00Z'));
 await page.goto(base+(viaMenu?'/':path)+(path.includes('?')&&!viaMenu?'&':'?')+'mock='+scenario);
 if(scenario==='login')await page.locator('#guild-email').waitFor();
 else{
 await page.locator(lanterna?(name.startsWith('mesa')?'.vtt-grid':'.ln-header'):'.game-hud').waitFor();
 if(viaMenu&&nav){
 await page.locator('.hud-menu-toggle').click();
 await page.locator('.game-menu').getByRole('button',{name:new RegExp(nav,'i')}).click();
 }
 await page.locator('.portal-loading').waitFor({state:'hidden'});
 if(viaMenu&&name==='mesa'){
 const enter=page.getByRole('button',{name:/Entrar na mesa/i});
 if(!await enter.count())await page.getByRole('button',{name:/Reservadas/i}).click();
 await enter.first().click();
 }
 if(name.startsWith('mesa'))await page.locator('.vtt-grid').waitFor();
 if(cleanup){
  const ready={mensagens:'.ln-r3-message',contratos:'.ln-contract-card',contrato:'.ln-contract-detail',personagens:'.ln-character-record',personagem:'.ln-character-record',mercado:'.ln-r3-item',biblioteca:'.ln-r3-lore-list a',boatos:'.ln-r3-rumor',cronicas:'.ln-r3-chronicle-card',mestres:'.review-desk',admin:'.portal-admin-grid',acessos:'.member-table'}[name];
  if(ready)await page.locator(ready).first().waitFor();
  await page.locator('.ln-loading-area').waitFor({state:'hidden'});
 }
 }
 await page.evaluate(()=>document.fonts.ready);
 if(lanterna&&name==='salao'){await page.locator('.ln-next-table h2').waitFor();await page.locator('.ln-hall-places .ln-place').first().waitFor();await page.waitForTimeout(250);}
 await page.mouse.move(0,0);
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.waitForTimeout(160);
 if(lanterna&&name==='salao'&&width>960){
 const details=await page.evaluate(()=>{
  const bounds=(e)=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom};};
  const panels=[...document.querySelectorAll('.ln-next-table,.ln-character-pill')].map(e=>({element:e.className,...bounds(e)}));
  const pins=[...document.querySelectorAll('.ln-place')].map(e=>({element:e.className,...bounds(e)}));
  const overlaps=[];for(const p of panels)for(const q of pins)if(p.left<q.right&&p.right>q.left&&p.top<q.bottom&&p.bottom>q.top)overlaps.push([p.element,q.element]);
  const outside=pins.filter(p=>p.left<0||p.right>innerWidth||p.top<72||p.bottom>innerHeight);
  return {width:innerWidth,height:innerHeight,panels,pins,overlaps,outside};
 });
 await writeFile(dir+'/salao-layout.json',JSON.stringify(details,null,2));
 if(details.overlaps.length||details.outside.length)console.error('Hall geometry warning',JSON.stringify(details));
 }
 await writeFile(dir+'/'+name+'.rasters.json' , JSON.stringify(await collectRasterMasks(page),null,2));
 if(process.env.SHOTS_MASKS_ONLY!=='1')await page.screenshot({path:dir+'/'+name+'.png',animations:'disabled'});
 if(cleanup&&process.env.SHOTS_STAFF_DEPTH==='1'&&['mestres','admin','acessos'].includes(name)){
  const capture=async suffix=>{
   await page.mouse.move(0,0);
   await page.waitForTimeout(160);
   await writeFile(dir+'/'+name+'-'+suffix+'.rasters.json',JSON.stringify(await collectRasterMasks(page),null,2));
   await page.screenshot({path:dir+'/'+name+'-'+suffix+'.png',animations:'disabled'});
  };
  await page.evaluate(()=>window.scrollTo({top:(document.documentElement.scrollHeight-innerHeight)/2,behavior:'instant'}));await capture('meio');
  await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));await capture('fim');
  if(name==='mestres'){
   await page.locator('.portal-card').filter({has:page.getByRole('heading',{name:'A Ponte das Sombras',exact:true})}).getByRole('button',{name:'Gerenciar contrato',exact:true}).click();
   await page.locator('.mission-manager').waitFor();
   await page.locator('.mission-manager').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
   await capture('gerenciar');
  }
  if(name==='acessos'){
   await page.getByRole('button',{name:'Cargo',exact:true}).first().click();
   await page.locator('.edit-account').waitFor();
   await page.locator('.edit-account').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
   await capture('editar-cargo');
  }
 }

 console.log(width,name);
 await page.close();
 }
 }
} finally {await browser?.close();server.kill();}
