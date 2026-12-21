import {chromium,expect} from "@playwright/test";
import {spawn} from "node:child_process";
import {mkdirSync} from "node:fs";
const root="shots/rodada-2",base="http://127.0.0.1:4177";
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","--host","127.0.0.1","--port","4177","--strictPort"],{env:{...process.env,VITE_MOCK:"1"},stdio:"ignore"});
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({args:["--no-sandbox"]});
 const capture=async(page,path,scenario,selector)=>{
  await page.goto(base+path+"?mock="+scenario);await page.locator(selector).first().waitFor();await page.locator(".portal-loading").waitFor({state:"hidden"});await page.evaluate(()=>document.fonts.ready);
  if(path.includes("/contratos/")){await page.locator(".ln-contract-detail").waitFor();await page.waitForTimeout(150);}
  const geometry=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
  if(geometry.document>geometry.viewport+1)throw Error("Horizontal overflow "+path+": "+JSON.stringify(geometry));
 };
 for(const [width,height] of [[1440,900],[390,844]]){
  const directory=root+"/"+width+"x"+height;mkdirSync(directory,{recursive:true});
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:"reduce"});
  for(const [path,selector,name] of [["/contratos",".ln-contract-card","contratos-lista"],["/contratos/mock-mission-2",".ln-contract-detail","contrato-detalhe"],["/personagens/mock-char-1",".ln-character-record","personagem-leitura"],["/personagens/mock-char-1/editar",".ln-sheet-editor","personagem-edicao"]]){
   await capture(page,path,"r2",selector);await page.screenshot({path:directory+"/"+name+".png",animations:"disabled"});
   console.log(width+"x"+height+": "+name);
  }
  await page.close();
 }
 const directory=root+"/estados";mkdirSync(directory,{recursive:true});
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:"reduce"});
 for(const [name,id,scenario,expected] of [
  ["01-sem-personagem",2,"r2_no_character","Crie um personagem"],["02-fora-da-faixa",11,"r2","Nível fora da faixa"],["03-sem-creditos",2,"r2_no_credits","Sem créditos neste mês"],["04-com-vaga",2,"r2","Reservar com Aldric Vale"],["05-cheia",3,"r2","Entrar na lista de espera"],["06-lista-de-espera",7,"r2","Sair da lista de espera"],["07-reservado-mais-48h",8,"r2","Cancelar reserva"],["08-reservado-menos-48h",9,"r2","Prazo de cancelamento encerrado"],["09-mesa-aberta",1,"r2","Entrar na mesa"],["10-aguardando",12,"r2","Sessão realizada · aguardando o mestre"],["11-encerrado",5,"r2","Recompensas recebidas"],["12-cancelado",10,"r2","O mestre precisou remarcar"],["13-mesa-em-andamento",1,"r2_ongoing","Entrar na mesa"]
 ]){
  await capture(page,"/contratos/mock-mission-"+id,scenario,".ln-contract-detail");await expect(page.locator(".ln-contract-detail")).toContainText(expected);
  await page.locator(".ln-contract-detail").screenshot({path:directory+"/"+name+".png",animations:"disabled"});console.log("estado:",name);
 }
}finally{await browser?.close();server.kill();}
