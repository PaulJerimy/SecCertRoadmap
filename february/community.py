"""Server-owned contribution credits and opt-in community item snapshots."""
import datetime as dt
import json, time, uuid
import roles

SAVED_KEYS=('editor:versions','personal:versions','views0','views3')
KINDS={'editor:versions':'Custom roadmap','personal:versions':'Personal roadmap','views0':'Certification view','views3':'Career view'}
BONUSES={4:2,8:5,12:10}
def setup(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS community_migrations(k TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS weekly_credits(name TEXT NOT NULL,week TEXT NOT NULL,streak INTEGER NOT NULL,points INTEGER NOT NULL,PRIMARY KEY(name,week));
    CREATE TABLE IF NOT EXISTS publications(id TEXT PRIMARY KEY,owner TEXT NOT NULL,k TEXT NOT NULL,title TEXT NOT NULL,creator_rank INTEGER,content TEXT NOT NULL,published INTEGER NOT NULL DEFAULT 1,hidden INTEGER NOT NULL DEFAULT 0,stamp INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS publication_owner ON publications(owner);
    CREATE TABLE IF NOT EXISTS community_votes(item TEXT NOT NULL,voter TEXT NOT NULL,PRIMARY KEY(item,voter));
    CREATE TABLE IF NOT EXISTS community_reports(item TEXT NOT NULL,reporter TEXT NOT NULL,reason TEXT NOT NULL,stamp INTEGER NOT NULL,PRIMARY KEY(item,reporter));
    """)
    # Existing creations predate authoritative rank metadata. Do not invent their rank.
    initial=not db.execute("SELECT 1 FROM community_migrations WHERE k='creator-metadata-v1'").fetchone()
    for name,k,value,version in db.execute('SELECT name,k,value,version FROM records WHERE k IN (?,?,?,?)',SAVED_KEYS).fetchall():
        try: entries=json.loads(value)
        except (ValueError,TypeError):continue
        if not isinstance(entries,list):continue
        changed=False
        for entry in entries:
            if isinstance(entry,dict) and (initial or not entry.get('itemId')):
                entry['itemId']=uuid.uuid4().hex
                entry['creatorRank']=None
                changed=True
        if changed:db.execute('UPDATE records SET value=?,version=version+1 WHERE name=? AND k=?',(json.dumps(entries,ensure_ascii=False,separators=(',',':')),name,k))
    db.execute("INSERT OR IGNORE INTO community_migrations VALUES('creator-metadata-v1')")
def monday(now=None):
    day=(now or dt.datetime.now(dt.timezone.utc)).date()
    return day-dt.timedelta(days=day.weekday())
def credit(db,user,now=None):
    week=monday(now)
    if db.execute('SELECT 1 FROM weekly_credits WHERE name=? AND week=?',(user,str(week))).fetchone():return
    previous=db.execute('SELECT streak FROM weekly_credits WHERE name=? AND week=?',(user,str(week-dt.timedelta(days=7)))).fetchone()
    streak=previous[0]+1 if previous else 1
    db.execute('INSERT OR IGNORE INTO weekly_credits VALUES(?,?,?,?)',(user,str(week),streak,1+BONUSES.get(streak,0)))
def progress(db,user,now=None):
    week=monday(now)
    latest=db.execute('SELECT week,streak FROM weekly_credits WHERE name=? ORDER BY week DESC LIMIT 1',(user,)).fetchone()
    active=bool(latest and latest[0]==str(week))
    streak=latest[1] if latest and latest[0]>=str(week-dt.timedelta(days=7)) else 0
    weekly=db.execute('SELECT COALESCE(SUM(points),0) FROM weekly_credits WHERE name=?',(user,)).fetchone()[0]
    upvotes=db.execute('SELECT COUNT(*) FROM community_votes v JOIN publications p ON p.id=v.item WHERE p.owner=?',(user,)).fetchone()[0]
    return dict(points=weekly+upvotes,weeklyPoints=weekly,upvotePoints=upvotes,weekStreak=streak,creditedThisWeek=active,weekStart=str(week),timezone='UTC')
def canonicalize(db,user,key,value,visibility=None):
    """Return canonical saved entries; identity/rank can only originate on server."""
    if key not in SAVED_KEYS or value is None:return value
    entries=json.loads(value)
    if not isinstance(entries,list):raise ValueError('Invalid saved items.')
    row=db.execute('SELECT value FROM records WHERE name=? AND k=?',(user,key)).fetchone()
    old=json.loads(row[0] or '[]') if row else []
    known={e.get('itemId'):e for e in old if isinstance(e,dict) and e.get('itemId')}
    used=set()
    for i,entry in enumerate(entries):
        if entry is None:continue
        if not isinstance(entry,dict):raise ValueError('Invalid saved item.')
        previous=known.get(entry.get('itemId')) if isinstance(entry.get('itemId'),str) else None
        # Older clients may omit the ID on overwrite; preserve the same named item or slot.
        if previous is None and not entry.get('itemId'):
            label='label' if key.startswith('views') else 'name'
            if key=='editor:versions' and i<len(old) and isinstance(old[i],dict):
                previous=old[i]
            else:
                previous=next((e for e in old if isinstance(e,dict) and e.get(label)==entry.get(label) and e.get('itemId') not in used),None)
        item=previous.get('itemId') if previous else None
        if item in used:raise ValueError('Duplicate saved item identity.')
        item=item or uuid.uuid4().hex
        used.add(item)
        entry['itemId']=item
        entry['creatorRank']=previous.get('creatorRank') if previous else roles.values(db,user)[0]
        if 'publishOnSave' in entry:
            choice=entry.pop('publishOnSave')
            if key!='editor:versions' or type(choice)!=bool:raise ValueError('Invalid visibility choice.')
            if visibility is not None:visibility.append((item,choice))
    return json.dumps(entries,ensure_ascii=False,separators=(',',':'))
def delete_publication(db,item):
    for table in ('community_votes','community_reports'):db.execute(f'DELETE FROM {table} WHERE item=?',(item,))
    db.execute('DELETE FROM publications WHERE id=?',(item,))
def sync_removed(db,user,key,value):
    if key not in SAVED_KEYS:return
    keep={e['itemId'] for e in json.loads(value or '[]') if isinstance(e,dict)}
    for (item,) in db.execute('SELECT id FROM publications WHERE owner=? AND k=?',(user,key)).fetchall():
        if item not in keep:delete_publication(db,item)
def erase(db,user):
    for (item,) in db.execute('SELECT id FROM publications WHERE owner=?',(user,)).fetchall():delete_publication(db,item)
    db.execute('DELETE FROM community_votes WHERE voter=?',(user,))
    db.execute('DELETE FROM community_reports WHERE reporter=?',(user,))
    db.execute('DELETE FROM weekly_credits WHERE name=?',(user,))
def locate(db,user,item):
    for key,raw in db.execute('SELECT k,value FROM records WHERE name=? AND k IN (?,?,?,?)',(user,*SAVED_KEYS)):
        for entry in json.loads(raw or '[]'):
            if isinstance(entry,dict) and entry.get('itemId')==item:return key,entry
    return None
def snapshot(key,entry):
    # Explicit publishing is a separate, read-only snapshot. Personal plans never
    # expose statuses, notes, dates, budgets, tasks or other personal details.
    title=entry.get('label' if key.startswith('views') else 'name')
    if not isinstance(title,str) or not title.strip() or len(title)>80:raise ValueError('Name the item before publishing.')
    if key=='personal:versions':
        plan=entry.get('plan') or {}
        if not isinstance(plan,dict):raise ValueError('Invalid personal roadmap.')
        items=plan.get('items') or {}
        if not isinstance(items,dict):raise ValueError('Invalid personal roadmap.')
        content={}
        if isinstance(plan.get('prTitle'),str):content['prTitle']=plan['prTitle'][:80]
        if isinstance(plan.get('prColumns'),list):content['prColumns']=[str(x)[:60] for x in plan['prColumns'][:10] if isinstance(x,str)]
        if type(plan.get('prRows'))==int:content['prRows']=max(1,min(1000,plan['prRows']))
        clean={}
        for k,v in items.items():
            if not str(k).isdigit() or not isinstance(v,dict):continue
            data={f:v[f] for f in ('prStage','prRow','prOrder') if type(v.get(f))==int}
            if isinstance(v.get('deps'),list):data['deps']=[str(x) for x in v['deps'] if isinstance(x,(str,int)) and str(x).isdigit()]
            clean[str(k)]=data
        content['items']=clean
    elif key=='editor:versions':content=entry.get('map')
    else:content=entry.get('value')
    if not isinstance(content,dict):raise ValueError('Invalid saved item.')
    raw=json.dumps(content,ensure_ascii=False,separators=(',',':'))
    if len(raw.encode('utf-8'))>256*1024:raise ValueError('Shared item exceeds the 256 KB publication limit.')
    return title.strip(),raw
def publish(db,user,item):
    found=locate(db,user,item)
    if not found:raise ValueError('Saved item not found.')
    key,entry=found
    title,content=snapshot(key,entry)
    records=db.execute('SELECT COALESCE(SUM(LENGTH(CAST(value AS BLOB))),0) FROM records WHERE name=?',(user,)).fetchone()[0]
    old=db.execute('SELECT COALESCE(SUM(LENGTH(CAST(content AS BLOB))),0) FROM publications WHERE owner=?',(user,)).fetchone()[0]
    previous=db.execute('SELECT LENGTH(CAST(content AS BLOB)) FROM publications WHERE owner=? AND id=?',(user,item)).fetchone()
    new=old-(previous[0] if previous else 0)+len(content.encode('utf-8'))
    if records+new>max(roles.quota(db,user)['bytes'],records+old):raise ValueError('Profile storage quota reached. Remove saved copies first.')
    db.execute("""INSERT INTO publications(id,owner,k,title,creator_rank,content,published,stamp) VALUES(?,?,?,?,?,?,1,?)
        ON CONFLICT(id) DO UPDATE SET title=excluded.title,content=excluded.content,published=1,stamp=excluded.stamp
        WHERE publications.owner=excluded.owner""",(item,user,key,title,entry.get('creatorRank'),content,int(time.time())))
def own_publications(db,user):
    return {i:dict(published=bool(p),hidden=bool(h)) for i,p,h in db.execute('SELECT id,published,hidden FROM publications WHERE owner=?',(user,))}
def listing(db,user,offset=0,gallery=False,query="",rank=None,sort="recent"):
    where=["p.published=1","p.hidden=0"]
    params=[user,user]
    if gallery:
        where.append("p.k='editor:versions'")
        if query:
            where.append("instr(lower(p.title),lower(?))>0 OR instr(lower(p.owner),lower(?))>0")
            where[-1]='('+where[-1]+')'
            params.extend([query,query])
        if rank is not None:
            if rank==0:where.append("p.creator_rank IS NULL")
            else:where.append("p.creator_rank=?");params.append(rank)
    order="(SELECT COUNT(*) FROM community_votes WHERE item=p.id) DESC,p.stamp DESC,p.id" if sort=="popular" else "p.stamp DESC,p.id"
    params.append(offset)
    rows=db.execute("""SELECT p.id,p.owner,p.k,p.title,p.creator_rank,p.content,
          (SELECT COUNT(*) FROM community_votes WHERE item=p.id),
          EXISTS(SELECT 1 FROM community_votes WHERE item=p.id AND voter=?),
          EXISTS(SELECT 1 FROM community_reports WHERE item=p.id AND reporter=?)
        FROM publications p WHERE """+" AND ".join(where)+" ORDER BY "+order+" LIMIT 10 OFFSET ?",params).fetchall()
    return [dict(id=i,owner=o,kind=KINDS[k],title=t,creatorRank=r,content=json.loads(c),upvotes=n,voted=bool(v),reported=bool(rep),mine=o==user) for i,o,k,t,r,c,n,v,rep in rows]
