const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
class Node{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.textContent='';this.attrs={}}append(...x){this.children.push(...x)}replaceChildren(...x){this.children=x}setAttribute(k,v){this.attrs[k]=v}addEventListener(){}}
const walk=node=>[node,...node.children.flatMap(walk)],find=(node,text)=>walk(node).find(x=>x.textContent===text);
let calls=[],resolve,reject;const document={getElementById:()=>new Node('div'),createElement:tag=>new Node(tag)};
const ctx=vm.createContext({document,console});vm.runInContext(fs.readFileSync('profile.js','utf8'),ctx);vm.runInContext(fs.readFileSync('rank-feedback.js','utf8'),ctx);
const api={rankVote:payload=>{calls.push(payload);return new Promise((r,j)=>{resolve=r;reject=j})}};const render=ctx.pjRankFeedback(api,'session',{'2':-1});
const up=p=>find(p,'▲'),down=p=>find(p,'▼'),pressed=b=>b.attrs['aria-pressed']==='true';
(async()=>{
 const pane=new Node('div'),notes=new Node('div');pane.append(notes);render(pane,{id:1});
 assert.equal(pane.children[0],notes);assert.equal(pane.children[1].tagName,'section');assert(!notes.children.length);
 assert(up(pane).title.includes('higher (harder)'));assert(down(pane).title.includes('lower (easier)'));
 assert(!pressed(up(pane))&&!pressed(down(pane)));
 const pending=up(pane).onclick();assert.equal(calls[0].direction,1);assert(down(pane).disabled);
 const reopen=new Node('div');render(reopen,{id:1});assert(up(reopen).disabled);
 await down(reopen).onclick();assert.equal(calls.length,1);resolve({direction:1,accepted:true});await pending;
 assert(pressed(up(reopen))&&!pressed(down(reopen)));assert(up(reopen).title.includes('Retract'));assert(down(reopen).title.includes('replaces'));
 const change=down(reopen).onclick();assert.equal(calls.at(-1).direction,-1);resolve({direction:-1,accepted:true});await change;
 assert(pressed(down(reopen))&&!pressed(up(reopen)));
 const retract=down(reopen).onclick();assert.equal(calls.at(-1).direction,0);resolve({direction:0,accepted:true});await retract;
 assert(!pressed(up(reopen))&&!pressed(down(reopen)));
 const existing=new Node('div');render(existing,{id:2});assert(pressed(down(existing)));
 const failed=up(existing).onclick();reject(Error('Network error'));await failed;assert(pressed(down(existing))&&!up(existing).disabled);assert(find(existing,'Network error'));
 console.log('PASS: sibling rank panel, tooltip labels, switch/retract, persisted choice, in-flight lock, failure recovery');
})().catch(e=>{console.error(e);process.exitCode=1});
