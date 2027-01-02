"""Build the February preview from January production page templates and the current certification catalog."""
from pathlib import Path
import re,json

ROOT = Path(__file__).resolve().parent
PAGES = ['roadmapDRAFt', 'personal-certification-roadmap', 'personal-roadmap-builder', 'it-career-roadmap']

def load_catalog():
    # The public repository uses roadmap.json; the original local workspace uses roadmapDRAFt.json.
    path = ROOT.parent / "roadmap.json"
    if not path.is_file():
        path = ROOT.parent / "roadmapDRAFt.json"
    return json.loads(path.read_text("utf8"))

def build():
    catalog = load_catalog()
    pattern = re.compile(r'(<script type="application/json" id="scr-data">)(.*?)(</script>)', re.S)
    payload = json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    certification_count = sum(c["id"] != 224 for c in catalog["blocks"])
    for wp in (False, True):
        out = ROOT / ('wordpress' if wp else 'public')
        out.mkdir(exist_ok=True)
        for i, page in enumerate(PAGES):
            name = (('curated' if not i else page)+'-wordpress' if wp else page)+'.html'
            html = (ROOT/'baseline'/name).read_text('utf8')
            if i != 3:
                html, replacements = pattern.subn(lambda m: m[1] + payload + m[3], html)
                assert replacements == 1, name
                html = re.sub(r'\b\d+ certifications listed', f'{certification_count} certifications listed', html)
            html = (html.replace('This roadmap is saved temporarily in your local browser cache. Export a copy to keep it independently of your browser.', 'Versions save to your profile when signed in. Guest versions stay in this browser.')
                    .replace('Shared across both roadmaps in this browser. Clearing site data removes your plan.', 'Shared across both roadmaps. Clearing site data removes guest plans.')
                    .replace('both roadmaps in this browser?', 'both roadmaps in this workspace?')
                    .replace("entry.name+' on this browser.'", "entry.name+'.'")
                    .replace('Browser storage unavailable.', 'Storage unavailable.'))
            before, script = html.rsplit('<script>',1)
            script, after = script.split('</script>', 1)
            script = script.replace('localStorage.', 'pjStore.').replace('e.key===key&&!dlg.open','pjStore.matches(e)&&!dlg.open')
            script = re.sub(r"const key='pj-plan:v1:'.*?;", "const key='plan';", script)
            script = re.sub(r"const pbKey=.*?;", "const pbKey='editor';", script)
            script = re.sub(r"const legacyKey=.*?;", "const legacyKey='career';", script)
            if i == 0:
                vote_anchor='    methodFacts(methods);'
                assert script.count(vote_anchor)==1
                script=script.replace(vote_anchor,vote_anchor+'\n    const canRankVote=Boolean(!learning&&pjRankVote&&link.matches("a[data-scr-id]"));\n    panel.classList.toggle("pj-has-rank-vote",canRankVote);\n    if(canRankVote)pjRankVote(panel,cert);')
                before=before.replace('</style>',(ROOT/'rank-feedback.css').read_text('utf8')+'</style>',1)
                anchor = "setView(mobileQuery.matches?'domain':'full');"
                assert script.count(anchor)==1
                script = script.replace(anchor, anchor+'\n'+(ROOT/'views.js').read_text('utf8'))
            if i == 2:
                visibility_markup='<label id="pb-visibility-field" for="pb-visibility" hidden>Visibility<select id="pb-visibility"><option value="public" selected>Public — include in the gallery</option><option value="private">Private — only you</option></select><small>Public roadmaps are visible to verified members, with your username and roadmap content. Check custom tiles for personal information.</small></label>'
                anchor='<label id="pb-version-name-field" for="pb-version-name">Version name<input id="pb-version-name" type="text" maxlength="60" placeholder="Name this roadmap"></label>'
                assert before.count(anchor)==1
                before=before.replace(anchor,anchor+visibility_markup)
                before=before.replace('</style>','#pb-visibility-field[hidden]{display:none!important}#pb-visibility{display:block;width:100%;padding:8px;margin:4px 0 6px;border:1px solid #b38b3b;border-radius:5px;background:#fff;color:#183b49}#pb-visibility-field small{display:block;line-height:1.4;color:inherit}</style>',1)
                # February only: retain the original January editor and adapt its fixed slots.
                replacements=[
                    ('pbSlotLimit=5;', "pbSlotLimit=Math.max(pjStore.customLimit,(()=>{try{const x=JSON.parse(pjStore.getItem(pbKey+':versions')||'[]');return Array.isArray(x)?x.length:0}catch{return 0}})());"),
                    ("if(!Array.isArray(entries)||entries.length!==pbSlotLimit)throw Error('Saved versions could not be read.');", "if(!Array.isArray(entries))throw Error('Saved versions could not be read.');while(entries.length<pbSlotLimit)entries.push(null);"),
                    ("const versions=pbReadVersions();versions[slot]=", "const versions=pbReadVersions();if(!versions[slot]&&versions.filter(Boolean).length>=pjStore.customLimit)throw Error('Saved roadmap quota reached. Delete a copy first.');versions[slot]="),
                    ("if(action==='copy'){dest=versions.indexOf(null);", "if(action==='copy'){if(versions.filter(Boolean).length>=pjStore.customLimit)throw Error('Saved roadmap quota reached. Delete a copy first.');dest=versions.indexOf(null);")
                    ,("versions[dest]={...entry,name:name.trim().slice(0,60),savedAt:new Date().toISOString()};", "versions[dest]={...entry,name:name.trim().slice(0,60),savedAt:new Date().toISOString()};if(action==='copy'){delete versions[dest].itemId;delete versions[dest].creatorRank;}")
                    ,("versions[slot]={name,savedAt:new Date().toISOString(),map:pbSerialize()};", "versions[slot]={...versions[slot],name,savedAt:new Date().toISOString(),map:pbSerialize()};if(pjStore.canPublish)versions[slot].publishOnSave=document.getElementById('pb-visibility').value==='public';")
                    ,("pbSlotName.value=entry?.name||'';", "const visibility=document.getElementById('pb-visibility-field');visibility.hidden=pbSlotAction!=='save'||!pjStore.canPublish;document.getElementById('pb-visibility').value=entry?(pjStore.customPublic(entry)?'public':'private'):'public';pbSlotName.value=entry?.name||'';")
                    ,("function pbManage(action,name){", "function pbManage(action,name,visibility){")
                    ,("delete versions[dest].creatorRank;}", "delete versions[dest].creatorRank;if(pjStore.canPublish)versions[dest].publishOnSave=visibility==='public';}")
                    ,("const dest=pbManage(action,name);", "let visibility;if(action==='copy'&&pjStore.canPublish){visibility=prompt('Visibility: Public (gallery) or Private (only you). Check custom tiles and notes before sharing.','Public');if(visibility===null)return;visibility=visibility.trim().toLowerCase();if(!['public','private'].includes(visibility))throw Error('Enter Public or Private.');}const dest=pbManage(action,name,visibility);")
                ]
                for old,new in replacements:
                    assert script.count(old)==1,old
                    script=script.replace(old,new)
            if i == 3:
                script += '\n'+(ROOT/'career-views.js').read_text('utf8')
            for a,b in [('Saved on this browser.', 'Draft updated.'),('your browser plan','your saved plan'),
                        ('January 2027','February 2027')]:
                script = script.replace(a,b)
            if i != 3:
                # Match January's responsive layout and theme controls. Initialize only
                # after the asynchronous account-backed roadmap initialization completes.
                before += '<style>'+ (ROOT/'roadmap-ui.css').read_text('utf8') + '</style>'
                script += '\n'+(ROOT/'roadmap-ui.js').read_text('utf8')
            bar = (ROOT/'bar.html').read_text('utf8')
            if wp:
                before = before.replace('<!-- wp:html -->','<!-- wp:html -->'+bar,1)
            elif i == 3:
                before = before.replace('<body>', '<body>'+bar)
            else:
                before = before.replace('</style>', '</style>'+bar,1)
            client = (ROOT/'profile.js').read_text('utf8')
            if i==0:client+='\n'+(ROOT/'rank-feedback.js').read_text('utf-8-sig')
            start = f'pjStart({i}, {"window.pjWordPress" if wp else "localAccounts"}, (pjStore, pjViews, pjRankVote)=>{{'
            code = '(()=>{\n'+client+'\n'+start+'\n'+script+'\n}).catch(pjFailure);\n})();'
            (out/name).write_text(before+'<script>'+code+'</script>'+after.replace('January 2027','February 2027'),'utf8')
        labels=json.dumps([[c['id'],c['label'],c.get('providerAcronym',''),c.get('row'),c.get('primary',''),c.get('css',''),c.get('text','').split('\n',1)[0]] for c in catalog['blocks']],ensure_ascii=True).replace('<','\\u003c')
        client=(ROOT/'profile.js').read_text('utf8')
        dashboard=(ROOT/'profile-roadmap-preview.js').read_text('utf-8-sig')+'\n'+(ROOT/'profile-page.js').read_text('utf-8-sig')
        markup=(ROOT/'bar.html').read_text('utf8')+(ROOT/'profile-page.html').read_text('utf-8-sig')
        adapter='window.pjWordPress' if wp else 'localAccounts'
        html=markup+'<script>(()=>{\n'+client+'\n'+dashboard+'\nprofilePage('+adapter+','+labels+').catch(pjFailure);\n})();</script>'
        if wp:
            html='<!-- wp:html -->\n'+html+'\n<!-- /wp:html -->\n'
        else:
            html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>My profile | Paul Jerimy</title><style>body{margin:0;background:#f4f7f9}</style><body>'+html+'</body></html>'
        (out/('profile-wordpress.html' if wp else 'profile.html')).write_text(html,'utf8')

if __name__ == '__main__':
    build()

