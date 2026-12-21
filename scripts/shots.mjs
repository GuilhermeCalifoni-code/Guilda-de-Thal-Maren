import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
const stage=process.env.SHOTS_STAGE || 'a-antes';
const baseline=stage==='a-antes';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4174','--strictPort'],{env:{...process.env,VITE_MOCK:'1'},stdio:'ignore'});
const base='http://127.0.0.1:4174';
let browser;
try {
 for(let i=0;i<100;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({args:['--no-sandbox']});
 for(const [width,height] of [[1440,900],[390,844]]){
 const dir='shots/'+stage+'/'+width+'x'+height;await mkdir(dir,{recursive:true});
 const routes=[['login','/','login'],['salao','/','player'],['mensagens','/mensagens','player','Mensageiros'],['contratos','/contratos','player','Mural de missões'],['contrato','/contratos/mock-mission-1','player','Mural de missões'],['personagens','/personagens','player','Meus personagens'],['personagem','/personagens/mock-char-1','player','Meus personagens'],['mercado','/mercado','player','Mercado'],['biblioteca','/biblioteca','player','Biblioteca do mundo'],['boatos','/boatos','player','Quadro de boatos'],['cronicas','/cronicas','player','Arquivo da Guilda'],['mestres','/mestres','gm','Sala dos Mestres'],['admin','/admin','admin','Administração'],['acessos','/acessos','super_admin','Gestão de acessos'],['mesa','/mesa/mock-mission-1','player','Mural de missões']];
 for(const [name,path,scenario,nav] of routes){
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',timezoneId:'America/Sao_Paulo'});
 page.on('pageerror',e=>console.error(name,e.message));
 await page.clock.setFixedTime(new Date('2026-12-20T21:00:00Z'));
 await page.goto(base+(baseline?'/':path)+'?mock='+scenario);
 if(scenario==='login')await page.locator('#guild-email').waitFor();
 else{
 await page.locator('.game-hud').waitFor();
 if(baseline&&nav){
 await page.getByRole('button',{name:'Menu',exact:true}).click();
 await page.locator('.game-menu').getByRole('button',{name:new RegExp(nav,'i')}).click();
 }
 await page.locator('.portal-loading').waitFor({state:'hidden'});
 if(baseline&&name==='mesa'){
 const enter=page.getByRole('button',{name:/Entrar na mesa/i});
 if(!await enter.count())await page.getByRole('button',{name:/Reservadas/i}).click();
 await enter.first().click();
 }
 if(name==='mesa')await page.locator('.vtt-grid').waitFor();
 }
 await page.evaluate(()=>document.fonts.ready);
 await page.waitForTimeout(160);
 await page.screenshot({path:dir+'/'+name+'.png',animations:'disabled'});
 console.log(width,name);
 await page.close();
 }
 }
} finally {await browser?.close();server.kill();}
