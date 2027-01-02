const bar=document.getElementById('pj-bar'), panel=document.getElementById('pj-panel');
const state=document.getElementById('pj-state');
function pjFailure(error){
    state.dataset.error='';
    state.textContent=error.message||'Unable to load profile. Reload to retry.';
    console.error(error);
}
async function request(action,body){
    const response=await fetch('/api/'+action,{
        method:body?'POST':'GET',cache:'no-store',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(body)
    });
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Profile unavailable.');
    return result;
}
const localAccounts={
    load:()=>request('profile'),
    save:payload=>request('save',payload),
    logout:()=>request('logout',{}),
    auth:(action,fields)=>request(action,fields),
    account: (action,fields)=>request(action,fields),
    rankVote:payload=>request('rank-vote',payload),
    rankReport:payload=>request('rank-report',payload),
    roleLookup:payload=>request('role-lookup',payload),
    roleChange:payload=>request('role-change',payload),
    community:(action,body)=>request('community-'+action,body),
    profileUrl:'./profile.html',
    urls:['./roadmapDRAFt.html','./personal-certification-roadmap.html','./personal-roadmap-builder.html','./it-career-roadmap.html']
};
function add(parent,tag,text,cls){
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(cls)node.className=cls;
    parent.append(node);
    return node;
}
function button(parent,label,handler,cls){
    const b=add(parent,'button',label,cls);
    b.type='button';
    b.onclick=handler;
    return b;
}
function heading(title){
    panel.replaceChildren();
    const close=button(panel,'Close',()=>panel.close());
    close.style.float='right';
    add(panel,'h2',title).id='pj-title';
    if(!panel.open)panel.showModal();
}
// Local mode is explicitly a simulated challenge; a configured widget uses Cloudflare.
function registrationFields(form){
    const email=add(add(form,'label','Email address'),'input');
    Object.assign(email,{type:'email',required:true,maxLength:254,autocomplete:'email'});
    const challenge=add(form,'div','Loading registration challenge…');
    let token='';
    request('turnstile').then(async config=>{
        challenge.textContent='';
        if(config.local){token='local-preview';add(challenge,'p','Local preview: simulated Turnstile challenge.');return}
        if(!config.siteKey)throw Error('Turnstile is not configured.');
        if(!window.turnstile)await new Promise((resolve,reject)=>{
            const script=document.createElement('script');
            script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
            script.onload=resolve;script.onerror=reject;document.head.append(script)
        });
        window.turnstile.ready(()=>window.turnstile.render(challenge,{sitekey:config.siteKey,action:'register',callback:t=>{token=t},'expired-callback':()=>{token=''},'error-callback':()=>{token=''}}));
    }).catch(()=>{challenge.textContent='Registration challenge unavailable. Reload to retry.'});
    return {payload:()=>{if(!token)throw Error('Complete the registration challenge.');return {email:email.value,turnstileToken:token}},reset:()=>{if(window.turnstile){window.turnstile.reset(challenge);token=''}}};
}
async function pjStart(page,api,initialize){
    if(!api)throw Error('WordPress profile adapter missing.');
    const {user:signedIn,records,session,rankVotes,account,quotas,profileRank,publications:initialPublications}=await api.load();
    let publications=initialPublications||{};
    const user=account?.emailVerified===false?null:signedIn;
    const site=location.pathname.match(/^\/staging\/\d+/)?.[0]||'main';
    function guestKey(key){
        if(key==='plan')return 'pj-plan:v1:'+site;
        if(key.startsWith('editor'))return 'personal-roadmap-builder:v1:'+location.pathname.replace(/\/$/,'')+key.slice(6);
        if(key.startsWith('career'))return 'pj-it-career:v1:'+location.pathname+key.slice(6);
        return 'pj-views:v1:'+site+':'+key;
    }
    let capture,restore,running=false;
    const pending=new Map();
    function status(message){
        delete state.dataset.error;
        state.textContent=message;
    }
    function ready(){status(signedIn&&!user?'Verify email in My profile':user?'Saved to profile':'Guest · Saved in this browser')}
    ready();
    async function flush(){
        if(running||!pending.size)return;
        running=true;
        try{
            while(pending.size){
                const [key,value]=pending.entries().next().value;
                const version=records[key].version;
                const saved=await api.save({key,value,version,session});
                records[key].version=saved.version;
                if(saved.publications)publications=saved.publications;
                if(pending.get(key)===value){pending.delete(key);if(Object.hasOwn(saved,'value'))records[key].value=saved.value;}
            }
            ready();
        }catch(error){
            pjFailure(error);
        }finally{running=false}
    }
    function write(key,value){
        if(!user){
            if(value===null)localStorage.removeItem(guestKey(key));
            else localStorage.setItem(guestKey(key),value);
            return;
        }
        if((records[key]?.value??null)===value)return;
        records[key]={version:records[key]?.version||0,value};
        pending.set(key,value);
        status('Saving…');
        flush();
    }
    const store={
        customLimit:user?(quotas?.custom??5):5,
        canPublish:Boolean(user&&typeof api.community==='function'),
        customPublic:entry=>typeof entry?.publishOnSave==='boolean'?entry.publishOnSave:Boolean(publications[entry?.itemId]?.published),
        matches:event=>!user&&event.key===guestKey('plan'),
        getItem:key=>user?(records[key]?.value??null):localStorage.getItem(guestKey(key)),
        setItem:(key,value)=>write(key,String(value)),
        removeItem:key=>write(key,null)
    };
    window.addEventListener('beforeunload',event=>{
        if(pending.size){event.preventDefault();event.returnValue=true}
    });
    window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
    const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('pj-account'):null;
    if(channel)channel.onmessage=()=>location.reload();
    function changed(){channel?.postMessage('changed');location.reload()}
    function login(register=false){
        if(api!==localAccounts){location.assign(api.loginUrl);return}
        heading(register?'Create local profile':'Sign in');
        add(panel,'p','Local preview only. Use a test password. Guest work stays separate in this browser.');
        const form=add(panel,'form');
        const name=add(add(form,'label','Username'),'input');
        Object.assign(name,{required:true,autocomplete:'username',name:'username',minLength:3,maxLength:32,pattern:'[A-Za-z0-9_]{3,32}',title:'3–32 letters, numbers or underscores'});
        const pass=add(add(form,'label','Password · 12 or more characters'),'input');
        Object.assign(pass,{required:true,type:'password',name:'password',minLength:12,maxLength:128,autocomplete:register?'new-password':'current-password'});
        const registration=register?registrationFields(form):null;
        const error=add(form,'div');error.role='alert';
        const row=add(form,'div','','pj-row');
        const submit=add(row,'button',register?'Create profile':'Sign in','pj-primary');
        button(row,register?'Use existing profile':'Create profile',()=>login(!register));
        form.onsubmit=async e=>{
            e.preventDefault();submit.disabled=true;
            try{await api.auth(register?'register':'login',{name:name.value,password:pass.value,...(registration?registration.payload():{})});if(register){location.assign(api.profileUrl);return}changed()}
            catch(err){registration?.reset();error.textContent=err.message;submit.disabled=false}
        };
        name.focus();
    }
    function profile(){
        heading('My roadmaps');
        add(panel,'p',user?'Signed in as '+user+'. Changes to your plan, custom maps and career drafts save automatically.':'Guest work stays in this browser. Sign in for a separate workspace.');
        const links=add(panel,'div','','pj-row');
        ['Security certifications','Personal roadmap','Custom editor','IT careers'].forEach((label,i)=>{
            const a=add(links,'a',label);a.href=api.urls[i];
            if(i===page)a.setAttribute('aria-current','page');
        });
        if(capture)button(panel,'Saved views',views);
        if(pending.size){
            add(panel,'p','Changes are pending. If another tab saved first, export your work before reloading.');
            button(panel,'Retry save',flush);
            button(panel,'Export pending changes',()=>{
                const a=document.createElement('a');
                a.download='pending-roadmaps.json';
                a.href=URL.createObjectURL(new Blob([JSON.stringify(Object.fromEntries(pending))],{type:'application/json'}));
                a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
            });
        }
        const row=add(panel,'div','','pj-row');
        if(signedIn&&!user)button(row,'Verify email',()=>location.assign(api.profileUrl),'pj-primary');
        if(!signedIn)button(row,'Sign in',()=>login(),'pj-primary');
        else button(row,'Sign out',async()=>{
            if(pending.size&&!confirm('Discard pending changes and sign out?'))return;
            try{await api.logout();pending.clear();changed()}catch(e){pjFailure(e);panel.close()}
        });
    }
    function views(){
        heading('Saved views');
        const key='views'+page;
        const list=JSON.parse(store.getItem(key)||'[]');
        add(panel,'p',page===0?'Save the domain, filters, search, currency, spanning and zoom. Your plan stays current.':'Save the framework, category, search and theme. Career edits stay current.');
        const form=add(panel,'form');
        const name=add(add(form,'label','View name'),'input');
        name.required=true;name.maxLength=60;name.placeholder=page?'Cloud careers':'Blue team exams';
        add(form,'button','Save current view','pj-primary');
        form.onsubmit=e=>{
            e.preventDefault();
            const label=name.value.trim();
            if(!label)return;
            const index=list.findIndex(v=>v.label===label);
            if(index<0&&user){
                const other=JSON.parse(records[page===0?'views3':'views0']?.value||'[]');
                if(list.length+other.length>=(quotas?.views??5)){alert('Saved view limit reached. Delete a saved view first.');return}
            }
            if(index>=0&&!confirm('Replace this saved view?'))return;
            list[index<0?list.length:index]={...(index>=0?list[index]:{}),label,value:capture()};
            store.setItem(key,JSON.stringify(list));views();
        };
        add(panel,'h3',list.length?'Open a view':'No saved views yet');
        list.forEach(({label,value},index)=>{
            const row=add(panel,'div','','pj-row');
            button(row,label,()=>{panel.close();restore(value)},'pj-grow');
            button(row,'Delete',()=>{
                if(!confirm('Delete this view?'))return;
                list.splice(index,1);store.setItem(key,JSON.stringify(list));views();
            }).setAttribute('aria-label','Delete '+label);
        });
        name.focus();
    }
    panel.addEventListener('keydown',e=>e.stopPropagation());
    button(bar,user?'My roadmaps · '+user:'My roadmaps',profile);
    button(bar,'My profile',()=>location.assign(api.profileUrl||'../profile/'));
    if(typeof api.community==='function')button(bar,'Custom roadmap gallery',()=>location.assign((api.profileUrl||'../profile/')+'#gallery'));
    if(!signedIn)button(bar,'Sign in',()=>login(),'pj-primary');
    initialize(store,(get,set)=>{capture=get;restore=set;button(bar,'Saved views',views)},page===0&&user&&typeof api.rankVote==='function'&&typeof pjRankFeedback==='function'?pjRankFeedback(api,session,rankVotes,profileRank?profileRank.level>=3:true,profileRank?.level===7?2:1):null);
}
