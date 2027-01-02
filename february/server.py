"""Loopback-only development server. Never deploy this on a public host."""
import hashlib, hmac, json, os, re, secrets, sqlite3, time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from functools import lru_cache
from contextlib import closing
import security, roles, community
from build import ROOT, PAGES, build, load_catalog

DB = Path(os.environ.get('LOCALAPPDATA',Path.home()))/'PaulJerimy'/'february.sqlite'
KEYS = {'plan','editor','editor:versions','editor:theme','career','career:common:2026','views0','views3','personal:versions'}

@lru_cache(maxsize=1)
def rank_catalog():
    data=load_catalog()
    # ID 224 is a learning recommendation, not a certification.
    return {str(c['id']):c for c in data['blocks'] if c['id']!=224}

def rank_admin(db,user):
    return bool(user and security.verified(db,user) and roles.values(db,user)[1]>=1)

def set_rank_admin(name,grant=True):
    name=name.lower()
    with closing(sqlite3.connect(DB)) as db, db:
        if not db.execute('SELECT 1 FROM users WHERE name=?',(name,)).fetchone():
            raise ValueError('Create the local profile before granting report access.')
        rank,admin=roles.values(db,name)
        if admin>=2:raise ValueError('Use Owner role management for higher administrative roles.')
        if grant and not security.verified(db,name):raise ValueError('Verify the account before granting report access.')
        roles.assign(db,'local-report-grant',name,rank,1 if grant else 0)

def setup():
    DB.parent.mkdir(parents=True,exist_ok=True)
    with closing(sqlite3.connect(DB)) as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,salt BLOB,digest BLOB);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,name TEXT,expiry INTEGER);
        CREATE TABLE IF NOT EXISTS records(name TEXT,k TEXT,value TEXT,version INTEGER,PRIMARY KEY(name,k));
        CREATE TABLE IF NOT EXISTS account_settings(name TEXT PRIMARY KEY,display_name TEXT NOT NULL,email TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS rank_votes(name TEXT NOT NULL,cert_id TEXT NOT NULL,direction INTEGER NOT NULL CHECK(direction IN (-1,1)),rank_at_vote INTEGER NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(name,cert_id));
        CREATE INDEX IF NOT EXISTS rank_votes_cert ON rank_votes(cert_id);
        CREATE TABLE IF NOT EXISTS rank_admins(name TEXT PRIMARY KEY);
        """)
        security.setup(db)
        roles.setup(db)
        community.setup(db)
        security.cleanup(db)
        db.commit()

def digest(password,salt):
    return hashlib.scrypt(password.encode(),salt=salt,n=32768,r=8,p=2,maxmem=67108864)

class Handler(BaseHTTPRequestHandler):
    def reply(self,code,obj,cookie=None):
        body=obj if isinstance(obj,bytes) else json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type',('text/html' if isinstance(obj,bytes) else 'application/json')+'; charset=utf-8')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Frame-Options','SAMEORIGIN')
        self.send_header('Referrer-Policy','no-referrer')
        if cookie is not None:
            self.send_header('Set-Cookie',f'pj_local={cookie}; HttpOnly; SameSite=Strict; Path=/; Max-Age={28800 if cookie else 0}')
        self.end_headers()
        self.wfile.write(body)

    def handle_request(self):
        host='127.0.0.1:'+str(self.server.server_port)
        if self.headers.get('Host')!=host:
            return self.reply(403,{'error':'Use the loopback URL.'})
        path=self.path.partition('?')[0]
        if self.command=='GET':
            if path=='/':
                self.send_response(302)
                self.send_header('Location','/roadmapDRAFt.html')
                self.end_headers()
                return
            page=path[1:]
            if page in [p+'.html' for p in PAGES]+['profile.html']:
                return self.reply(200,(ROOT/'public'/page).read_bytes())
            if path=='/api/turnstile':return self.reply(200,security.config())
            if path!='/api/profile':
                return self.reply(404,{'error':'Unknown page'})
            fields={}
        else:
            if self.headers.get('Origin')!='http://'+host or self.headers.get_content_type()!='application/json':
                return self.reply(403,{'error':'Invalid origin or content type.'})
            try:
                size=int(self.headers.get('Content-Length',0))
                if not 0<size<=4*1024*1024:
                    return self.reply(413,{'error':'Save exceeds the 4 MB request limit.'})
                fields=json.loads(self.rfile.read(size))
                if not isinstance(fields,dict):raise ValueError
            except (ValueError,RecursionError):
                return self.reply(400,{'error':'Invalid request.'})
        cookies=SimpleCookie(self.headers.get('Cookie',''))
        token=cookies['pj_local'].value if 'pj_local' in cookies else ''
        sid=hashlib.sha256(token.encode()).hexdigest()
        with closing(sqlite3.connect(DB)) as db:
            if self.command=='POST':
                # Charge attempts even when an action fails; never trust forwarded IP headers.
                db.execute('BEGIN IMMEDIATE')
                ip=self.client_address[0]
                actor=db.execute('SELECT name FROM sessions WHERE token=? AND expiry>?',(sid,time.time())).fetchone()
                name=actor[0] if actor else None
                rules=[('ip:'+ip,120,60)]
                if path=='/api/register':rules.append(('register:'+ip,3,3600))
                if path=='/api/login':rules.append(('login:'+ip,30,900))
                if name:
                    if path in ('/api/role-lookup','/api/role-change'):rules.append(('roles:'+name,15,60))
                    if path=='/api/save':rules.append(('save:'+name,30,60))
                    if path=='/api/rank-vote':rules.append(('vote:'+name,10,60))
                    if path.startswith('/api/community-'):
                        rules.append(('community:'+name,30,60))
                        if path=='/api/community-report':rules.append(('community-report:'+name,5,86400))
                        if path=='/api/community-vote':rules.append(('community-vote:'+name,30,86400))
                    if path in ('/api/email-request','/api/email-verify'):rules.append((path+':'+name,3 if path.endswith('request') else 10,3600))
                    if path=='/api/email-request':rules.append(('mail:global',100,3600))
                    if path in ('/api/password','/api/revoke-sessions','/api/delete-account'):rules.append(('password:'+name,5,900))
                    if path=='/api/role-change':rules.append(('role-password:'+name,5,900))
                if path=='/api/register':rules.append(('mail:global',100,3600))
                allowed=security.rate(db,rules)
                db.commit()
                if not allowed:return self.reply(429,{'error':'Too many attempts. Please try again later.'})
                if path=='/api/register' and not security.turnstile(fields.get('turnstileToken')):
                    return self.reply(403,{'error':'Complete the verification challenge.'})
                # Keep session validation and mutation in one transaction. A revoked
                # session must not write records after an account is deleted.
                db.execute('BEGIN IMMEDIATE')
            userrow=db.execute('SELECT name FROM sessions WHERE token=? AND expiry>?',(sid,time.time())).fetchone()
            user=userrow[0] if userrow else None
            if path=='/api/profile' and self.command=='GET':
                if user and security.verified(db,user):
                    db.execute('BEGIN IMMEDIATE')
                    active=db.execute('SELECT name FROM sessions WHERE token=? AND expiry>?',(sid,time.time())).fetchone()
                    if active and security.verified(db,user):community.credit(db,user)
                    else:user=None
                    db.commit()
                rows=db.execute('SELECT k,value,version FROM records WHERE name=?',(user,))
                settings=db.execute('SELECT display_name,email FROM account_settings WHERE name=?',(user,)).fetchone()
                count=db.execute('SELECT COUNT(*) FROM sessions WHERE name=? AND expiry>?',(user,time.time())).fetchone()[0]
                verified=security.verified(db,user)
                pending=db.execute('SELECT email FROM email_pending WHERE name=? AND expiry>?',(user,time.time())).fetchone()
                return self.reply(200,dict(user=user,session=sid if user else None,
                    account=dict(displayName=settings[0] if settings else user,email=verified[0] if verified else (pending[0] if pending else (settings[1] if settings else '')),emailVerified=bool(verified),pendingEmail=pending[0] if pending else '',sessions=count) if user else None,
                    records={k:dict(value=v,version=n) for k,v,n in rows},
                    rankVotes={c:d for c,d in db.execute('SELECT cert_id,direction FROM rank_votes WHERE name=?',(user,))} if user else {},
                    rankAdmin=rank_admin(db,user),quotas=security.quotas(db,user),profileRank=roles.profile(db,user) if user else None,rankCatalog=roles.catalog(),contribution=community.progress(db,user) if user else None,publications=community.own_publications(db,user) if user else {}))
            if path=='/api/logout':
                db.execute('DELETE FROM sessions WHERE token=?',(sid,))
                db.commit()
                return self.reply(200,{},'')
            if path in ('/api/register','/api/login'):
                name,password=fields.get('name'),fields.get('password')
                if not isinstance(name,str) or not re.fullmatch('[A-Za-z0-9_]{3,32}',name) or not isinstance(password,str) or not 12<=len(password)<=128:
                    return self.reply(400,{'error':'Check username and password length.'})
                name=name.lower()
                if path=='/api/register':
                    security.cleanup(db)
                    email=security.normalize(fields.get('email'))
                    if not email or security.taken(db,name,email):return self.reply(400,{'error':'Enter an available email address.'})
                    salt=secrets.token_bytes(16)
                    try:db.execute('INSERT INTO users VALUES(?,?,?)',(name,salt,digest(password,salt)))
                    except sqlite3.IntegrityError:return self.reply(409,{'error':'Username taken.'})
                    db.execute('INSERT INTO created_accounts VALUES(?,?)',(name,int(time.time())))
                    code=security.issue(db,name,email)
                else:
                    bucket='failed-login:'+name
                    if db.execute('SELECT COUNT(*) FROM rate_events WHERE bucket=? AND stamp>?',(bucket,time.time()-900)).fetchone()[0]>=5:
                        return self.reply(429,{'error':'Too many attempts. Please try again later.'})
                    row=db.execute('SELECT salt,digest FROM users WHERE name=?',(name,)).fetchone()
                    if not row or not hmac.compare_digest(row[1],digest(password,row[0])):
                        security.rate(db,[(bucket,5,900)])
                        db.commit()
                        return self.reply(401,{'error':'Incorrect username or password.'})
                token=secrets.token_urlsafe(32)
                db.execute('DELETE FROM sessions WHERE token=? OR expiry<=?',(sid,time.time()))
                db.execute('INSERT INTO sessions VALUES(?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),name,time.time()+28800))
                if security.verified(db,name):community.credit(db,name)
                db.commit()
                if path=='/api/register':security.deliver(name,code)
                return self.reply(200,{},token)
            if not user or sid!=fields.get('session'):
                return self.reply(401,{'error':'Session changed. Export pending edits and reload.'})
            verified=security.verified(db,user)
            if path=='/api/email-request':
                email=security.normalize(fields.get('email'))
                if not email:return self.reply(400,{'error':'Enter a valid email address.'})
                if verified:
                    password=fields.get('password')
                    row=db.execute('SELECT salt,digest FROM users WHERE name=?',(user,)).fetchone()
                    if not isinstance(password,str) or not 12<=len(password)<=128 or not hmac.compare_digest(row[1],digest(password,row[0])):
                        return self.reply(401,{'error':'Enter your current password.'})
                if security.taken(db,user,email):return self.reply(400,{'error':'Enter an available email address.'})
                code=security.issue(db,user,email)
                db.commit()
                security.deliver(user,code)
                return self.reply(200,{})
            if path=='/api/email-verify':
                code=fields.get('code')
                pending=db.execute('SELECT email,token FROM email_pending WHERE name=? AND expiry>?',(user,time.time())).fetchone()
                if not pending or not isinstance(code,str) or len(code)>128 or not hmac.compare_digest(pending[1],hashlib.sha256(code.encode()).hexdigest()):
                    return self.reply(400,{'error':'Invalid or expired verification code.'})
                if security.taken(db,user,pending[0]):return self.reply(409,{'error':'Email is unavailable.'})
                db.execute('INSERT OR REPLACE INTO verified_emails VALUES(?,?)',(user,pending[0]))
                db.execute('DELETE FROM email_pending WHERE name=?',(user,))
                community.credit(db,user)
                db.commit()
                return self.reply(200,{})
            if path in ('/api/save','/api/rank-vote') and not verified:
                return self.reply(403,{'error':'Verify your email in your profile first.'})
            if path=='/api/rank-vote':
                cert_id,direction=fields.get('certId'),fields.get('direction')
                if not isinstance(cert_id,str) or cert_id not in rank_catalog() or type(direction)!=int or direction not in (-1,0,1):
                    return self.reply(400,{'error':'Choose a valid certification and rank direction.'})
                if direction and roles.values(db,user)[0]<3:return self.reply(403,{'error':'Certification rank voting unlocks at Practitioner.'})
                if direction and not db.execute('SELECT 1 FROM rank_votes WHERE name=? AND cert_id=?',(user,cert_id)).fetchone():
                    if not security.rate(db,[('new-vote:'+user,30,86400)]):return self.reply(429,{'error':'Daily voting limit reached.'})
                if direction==0:
                    result=db.execute('DELETE FROM rank_votes WHERE name=? AND cert_id=?',(user,cert_id))
                else:
                    rank=rank_catalog()[cert_id]['row']
                    # A duplicate submission is a no-op; a changed vote replaces the unique row.
                    result=db.execute('''INSERT INTO rank_votes VALUES(?,?,?,?,?)
                        ON CONFLICT(name,cert_id) DO UPDATE SET
                            direction=excluded.direction,rank_at_vote=excluded.rank_at_vote,created_at=excluded.created_at
                        WHERE rank_votes.direction<>excluded.direction''',(user,cert_id,direction,rank,int(time.time())))
                db.commit()
                return self.reply(200,dict(direction=direction,accepted=bool(result.rowcount)))
            if path in ('/api/role-lookup','/api/role-change'):
                rank,admin=roles.values(db,user)
                if not verified or admin<2:return self.reply(403,{'error':'Role management requires administrative access.'})
                target=fields.get('target')
                if not isinstance(target,str) or not re.fullmatch('[A-Za-z0-9_]{3,32}',target):return self.reply(400,{'error':'Enter an existing username.'})
                target=target.lower()
                if not db.execute('SELECT 1 FROM users WHERE name=?',(target,)).fetchone():return self.reply(404,{'error':'Account not found.'})
                if path=='/api/role-lookup':
                    return self.reply(200,dict(user=target,verified=bool(security.verified(db,target)),profileRank=roles.profile(db,target)))
                target_rank,target_admin=roles.values(db,target)
                new_rank,new_admin=fields.get('level'),fields.get('adminLevel')
                if target==user or target_admin==3 or (admin<3 and target_admin>0):
                    return self.reply(403,{'error':'You cannot modify that account.'})
                if type(new_rank)!=int or not 1<=new_rank<=7 or type(new_admin)!=int or not 0<=new_admin<=2:
                    return self.reply(400,{'error':'Invalid rank or administrative role.'})
                if admin<3 and new_admin!=target_admin:return self.reply(403,{'error':'Only the Owner can grant administrative roles.'})
                if not security.verified(db,target):return self.reply(403,{'error':'The target must verify their email first.'})
                password=fields.get('password')
                row=db.execute('SELECT salt,digest FROM users WHERE name=?',(user,)).fetchone()
                if not isinstance(password,str) or not 12<=len(password)<=128 or not hmac.compare_digest(row[1],digest(password,row[0])):
                    return self.reply(401,{'error':'Enter your current password.'})
                changed=roles.assign(db,user,target,new_rank,new_admin)
                db.commit()
                return self.reply(200,dict(changed=changed,profileRank=roles.profile(db,target)))
            if path=='/api/rank-report':
                if not rank_admin(db,user):return self.reply(403,{'error':'Rank feedback is restricted to administrators.'})
                rows=db.execute('''SELECT v.cert_id,SUM(CASE WHEN v.direction=1 THEN CASE WHEN r.rank=7 THEN 2 ELSE 1 END ELSE 0 END),
                    SUM(CASE WHEN v.direction=-1 THEN CASE WHEN r.rank=7 THEN 2 ELSE 1 END ELSE 0 END),MIN(v.rank_at_vote),MAX(v.rank_at_vote)
                    FROM rank_votes v JOIN profile_roles r ON r.name=v.name JOIN verified_emails e ON e.name=v.name WHERE r.rank>=3 GROUP BY v.cert_id''').fetchall()
                return self.reply(200,dict(rows=[dict(certId=c,higher=up,lower=down,minRank=lo,maxRank=hi) for c,up,down,lo,hi in rows]))
            if path.startswith('/api/community-'):
                if not verified:return self.reply(403,{'error':'Verify your email first.'})
                if path=='/api/community-list':
                    offset=fields.get('offset',0)
                    if type(offset)!=int or not 0<=offset<=10000:return self.reply(400,{'error':'Invalid page.'})
                    gallery=fields.get('gallery',False)
                    query=fields.get('query','')
                    rank=fields.get('rank')
                    sort=fields.get('sort','recent')
                    if type(gallery)!=bool or not isinstance(query,str) or len(query)>80 or (rank is not None and (type(rank)!=int or not 0<=rank<=7)) or sort not in ('recent','popular'):
                        return self.reply(400,{'error':'Invalid gallery filter.'})
                    return self.reply(200,dict(items=community.listing(db,user,offset,gallery,query,rank,sort)))
                if path=='/api/community-reports':
                    if not rank_admin(db,user):return self.reply(403,{'error':'Moderator access required.'})
                    rows=db.execute('''SELECT p.id,p.title,p.owner,p.hidden,p.published,COUNT(r.reporter),GROUP_CONCAT(DISTINCT r.reason)
                        FROM community_reports r JOIN publications p ON p.id=r.item GROUP BY p.id ORDER BY COUNT(r.reporter) DESC,p.id LIMIT 100''').fetchall()
                    return self.reply(200,dict(items=[dict(id=i,title=t,owner=o,hidden=bool(h),published=bool(p),reports=n,reasons=reason) for i,t,o,h,p,n,reason in rows]))
                item=fields.get('itemId')
                if not isinstance(item,str) or not re.fullmatch('[0-9a-f]{32}',item):return self.reply(400,{'error':'Invalid item.'})
                if path=='/api/community-publish':
                    if type(fields.get('publish'))!=bool:return self.reply(400,{'error':'Invalid publication request.'})
                    try:
                        if fields['publish']:community.publish(db,user,item)
                        else:db.execute('UPDATE publications SET published=0 WHERE id=? AND owner=?',(item,user))
                    except (ValueError,TypeError,RecursionError) as e:return self.reply(400,{'error':str(e)})
                    db.commit()
                    return self.reply(200,dict(publications=community.own_publications(db,user)))
                publication=db.execute('SELECT owner,published,hidden FROM publications WHERE id=?',(item,)).fetchone()
                if not publication:return self.reply(404,{'error':'Shared item not found.'})
                if path=='/api/community-review':
                    if not rank_admin(db,user):return self.reply(403,{'error':'Moderator access required.'})
                    raw=db.execute('SELECT content FROM publications WHERE id=?',(item,)).fetchone()[0]
                    return self.reply(200,dict(content=json.loads(raw)))
                if path=='/api/community-moderate':
                    if not rank_admin(db,user):return self.reply(403,{'error':'Moderator access required.'})
                    if type(fields.get('hidden'))!=bool:return self.reply(400,{'error':'Invalid moderation action.'})
                    db.execute('UPDATE publications SET hidden=? WHERE id=?',(int(fields['hidden']),item))
                    db.commit();return self.reply(200,{})
                if not publication[1] or publication[2]:return self.reply(404,{'error':'Shared item is unavailable.'})
                if publication[0]==user:return self.reply(403,{'error':'You cannot vote on or report your own item.'})
                if path=='/api/community-vote':
                    vote=fields.get('vote')
                    if type(vote)!=bool:return self.reply(400,{'error':'Invalid vote.'})
                    if vote:db.execute('INSERT OR IGNORE INTO community_votes VALUES(?,?)',(item,user))
                    else:db.execute('DELETE FROM community_votes WHERE item=? AND voter=?',(item,user))
                    db.commit()
                    return self.reply(200,dict(voted=vote,upvotes=db.execute('SELECT COUNT(*) FROM community_votes WHERE item=?',(item,)).fetchone()[0]))
                if path=='/api/community-report':
                    reason=fields.get('reason')
                    if reason not in ('Incorrect information','Spam','Inappropriate content','Privacy concern','Other'):return self.reply(400,{'error':'Choose a report reason.'})
                    db.execute('INSERT OR IGNORE INTO community_reports VALUES(?,?,?,?)',(item,user,reason,int(time.time())))
                    db.commit();return self.reply(200,dict(reported=True))
                return self.reply(404,{'error':'Unknown community action.'})
            if path=='/api/account':
                display=fields.get('displayName')
                if not isinstance(display,str) or not 1<=len(display.strip())<=80:
                    return self.reply(400,{'error':'Enter a display name.'})
                db.execute('INSERT INTO account_settings VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET display_name=excluded.display_name',(user,display.strip(),''))
                db.commit()
                return self.reply(200,{})
            if path in ('/api/password','/api/revoke-sessions','/api/delete-account'):
                password=fields.get('password')
                if not isinstance(password,str) or not 12<=len(password)<=128:
                    return self.reply(400,{'error':'Enter your current password.'})
                row=db.execute('SELECT salt,digest FROM users WHERE name=?',(user,)).fetchone()
                if not row or not hmac.compare_digest(row[1],digest(password,row[0])):
                    return self.reply(401,{'error':'Incorrect current password.'})
                if path=='/api/password':
                    new=fields.get('newPassword')
                    if not isinstance(new,str) or not 12<=len(new)<=128 or new==password:
                        return self.reply(400,{'error':'Choose a different password of 12-128 characters.'})
                    salt=secrets.token_bytes(16)
                    db.execute('UPDATE users SET salt=?,digest=? WHERE name=?',(salt,digest(new,salt),user))
                    db.execute('DELETE FROM sessions WHERE name=?',(user,))
                    token=secrets.token_urlsafe(32)
                    db.execute('INSERT INTO sessions VALUES(?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),user,time.time()+28800))
                    db.commit()
                    return self.reply(200,{},token)
                if path=='/api/revoke-sessions':
                    db.execute('DELETE FROM sessions WHERE name=? AND token<>?',(user,sid));db.commit()
                    return self.reply(200,{})
                if roles.values(db,user)[1]==3:return self.reply(403,{'error':'The Owner account cannot be deleted through the profile.'})
                if fields.get('confirmation')!=user:
                    return self.reply(400,{'error':'Type your username to confirm deletion.'})
                community.erase(db,user)
                for table in ('records','sessions','account_settings','rank_votes','rank_admins','users',*security.TABLES):
                    db.execute(f'DELETE FROM {table} WHERE name=?',(user,))
                db.execute('DELETE FROM role_audit WHERE actor=? OR target=?',(user,user))
                db.commit()
                return self.reply(200,{},'')
            if path!='/api/save':return self.reply(404,{'error':'Unknown action.'})
            key,value,version=fields.get('key'),fields.get('value'),fields.get('version')
            if not isinstance(key,str) or key not in KEYS or (value is not None and not isinstance(value,str)) or type(version)!=int or not 0<=version<2**53:
                return self.reply(400,{'error':'Invalid save.'})
            # Canonicalize new identities/ranks before quota and versioned write.
            visibility=[]
            try:value=community.canonicalize(db,user,key,value,visibility)
            except (ValueError,TypeError,RecursionError):return self.reply(400,{'error':'Invalid saved item data.'})
            problem=security.check_save(db,user,key,value)
            if problem:return self.reply(409,{'error':problem})
            if version==0:
                result=db.execute('INSERT OR IGNORE INTO records VALUES(?,?,?,1)',(user,key,value))
            else:
                result=db.execute('UPDATE records SET value=?,version=version+1 WHERE name=? AND k=? AND version=?',(value,user,key,version))
            if not result.rowcount:return self.reply(409,{'error':'Conflict. Export pending edits in My roadmaps, then reload.'})
            community.sync_removed(db,user,key,value)
            # Save and explicit visibility selection commit together; never publish a
            # stale or failed save, and do not expose ordinary private edits.
            try:
                for item,public in visibility:
                    if public:community.publish(db,user,item)
                    else:db.execute('UPDATE publications SET published=0 WHERE id=? AND owner=?',(item,user))
            except (ValueError,TypeError,RecursionError) as e:
                db.rollback()
                return self.reply(409,{'error':str(e)})
            db.commit()
            response=dict(version=version+1,value=value)
            if key=='editor:versions':response['publications']=community.own_publications(db,user)
            return self.reply(200,response)
    do_GET=do_POST=handle_request

if __name__=='__main__':
    import sys
    setup()
    if len(sys.argv)==3 and sys.argv[1] in ('--grant-rank-admin','--revoke-rank-admin'):
        try:set_rank_admin(sys.argv[2],sys.argv[1]=='--grant-rank-admin')
        except ValueError as e:sys.exit(str(e))
        print('Rank report access updated. Reload the profile page.')
        sys.exit(0)
    if len(sys.argv)==3 and sys.argv[1]=='--claim-owner':
        try:
            with closing(sqlite3.connect(DB)) as db, db:
                db.execute('BEGIN IMMEDIATE')
                roles.claim_owner(db,sys.argv[2].lower())
        except ValueError as e:sys.exit(str(e))
        print('Owner assigned. Reload the profile page.')
        sys.exit(0)
    build()
    with ThreadingHTTPServer(('127.0.0.1',8727),Handler) as server:
        print('Open http://127.0.0.1:8727/  (Ctrl+C to stop)',flush=True)
        import webbrowser
        if '--open' in sys.argv:webbrowser.open('http://127.0.0.1:8727/')
        try:server.serve_forever()
        except KeyboardInterrupt:pass
