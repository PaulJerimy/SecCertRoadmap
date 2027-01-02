// Profile dashboard uses the same versioned records as the roadmap tools.
async function profilePage(api,catalog){
    if(!api)throw Error('WordPress profile adapter missing.');
    const model=await api.load(),{user,session,records}=model;
    let publications=model.publications||{};
    const contribution=model.contribution||{points:0,weekStreak:0,weeklyPoints:0,upvotePoints:0};
    const hasCommunity=typeof api.community==='function';
    const rankAdmin=!!(user&&model.rankAdmin&&typeof api.rankReport==='function');
    const quotas=model.quotas||{custom:5,personal:5,views:5,bytes:5242880,usedBytes:0};
    const profileRank=model.profileRank||{level:1,title:'Novice',adminLevel:0,adminTitle:'Member'};
    const canManage=Boolean(profileRank.canManageRanks&&api.roleLookup&&api.roleChange);
    const rankCatalog=model.rankCatalog||['Novice','Associate','Practitioner','Senior','Lead','Principal','Fellow'].map((title,i)=>({level:i+1,title,custom:[5,10,15,20,30,40,50][i],personal:[5,10,15,20,30,40,50][i],views:[5,10,15,20,30,40,50][i],bytes:[5,10,15,20,30,40,50][i]*1048576}));
    const account=model.account||{displayName:user,email:'',sessions:null};
    const $=id=>document.getElementById(id), content=$('profile-content'), nav=$('profile-nav'), dialog=$('profile-dialog'), message=$('profile-message');
    const statusList=['Planned','Studying','Scheduled','Earned','Expired','Not pursuing'];
    const names=new Map(catalog.map(([id,...data])=>[String(id),data]));
    const blank=()=>({items:{},budgets:{},overlay:true});
    const read=(key,fallback)=>{const raw=records[key]?.value;if(raw==null)return fallback;try{return JSON.parse(raw)}catch{throw Error('Saved '+key+' could not be read. Export your data before making changes.')}};
    const activePlan=()=>read('plan',blank());
    const customSlots=()=>{const list=read('editor:versions',Array(quotas.custom).fill(null));if(!Array.isArray(list))throw Error('Custom roadmap versions are invalid.');while(list.length<quotas.custom)list.push(null);return list};
    const personalSlots=()=>{const list=read('personal:versions',[]);if(!Array.isArray(list))throw Error('Personal roadmap versions are invalid.');return list};
    const dateText=date=>{if(!date)return 'Not set';const x=new Date(date.length===10?date+'T00:00:00':date);return Number.isNaN(+x)?'Not set':x.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})};
    const countPlan=p=>Object.keys(p?.items||{}).length;
    const now=()=>new Date().toISOString();
    const nameFor=id=>names.get(id)||['Certification #'+id,''];
    const top=$('profile-top-actions');let selected=hasCommunity&&location.hash==='#gallery'?'Custom roadmap gallery':'Overview',busy=false,planSort='time',planReverse=false,previewId=0;
    const previewCleanups=new Set();
    const link=(parent,label,url,cls='')=>{const a=add(parent,'a',label,'action '+cls);a.href=url;return a};
    const report=(text,error=false)=>{message.textContent=text;message.setAttribute('role',error?'alert':'status')};
    const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('pj-account'):null;
    if(channel)channel.onmessage=()=>location.reload();
    window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
    const changed=()=>{channel?.postMessage('changed');location.reload()};
    function download(filename,value){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
    function exportData(){act(async()=>{const fresh=await api.load();if(fresh.user!==user||fresh.session!==session)throw Error('Session changed. Sign in again.');download('my-roadmap-data.json',{username:user,account:{displayName:fresh.account?.displayName||user,email:fresh.account?.email||''},exportedAt:now(),records:fresh.records,rankVotes:fresh.rankVotes||{},profileRank:fresh.profileRank||null})})}
    async function save(key,value){const version=records[key]?.version||0;const data=value===null?null:JSON.stringify(value);const result=await api.save({key,value:data,version,session});records[key]={value:Object.hasOwn(result,'value')?result.value:data,version:result.version};if(result.publications)publications=result.publications}
    async function act(fn){if(busy)return;busy=true;const controls=[...document.querySelectorAll('#pj-profile button,#pj-profile input,#pj-profile select')].filter(x=>!x.disabled);controls.forEach(x=>x.disabled=true);try{await fn()}catch(e){report(e.message||'Unable to save.',true);const error=dialog.open&&dialog.querySelector('[role=alert]');if(error)error.textContent=e.message}finally{busy=false;controls.forEach(x=>x.disabled=false)}}
    function section(title,description){const p=add(content,'section','','panel');const head=add(p,'div','','panel-head'),text=add(head,'div');add(text,'h2',title);if(description)add(text,'p',description,'muted');return {p,head}}
    function field(form,label,type,value='',opts={}){const input=add(add(form,'label',label),'input');Object.assign(input,{type,value,...opts});return input}
    function submit(form,label,fn){const b=add(form,'button',label,'primary');b.type='submit';form.onsubmit=e=>{e.preventDefault();act(fn)};return b}
    function openDialog(title,description){dialog.replaceChildren();add(dialog,'h2',title).id='profile-dialog-title';if(description)add(dialog,'p',description);const f=add(dialog,'form');const error=add(f,'div');error.setAttribute('role','alert');dialog.showModal();return f}
    function dialogActions(form,label,fn){const row=add(form,'div','','row');button(row,'Cancel',()=>dialog.close());const b=add(row,'button',label,'primary');b.type='submit';form.onsubmit=e=>{e.preventDefault();act(fn)}}
    function askName(title,initial,fn,chooseVisibility=false){const f=openDialog(title,'Enter a name for this saved roadmap.');const input=field(f,'Roadmap name','text',initial,{required:true,maxLength:60});let visibility=null;if(chooseVisibility&&hasCommunity){visibility=add(add(f,'label','Visibility'),'select');visibility.add(new Option('Public — include in the gallery','public'));visibility.add(new Option('Private — only you','private'));visibility.value='public';add(f,'p','Public roadmaps and your username are visible to verified members. Check custom tiles and notes for personal information before sharing.','muted')}dialogActions(f,'Save',async()=>{const name=input.value.trim();if(!name)throw Error('Enter a name.');await fn(name,visibility?visibility.value==='public':undefined);dialog.close();render();report('Roadmap saved.')});input.focus()}
    function listRow(parent,title,meta){const row=add(parent,'div','','roadmap'),info=add(row,'div');add(info,'h3',title);add(info,'p',meta,'muted');return add(row,'div','','row')}
    function stats(parent,entries){const grid=add(parent,'div','','stats');for(const [label,value] of entries){const box=add(grid,'div','','stat');add(box,'strong',String(value));add(box,'span',label)}}
    function go(label){if(busy)return;selected=label;render();content.scrollIntoView({block:'nearest'})}
    function render(){for(const cleanup of previewCleanups)cleanup();previewCleanups.clear();content.replaceChildren();for(const b of nav.children){if(b.textContent===selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
        try{({Overview:overview,'Custom roadmaps':custom,'Personal roadmaps':personal,'Certification plan':planSection,'Account settings':settings,'Security & privacy':security,'Rank feedback':rankFeedback,'Profile ranks':ranks,'Role management':manageRoles,'Community':communityLibrary,'Custom roadmap gallery':()=>communityLibrary(true),'Community reports':communityReports}[selected])()}catch(e){report(e.message,true)}}
    async function signout(){await api.logout();changed()}
    link(top,'Security roadmap',api.urls[0]);
    if(!user){
        state.textContent='Guest';$('profile-guest').hidden=false;const guest=add($('profile-guest'),'section','','panel guest');add(guest,'h2','Sign in to your profile');add(guest,'p','Manage saved roadmaps and your certification plan. Guest work remains separate in your browser.');
        if(api!==localAccounts){link(guest,'Sign in',api.loginUrl,'primary');return}
        let register=false;
        function authForm(){guest.replaceChildren();add(guest,'h2',register?'Create local profile':'Sign in to your profile');add(guest,'p','Local preview only. Use a test password. Guest work stays separate.','muted');const f=add(guest,'form');const name=field(f,'Username','text','',{required:true,pattern:'[A-Za-z0-9_]{3,32}',autocomplete:'username'});const pw=field(f,'Password','password','',{required:true,minLength:12,maxLength:128,autocomplete:register?'new-password':'current-password'});const registration=register?registrationFields(f):null;submit(f,register?'Create profile':'Sign in',async()=>{try{await api.auth(register?'register':'login',{name:name.value,password:pw.value,...(registration?registration.payload():{})});changed()}catch(e){registration?.reset();throw e}});button(guest,register?'Use existing profile':'Create profile',()=>{register=!register;authForm()})}
        authForm();return;
    }
    state.textContent='Signed in · '+profileRank.title;$('profile-name').textContent=account.displayName||user;
    const badgeHost=$('profile-name');const badge=add(badgeHost.parentNode||top,'span',profileRank.title,'rank-badge');badge.dataset.level=String(profileRank.level);
    if(profileRank.adminLevel>0){add(badgeHost.parentNode||top,'span',profileRank.adminTitle,'admin-badge')}
    $('profile-initial').textContent=(account.displayName||user).slice(0,1).toUpperCase();button(top,'Sign out',()=>act(signout));$('profile-workspace').hidden=false;
    if(account.emailVerified===false){
        state.textContent='Email verification required';
        const {p}=section('Verify your email','Verify your email before saving to your profile or voting. Your existing saved data is preserved.');
        if(api.account)verification(p);else if(api.accountUrl)link(p,'Verify email',api.accountUrl,'primary');
        button(p,'Export my data',exportData);
        return;
    }
    function verification(p){
        const f=add(p,'form');const email=field(f,'Email address','email',account.pendingEmail||account.email||'',{required:true,maxLength:254,autocomplete:'email'});
        const pw=account.emailVerified?field(f,'Current password','password','',{required:true,minLength:12,autocomplete:'current-password'}):null;
        submit(f,'Send verification code',async()=>{await api.account('email-request',{session,email:email.value,password:pw?.value});report('Verification code issued. Check the local server terminal.');});
        add(p,'p','Local preview: verification codes are printed in the server terminal, not sent as email.','muted');
        const check=add(p,'form'),code=field(check,'Verification code','text','',{required:true,autocomplete:'one-time-code'});
        submit(check,'Verify email',async()=>{await api.account('email-verify',{session,code:code.value.trim()});changed()});
    }
    for(const label of ['Overview','Profile ranks','Custom roadmaps','Personal roadmaps','Certification plan',...(hasCommunity?['Custom roadmap gallery','Community']:[]),'Account settings','Security & privacy',...(rankAdmin?['Rank feedback',...(hasCommunity?['Community reports']:[])]:[]),...(canManage?['Role management']:[])])button(nav,label,()=>go(label));
    function overview(){const {p}=section('Your workspace');const plan=activePlan(),slots=customSlots(),personalCopies=personalSlots();stats(p,[['Saved custom roadmaps',slots.filter(Boolean).length+' / '+quotas.custom],['Saved personal roadmaps',personalCopies.length+' / '+quotas.personal],['Saved views',((read('views0',[]).length+read('views3',[]).length))+' / '+quotas.views],['Certifications in plan',countPlan(plan)],['Contribution points',contribution.points],['Weekly streak',contribution.weekStreak+' weeks'],['Profile storage',((quotas.usedBytes||0)/1048576).toFixed(2)+' / '+(quotas.bytes/1048576)+' MB']]);
        const row=add(p,'div','','row');link(row,'Custom Roadmap Editor',api.urls[2],'primary');link(row,'Personal Roadmap Builder',api.urls[1]);
        const {p:next}=section('Certification progress');const earned=Object.values(plan.items||{}).filter(x=>x.status==='Earned').length;stats(next,[['Earned',earned],['Studying or scheduled',Object.values(plan.items||{}).filter(x=>['Studying','Scheduled'].includes(x.status)).length],['Planned',Object.values(plan.items||{}).filter(x=>x.status==='Planned').length]]);button(next,'View certification plan',()=>go('Certification plan'));
        const {p:views}=section('Saved views','Named search and filter settings. Open the original roadmap to apply or manage a saved view.');for(const [key,label,url] of [['views0','Security certification roadmap',api.urls[0]],['views3','IT Career Roadmap',api.urls[3]]]){const entries=read(key,[]);const actions=listRow(views,label,entries.length?entries.length+' saved views':'No saved views');link(actions,'Open roadmap',url);for(const entry of entries){const actions=listRow(views,entry.label,creationLabel(entry));shareControls(actions,entry,key)}}
    }
    function custom(){const {p,head}=section('Custom roadmaps','Your current working map and named version slots. Opening a saved version replaces the working map, not the saved version.');link(head,'Open editor',api.urls[2],'primary');if(hasCommunity)button(head,'Browse gallery',()=>go('Custom roadmap gallery'));const draft=read('editor',null),slots=customSlots();
        const draftRow=listRow(p,'Current working map',draft?`${draft.placements?.length||0} placed tiles`:'No working map saved yet');link(draftRow,'Continue',api.urls[2]);if(draft){button(draftRow,'Export',()=>download('custom-roadmap.json',draft));button(draftRow,'Save a copy',()=>{const index=slots.indexOf(null);if(index<0||slots.filter(Boolean).length>=quotas.custom){report('Saved roadmap quota reached. Delete a saved copy first.',true);return}askName('Save custom roadmap',draft.layout?.info?.title||'',async (name,publish)=>{const {editing,activeSlot,...map}=draft;slots[index]={name,savedAt:now(),map,...(publish===undefined?{}:{publishOnSave:publish})};await save('editor:versions',slots)},true)})}
        add(p,'h3',slots.filter(Boolean).length+' of '+quotas.custom+' saved versions');if(!slots.some(Boolean))add(p,'p','Save a named version in the editor to see it here.','empty');
        slots.forEach((entry,index)=>{if(!entry)return;const row=listRow(p,entry.name,`${entry.map?.placements?.length||0} placed tiles | Saved ${dateText(entry.savedAt)} | ${creationLabel(entry)} | ${publications[entry.itemId]?.published?'Public':'Private'}`);shareControls(row,entry,'editor:versions');button(row,'Open',()=>act(async()=>{if(draft&&!confirm('Replace the current custom working map with '+entry.name+'? Save a copy first if needed.'))return;await save('editor',{...entry.map,activeSlot:index,editing:true});location.assign(api.urls[2])}));button(row,'Rename',()=>askName('Rename custom roadmap',entry.name,async name=>{slots[index]={...entry,name,...(publications[entry.itemId]?.published?{publishOnSave:true}:{})};await save('editor:versions',slots)}));button(row,'Copy',()=>{const target=slots.indexOf(null);if(target<0||slots.filter(Boolean).length>=quotas.custom){report('Saved roadmap quota reached.',true);return}askName('Copy custom roadmap',entry.name+' copy',async (name,publish)=>{slots[target]={...entry,name,savedAt:now(),...(publish===undefined?{}:{publishOnSave:publish})};delete slots[target].itemId;delete slots[target].creatorRank;await save('editor:versions',slots)},true)});button(row,'Export',()=>download('custom-roadmap.json',entry.map));button(row,'Delete',()=>act(async()=>{if(!confirm('Delete saved version '+entry.name+'? The working map is unchanged.'))return;slots[index]=null;await save('editor:versions',slots);render();report('Saved version deleted.')}),'danger')});
    }
    function previewToggle(parent,actions,plan,title,shared=false){
        const region=add(parent,'div','','profile-preview');region.id='profile-preview-'+(++previewId);region.hidden=true;
        let cleanup=null;const toggle=button(actions,'View roadmap',()=>{
            if(region.hidden){region.hidden=false;try{cleanup=profileRenderPreview(region,plan,title,names,region.id+'-arrow',shared);previewCleanups.add(cleanup)}catch(e){region.replaceChildren();region.hidden=true;report(e.message||'Unable to show roadmap.',true);return}}
            else{cleanup?.();previewCleanups.delete(cleanup);cleanup=null;region.replaceChildren();region.hidden=true}
            toggle.textContent=region.hidden?'View roadmap':'Hide roadmap';toggle.setAttribute('aria-expanded',String(!region.hidden));
        });toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls',region.id);
    }
    function personal(){const {p,head}=section('Personal roadmaps','A single active plan is shared with the certification roadmap. Save named snapshots to keep multiple career paths, including their statuses, dates and prerequisite links.');link(head,'Open builder',api.urls[1],'primary');const plan=activePlan(),copies=personalSlots();const row=listRow(p,plan.prTitle||'Active personal roadmap',`${countPlan(plan)} certifications | Working plan`);previewToggle(p,row,plan,'Active personal roadmap');link(row,'Continue',api.urls[1]);button(row,'Save a copy',()=>{if(copies.length>=quotas.personal){report('The '+quotas.personal+' saved personal-roadmap limit has been reached.',true);return}askName('Save personal roadmap',plan.prTitle||'',async name=>{copies.push({name,savedAt:now(),plan:structuredClone(plan)});await save('personal:versions',copies)})});button(row,'Export',()=>download('personal-roadmap.json',plan));button(row,'Start blank',()=>act(async()=>{if(!confirm('Start a blank roadmap? This clears the active certification plan. Save a copy first if needed.'))return;await save('plan',blank());location.assign(api.urls[1])}));
        add(p,'h3',copies.length+' of '+quotas.personal+' saved roadmaps');if(!copies.length)add(p,'p','Save a copy of your active roadmap to build your inventory.','empty');copies.forEach((entry,index)=>{const actions=listRow(p,entry.name,`${countPlan(entry.plan)} certifications | Saved ${dateText(entry.savedAt)} | ${creationLabel(entry)}`);shareControls(actions,entry,'personal:versions');previewToggle(p,actions,entry.plan,entry.name);button(actions,'Open',()=>act(async()=>{if(!confirm('Open '+entry.name+'? This replaces the active personal roadmap and the shared certification plan, including certification statuses and dates.'))return;await save('plan',structuredClone(entry.plan));location.assign(api.urls[1])}));button(actions,'Rename',()=>askName('Rename personal roadmap',entry.name,async name=>{copies[index]={...entry,name};await save('personal:versions',copies)}));button(actions,'Copy',()=>{if(copies.length>=quotas.personal){report('The '+quotas.personal+' saved personal-roadmap limit has been reached.',true);return}askName('Copy personal roadmap',entry.name+' copy',async name=>{const copy={...entry,name,savedAt:now()};delete copy.itemId;delete copy.creatorRank;copies.push(copy);await save('personal:versions',copies)})});button(actions,'Export',()=>download('personal-roadmap.json',entry.plan));button(actions,'Delete',()=>act(async()=>{if(!confirm('Delete saved roadmap '+entry.name+'? The active plan is unchanged.'))return;copies.splice(index,1);await save('personal:versions',copies);render();report('Saved roadmap deleted.')}),'danger')});
    }
    function planSection(){const {p,head}=section('My certification plan','Certification status, target dates, renewals and task progress from the active roadmap.');link(head,'Manage in builder',api.urls[1],'primary');const plan=activePlan(),items=Object.entries(plan.items||{});stats(p,[['Total certifications',items.length],['Earned',items.filter(([,x])=>x.status==='Earned').length],['Studying / scheduled',items.filter(([,x])=>['Studying','Scheduled'].includes(x.status)).length]]);
        if(!items.length){add(p,'p','Your plan is empty. Add certifications from the Security Certification Roadmap or Personal Roadmap Builder.','empty');link(p,'Browse certifications',api.urls[0]);return}
        const filters=add(p,'div','','fields'),search=field(filters,'Search certifications','search');const select=add(add(filters,'label','Status'),'select');for(const s of ['All statuses',...statusList])select.add(new Option(s,s));const sort=add(add(filters,'label','Sort by'),'select');for(const [label,value] of [['Time (target / renewal)','time'],['Alphabetical','alphabetical'],['Difficulty','difficulty']])sort.add(new Option(label,value));sort.value=planSort;const order=add(add(filters,'div','','plan-order'),'button');order.type='button';const orderLabel=()=>{order.textContent=({time:['Earliest first','Latest first'],alphabetical:['A to Z','Z to A'],difficulty:['Easiest first','Hardest first']})[planSort][Number(planReverse)];order.setAttribute('aria-label','Reverse sort order, currently '+order.textContent)};orderLabel();sort.onchange=()=>{planSort=sort.value;planReverse=false;orderLabel();rows()};order.onclick=()=>{planReverse=!planReverse;orderLabel();rows()};const scroller=add(p,'div','','table-scroll'),table=add(scroller,'table'),thead=add(table,'thead'),hr=add(thead,'tr');for(const h of ['Certification','Status','Target / renewal','Tasks',''])add(hr,'th',h).scope='col';const body=add(table,'tbody');
        function rows(){body.replaceChildren();const q=search.value.trim().toLowerCase();for(const [id,item] of profileSortPlan(items,names,planSort,planReverse)){const [label,provider]=nameFor(id);if((select.value!=='All statuses'&&select.value!==item.status)||!`${label} ${provider}`.toLowerCase().includes(q))continue;const tr=add(body,'tr'),cert=add(tr,'td');add(cert,'strong',label);add(cert,'div',provider,'muted');const chip=add(add(tr,'td'),'span',item.status,'chip');chip.dataset.status=item.status;add(tr,'td',dateText(profilePlanDate(item)));const tasks=item.tasks||[];add(tr,'td',tasks.filter(t=>t.done).length+'/'+tasks.length);button(add(tr,'td'),'Edit',()=>editPlan(id,item))}if(!body.children.length){const td=add(add(body,'tr'),'td','No matching certifications.');td.colSpan=5}}search.oninput=select.onchange=rows;rows();button(p,'Export plan',()=>download('certification-plan.json',plan));
        function editPlan(id,item){const f=openDialog('Edit '+nameFor(id)[0],'Advanced prerequisite, task, cost and notes editing is available in the roadmap builder.');const sel=add(add(f,'label','Status'),'select');for(const s of statusList)sel.add(new Option(s,s));sel.value=item.status;const target=field(f,'Target date','date',item.target||''),renewal=field(f,'Renewal date','date',item.renewal||'');dialogActions(f,'Save plan',async()=>{plan.items[id]={...item,status:sel.value,target:target.value,renewal:renewal.value};await save('plan',plan);dialog.close();render();report('Certification plan updated.')})}
    }
    function creationLabel(entry){return entry.creatorRank?'Created as '+(rankCatalog.find(r=>r.level===entry.creatorRank)?.title||'Unknown'):'Creator rank not recorded'}
    function shareControls(actions,entry,key){
        if(!hasCommunity||!entry.itemId)return;
        const state=publications[entry.itemId];
        const published=state?.published;
        if(state?.hidden)add(actions,'span','Hidden by moderator','chip');
        const change=async publish=>{
            if(publish&&!confirm('Share a read-only snapshot with verified community members? Your username, title and creation rank will be visible. '+(key==='personal:versions'?'Personal statuses, dates, notes, tasks and costs are omitted.':'Review the item for personal information first.')))return;
            const response=await api.community('publish',{session,itemId:entry.itemId,publish});
            publications=response.publications;render();report(publish?'Shared snapshot published.':'Shared snapshot unpublished.');
        };
        if(published){button(actions,'Update shared copy',()=>act(()=>change(true)));button(actions,'Unpublish',()=>act(()=>change(false)));}
        else button(actions,'Publish',()=>act(()=>change(true)));
    }
    function renderCustomPreview(parent,map,expanded){
        const raw=Array.isArray(map?.placements)?map.placements:[];
        const tiles=raw.filter(x=>x&&Number.isInteger(x.row)&&x.row>=1&&x.row<=100&&Number.isInteger(x.col)&&x.col>=1&&x.col<=100).slice(0,1000);
        if(!tiles.length){add(parent,'p','No placed certification tiles.','muted');return}
        const custom=new Map((Array.isArray(map.layout?.custom)?map.layout.custom:[]).filter(x=>x&&typeof x.id==='string').map(x=>[x.id,x.label||x.name||'Custom tile']));
        const colour={network:'#70ad47',iam:'#008080',engineer:'#fa8e36',asset:'#e4ac03',mgmt:'#485665',test:'#683e9b',software:'#6bb3f6',ops:'#2e5688'};
        const minRow=Math.min(...tiles.map(x=>x.row)),maxRow=Math.max(...tiles.map(x=>x.row)),minCol=Math.min(...tiles.map(x=>x.col)),maxCol=Math.max(...tiles.map(x=>x.col+Math.min(100-x.col,Math.max(0,(Number.isInteger(x.span)?x.span:1)-1))));
        const scroll=add(parent,'div','',expanded?'gallery-map-scroll':'gallery-thumb-scroll'),grid=add(scroll,'div','',expanded?'gallery-map':'gallery-thumbnail');
        grid.setAttribute('aria-label','Custom roadmap with '+raw.length+' placed tiles');
        grid.style.gridTemplateColumns='repeat('+(maxCol-minCol+1)+', '+(expanded?'minmax(80px,1fr)':'minmax(0,1fr)')+')';
        grid.style.gridTemplateRows='repeat('+(maxRow-minRow+1)+', '+(expanded?'30px':'minmax(1px,1fr)')+')';
        for(const tile of tiles){const info=names.get(String(tile.id)),label=info?.[0]||custom.get(String(tile.id))||'Custom tile',node=add(grid,'span',expanded?String(label):'','gallery-tile');node.title=String(label);node.style.gridRow=String(maxRow-tile.row+1);node.style.gridColumn=(tile.col-minCol+1)+' / span '+Math.min(101-tile.col,Math.max(1,Number.isInteger(tile.span)?tile.span:1));node.style.background=colour[info?.[3]]||'#52687a';}
        add(parent,'p',raw.length+' placed tiles'+(tiles.length<raw.length?' (preview limited)':''),'muted');
    }
    function communityLibrary(gallery=false){
        const {p,head}=section(gallery?'Custom roadmap gallery':'Community roadmaps and views',gallery?'Explore public custom roadmaps from verified members, vote for useful maps, or publish your own from the editor.':'Browse read-only snapshots explicitly shared by verified members. Upvotes reward the creator; you can retract your vote.');
        let search,rank,sort;
        if(gallery){
            link(head,'Create a roadmap',api.urls[2],'primary');
            const filters=add(p,'form','','fields');
            search=field(filters,'Search name or creator','search','',{maxLength:80});
            rank=add(add(filters,'label','Creator rank'),'select');rank.add(new Option('All ranks',''));for(const r of rankCatalog)rank.add(new Option(r.title,String(r.level)));rank.add(new Option('Unknown','0'));
            sort=add(add(filters,'label','Sort by'),'select');sort.add(new Option('Most upvoted','popular'));sort.add(new Option('Newest','recent'));
            submit(filters,'Apply filters',async()=>{offset=0;await load()});
        }
        const list=add(p,'div','',gallery?'gallery-grid':''),pager=add(p,'div','','row');let offset=0,hasMore=true;
        const prev=button(pager,'Previous',()=>act(async()=>{if(offset===0)return;offset=Math.max(0,offset-10);await load()}));const next=button(pager,'Next',()=>act(async()=>{if(!hasMore)return;offset+=10;await load()}));
        async function load(){
            const result=await api.community('list',{session,offset,...(gallery?{gallery:true,query:search.value.trim(),rank:rank.value===''?null:Number(rank.value),sort:sort.value}:{})});list.replaceChildren();prev.disabled=offset===0;hasMore=result.items.length===10;next.disabled=!hasMore;
            if(!result.items.length)add(list,'p','No shared items on this page.','empty');
            for(const item of result.items){
                const outer=gallery?add(list,'article','','gallery-card'):list;
                const row=listRow(outer,item.title,item.kind+' | '+item.owner+' | '+creationLabel(item));
                if(gallery)renderCustomPreview(outer,item.content,false);
                const score=add(row,'span',String(item.upvotes)+' upvotes','chip');
                if(!item.mine){
                    const vote=button(row,item.voted?'Retract upvote':'↑ Upvote',()=>act(async()=>{
                        const r=await api.community('vote',{session,itemId:item.id,vote:!item.voted});item.voted=r.voted;score.textContent=r.upvotes+' upvotes';vote.textContent=r.voted?'Retract upvote':'↑ Upvote';vote.setAttribute('aria-pressed',String(r.voted))
                    }));vote.setAttribute('aria-pressed',String(item.voted));
                    const flag=button(row,item.reported?'Reported':'Report',()=>{if(item.reported)return;const f=openDialog('Report shared item','Choose the reason. Moderators will review the report.');const select=add(add(f,'label','Reason'),'select');for(const reason of ['Incorrect information','Spam','Inappropriate content','Privacy concern','Other'])select.add(new Option(reason,reason));dialogActions(f,'Submit report',async()=>{await api.community('report',{session,itemId:item.id,reason:select.value});item.reported=true;flag.disabled=true;flag.textContent='Reported';dialog.close();report('Report submitted.')})});flag.disabled=item.reported;
                }
                if(item.kind==='Personal roadmap')previewToggle(list,row,item.content,item.title,true);
                else{
                    const details=add(outer,'div','','notice');details.hidden=true;
                    button(row,'View details',()=>{details.hidden=!details.hidden;if(details.hidden)return;details.replaceChildren();
                        if(item.kind==='Custom roadmap'){renderCustomPreview(details,item.content,true)}
                        else for(const [key,value] of Object.entries(item.content))add(details,'p',key+': '+(typeof value==='object'?JSON.stringify(value):String(value)))});
                }
                button(row,'Download shared copy',()=>download('community-item.json',item.content));
            }
        }
        button(head,'Refresh',()=>act(load));act(load);
    }
    function communityReports(){
        if(!rankAdmin||!hasCommunity)return;
        const {p,head}=section('Community reports','Reported snapshots are reviewed by moderators; reports do not automatically hide an item.');
        const list=add(p,'div');
        async function load(){const response=await api.community('reports',{session});list.replaceChildren();if(!response.items.length)add(list,'p','No reports yet.','empty');for(const item of response.items){
            const actions=listRow(list,item.title,item.owner+' | '+item.reports+' report(s): '+item.reasons+(item.hidden?' | Hidden':'')+(item.published?'':' | Unpublished'));
            button(actions,'Download for review',()=>act(async()=>{const details=await api.community('review',{session,itemId:item.id});download('reported-item.json',details.content)}));
            button(actions,item.hidden?'Restore visibility':'Hide snapshot',()=>act(async()=>{if(!confirm('Change visibility of this shared snapshot?'))return;await api.community('moderate',{session,itemId:item.id,hidden:!item.hidden});await load()}));
        }}
        button(head,'Refresh',()=>act(load));act(load);
    }
    function ranks(){
        const {p}=section('Profile ranks','Your rank reflects your contribution to this community, not your professional credentials.');
        stats(p,[['Current rank',profileRank.title],['Level',profileRank.level+' / 7'],['Administrative role',profileRank.adminTitle],['Contribution points',contribution.points],['Weekly streak',contribution.weekStreak+' weeks'],['Login points',contribution.weeklyPoints],['Received upvote points',contribution.upvotePoints]]);
        add(p,'p','Earn 1 point per Monday–Sunday week (UTC) you use your account. Streak bonuses: +2 at 4 weeks, +5 at 8, +10 at 12. Earn 1 point for each active upvote on a shared item.','muted');
        add(p,'p','Certification rank voting unlocks at Practitioner. Fellow votes count twice. Automatic promotions will be enabled once point thresholds are established.','muted');
        const scroll=add(p,'div','','table-scroll'),table=add(scroll,'table'),head=add(add(table,'thead'),'tr');
        for(const label of ['Rank','Custom roadmaps','Personal roadmaps','Saved views','Storage','Certification voting'])add(head,'th',label);
        const body=add(table,'tbody');
        for(const r of rankCatalog){const tr=add(body,'tr');if(r.level===profileRank.level)tr.className='current-rank';const td=add(tr,'td');const b=add(td,'span',r.level+' · '+r.title,'rank-badge');b.dataset.level=String(r.level);if(r.level===profileRank.level)add(td,'span',' Current','muted');
            for(const value of [r.custom,r.personal,r.views,(r.bytes/1048576)+' MB',r.level<3?'Locked':r.level===7?'2 votes':'1 vote'])add(tr,'td',String(value))}
    }
    function manageRoles(){
        if(!canManage)return;
        const {p}=section('Role management','Look up an exact username. Community rank is separate from administrative authority; changes require your current password.');
        const lookup=add(p,'form'),target=field(lookup,'Username','text','',{required:true,pattern:'[A-Za-z0-9_]{3,32}'}),result=add(p,'div');
        submit(lookup,'Find account',async()=>{
            const found=await api.roleLookup({session,target:target.value.trim()});
            result.replaceChildren();add(result,'h3',found.user);add(result,'p',found.profileRank.title+' · '+found.profileRank.adminTitle+(found.verified?' · Verified email':' · Unverified email'));
            if(!found.verified||found.user===user||found.profileRank.adminLevel===3||(!profileRank.canManageAdmins&&found.profileRank.adminLevel>0)){add(result,'p','This account cannot be changed by your role.','notice');return}
            const f=add(result,'form'),rank=add(add(f,'label','Community rank'),'select');
            for(const r of rankCatalog)rank.add(new Option(r.title,String(r.level)));rank.value=String(found.profileRank.level);
            let admin=null;
            if(profileRank.canManageAdmins){admin=add(add(f,'label','Administrative role'),'select');for(const [i,title] of ['Member','Moderator','Administrator'].entries())admin.add(new Option(title,String(i)));admin.value=String(found.profileRank.adminLevel)}
            const password=field(f,'Your current password','password','',{required:true,minLength:12,maxLength:128,autocomplete:'current-password'});
            submit(f,'Save role changes',async()=>{if(!confirm('Apply role changes to '+found.user+'?'))return;const updated=await api.roleChange({session,target:found.user,level:Number(rank.value),adminLevel:admin?Number(admin.value):found.profileRank.adminLevel,password:password.value});password.value='';result.replaceChildren();add(result,'p',found.user+' · '+updated.profileRank.title+' · '+updated.profileRank.adminTitle);report('Role changes saved.')});
        });
    }
    function rankFeedback(){
        if(!rankAdmin)return;
        const {p,head}=section('Certification rank feedback','Weighted higher and lower placement votes on the curated roadmap. Fellow votes count twice; only eligible ranks count. Feedback does not move certifications automatically.');
        const totals=add(p,'div'),filters=add(p,'div','','fields'),search=field(filters,'Search certifications','search'),sort=add(add(filters,'label','Sort by'),'select');
        for(const [label,key] of [['Most votes','total'],['Largest net vote','absolute'],['Most net higher votes','netHigher'],['Most net lower votes','netLower'],['Alphabetical','name']])sort.add(new Option(label,key));
        const scroller=add(p,'div','','table-scroll'),table=add(scroller,'table'),thead=add(table,'thead'),hr=add(thead,'tr');for(const label of ['Certification','Current rank','Rank when voted','Higher','Lower','Net','Total'])add(hr,'th',label).scope='col';const body=add(table,'tbody');
        let data=[];const signed=n=>n>0?'+'+n:String(n);
        const exportButton=button(head,'Export results',()=>download('certification-rank-feedback.json',{exportedAt:now(),rows:data}));exportButton.disabled=true;
        function draw(){
            body.replaceChildren();const query=search.value.toLowerCase().trim(),order=sort.value;
            const byName=(a,b)=>a.label.localeCompare(b.label)||a.provider.localeCompare(b.provider);
            const compare={total:(a,b)=>b.total-a.total,absolute:(a,b)=>Math.abs(b.net)-Math.abs(a.net),netHigher:(a,b)=>b.net-a.net,netLower:(a,b)=>a.net-b.net,name:byName};
            for(const r of data.filter(r=>`${r.label} ${r.provider}`.toLowerCase().includes(query)).sort((a,b)=>compare[order](a,b)||byName(a,b))){
                const tr=add(body,'tr'),cert=add(tr,'td');add(cert,'strong',r.label);add(cert,'div',r.provider,'muted');
                for(const value of [r.currentRank??'Not listed',r.minRank===r.maxRank?r.minRank:`${r.minRank} to ${r.maxRank}`,r.higher,r.lower,signed(r.net),r.total])add(tr,'td',String(value));
            }
            if(!body.children.length){const td=add(add(body,'tr'),'td',data.length?'No matching certifications.':'No votes yet.');td.colSpan=7}
        }
        async function load(){
            const result=await api.rankReport({session});
            data=result.rows.map(r=>{const [label,provider,currentRank]=nameFor(String(r.certId));return {...r,label,provider,currentRank,net:r.higher-r.lower,total:r.higher+r.lower}});
            totals.replaceChildren();stats(totals,[['Certifications with votes',data.length],['Higher rank votes',data.reduce((sum,r)=>sum+r.higher,0)],['Lower rank votes',data.reduce((sum,r)=>sum+r.lower,0)]]);draw();exportButton.disabled=false;
        }
        search.oninput=sort.onchange=draw;button(head,'Refresh',()=>act(load));act(load);
    }
    function settings(){const {p}=section('Account settings','Update your profile information.');if(!api.account){add(p,'p','Account settings are managed by WordPress.','notice');if(api.accountUrl)link(p,'WordPress account settings',api.accountUrl,'primary');return}const form=add(p,'form'),fields=add(form,'div','','fields');field(fields,'Username','text',user,{readOnly:true,autocomplete:'username'});const display=field(fields,'Display name','text',account.displayName||user,{required:true,maxLength:80});const email=field(fields,'Email address','email',account.email||'',{maxLength:254,autocomplete:'email',readOnly:account.emailVerified===true});add(form,'p',account.emailVerified===true?'Verified email address.':'Email verification is managed by your account provider.','muted');submit(form,'Save settings',async()=>{await api.account('account',{session,displayName:display.value,email:email.value});account.displayName=display.value.trim();$('profile-name').textContent=account.displayName;$('profile-initial').textContent=account.displayName.slice(0,1).toUpperCase();report('Account settings saved.')});if(account.emailVerified===true){add(p,'h3','Change verified email');verification(p)}}
    function security(){const {p}=section('Security & privacy');if(api.account){const f=add(p,'form');add(f,'h3','Change password');const password=field(f,'Current password','password','',{required:true,autocomplete:'current-password',minLength:12,maxLength:128});const next=field(f,'New password','password','',{required:true,autocomplete:'new-password',minLength:12,maxLength:128});const confirmPw=field(f,'Confirm new password','password','',{required:true,autocomplete:'new-password',minLength:12,maxLength:128});add(f,'p','Changing your password signs out all other sessions.','muted');submit(f,'Change password',async()=>{if(next.value!==confirmPw.value)throw Error('New passwords do not match.');await api.account('password',{session,password:password.value,newPassword:next.value});changed()});add(p,'hr','','section-divider');add(p,'h3','Active sessions');add(p,'p',`${account.sessions??'Unknown'} active session(s), including this browser.`,'muted');button(p,'Sign out other sessions',()=>{const form=openDialog('Sign out other sessions','This browser remains signed in.');const pw=field(form,'Current password','password','',{required:true,minLength:12,autocomplete:'current-password'});dialogActions(form,'Sign out other sessions',async()=>{await api.account('revoke-sessions',{session,password:pw.value});dialog.close();account.sessions=1;render();report('Other sessions signed out.')})})}else{add(p,'p','Password and session settings are managed by WordPress.','notice');if(api.accountUrl)link(p,'Manage account security',api.accountUrl)}
        const {p:data}=section('Your data','Download your account information, saved views, roadmaps and certification plan as JSON. Password hashes and session credentials are never included.');button(data,'Export my data',exportData,'primary');if(api.account){add(data,'hr','','section-divider');add(data,'h3','Delete account');add(data,'p','Permanently remove your local profile, saved roadmaps, certification plan and rank votes. Export your data first. Guest work is unaffected.','muted');button(data,'Delete account',()=>{const f=openDialog('Delete your account','This action permanently deletes the account and all saved profile data. It cannot be undone.');const pw=field(f,'Current password','password','',{required:true,minLength:12,autocomplete:'current-password'});const confirmation=field(f,'Type your username to confirm','text','',{required:true,autocomplete:'off'});dialogActions(f,'Permanently delete account',async()=>{if(confirmation.value!==user)throw Error('Type your username exactly.');await api.account('delete-account',{session,password:pw.value,confirmation:confirmation.value});changed()})},'danger')}
    }
    render();
}
