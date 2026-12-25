import test from "node:test";
import assert from "node:assert/strict";
import {modifier,proficiencyBonus,skillBonus,parseSkills,serializeSkills,parseSavingThrows,serializeSavingThrows,toggleTraining} from "../src/lib/sheet.ts";
import {getContractAction} from "../src/lib/contractAction.ts";
import {mergeDraft,validateDetails,detailsOf} from "../src/lib/sheetDraft.ts";
import {defaultActiveCharacter} from "../src/lib/activeCharacter.ts";
import {readFileSync,readdirSync} from "node:fs";
const texts=[
 ["acrobacia, ENGANACAO, FURTIVIDADE (especialista), percepcao","Acrobacia, Enganação, Furtividade (especialista), Percepção"],
 ["História; Atletismo; bônus de montaria +2","Atletismo, História, bônus de montaria +2"],
 ["arcanismo\nNatureza, investigação, visão no escuro","Arcanismo, Investigação, Natureza, visão no escuro"],
 ["Religião, RELIGIAO, sobrevivência (especialista), teste caseiro: +7","Religião, Sobrevivência (especialista), teste caseiro: +7"],
 ["Texto completamente livre: +2 com corda; regra da mesa, não esquecer!\nAnotação original.","Texto completamente livre: +2 com corda; regra da mesa, não esquecer!\nAnotação original."],
 ["Percepção, Furtividade (especialista), vantagem em ruínas, +2 com corda","Furtividade (especialista), Percepção, vantagem em ruínas, +2 com corda"]
];
test("modificadores, proficiência e perícia",()=>{
 assert.deepEqual([8,9,10,11,12,15,20].map(modifier),[-1,-1,0,0,1,2,5]);
 assert.deepEqual([1,4,5,8,9,12,13,16,17,20].map(proficiencyBonus),[2,2,3,3,4,4,5,5,6,6]);
 assert.equal(skillBonus(14,5,false),2);assert.equal(skillBonus(14,5,true),5);assert.equal(skillBonus(14,5,true,true),8);
});
for(const [old,expected] of texts)test("ida e volta de perícias: "+old,()=>{
 const parsed=parseSkills(old),saved=serializeSkills(parsed);assert.equal(saved,expected);
 const reloaded=parseSkills(saved);assert.deepEqual(reloaded,parsed);
});
for(const text of ["FORÇA, des, Constituição","INT, CAR; defesa mágica","+3 contra veneno, imunidade parcial","sabedoria\ncarisma, Força","resistência personalizada; teste D20"]){
 test("ida e volta de resistências: "+text,()=>{const parsed=parseSavingThrows(text);assert.deepEqual(parseSavingThrows(serializeSavingThrows(parsed)),parsed);});
}
test("mesclagem preserva outros campos e impede conflito no mesmo campo",()=>{
 assert.deepEqual(mergeDraft({hp:"18",notes:"a"},{hp:"18",notes:"b"},{hp:"15",notes:"a"}),{hp:"15",notes:"b"});
 assert.throws(()=>mergeDraft({hp:"18"},{hp:"20"},{hp:"15"}),/simultânea/);
 const char={sheet_details:{hp_current:"18"}},details=detailsOf(char);
 assert.equal(Object.keys(details).length,20);assert.doesNotThrow(()=>validateDetails(char,details));
 assert.throws(()=>validateDetails({sheet_details:{legacy:"secret"}},details),/campos antigos/);
 assert.throws(()=>validateDetails(char,{...details,skills:"x".repeat(4001)}),/4.000/);
});
const now=Date.UTC(2026,11,21,12),future=(hours)=>new Date(now+hours*3600000).toISOString();
const mission={id:"x",status:"open",starts_at:future(72),capacity:4,booked:2,band:1};
const character={id:"c",name:"Aldric",level:2,sheet_review:"pending"};
const wallet={balance:3,unlimited:false};
const reservation={status:"reserved"},wait={status:"waiting"};
const action=(changes={})=>getContractAction({mission,character,wallet,now,...changes});
test("contrato: nenhum personagem",()=>assert.equal(action({character:undefined}).to,"/personagens"));
test("contrato: nível incompatível",()=>assert.equal(action({character:{...character,level:5}}).label,"Nível fora da faixa"));
// Desde o ciclo 4 o crédito do mês sai sozinho do plano: o texto diz quando e de quê depende.
test("contrato: sem crédito, diz quando o saldo volta",()=>{const a=action({wallet:{balance:0}});assert.equal(a.label,"Sem créditos neste mês");assert.equal(a.kind,"disabled");assert.match(a.legend,/dia 1º, conforme o seu plano/);assert.match(a.legend,/administração/);});
test("contrato: reserva permitida mesmo sem ficha aprovada",()=>{assert.equal(action().label,"Reservar com Aldric");assert.equal(action().legend,"Usa 1 crédito · restam 3 neste mês");assert.equal(action({wallet:{unlimited:true,balance:0}}).kind,"reserve");});
test("contrato: mesa cheia e lista de espera sem crédito",()=>{assert.equal(action({mission:{...mission,booked:4},wallet:{balance:0}}).kind,"wait_join");assert.equal(action({mission:{...mission,booked:4},wait}).kind,"wait_leave");});
test("contrato: cancelamento >48h; limiar exato e janela fechada",()=>{assert.equal(action({reservation}).kind,"cancel");assert.equal(action({mission:{...mission,starts_at:future(48)},reservation}).kind,"none");assert.equal(action({mission:{...mission,starts_at:future(2)},reservation}).legend,"Prazo de cancelamento encerrado");});
test("contrato: entrar na mesa aberta antes/após início",()=>{for(const h of [48,1,-1])assert.equal(action({mission:{...mission,starts_at:future(h)},reservation,roomOpen:true}).to,"/mesa/x");});
test("contrato: aguardando encerramento, encerrado e cancelado",()=>{assert.equal(action({mission:{...mission,starts_at:future(-1)},reservation}).status,"awaiting");assert.equal(action({mission:{...mission,starts_at:future(-1)},reservation}).kind,"none");assert.equal(action({mission:{...mission,status:"closed"}}).status,"closed");assert.equal(action({mission:{...mission,status:"canceled",cancel_reason:"Remarcado"}}).legend,"Remarcado");});
test("personagem ativo: salvo, aprovado, primeiro e vazio",()=>{const approved={...character,id:"d",sheet_review:"approved"};assert.equal(defaultActiveCharacter([character,approved],"").id,"d");assert.equal(defaultActiveCharacter([character,approved],"c").id,"c");assert.equal(defaultActiveCharacter([character],"").id,"c");assert.equal(defaultActiveCharacter([],""),undefined);});
test("nenhum plural parentético em TSX",()=>{const visit=(dir)=>{for(const entry of readdirSync(dir,{withFileTypes:true})){const path=dir+"/"+entry.name;if(entry.isDirectory())visit(path);else if(path.endsWith(".tsx"))assert.doesNotMatch(readFileSync(path,"utf8"),/\(s\)|\(is\)|\(ões\)/,path);}};visit("src");});

test("especialização exige proficiência e retirar proficiência remove especialização",()=>{
 const original=parseSkills("Furtividade (especialista), anotação antiga +3");
 const blocked=toggleTraining(original,"Acrobacia","expert");
 assert.equal(blocked,original);
 assert.equal(serializeSkills(blocked),"Furtividade (especialista), anotação antiga +3");
 const proficient=toggleTraining(blocked,"Acrobacia","proficient");
 assert.equal(serializeSkills(proficient),"Acrobacia, Furtividade (especialista), anotação antiga +3");
 const expert=toggleTraining(proficient,"Acrobacia","expert");
 assert.equal(serializeSkills(expert),"Acrobacia (especialista), Furtividade (especialista), anotação antiga +3");
 assert.deepEqual(parseSkills(serializeSkills(expert)),expert);
 const toggledOff=toggleTraining(expert,"Acrobacia","expert");
 assert.equal(serializeSkills(toggledOff),serializeSkills(proficient));
 const removed=toggleTraining(expert,"Acrobacia","proficient");
 assert.deepEqual(removed,original);
 assert.equal(serializeSkills(removed),"Furtividade (especialista), anotação antiga +3");
 assert.equal(toggleTraining(removed,"Acrobacia","expert"),removed);
 assert.equal(original.trained.Furtividade,"expert");
});
