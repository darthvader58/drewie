import test from 'node:test';
import assert from 'node:assert/strict';
import { selectConversation } from '../shared/conversation.js';
import { validateInput } from '../server/index.js';
import { demos } from '../server/demos.js';
const conversation=turns=>({title:'Memory map',drawing:demos.memory.steps[0],turns});
test('long conversation retrieves a distant definition and keeps later corrections in order',()=>{
 const turns=Array.from({length:100},(_,i)=>({question:`Question about unrelated example ${i}`,answer:'This is a different calculation.'}));
 turns[2]={question:'Call the virtual page offset the crumb.',answer:'Crumb means page offset.'};
 turns[78]={question:'Correction: now use crumb for cache-line offset, not page offset.',answer:'The later definition supersedes the earlier one.'};
 const c=selectConversation(conversation(turns),'What did we mean by crumb?');
 assert.equal(c.totalTurns,100);assert.ok(c.turns.some(t=>t.turnNumber===3));assert.ok(c.turns.some(t=>t.turnNumber===79));
 assert.ok(c.turns.length<=30);assert.deepEqual(c.turns.slice(-6).map(t=>t.turnNumber),[95,96,97,98,99,100]);
 assert.ok(c.turns.reduce((n,t)=>n+t.question.length+t.answer.length,0)<=32000);
 assert.equal(turns.length,100);assert.equal(turns[0].turnNumber,undefined);
});
test('history size is bounded and survives input validation with a new source marker',()=>{
 const turns=Array.from({length:200},()=>({question:'A question',answer:'An answer'}));
 const input={harness:'codex',question:'Continue here',context:{},conversation:{...conversation(turns),sourceChanged:true}};
 assert.equal(validateInput(input).conversation.turns.length,200);
 assert.throws(()=>validateInput({...input,conversation:conversation([...turns,turns[0]])}),/Invalid drawing conversation/);
 assert.throws(()=>validateInput({...input,conversation:{...input.conversation,sourceChanged:'yes'}}),/Invalid drawing conversation/);
});
test('retrieved context respects a tight prompt budget without mutating the archive',()=>{
 const turns=Array.from({length:60},(_,i)=>({question:`Please remember the parameter ${i}`,answer:'x'.repeat(3500)}));
 const selected=selectConversation(conversation(turns),'parameter 3',{budget:8000});
 assert.ok(selected.turns.reduce((n,t)=>n+t.question.length+t.answer.length,0)<=8000);
 assert.equal(selected.omittedTurns,60-selected.turns.length);assert.equal(turns.length,60);
});
test('older long replies are excerpted around the query so the buried fact still reaches the model',()=>{
 const filler=n=>'Unrelated tangent about scheduling and errands. '.repeat(n);
 const turns=Array.from({length:40},(_,i)=>({question:`Chat ${i}`,answer:filler(60)}));
 turns[4]={question:'Let me tell you about my setup.',answer:`${filler(40)}My lab bench oscilloscope samples at 200 megasamples. ${filler(40)}`};
 const c=selectConversation(conversation(turns),'What sample rate does my oscilloscope use?');
 const old=c.turns.find(t=>t.turnNumber===5);
 assert.ok(old,'the distant turn is retrieved');assert.match(old.answer,/200 megasamples/);assert.match(old.answer,/^…/);
 assert.ok(old.question.length+old.answer.length<=1200+2);
 for(const t of c.turns.slice(-6))assert.equal(t.answer,turns[t.turnNumber-1].answer,'recent turns stay verbatim');
});
