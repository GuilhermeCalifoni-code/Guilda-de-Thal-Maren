import {test} from 'node:test';
import assert from 'node:assert/strict';
import {peg,difficulty,bands,bandNames,cycle,price} from '../src/lib/rules.ts';
import {fmt,money,field,n,localDate,plural,formatContractDate} from '../src/lib/format.ts';
test('progression thresholds and mission bands preserve original rules',()=>{
 assert.equal(peg.length,20);assert.equal(peg[1],6);assert.equal(peg[19],456);
 assert.ok(peg.every((v,i)=>i===0||v>peg[i-1]));
 assert.deepEqual(bands,[1,5,9,13,17]);assert.equal(bandNames.length,5);
 assert.deepEqual(difficulty,['','Fácil','Média','Difícil','Mortal']);
});
test('discount rounds up in copper and cycle starts at day one',()=>{
 assert.equal(price({price_cp:101,discount:10}),91);
 assert.equal(price({price_cp:500,discount:0}),500);
 assert.match(cycle,/^\d{4}-\d{2}-01$/);
});
test('formats copper in PO and dates in São Paulo',()=>{
 assert.equal(money(12550),'125,5 PO');
 assert.equal(money(0),'0 PO');
 assert.match(fmt('2026-12-20T21:00:00Z'),/18:00/);
 assert.match(localDate('2026-12-20T21:00:00Z'),/^2026-12-20T\d\d:\d\d$/);
});
test('form parsing retains trim and numeric conversion',()=>{
 const data=new FormData();data.set('name','  Aldric  ');data.set('amount','12');
 assert.equal(field(data,'name'),'Aldric');assert.equal(n(data,'amount'),12);assert.equal(field(data,'missing'),'');
});

test('plural chooses singular only for exactly one',()=>{
 assert.equal(plural(1,'contrato aberto','contratos abertos'),'contrato aberto');
 assert.equal(plural(0,'contrato aberto','contratos abertos'),'contratos abertos');
 assert.equal(plural(2,'contrato aberto','contratos abertos'),'contratos abertos');
 assert.equal(plural(10,'aventura registrada','aventuras registradas'),'aventuras registradas');
 assert.equal(plural(1,'aventura registrada','aventuras registradas'),'aventura registrada');
 assert.equal(plural(1,'boato novo','boatos novos'),'boato novo');
 assert.equal(plural(3,'boato novo','boatos novos'),'boatos novos');
 assert.equal(plural(1,'não lida','não lidas'),'não lida');
 assert.equal(plural(2,'não lida','não lidas'),'não lidas');
 assert.equal(plural(1,'crédito','créditos'),'crédito');
 assert.equal(plural(0,'crédito','créditos'),'créditos');
});

test('short contract date is in São Paulo, with weekday and meaningful minutes',()=>{
 assert.equal(formatContractDate('2025-12-25T21:00:00Z'),'Qui, 25 dez · 18h');
 assert.equal(formatContractDate('2026-12-25T21:30:00Z'),'Sex, 25 dez · 18h30');
 assert.equal(formatContractDate('2026-01-01T01:05:00Z'),'Qua, 31 dez · 22h05');
 assert.equal(formatContractDate('2026-01-01T03:00:00Z'),'Qui, 1 jan · 00h');
 assert.equal(formatContractDate('2026-09-07T15:00:00Z'),'Seg, 7 set · 12h');
});
