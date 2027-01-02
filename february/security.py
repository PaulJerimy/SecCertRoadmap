"""Baseline account abuse policy for the loopback preview."""
import hashlib, json, os, re, secrets, time, urllib.parse, urllib.request

import roles
TABLES = ('verified_emails','email_pending','created_accounts','profile_roles')
def setup(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS verified_emails(name TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS email_pending(name TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,token TEXT NOT NULL,expiry INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS created_accounts(name TEXT PRIMARY KEY,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS rate_events(bucket TEXT NOT NULL,stamp INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS rate_events_bucket ON rate_events(bucket,stamp);
    """)
def rate(db,rules):
    now=int(time.time())
    for bucket,limit,seconds in rules:
        if db.execute('SELECT COUNT(*) FROM rate_events WHERE bucket=? AND stamp>?',(bucket,now-seconds)).fetchone()[0]>=limit:return False
    db.executemany('INSERT INTO rate_events VALUES(?,?)',[(b,now) for b,_,_ in rules])
    db.execute('DELETE FROM rate_events WHERE stamp<=?',(now-86400,))
    return True
def verified(db,user):
    return db.execute('SELECT email FROM verified_emails WHERE name=?',(user,)).fetchone()
def normalize(email):
    if not isinstance(email,str):return None
    email=email.strip().casefold()
    return email if len(email)<=254 and re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',email) else None
def taken(db,user,email):
    return any(db.execute(f'SELECT 1 FROM {t} WHERE email=? AND name<>?'+(' AND expiry>?' if t=='email_pending' else ''),(email,user,time.time()) if t=='email_pending' else (email,user)).fetchone() for t in ('verified_emails','email_pending'))
def issue(db,user,email):
    db.execute('DELETE FROM email_pending WHERE expiry<=?',(time.time(),))
    code=secrets.token_urlsafe(24)
    db.execute('INSERT OR REPLACE INTO email_pending VALUES(?,?,?,?)',(user,email,hashlib.sha256(code.encode()).hexdigest(),int(time.time())+3600))
    return code
def deliver(user,code):
    print(f'LOCAL EMAIL VERIFICATION for {user}: {code}',flush=True)
def cleanup(db):
    for (user,) in db.execute('SELECT name FROM created_accounts WHERE created<? AND name NOT IN (SELECT name FROM verified_emails)',(time.time()-72*3600,)).fetchall():
        for table in ('records','sessions','account_settings','rank_votes','rank_admins','users',*TABLES):
            db.execute(f'DELETE FROM {table} WHERE name=?',(user,))
    db.execute('DELETE FROM email_pending WHERE expiry<=?',(time.time(),))
def config():
    site=os.getenv('PJ_TURNSTILE_SITE_KEY','')
    secret=os.getenv('PJ_TURNSTILE_SECRET_KEY','')
    return dict(siteKey=site,local=not(site or secret))
def turnstile(token):
    if config()['local']:return token=='local-preview'
    secret=os.getenv('PJ_TURNSTILE_SECRET_KEY','')
    host=os.getenv('PJ_TURNSTILE_HOSTNAME','')
    if not secret or not config()['siteKey'] or not host or not isinstance(token,str) or len(token)>2048:return False
    try:
        data=urllib.parse.urlencode(dict(secret=secret,response=token)).encode()
        with urllib.request.urlopen('https://challenges.cloudflare.com/turnstile/v0/siteverify',data=data,timeout=8) as response:
            result=json.load(response)
        return result.get('success') is True and result.get('hostname')==host and result.get('action')=='register'
    except Exception:return False
def published_bytes(db,user):
    return db.execute('SELECT COALESCE(SUM(LENGTH(CAST(content AS BLOB))),0) FROM publications WHERE owner=?',(user,)).fetchone()[0]
def quotas(db,user):
    return dict(roles.quota(db,user),usedBytes=db.execute('SELECT COALESCE(SUM(LENGTH(CAST(value AS BLOB))),0) FROM records WHERE name=?',(user,)).fetchone()[0]+published_bytes(db,user))
def check_save(db,user,key,value):
    limits=roles.quota(db,user)
    old=dict(db.execute('SELECT k,value FROM records WHERE name=?',(user,)))
    new=dict(old,**{key:value})
    def count(records,keys):
        total=0
        for k in keys:
            try:
                arr=json.loads(records.get(k) or '[]')
                if isinstance(arr,list):total+=sum(x is not None for x in arr)
            except (ValueError,TypeError,RecursionError):pass
        return total
    if value is not None:
        try:
            if key=='editor:theme':
                if value not in ('dark','light'):raise ValueError
            else:
                data=json.loads(value)
                if key in ('editor:versions','personal:versions','views0','views3'):
                    if not isinstance(data,list) or any(not isinstance(x,dict) and not (key=='editor:versions' and x is None) for x in data):raise ValueError
                    if key=='editor:versions':
                        previous=json.loads(old.get(key) or '[]')
                        if len(data)>max(limits['custom'],len(previous)):return 'Invalid custom roadmap slots.'
                elif not isinstance(data,dict):raise ValueError
        except (ValueError,RecursionError):return 'Invalid saved data.'
    for label,keys in [('custom',['editor:versions']),('personal',['personal:versions']),('views',['views0','views3'])]:
        if count(new,keys)>max(limits[label],count(old,keys)):return f'Saved {label} quota reached. Delete a saved copy first.'
    size=lambda r:sum(len((v or '').encode('utf-8')) for v in r.values())
    if size(new)+published_bytes(db,user)>max(limits['bytes'],size(old)+published_bytes(db,user)):return 'Profile storage quota reached. Export and remove saved data.'
    return None
