/* Test the builder model without opening a browser or mutating the curated catalog. */
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const data=JSON.parse(fs.readFileSync('roadmap.json','utf8'));
const catalogSnapshot=JSON.stringify(data.blocks);
const elements=new Map(),saved=new Map();
function element(id){return {id,value:'',textContent:'',children:[],get options(){return this.children},append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},showModal(){this.open=true},close(){this.open=false},addEventListener(){},setAttribute(){},classList:{add(){},remove(){},toggle(){}},style:{setProperty(){}},hidden:false}}
const context={URL,Blob,TextEncoder,getComputedStyle:()=>({getPropertyValue:()=>'#335577'}),data,allCertsByRank:[...data.blocks],certById:new Map(),location:{pathname:'/personal-roadmap-builder/'},rangeTracks:([lo,hi])=>Array.from({length:hi-lo+1},(_,i)=>lo+i),chart:element('chart'),document:{querySelectorAll(){return[]},getElementById(id){if(!elements.has(id))elements.set(id,element(id));return elements.get(id)},createElement:()=>element('temp')},Option:function(text,value){this.text=text;this.value=value},localStorage:{getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)},confirm:()=>true,assert,console};
// Exercise the production domain-view synchronization branch with controlled DOM doubles.
context.domainViews=data.domains.flatMap(d=>d.id==='ops'?[{id:'ops-blue',domain:'ops',name:'Security Operations - Blue Team',range:[37,43]},{id:'ops-red',domain:'ops',name:'Security Operations - Red Team',range:[44,50]}]:[{...d,domain:d.id}]);
context.domainViewById=new Map(context.domainViews.map(d=>[d.id,d]));context.domainColors={};context.tracks=new Map(data.domains.map(d=>[d.id,d.range]));context.domainSelect=element('domain-select');context.domainSelect.value='ops-blue';context.subdomainSelect=element('subdomain-select');context.subdomainSelect.value='all';context.populateSubdomains=()=>{context.subdomainSelect.replaceChildren(new context.Option('All','all'));context.subdomainSelect.value='all';};
const page=fs.readFileSync('personal-roadmap-builder.html','utf8');
let code=page.slice(page.indexOf('/* Personal placements are separate'),page.indexOf('\npbInit();',page.indexOf('/* Personal placements are separate')));
code+=`
pbRefresh=function(message){pbSync();pbMessage(message);pbSave()};
pbInit();
const sample=[
 {id:3,label:'Zulu',providerAcronym:'Alpha Provider',primary:'ops',row:25},
 {id:1,label:'Beta 10',providerAcronym:'Zulu Provider',primary:'network',row:4},
 {id:2,label:'Beta 2',providerAcronym:'Alpha Provider',primary:'iam',row:16},
 {id:4,label:'Alpha',primary:'network',row:4}
];
const ids=(items,mode,direction)=>Array.from(pbSortInventory(items,mode,direction),item=>item.id).join(',');
assert.equal(ids(sample,'alphabetical',1),'4,2,1,3');
assert.equal(ids(sample,'alphabetical',-1),'3,1,2,4');
assert.equal(ids(sample,'provider',1),'2,3,1,4');
assert.equal(ids(sample,'provider',-1),'1,2,3,4');
assert.equal(ids(sample,'domain',1),'4,1,2,3');
assert.equal(ids(sample,'domain',-1),'3,2,4,1');
assert.equal(ids(sample,'difficulty',-1),'3,2,4,1');
assert.equal(ids(sample,'difficulty',1),'4,1,2,3');
assert.equal(sample.map(item=>item.id).join(','),'3,1,2,4');
assert.equal(pbPositions.size,data.blocks.length);
assert.equal(pbValidate(pbSerialize().placements).size,data.blocks.length);
const original=pbCatalog.get('1');
assert.equal(original.row,29);
pbStart.value='blank';pbStart.onchange();
assert.equal(pbPositions.size,0);
assert.equal(data.blocks.length,0);
assert.equal(pbDestination(10,2,'1'),true);
assert.equal(pbPositions.get('1').row,10);
assert.equal(pbPositions.get('1').span,1);
assert.equal(pbCatalog.get('1').row,29);
assert.equal(pbDestination(10,2,'2'),false);
assert.equal(pbDestination(10,3,'2'),true);
assert.equal(pbDestination(10,3,'1'),true);
assert.equal(pbPositions.get('1').col,3);
assert.equal(pbPositions.get('2').col,2);
pbRemove('2');assert.equal(pbPositions.size,1);
pbUndo.onclick();assert.equal(pbPositions.size,2);
pbRedo.onclick();assert.equal(pbPositions.size,1);
assert.equal(pbDestination(30,2,'2'),false);
assert.equal(pbDestination(10,5,'2'),false);
assert.throws(()=>pbValidate([{id:'1',row:10,col:2,span:2},{id:'2',row:10,col:3,span:1}]));
assert.throws(()=>pbValidate([{id:'1',row:10,col:2,span:1},{id:'1',row:11,col:2,span:1}]));
assert.throws(()=>pbValidate([{id:'missing',row:10,col:2,span:1}]));
assert.equal(pbRestore(),true);assert.equal(pbPositions.get('1').col,3);
// Resize both directions, cross a separator, and stop at another certificate.
assert.equal(pbDestination(10,7,'2'),true);
assert.equal(pbResize('1','right',9),true);
assert.equal(pbPositions.get('1').col,3);assert.equal(pbPositions.get('1').span,4);
assert.equal(pbResize('1','right',9),false);
assert.equal(pbResize('1','left',2),true);assert.equal(pbPositions.get('1').col,2);assert.equal(pbPositions.get('1').span,5);
assert.equal(pbResize('1','right',4),true);assert.equal(pbPositions.get('1').span,3);
assert.equal(pbResize('1','left',4),true);assert.equal(pbPositions.get('1').col,4);assert.equal(pbPositions.get('1').span,1);
assert.equal(pbResize('1','left',5),false);
assert.equal(pbResize('1','right',2),false);
pbUndo.onclick();assert.equal(pbPositions.get('1').col,2);assert.equal(pbPositions.get('1').span,3);
pbRedo.onclick();assert.equal(pbPositions.get('1').col,4);assert.equal(pbPositions.get('1').span,1);
assert.equal(pbResize('1','right',6),true);assert.equal(pbPositions.get('1').span,3);
assert.equal(pbValidate(pbSerialize().placements).size,2);
assert.equal(pbRestore(),true);assert.equal(pbPositions.get('1').span,3);

pbStart.value='curated';pbStart.onchange();
assert.equal(pbPositions.size,data.blocks.length);
assert.equal(pbValidate(pbSerialize().placements).size,data.blocks.length);
// Five independent named snapshots, overwrite, restore, read-only mode and legacy draft.
assert.equal(pbReadVersions().filter(Boolean).length,0);
for(let i=0;i<5;i++){pbPositions=new Map([['1',{row:i+1,col:2,span:1}]]);pbSaveVersion(i,'Version '+(i+1));}
assert.equal(pbReadVersions().filter(Boolean).length,5);
assert.throws(()=>pbSaveVersion(5,'Sixth'));
assert.throws(()=>pbSaveVersion(0,'   '));
pbPositions=new Map();pbSave();assert.equal(pbReadVersions()[0].map.placements[0].row,1);
pbOpenVersion(0);assert.equal(pbPositions.get('1').row,1);
pbSetEditing(false);assert.equal(pbEditing,false);assert.equal(pbDestination(10,3,'1'),false);assert.equal(pbResize('1','right',3),false);pbRemove('1');assert.equal(pbPositions.size,1);
pbOpenVersion(4);assert.equal(pbPositions.get('1').row,5);assert.equal(pbEditing,false);
assert.equal(pbRestore(),true);assert.equal(pbEditing,false);assert.equal(pbActiveSlot,4);
pbSetEditing(true);assert.equal(pbDestination(12,3,'1'),true);pbSaveVersion(4,'Revised');assert.equal(pbReadVersions()[4].name,'Revised');assert.equal(pbReadVersions()[0].map.placements[0].row,1);
pbShowVersions('open');assert.equal(pbDialog.open,true);assert.equal(pbSlotSelect.children.length,5);pbDialog.close();
assert.equal(pbCurrentVersionName(),'Revised');
assert.equal(pbExportFilename(pbCurrentVersionName(),new Date(2026,11,29)),'Revised-2026-12-29.json');
assert.equal(pbExportFilename('',new Date(2026,11,29)),'PersonalSecurityRoadmap-2026-12-29.json');
assert.equal(pbExportFilename('Cloud / Security: Plan',new Date(2026,11,29)),'Cloud - Security- Plan-2026-12-29.json');
pbShowVersions('save');assert.equal(document.getElementById('pb-version-subtitle').hidden,false);assert.equal(document.getElementById('pb-version-export').hidden,false);pbDialog.close();
pbShowVersions('open');assert.equal(document.getElementById('pb-version-subtitle').hidden,true);assert.equal(document.getElementById('pb-version-export').hidden,true);pbDialog.close();
// Layout editing, cross-domain spans, tier boundaries and persistence.
pbStart.value='blank';pbStart.onchange();assert.equal(pbLayout.columns,50);assert.equal(pbLayout.rows,29);
assert.equal(pbDestination(10,4,'1'),true);assert.equal(pbResize('1','right',6),true);
assert.equal(pbDestination(11,13,'2'),true);
assert.equal(pbChangeColumn(4,1),0);assert.equal(pbLayout.columns,51);assert.equal(pbLayout.domains[0].range.join(','),'2,5');assert.equal(pbPositions.get('1').span,4);assert.equal(pbPositions.get('2').col,14);
assert.equal(pbChangeColumn(5,-1),0);assert.equal(pbLayout.columns,50);assert.equal(pbPositions.get('1').span,3);assert.equal(pbPositions.get('2').col,13);
assert.throws(()=>pbChangeColumn(13,-1)); // single-column named subdomain
assert.equal(pbChangeColumn(13,1),0);assert.equal(pbLayout.subdomains.find(s=>s.name==='*nix').range.join(','),'13,14');
assert.equal(pbChangeColumn(13,-1),1);assert.equal(pbPositions.has('2'),false);assert.equal(pbLayout.columns,50);
pbUndo.onclick();assert.equal(pbLayout.columns,51);assert.equal(pbPositions.has('2'),true);pbRedo.onclick();assert.equal(pbPositions.has('2'),false);
assert.equal(pbChangeRow(10,1,true),0);assert.equal(pbLayout.rows,30);assert.equal(pbLayout.intermediate,12);assert.equal(pbLayout.expert,22);assert.equal(pbPositions.get('1').row,10);
assert.equal(pbChangeRow(10,-1),1);assert.equal(pbPositions.has('1'),false);assert.equal(pbLayout.rows,29);pbUndo.onclick();assert.equal(pbPositions.get('1').row,10);assert.equal(pbLayout.rows,30);
pbChangeLevels(8,19);assert.equal(pbLayout.intermediate,8);assert.equal(pbLayout.expert,19);assert.throws(()=>pbChangeLevels(19,8));
pbSaveVersion(0,'Custom layout');const exported=pbSerialize();assert.equal(exported.layout.rows,30);assert.equal(exported.layout.expert,19);
pbStart.value='curated';pbStart.onchange();assert.equal(pbLayout.rows,29);assert.equal(pbPositions.size,data.blocks.length);pbOpenVersion(0);assert.equal(pbLayout.rows,30);assert.equal(pbLayout.expert,19);assert.equal(pbPositions.get('1').row,10);assert.equal(pbRestore(),true);assert.equal(pbLayout.rows,30);
assert.equal(pbValidateLayout(undefined).rows,29);assert.throws(()=>pbValidateLayout({...pbLayout,rows:61}));
// Taxonomy: rename, domain insertion/removal, subdomain label and column removal.
pbStart.value='blank';pbStart.onchange();pbDestination(10,2,'1');pbDestination(10,6,'2');pbDestination(10,44,'4');
assert.equal(pbRenameDomain('network','My networks'),'network');assert.equal(pbLayout.domains[0].name,'My networks');assert.throws(()=>pbRenameDomain('network','Asset Security'));
const custom=pbAddDomain('network','Space Security');assert.equal(pbLayout.domains[1].id,custom);assert.equal(domainViewById.get(custom).name,'Space Security');assert.equal(domainViewById.get('ops-red').range[0],46);assert.equal(pbLayout.columns,52);assert.equal(pbPositions.get('2').col,8);assert.equal(pbLayout.opsSplit,46);
const sub=pbAddSubdomain(custom,'Spacecraft');assert.equal(sub,'Spacecraft');assert.equal(pbLayout.columns,53);assert.equal(pbLayout.opsSplit,47);assert.equal(pbPositions.get('2').col,9);
pbDestination(10,7,'5');assert.equal(pbRenameSubdomain(custom,sub,'Flight systems'),'Flight systems');assert.throws(()=>pbRenameSubdomain(custom,'Flight systems','General'));
assert.equal(pbRemoveSubdomain(custom,'Flight systems',false),0);assert.equal(pbPositions.has('5'),true);assert.equal(pbLayout.columns,53);
pbUndo.onclick();assert.equal(pbLayout.subdomains.find(s=>s.domain===custom).name,'Flight systems');
assert.equal(pbRemoveSubdomain(custom,'Flight systems',true),1);assert.equal(pbPositions.has('5'),false);assert.equal(pbLayout.columns,52);assert.equal(pbLayout.opsSplit,46);
assert.equal(pbRemoveDomain(custom),0);assert.equal(pbLayout.columns,50);assert.equal(pbPositions.get('2').col,6);assert.equal(pbLayout.opsSplit,44);assert.equal(domainViewById.has(custom),false);
assert.equal(pbRenameSubdomain('ops','Penetration Testing','Red Team Testing'),'Red Team Testing');assert.equal(pbLayout.opsSplit,44);
pbSaveVersion(1,'Renamed');pbStart.value='curated';pbStart.onchange();pbOpenVersion(1);assert.equal(pbLayout.domains[0].name,'My networks');assert.equal(pbLayout.opsSplit,44);assert.equal(pbLayout.subdomains.find(s=>s.name==='Red Team Testing').range[0],44);
assert.equal(pbRemoveDomain('network'),1);assert.equal(pbPositions.has('1'),false);assert.equal(pbPositions.get('2').col,2);assert.equal(pbLayout.opsSplit,40);
assert.equal(pbRemoveDomain('ops'),1);assert.equal(pbLayout.opsSplit,null);assert.equal(pbPositions.has('4'),false);assert.equal(domainViewById.has('ops-blue'),false);assert.equal(domainViewById.has('ops-red'),false);
while(pbLayout.domains.length>1)pbRemoveDomain(pbLayout.domains[0].id);assert.throws(()=>pbRemoveDomain(pbLayout.domains[0].id));assert.equal(pbLayout.domains.length,1);
pbStart.value='curated';pbStart.onchange();assert.equal(pbPositions.size,data.blocks.length);assert.equal(pbLayout.domains.length,8);assert.equal(pbLayout.subdomains.length,8);
const base=pbSerialize();pbReorder('network','',1);assert.equal(pbLayout.domains[0].id,'iam');assert.equal(pbPositions.size,data.blocks.length);pbUndo.onclick();assert.equal(pbLayout.domains[0].id,'network');
pbReorder('engineer','*nix',-1);assert.equal(pbLayout.subdomains[0].name,'*nix');pbUndo.onclick();
pbStart.value='blank';pbStart.onchange();
const customTile={id:'own-123',label:'Example',name:'Example course',issuer:'College',notes:'Notes',url:'https://example.com'};
pbSetTile(customTile);assert(pbCatalog.has(customTile.id));assert.throws(()=>pbSetTile({...customTile,url:'javascript:0'}));
pbToggleTile('1');pbToggleTile(customTile.id);assert(pbDestination(5,2));assert.equal(pbPositions.get(customTile.id).col,3);
pbToggleTile('1');pbToggleTile(customTile.id);assert(pbDestination(6,4));assert.equal(pbPositions.get(customTile.id).col,6);
pbSaveVersion(2,'Custom');pbSetTile(customTile,true);assert(!pbCatalog.has(customTile.id));pbOpenVersion(2);assert(pbCatalog.has(customTile.id));
pbToggleTile('1');pbToggleTile(customTile.id);pbRemove();assert.equal(pbPositions.size,0);pbUndo.onclick();assert.equal(pbPositions.size,2);
pbSlotSelect.value='2';pbManage('rename','New');assert.equal(pbReadVersions()[2].name,'New');pbSlotSelect.value='3';pbManage('delete');pbSlotSelect.value='2';assert.equal(pbManage('copy','Copy'),3);assert.equal(pbReadVersions()[3].name,'Copy');
const poster=pbPosterSVG();assert(poster.svg.includes('Example'));assert(poster.svg.endsWith('</svg>'));assert.equal(pbPDF(new Uint8Array([1,2]),300,200).type,'application/pdf');
// Medium/low priority preferences, metadata and locking.
pbStart.value='blank';pbStart.onchange();
pbSetInfo({title:'Space & Security',author:'Paul',description:'Career plan'});
assert.equal(pbSerialize().layout.info.title,'Space & Security');
assert.equal(pbEl('heading-title').textContent,'Space & Security');assert.equal(pbEl('edit-label').hidden,false);
pbSetEditing(false);assert.equal(pbEl('heading').hidden,false);assert.equal(pbEl('edit-label').hidden,true);pbSetEditing(true);assert.equal(pbEl('edit-label').hidden,false);
assert(pbPosterSVG().svg.includes('Space &amp; Security'));assert(pbPosterSVG().svg.includes('Career plan'));
assert.throws(()=>pbSetInfo({title:'x'.repeat(101)}));
pbSetLevels(pbReadLevelText('1: Foundation\\n6: Practitioner\\n12: Advanced\\n24: Specialist'));
assert.equal(pbTierRanges().map(x=>x.join(':')).join('|'),'Foundation:1:5|Practitioner:6:11|Advanced:12:23|Specialist:24:29');
assert.equal(pbTierName(13),'Advanced');assert.equal(pbTierBoundary(23),true);
assert.throws(()=>pbSetLevels(pbReadLevelText('1: A\\n5: A\\n10: C')));
assert.throws(()=>pbSetLevels(pbReadLevelText('1: A\\n10: B\\n9: C')));
assert.equal(pbChangeRow(9,1,true),0);assert.equal(pbLayout.levels[2].start,13);assert.equal(pbLayout.levels[3].start,25);
assert.equal(pbDestination(4,2,'1'),true);assert.equal(pbDestination(4,3,'2'),true);
pbChoose('1');pbToggleTileLock();assert.equal(pbPositions.get('1').locked,true);
assert.equal(pbDestination(5,2,'1'),false);assert.equal(pbDestination(4,2,'2'),false);assert.equal(pbResize('1','right',4),false);pbRemove('1');assert(pbPositions.has('1'));
assert.throws(()=>pbChangeRow(4,-1));assert.throws(()=>pbRemoveDomain('network'));
pbToggleLayoutLock();assert.equal(pbLayout.layoutLocked,true);assert.throws(()=>pbRenameDomain('network','Changed'));assert.throws(()=>pbChangeColumn(6,1));assert.equal(pbDestination(5,3,'2'),true);
pbSaveVersion(0,'Locked map');pbStart.value='curated';pbStart.onchange();pbOpenVersion(0);
assert(pbLayout.layoutLocked);assert(pbPositions.get('1').locked);assert.equal(pbLayout.levels.length,4);assert.equal(pbLayout.info.author,'Paul');
assert.equal(pbRestore(),true);assert(pbPositions.get('1').locked);
pbToggleLayoutLock();pbChoose('1');pbToggleTileLock();assert(!pbPositions.get('1').locked);assert.equal(pbDestination(5,2,'1'),true);
pbSetDark(true);assert.equal(pbDark,true);assert(pbPosterSVG().svg.includes('#101c2a'));pbSetDark(false);
pbSetZoom(5);assert.equal(pbZoom,2.5);pbSetZoom(.01);assert.equal(pbZoom,.15);pbSetZoom(1);
console.log('PASS: roadmap info and poster, custom tier validation and row shifts, tile and layout locks, saved-map persistence, zoom limits and Midnight preference.');
console.log('PASS: reorder, personal tile validation and persistence, group placement and removal, rename, copy and delete.');
console.log('PASS: custom taxonomy renaming, inserting/removing domains and subdomains, general-column conversion, geometry shifts, persistence, and final-domain guard.');
console.log('PASS: custom domains/subdomains, column and row insertion/removal, span shifts, inventory return, level boundaries, undo/redo, named save and legacy layout compatibility.');
console.log('PASS: five independent named slots, invalid slot/name rejection, overwrite, opening while in accepted mode, draft persistence and edit-mode guards.');
console.log('PASS: template initialization/reset, placement, occupied-slot rejection, single-tile swap, removal, undo/redo, local save/restore, catalog preservation, invalid import rejection, left/right resize, collision blocking, separator crossing, resize undo/redo and persistence, all four inventory sorts and reverse directions.');
`;
vm.runInNewContext(code,context);
assert.equal(JSON.stringify(context.allCertsByRank),catalogSnapshot,'Original catalog mutated');
