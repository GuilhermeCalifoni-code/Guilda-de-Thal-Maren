import {test} from 'node:test';
import assert from 'node:assert/strict';
import {distanceMeters,validDiceConfig,formatRoll,conditionsList,pollDelay} from '../src/vtt-utils.mjs';
test('measurement counts diagonal squares at 1.5 m',()=>{assert.equal(distanceMeters({x:0,y:0},{x:3,y:3}),4.5);assert.equal(distanceMeters({x:5,y:8},{x:1,y:8}),6);assert.equal(distanceMeters({x:0,y:0},{x:0,y:0}),0)});
test('dice validation rejects invalid count, modifier and advantage',()=>{const d={sides:20,count:1,modifier:0,roll_mode:'normal'};assert.ok(validDiceConfig(d));assert.ok(validDiceConfig({...d,roll_mode:'advantage'}));for(const x of [{count:11},{count:1.5},{modifier:-51},{sides:7},{roll_mode:'other'},{sides:6,roll_mode:'advantage'},{count:2,roll_mode:'disadvantage'}])assert.equal(validDiceConfig({...d,...x}),false)});
test('formats legacy and new roll records',()=>{assert.equal(formatRoll({sides:20,result:13}),'1d20');assert.equal(formatRoll({sides:20,count:1,modifier:3,dice:[4,17],roll_mode:'advantage'}),'1d20 + 3 · vantagem · [4, 17]')});
test('condition markers are unique',()=>assert.equal(new Set(conditionsList.map(c=>c.id)).size,conditionsList.length));
test('table refresh: fast while moving, slower when idle, closed or failing',()=>{const p={open:true,failed:false,changedAt:0};assert.equal(pollDelay(p,59999),1000);assert.equal(pollDelay(p,60000),2000);assert.equal(pollDelay({...p,open:false},0),5000);assert.equal(pollDelay({...p,failed:true},0),5000)});
