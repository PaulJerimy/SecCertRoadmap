const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for(const folder of ['public','wordpress']){
 for(const file of fs.readdirSync(folder)){
  const html=fs.readFileSync(folder+'/'+file,'utf8');
  assert.equal(html.match(/id="pj-bar"/g).length,1);
  for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1],{filename:file});
  assert(!html.includes("const key='pj-plan:v1:'"));
  assert.equal(html.includes('pjRankVote(panel,cert)'),file==='roadmapDRAFt.html'||file==='curated-wordpress.html');
  if(file.startsWith('profile.'))assert(html.includes('profilePage('));
  else if(file.startsWith('profile-'))assert(html.includes('profilePage('));
  else assert(html.includes('pjStore.getItem'));
 }
}
const stub=()=>({dataset:{},append(){},addEventListener(){}});
const guest=new Map(),calls=[];
const ctx=vm.createContext({document:{getElementById:stub,createElement:stub},window:stub(),location:{pathname:'/staging/2451/security-certification-roadmap/'},
 localStorage:{getItem:k=>guest.get(k),setItem:(k,v)=>guest.set(k,v)},console});
vm.runInContext(fs.readFileSync('profile.js','utf8'),ctx);vm.runInContext(fs.readFileSync('rank-feedback.js','utf8'),ctx);
async function run(){
 let store;
 const api={load:async()=>({user:null,records:{}}),rankVote:async()=>({direction:1})};
 await ctx.pjStart(0,api,(s,v,rank)=>{store=s;assert.equal(rank,null)});
 store.setItem('plan','guest');
 assert.equal(guest.get('pj-plan:v1:/staging/2451'),'guest');
 api.load=async()=>({user:'demo',records:{},session:'test'});
 api.save=async body=>{calls.push(body);return {version:body.version+1}};
 await ctx.pjStart(0,api,(s,v,rank)=>{store=s;assert.equal(typeof rank,'function')});
 assert.equal(store.getItem('plan'),null);
 store.setItem('plan','first');
 store.setItem('plan','second');
 store.setItem('plan','last');
 store.setItem('editor','draft');
 await new Promise(setImmediate);
 assert.deepEqual(calls.map(c=>[c.key,c.value,c.version]),[['plan','first',0],['plan','last',1],['editor','draft',0]]);
 assert.equal(guest.size,1);
 let capture,restore;
 const select=value=>({value,dispatchEvent(){}});
 const filter={field:'method',selected:new Set(['Lab']),checkboxes:[{value:'Lab'}]};
 const view={pjViews:(a,b)=>{capture=a;restore=b},domainSelect:select('ops-blue'),subdomainSelect:select('all'),currencySelect:select('GBP'),picker:select('full'),query:select('Azure Cloud'),viewMode:'domain',scrZoom:1.3,metadataFilters:[filter],normalize:x=>x.toLowerCase(),Event};
 for(const fn of ['dismiss','populateSubdomains','updateFilterButton','filterChanged','setView','scrSetZoom'])view[fn]=()=>{};
 vm.runInNewContext(fs.readFileSync('views.js','utf8'),view);
 const saved=capture();
 filter.selected.clear();view.query.value='';view.currencySelect.value='USD';restore(saved);
 assert.equal(view.currencySelect.value,'GBP');
 assert.equal(view.terms.join(' '),'azure cloud');
 assert(filter.selected.has('Lab')&&filter.checkboxes[0].checked);
 console.log('PASS: ten generated pages parse, guest keys, queued edits, view restoration');
}
run().catch(e=>{console.error(e);process.exitCode=1});
