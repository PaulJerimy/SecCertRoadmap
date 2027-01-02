// Read-only profile previews and plan ordering. No storage or navigation side effects.
function profilePlanDate(item){return (item.status==='Earned'?item.renewal:item.target)||''}
function profileSortPlan(items,names,mode,reverse=false){
    const label=id=>names.get(id)?.[0]||'Certification #'+id;
    const date=item=>{const value=profilePlanDate(item);return /^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))?value:null};
    const difficulty=id=>{const value=names.get(id)?.[2];return Number.isFinite(value)?value:null};
    const compare=(a,b)=>a==null?(b==null?0:1):b==null?-1:(typeof a==='number'?a-b:a.localeCompare(b))*(reverse?-1:1);
    return [...items].sort((a,b)=>{
        const result=mode==='time'?compare(date(a[1]),date(b[1])):mode==='difficulty'?compare(difficulty(a[0]),difficulty(b[0])):compare(label(a[0]),label(b[0]));
        return result||label(a[0]).localeCompare(label(b[0]))||a[0].localeCompare(b[0]);
    });
}
function profilePreviewLayout(plan,names){
    const items=plan?.items||{},ids=Object.keys(items),steps=new Map(),remaining=new Set(ids);
    const deps=id=>Array.isArray(items[id]?.deps)?items[id].deps.map(String):[];
    while(remaining.size){
        const ready=[...remaining].filter(id=>deps(id).every(d=>!remaining.has(d)));
        if(!ready.length)break;
        for(const id of ready){steps.set(id,1+Math.max(0,...deps(id).map(d=>steps.get(d)||0)));remaining.delete(id)}
    }
    const stage=(id,max=10)=>Math.min(max,Number.isInteger(items[id]?.prStage)&&items[id].prStage>=1?items[id].prStage:steps.get(id)||1);
    const stored=plan?.prColumns,defaultName=i=>i===0?'Foundation':'Step '+(i+1);
    const columns=Array.isArray(stored)&&stored.length?stored.slice(0,10).map((v,i)=>typeof v==='string'&&v.trim()?v.trim().slice(0,60):defaultName(i)):Array.from({length:Math.max(1,...ids.map(id=>stage(id)))},(_,i)=>defaultName(i));
    const positions=new Map();
    for(let s=1;s<=columns.length;s++){
        const members=ids.filter(id=>stage(id,columns.length)===s).sort((a,b)=>(items[a].prOrder??Infinity)-(items[b].prOrder??Infinity)||(names.get(a)?.[0]||a).localeCompare(names.get(b)?.[0]||b));
        const used=new Set();
        for(const id of members){const row=items[id].prRow;if(Number.isInteger(row)&&row>=1&&row<=1000&&!used.has(row)){positions.set(id,{stage:s,row});used.add(row)}}
        let next=1;for(const id of members)if(!positions.has(id)){while(used.has(next))next++;positions.set(id,{stage:s,row:next});used.add(next)}
    }
    const rows=Math.max(1,Number.isInteger(plan?.prRows)?Math.min(1000,plan.prRows):1,...[...positions.values()].map(p=>p.row));
    return {items,columns,positions,rows,deps};
}
function profilePreviewPath(a,b,from,to,lane){
    if(from===to){const x=Math.max(a.right,b.right)+22;return `M ${a.right} ${a.y} C ${x} ${a.y} ${x} ${b.y} ${b.right} ${b.y}`}
    if(to===from+1){const mid=(a.right+b.left)/2;return `M ${a.right} ${a.y} C ${mid} ${a.y} ${mid} ${b.y} ${b.left} ${b.y}`}
    const reverse=to<from,sx=reverse?a.left:a.right,tx=reverse?b.right:b.left,side=reverse?-1:1;
    return `M ${sx} ${a.y} H ${sx+side*24} V ${lane} H ${tx-side*24} V ${b.y} H ${tx}`;
}
function profileRenderPreview(parent,plan,title,names,markerId,shared=false){
    const {items,columns,positions,rows,deps}=profilePreviewLayout(plan,names);
    const name=id=>names.get(id)?.[0]||'Certification #'+id;
    const addEl=(p,tag,text='',cls='')=>{const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;p.append(el);return el};
    addEl(parent,'h3',plan?.prTitle||title,'preview-title');
    const scroll=addEl(parent,'div','','preview-scroll');scroll.tabIndex=0;scroll.setAttribute('aria-label','Roadmap preview, scroll horizontally to view all columns');
    const grid=addEl(scroll,'div','','preview-grid');grid.style.gridTemplateColumns=`repeat(${columns.length}, 260px)`;grid.style.gridTemplateRows=`auto repeat(${rows}, minmax(76px, auto))`;
    const headers=columns.map((label,i)=>{const h=addEl(grid,'div',label,'preview-column');h.style.gridColumn=String(i+1);h.style.gridRow='1';return h});
    const palette={network:['#70ad47','#142f10'],iam:['#008080','#fff'],engineer:['#fa8e36','#331400'],asset:['#e4ac03','#2e2300'],mgmt:['#2a2a2a','#fff'],test:['#683e9b','#fff'],software:['#6bb3f6','#112c47']};
    const cards=new Map();
    for(const [id,pos] of positions){
        const item=items[id],[label,provider,,domain,css,full]=names.get(id)||[name(id),''];
        const [color,ink]=domain==='ops'?[String(css).startsWith('redops')?'#c0514d':'#2e5688','#fff']:palette[domain]||['#dce6f2','#123b50'];
        const card=addEl(grid,'article','','preview-card');card.style.gridColumn=String(pos.stage);card.style.gridRow=String(pos.row+1);card.style.setProperty('--preview-domain',color);card.style.setProperty('--preview-ink',ink);cards.set(id,card);
        const identity=addEl(card,'div','','preview-tile'),bar=addEl(identity,'div','','preview-bar');addEl(bar,'strong',label);if(!shared){const chip=addEl(bar,'span',item.status||'Planned','chip');chip.dataset.status=item.status||'Planned';}
        let longName=full||label;if(provider&&longName.toLowerCase().startsWith(provider.toLowerCase())&&/^[\s:\p{Dash_Punctuation}]/u.test(longName.slice(provider.length)))longName=longName.slice(provider.length).replace(/^[\s:\p{Dash_Punctuation}]+/u,'');
        addEl(identity,'div',[provider,longName].filter(Boolean).join(' - '),'preview-cert-name');
        const date=profilePlanDate(item);if(date)addEl(card,'small',(item.status==='Earned'?'Renewal: ':'Target: ')+date);
        if(deps(id).length)addEl(card,'small','Requires '+deps(id).map(name).join(', '));
        const tasks=Array.isArray(item.tasks)?item.tasks:[];if(tasks.length){const done=tasks.filter(t=>t.done).length;addEl(card,'small',`${done} of ${tasks.length} study tasks complete`);const progress=addEl(card,'progress');progress.max=tasks.length;progress.value=done;progress.setAttribute('aria-label','Study tasks')}
        const costs=Object.entries(item.cost||{}).filter(([,amount])=>Number.isFinite(amount));if(costs.length)addEl(card,'small','Estimated cost: '+costs.map(([currency,amount])=>currency+' '+amount.toLocaleString()).join(' / '));
        if(typeof item.notes==='string'&&item.notes.trim())addEl(card,'p',item.notes,'preview-notes');
    }
    if(!positions.size)addEl(parent,'p','No certifications in this roadmap.','muted');
    if(!document.createElementNS||!positions.size)return ()=>{};
    const ns='http://www.w3.org/2000/svg',svgEl=(p,tag,attrs)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));p.append(e);return e};
    const svg=svgEl(grid,'svg',{class:'preview-arrows','aria-hidden':'true'}),defs=svgEl(svg,'defs',{}),marker=svgEl(defs,'marker',{id:markerId,markerWidth:8,markerHeight:8,refX:7,refY:4,orient:'auto',viewBox:'0 0 8 8'});svgEl(marker,'path',{d:'M 0 0 L 8 4 L 0 8 Z',fill:'#345d78'});const paths=svgEl(svg,'g',{});
    let frame=0;const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const base=grid.getBoundingClientRect();if(!base.width)return;svg.setAttribute('viewBox',`0 0 ${base.width} ${base.height}`);paths.replaceChildren();const lane=Math.max(...headers.map(h=>h.getBoundingClientRect().bottom-base.top))+12;const bounds=id=>{const r=cards.get(id).getBoundingClientRect();return {left:r.left-base.left,right:r.right-base.left,y:r.top-base.top+r.height/2}};for(const [id,pos] of positions)for(const from of new Set(deps(id))){if(from===id||!cards.has(from))continue;svgEl(paths,'path',{d:profilePreviewPath(bounds(from),bounds(id),positions.get(from).stage,pos.stage,lane),fill:'none',stroke:'#345d78','stroke-width':2,'marker-end':`url(#${markerId})`})}})};
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;observer?.observe(grid);for(const card of cards.values())observer?.observe(card);window.addEventListener('resize',schedule);schedule();
    return ()=>{observer?.disconnect();window.removeEventListener('resize',schedule);cancelAnimationFrame(frame)};
}
