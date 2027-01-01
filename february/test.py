import server, tempfile, threading, json, urllib.request, urllib.error
from pathlib import Path

class TestHandler(server.Handler):
    def do_GET(self):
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
    a={'name':'alice','password':'test-password-1'}
    _,first=call('register',data=a)
    session=call('profile',first)[0]['session']
    assert call('profile')[0]['rankVotes']=={} and not call('profile')[0]['rankAdmin']
    vote=dict(session=session,certId='1',direction=1)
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
        body=dict(session=session,key=key,version=0,value='{}')
        call('save',first,body,403,'http://example.org')
        call('save',first,body)
        call('save',first,body,409)
        call('save',first,dict(body,version=1,value='updated'))
    _,second=call('register',data=dict(a,name='bob'))
    assert not call('profile',second)[0]['records']
    bob_session=call('profile',second)[0]['session']
    assert not call('profile',second)[0]['rankVotes']
    call('rank-vote',second,dict(vote,direction=-1),401)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses=list(pool.map(lambda _:call('rank-vote',second,dict(vote,session=bob_session,direction=-1))[0],range(2)))
    assert sum(r['accepted'] for r in responses)==1 and all(r['direction']==-1 for r in responses)
    call('rank-report',second,dict(session=bob_session),403)
    result=call('rank-report',first,dict(session=session))[0]['rows'][0]
    assert result['higher']==result['lower']==1 and result['minRank']==server.rank_catalog()['1']['row']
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
    assert set(records)==server.KEYS and all(v['value']=='updated' for v in records.values())
    state=call('profile',new)[0];session=state['session']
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
    assert not call('profile',fresh)[0]['records'] and call('profile',fresh)[0]['account']['email']==''
    assert not call('profile',fresh)[0]['rankVotes'] and not call('profile',fresh)[0]['rankAdmin']
    with server.closing(server.sqlite3.connect(server.DB)) as db:
        assert db.execute('SELECT name,direction FROM rank_votes').fetchall()==[('bob',-1)]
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
                print('Open http://127.0.0.1:8728/test and press Ctrl+C when finished.',flush=True)
                try:threading.Event().wait()
                except KeyboardInterrupt:pass
            http.shutdown()
