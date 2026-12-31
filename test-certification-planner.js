// Exercise the planner's actual pointer handlers using a small simulated map.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('security-certification-roadmap.html','utf8');
const handlers={},hint={},plan={items:{},overlay:true},strokes=[];
const tiles=['a','b','c'].map((id,i)=>({
 dataset:{scrId:id},closest(){return this},offsetWidth:30,classList:{contains:()=>false},
 getBoundingClientRect:()=>({x:i*100,y:50,width:30,height:20})
}));
const ctx={save(){},translate(){},rotate(){},beginPath(){},moveTo(){},lineTo(){},stroke(){strokes.push(true)},restore(){}};
const env={structuredClone,plan,hint,states:['Planned','Studying','Scheduled','Earned','Expired','Not pursuing'],
 chart:{addEventListener:(k,fn)=>handlers[k]=fn,setPointerCapture(){}},
 window:{addEventListener(){}},document:{addEventListener(){},elementFromPoint:x=>tiles[Math.floor(x/100)]},
 paths:{getContext:()=>ctx},innerWidth:400,innerHeight:300,requestAnimationFrame:()=>1,
 activeLinks:()=>tiles,hideTip(){},catalog:new Set(['a','b','c']),name:id=>id,
 save:next=>{Object.assign(plan,next);return true}};
vm.runInNewContext(source.slice(source.indexOf('let marking='),source.indexOf('function load(){'))+'\nmarking=true;this.drawMap=draw;',env);
function drag(from,to){
 const e={target:tiles[from],pointerId:2,button:0,isPrimary:true,clientX:from*100+15,clientY:60,preventDefault(){},stopPropagation(){}};
 handlers.pointerdown(e);e.clientX=to*100+15;handlers.pointermove(e);handlers.pointerup(e);handlers.lostpointercapture();
}
drag(0,1);drag(0,1);drag(1,2);
assert.equal(plan.items.a.status,'Planned');
assert.deepEqual([...plan.items.b.deps],['a']);
assert.deepEqual([...plan.items.c.deps],['b']);
drag(2,0);assert.match(hint.textContent,/circular/);assert.equal(plan.items.a.deps.length,0);
drag(1,1);assert.equal(plan.items.b.status,'Studying');assert.equal(plan.items.b.deps[0],'a');
drag(1,5);assert.equal(plan.items.b.status,'Studying');
env.drawMap();assert.equal(strokes.length,4);
console.log('PASS: drag direction, duplicate and circular paths, click preservation, off-map drops and two outlined arrows.');
