import server, tempfile, threading, json, urllib.request, urllib.error
from pathlib import Path

codes={}
server.security.deliver=lambda name,code:codes.__setitem__(name,code)

class TestHandler(server.Handler):
    def do_GET(self):
        if self.path=='/test-code':
            return self.reply(200,{'code':codes.get(self.headers.get('X-Test-User'),'')})
        if self.path=='/test':
            return self.reply(200,Path('test.html').read_bytes())
        super().do_GET()

def check(port):
    root=f'http://127.0.0.1:{port}'
    def call(path, cookie='', data=None, status=200, origin=root):
        req=urllib.request.Request(root+'/api/'+path,json.dumps(data).encode() if data else None,
            {'Cookie':cookie,'Content-Type':'application/json','Origin':origin})
        try:r=urllib.request.urlopen(req,timeout=5)
        except urllib.error.HTTPError as e:r=e
        assert r.status==status,(path,r.status,status)
        return json.load(r),r.headers.get('Set-Cookie','').split(';')[0]
    for page in ['']+[p+'.html' for p in server.PAGES]:
        with urllib.request.urlopen(root+'/'+page,timeout=5) as response:
            html=response.read().decode()
            assert 'id="pj-bar"' in html and 'pjStart(' in html
    with urllib.request.urlopen(root+'/profile.html',timeout=5) as response:
        assert 'id="pj-profile"' in response.read().decode()
    a={'name':'alice','password':'test-password-1','email':'alice@example.test','turnstileToken':'local-preview'}
    _,first=call('register',data=a)
    session=call('profile',first)[0]['session']
    assert not call('profile',first)[0]['account']['emailVerified']
    call('save',first,dict(session=session,key='plan',version=0,value='{}'),403)
    call('email-verify',first,dict(session=session,code='wrong'),400)
    call('email-verify',first,dict(session=session,code=codes['alice']))
    call('email-verify',first,dict(session=session,code=codes['alice']),400)
    assert call('profile',first)[0]['account']['emailVerified']
    assert call('profile')[0]['rankVotes']=={} and not call('profile')[0]['rankAdmin']
    vote=dict(session=session,certId='1',direction=1)
    assert call('profile',first)[0]['contribution']['points']==1
    call('rank-vote',first,vote,403)
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:
        server.roles.assign(db,'fixture','alice',3,0)
        db.execute("DELETE FROM rate_events WHERE bucket='vote:alice'")
    call('rank-vote',data=vote,status=401)
    call('rank-vote',first,vote,403,'http://example.org')
    call('rank-vote',first,dict(vote,certId='224'),400)
    call('rank-vote',first,dict(vote,certId='not-a-cert'),400)
    call('rank-vote',first,dict(vote,direction=2),400)
    call('rank-vote',first,dict(vote,direction=True),400)
    assert call('rank-vote',first,vote)[0]==dict(direction=1,accepted=True)
    assert call('rank-vote',first,vote)[0]==dict(direction=1,accepted=False)
    assert call('rank-vote',first,dict(vote,direction=-1))[0]==dict(direction=-1,accepted=True)
    assert call('profile',first)[0]['rankVotes']=={'1':-1}
    assert call('rank-vote',first,dict(vote,direction=0))[0]==dict(direction=0,accepted=True)
    assert call('rank-vote',first,dict(vote,direction=0))[0]==dict(direction=0,accepted=False)
    assert call('profile',first)[0]['rankVotes']=={}
    assert call('rank-vote',first,vote)[0]==dict(direction=1,accepted=True)
    call('rank-report',first,dict(session=session),403)
    server.set_rank_admin('alice')
    assert call('profile',first)[0]['rankAdmin']
    assert call('rank-report',first,dict(session=session))[0]['rows'][0]['higher']==1
    for key in server.KEYS:
        value='[]' if key in ('personal:versions','views0','views3') else '[null,null,null,null,null]' if key=='editor:versions' else 'dark' if key=='editor:theme' else '{}'
        body=dict(session=session,key=key,version=0,value=value)
        call('save',first,body,403,'http://example.org')
        call('save',first,body)
        call('save',first,body,409)
        call('save',first,dict(body,version=1))
    _,second=call('register',data=dict(a,name='bob',email='bob@example.test'))
    assert not call('profile',second)[0]['records']
    bob_session=call('profile',second)[0]['session']
    call('email-verify',second,dict(session=bob_session,code=codes['bob']))
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:server.roles.assign(db,'fixture','bob',3,0)
    assert not call('profile',second)[0]['rankVotes']
    call('rank-vote',second,dict(vote,direction=-1),401)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses=list(pool.map(lambda _:call('rank-vote',second,dict(vote,session=bob_session,direction=-1))[0],range(2)))
    assert sum(r['accepted'] for r in responses)==1 and all(r['direction']==-1 for r in responses)
    call('rank-report',second,dict(session=bob_session),403)
    result=call('rank-report',first,dict(session=session))[0]['rows'][0]
    assert result['higher']==result['lower']==1 and result['minRank']==server.rank_catalog()['1']['row']
    call('rank-vote',first,dict(vote,direction=-1),429)
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:db.execute("DELETE FROM rate_events WHERE bucket='vote:alice'")
    assert call('rank-vote',first,dict(vote,direction=-1))[0]==dict(direction=-1,accepted=True)
    result=call('rank-report',first,dict(session=session))[0]['rows'][0]
    assert result['higher']==0 and result['lower']==2
    assert call('rank-vote',first,dict(vote,direction=0))[0]==dict(direction=0,accepted=True)
    result=call('rank-report',first,dict(session=session))[0]['rows'][0]
    assert result['higher']==0 and result['lower']==1
    assert call('profile',second)[0]['rankVotes']=={'1':-1}
    # Concurrent opposite requests still leave at most one row for the account.
    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(lambda d:call('rank-vote',first,dict(vote,direction=d))[0],(-1,1)))
    with server.closing(server.sqlite3.connect(server.DB)) as db:
        assert db.execute("SELECT COUNT(*) FROM rank_votes WHERE name='alice' AND cert_id='1'").fetchone()[0]==1
    call('rank-vote',first,vote)
    call('save',second,body,401)
    call('logout',first,{'logout':True})
    call('save',first,body,401)
    call('login',data=dict(a,password='wrong-password'),status=401)
    _,new=call('login',data=a)
    assert call('profile',new)[0]['rankVotes']=={'1':1}
    records=call('profile',new)[0]['records']
    assert set(records)==server.KEYS and all(v['version']==2 for v in records.values())
    state=call('profile',new)[0];session=state['session']
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:server.roles.assign(db,'fixture','alice',1,1)
    def save_limit(key,value,version=2,status=200):
        return call('save',new,dict(session=session,key=key,value=json.dumps(value),version=version),status)
    save_limit('personal:versions',[{}]*6,status=409)
    save_limit('personal:versions',[{}]*5)
    save_limit('views0',[{}]*3,status=429)
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:db.execute("DELETE FROM rate_events WHERE bucket='save:alice'")
    save_limit('views0',[{}]*3)
    save_limit('views3',[{}]*3,status=409)
    save_limit('views3',[{}]*2)
    save_limit('plan',{'payload':'x'*(3*1024*1024)})
    save_limit('editor',{'payload':'x'*(3*1024*1024)},status=409)
    records=call('profile',new)[0]['records']
    assert call('profile',new)[0]['quotas']['usedBytes']<=5*1024*1024
    call('account',new,dict(session=session,displayName='Alice Test',email='alice@example.test'))
    assert call('profile',new)[0]['account']['displayName']=='Alice Test'
    assert call('profile',second)[0]['account']['displayName']=='bob'
    call('account',new,dict(session=session,displayName='',email='invalid'),400)
    call('account',second,dict(session=session,displayName='Not allowed',email=''),401)
    _,other=call('login',data=a)
    call('revoke-sessions',new,dict(session=session,password='wrong-password'),401)
    call('revoke-sessions',new,dict(session=session,password=a['password']))
    assert call('profile',other)[0]['user'] is None
    assert call('profile',new)[0]['account']['sessions']==1
    _,other=call('login',data=a)
    _,rotated=call('password',new,dict(session=session,password=a['password'],newPassword='new-test-password'))
    assert call('profile',new)[0]['user'] is None and call('profile',other)[0]['user'] is None
    assert call('profile',rotated)[0]['records']==records
    call('login',data=a,status=401)
    session=call('profile',rotated)[0]['session']
    call('delete-account',rotated,dict(session=session,password='new-test-password',confirmation='wrong'),400)
    call('delete-account',rotated,dict(session=session,password='new-test-password',confirmation='alice'))
    assert call('profile',rotated)[0]['user'] is None
    assert call('profile',second)[0]['user']=='bob'
    _,fresh=call('register',data=a)
    call('register',data=dict(a,name='charlie',email='charlie@example.test'),status=429)
    assert not call('profile',fresh)[0]['records'] and not call('profile',fresh)[0]['account']['emailVerified']
    assert not call('profile',fresh)[0]['rankVotes'] and not call('profile',fresh)[0]['rankAdmin']
    with server.closing(server.sqlite3.connect(server.DB)) as db:
        assert db.execute('SELECT name,direction FROM rank_votes').fetchall()==[('bob',-1)]
    # Independent challenge and address tests, after exercising the registration ceiling.
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:db.execute('DELETE FROM rate_events')
    call('register',data=dict(a,name='charlie',email='charlie@example.test',turnstileToken='bad'),status=403)
    call('register',data=dict(a,name='charlie',email='BOB@example.test'),status=400)
    call('email-request',second,dict(session=bob_session,email='bob-new@example.test',password=a['password']))
    assert call('profile',second)[0]['account']['email']=='bob@example.test'
    call('email-verify',second,dict(session=bob_session,code=codes['bob']))
    assert call('profile',second)[0]['account']['email']=='bob-new@example.test'
    # alice was deleted and recreated above; verify it, add a third account, then reserve the Owner.
    fresh_session=call('profile',fresh)[0]['session']
    call('email-verify',fresh,dict(session=fresh_session,code=codes['alice']))
    _,third=call('register',data=dict(a,name='charlie',email='charlie@example.test'))
    third_session=call('profile',third)[0]['session']
    call('email-verify',third,dict(session=third_session,code=codes['charlie']))
    assert call('profile',fresh)[0]['profileRank']['title']=='Novice'
    assert call('profile',fresh)[0]['quotas']['custom']==5
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:
        server.roles.claim_owner(db,'alice')
        try:server.roles.claim_owner(db,'bob')
        except ValueError:pass
        else:raise AssertionError('Second owner granted')
    assert call('profile',fresh)[0]['profileRank']['adminTitle']=='Owner'
    assert call('profile',fresh)[0]['profileRank']['title']=='Novice'
    def role(cookie,session,target,level,admin,status=200,password=a['password']):
        return call('role-change',cookie,dict(session=session,target=target,level=level,adminLevel=admin,password=password),status)
    call('role-lookup',third,dict(session=third_session,target='alice'),403)
    role(third,third_session,'charlie',7,3,403)
    role(fresh,fresh_session,'bob',7,3,400)
    role(fresh,fresh_session,'alice',7,0,403)
    role(fresh,fresh_session,'bob',7,2,401,password='incorrect-password')
    role(fresh,fresh_session,'bob',7,2)
    role(fresh,fresh_session,'charlie',2,1)
    assert call('profile',second)[0]['quotas']['custom']==50
    assert call('profile',second)[0]['profileRank']['title']=='Fellow'
    assert call('profile',third)[0]['rankAdmin']
    role(third,third_session,'charlie',7,1,403)
    role(second,bob_session,'charlie',4,1,403)
    role(second,bob_session,'alice',7,0,403)
    role(second,bob_session,'bob',7,3,403)
    call('delete-account',fresh,dict(session=fresh_session,password=a['password'],confirmation='alice'),403)
    # Elevated quota, then downgrade preserves existing records without allowing growth.
    body=dict(session=bob_session,key='editor:versions',version=0,value=json.dumps([{}]*8+[None]*42))
    call('save',second,body)
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:
        db.execute("DELETE FROM rate_events WHERE bucket='role-password:alice'")
    role(fresh,fresh_session,'bob',1,0)
    assert call('profile',second)[0]['quotas']['custom']==5
    assert len(json.loads(call('profile',second)[0]['records']['editor:versions']['value']))==50
    call('save',second,dict(body,version=1,value=json.dumps([{}]*9+[None]*41)),409)
    call('save',second,dict(body,version=1,value=json.dumps([{}]*7+[None]*43)))
    # Administrator may assign community rank to ordinary members only.
    role(fresh,fresh_session,'charlie',3,2)
    role(third,third_session,'bob',4,1,403)
    role(third,third_session,'bob',4,0)
    assert call('profile',second)[0]['profileRank']['title']=='Senior'
    assert call('profile',second)[0]['quotas']['custom']==20
    assert not call('profile',second)[0]['rankAdmin']
    with server.closing(server.sqlite3.connect(server.DB)) as db:
        assert db.execute('SELECT COUNT(*) FROM profile_roles WHERE admin=3').fetchone()[0]==1
        assert db.execute('SELECT COUNT(*) FROM role_audit').fetchone()[0]>=5
    # Weekly credits and streak bonuses are based on server UTC Mondays.
    import datetime as dt
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:
        start=dt.datetime(2027,1,4,tzinfo=dt.timezone.utc)
        for n in range(12):
            when=start+dt.timedelta(weeks=n)
            server.community.credit(db,'streak-fixture',when)
            server.community.credit(db,'streak-fixture',when+dt.timedelta(days=6))
        progress=server.community.progress(db,'streak-fixture',when)
        assert progress['points']==29 and progress['weekStreak']==12
        server.community.credit(db,'streak-fixture',start+dt.timedelta(weeks=13))
        progress=server.community.progress(db,'streak-fixture',start+dt.timedelta(weeks=13))
        assert progress['points']==30 and progress['weekStreak']==1
        db.execute("DELETE FROM weekly_credits WHERE name='streak-fixture'")
        # Bob's historical vote is active at Fellow with double weight.
        server.roles.assign(db,'fixture','bob',7,0)
        db.execute('DELETE FROM rate_events')
    report=call('rank-report',fresh,dict(session=fresh_session))[0]['rows']
    assert next(r for r in report if r['certId']=='1')['lower']==2
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:server.roles.assign(db,'fixture','bob',2,0)
    assert not call('rank-report',fresh,dict(session=fresh_session))[0]['rows']
    # Private snapshot creation metadata is derived on the server.
    plan={'prTitle':'Path','prColumns':['Foundation'],'items':{'413':{'prStage':1,'status':'Earned','notes':'PRIVATE','target':'2027-01-01','deps':[]}},'budgets':{'secret':100}}
    save=dict(session=fresh_session,key='personal:versions',version=0,value=json.dumps([{'name':'My path','creatorRank':7,'plan':plan}]))
    result=call('save',fresh,save)[0]
    entry=json.loads(result['value'])[0]
    assert entry['creatorRank']==1 and entry['itemId']
    item=entry['itemId']
    assert not call('community-list',second,dict(session=bob_session))[0]['items']
    call('community-publish',second,dict(session=bob_session,itemId=item,publish=True),400)
    call('community-publish',fresh,dict(session=fresh_session,itemId=item,publish=True))
    published=call('community-list',second,dict(session=bob_session))[0]['items'][0]
    assert published['creatorRank']==1 and 'PRIVATE' not in json.dumps(published)
    assert 'status' not in published['content']['items']['413'] and 'budgets' not in published['content']
    initial=call('profile',fresh)[0]['contribution']['points']
    call('community-vote',fresh,dict(session=fresh_session,itemId=item,vote=True),403)
    for _ in range(2):call('community-vote',second,dict(session=bob_session,itemId=item,vote=True))
    assert call('profile',fresh)[0]['contribution']['points']==initial+1
    call('community-vote',second,dict(session=bob_session,itemId=item,vote=False))
    assert call('profile',fresh)[0]['contribution']['points']==initial
    call('community-vote',second,dict(session=bob_session,itemId=item,vote=True))
    assert call('profile',fresh)[0]['contribution']['points']==initial+1
    for _ in range(2):call('community-report',second,dict(session=bob_session,itemId=item,reason='Incorrect information'))
    call('community-reports',second,dict(session=bob_session),403)
    assert call('community-reports',fresh,dict(session=fresh_session))[0]['items'][0]['reports']==1
    call('community-moderate',fresh,dict(session=fresh_session,itemId=item,hidden=True))
    assert not call('community-list',second,dict(session=bob_session))[0]['items']
    call('community-publish',fresh,dict(session=fresh_session,itemId=item,publish=True))
    assert not call('community-list',second,dict(session=bob_session))[0]['items']
    call('community-moderate',fresh,dict(session=fresh_session,itemId=item,hidden=False))
    # Changing rank cannot rewrite an existing creation rank; copy takes current rank.
    with server.closing(server.sqlite3.connect(server.DB)) as db, db:server.roles.assign(db,'fixture','alice',4,3)
    entry['name']='Renamed';entry['creatorRank']=7
    copy={k:v for k,v in entry.items() if k!='itemId'};copy['name']='New copy'
    result=call('save',fresh,dict(save,version=1,value=json.dumps([entry,copy])))[0]
    entries=json.loads(result['value'])
    assert entries[0]['creatorRank']==1 and entries[0]['itemId']==item
    assert entries[1]['creatorRank']==4 and entries[1]['itemId']!=item
    call('save',fresh,dict(save,version=2,value=json.dumps([entries[1]])))
    assert not call('community-list',second,dict(session=bob_session))[0]['items']
    assert call('profile',fresh)[0]['contribution']['points']==initial
    for key,entry in [('editor:versions',{'name':'Community custom','map':{'placements':[{'id':'413','row':1,'col':1}]}}),('views0',{'label':'Community view','value':{'query':'Azure','mode':'full'}}),('views3',{'label':'Career view','value':{'category':'all','nice':True}})]:
        body=dict(session=fresh_session,key=key,version=0,value=json.dumps([entry]))
        saved=call('save',fresh,body)[0]
        new_entry=json.loads(saved['value'])[0]
        assert new_entry['creatorRank']==4
        call('community-publish',fresh,dict(session=fresh_session,itemId=new_entry['itemId'],publish=True))
    shared=call('community-list',second,dict(session=bob_session))[0]['items']
    assert {x['kind'] for x in shared}=={'Custom roadmap','Certification view','Career view'}
    assert all(x['creatorRank']==4 for x in shared)
    assert call('profile',fresh)[0]['quotas']['usedBytes']>0
    # Gallery public/private state is saved atomically with custom roadmap versions.
    state=call('profile',fresh)[0]
    record=state['records']['editor:versions']
    slots=json.loads(record['value'])
    slots += [{'name':'Gallery public map','map':{'placements':[{'id':'413','row':1,'col':2}]},'publishOnSave':True},
              {'name':'Gallery private map','map':{'placements':[]},'publishOnSave':False}]
    body=dict(session=fresh_session,key='editor:versions',version=record['version'],value=json.dumps(slots))
    saved=call('save',fresh,body)[0]
    canonical=json.loads(saved['value'])
    public_id=canonical[-2]['itemId']
    private_id=canonical[-1]['itemId']
    assert all('publishOnSave' not in x for x in canonical)
    assert saved['publications'][public_id]['published'] and private_id not in saved['publications']
    gallery=dict(session=bob_session,gallery=True,sort='popular',rank=4)
    items=call('community-list',second,gallery)[0]['items']
    assert {x['kind'] for x in items}=={'Custom roadmap'}
    assert public_id in {x['id'] for x in items} and private_id not in {x['id'] for x in items}
    assert call('community-list',second,dict(gallery,query='gallery public'))[0]['items'][0]['id']==public_id
    assert not call('community-list',second,dict(gallery,rank=7))[0]['items']
    call('community-vote',second,dict(session=bob_session,itemId=public_id,vote=True))
    assert call('community-list',second,gallery)[0]['items'][0]['id']==public_id
    # Stale or invalid public saves must not affect listing or version.
    changed=[dict(e) for e in canonical];changed[-2]['publishOnSave']=False
    call('save',fresh,dict(body,value=json.dumps(changed)),409)
    assert call('community-list',second,dict(gallery,query='gallery public'))[0]['items']
    invalid=[dict(e) for e in canonical]+[{'name':'Invalid','publishOnSave':True}]
    call('save',fresh,dict(body,version=saved['version'],value=json.dumps(invalid)),409)
    assert call('profile',fresh)[0]['records']['editor:versions']['version']==saved['version']
    updated=call('save',fresh,dict(body,version=saved['version'],value=json.dumps(changed)))[0]
    assert not updated['publications'][public_id]['published']
    assert not call('community-list',second,dict(gallery,query='gallery public'))[0]['items']
    print('PASS: gallery filters, sorting, active votes, atomic public/private saves and failure rollback')
    print('PASS: weekly streak milestones, rank weighting, immutable creator rank, private opt-in sharing, unique upvotes/retraction, reports and moderation')
    print('PASS: seven rank quotas, promotion/demotion preservation, separate admin roles, single owner, protected owner and audit')
    print('PASS: challenge, email verification, unique addresses, email change, rate limiting, quotas')
    print('PASS: authenticated unique and editable rank voting, independent accounts, validation, restricted tally and deletion')
    print('PASS: login, logout, isolation, origin, stale saves, persistence, profile settings, password rotation, session revocation and account deletion',flush=True)

if __name__=='__main__':
    import sys
    with tempfile.TemporaryDirectory() as d:
        server.DB=Path(d)/'test.sqlite'
        server.build()
        server.setup()
        with server.ThreadingHTTPServer(('127.0.0.1',8728 if '--browser' in sys.argv else 0),TestHandler) as http:
            threading.Thread(target=http.serve_forever,daemon=True).start()
            check(http.server_port)
            if '--browser' in sys.argv:
                with server.closing(server.sqlite3.connect(server.DB)) as db, db:db.execute('DELETE FROM rate_events')
                print('Open http://127.0.0.1:8728/test and press Ctrl+C when finished.',flush=True)
                try:threading.Event().wait()
                except KeyboardInterrupt:pass
            http.shutdown()

