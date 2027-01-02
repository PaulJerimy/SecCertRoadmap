"""Community progression is independent of administrative authorization."""
import time

RANKS=('Novice','Associate','Practitioner','Senior','Lead','Principal','Fellow')
LIMITS=(5,10,15,20,30,40,50)
ADMIN_ROLES=('Member','Moderator','Administrator','Owner')
def setup(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS profile_roles(
        name TEXT PRIMARY KEY, rank INTEGER NOT NULL DEFAULT 1 CHECK(rank BETWEEN 1 AND 7),
        admin INTEGER NOT NULL DEFAULT 0 CHECK(admin BETWEEN 0 AND 3));
    CREATE UNIQUE INDEX IF NOT EXISTS single_owner ON profile_roles(admin) WHERE admin=3;
    CREATE TABLE IF NOT EXISTS role_audit(
        id INTEGER PRIMARY KEY, actor TEXT NOT NULL, target TEXT NOT NULL,
        old_rank INTEGER NOT NULL, new_rank INTEGER NOT NULL,
        old_admin INTEGER NOT NULL, new_admin INTEGER NOT NULL, changed INTEGER NOT NULL);
    """)
    # Preserve the existing report-only grants as Moderator; migrate exactly once.
    db.execute('INSERT OR IGNORE INTO profile_roles(name,admin) SELECT name,1 FROM rank_admins WHERE name IN (SELECT name FROM users)')
    db.execute('DELETE FROM rank_admins')
def values(db,user):
    row=db.execute('SELECT rank,admin FROM profile_roles WHERE name=?',(user,)).fetchone()
    return tuple(row) if row else (1,0)
def profile(db,user):
    rank,admin=values(db,user)
    return dict(level=rank,title=RANKS[rank-1],adminLevel=admin,adminTitle=ADMIN_ROLES[admin],
                canManageRanks=admin>=2,canManageAdmins=admin==3)
def catalog():
    return [dict(level=i+1,title=r,custom=q,personal=q,views=q,bytes=q*1024*1024) for i,(r,q) in enumerate(zip(RANKS,LIMITS))]
def quota(db,user):
    q=LIMITS[values(db,user)[0]-1]
    return dict(custom=q,personal=q,views=q,bytes=q*1024*1024)
def assign(db,actor,target,rank,admin):
    old_rank,old_admin=values(db,target)
    if (old_rank,old_admin)==(rank,admin):return False
    db.execute('INSERT INTO profile_roles VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET rank=excluded.rank,admin=excluded.admin',(target,rank,admin))
    db.execute('INSERT INTO role_audit(actor,target,old_rank,new_rank,old_admin,new_admin,changed) VALUES(?,?,?,?,?,?,?)',(actor,target,old_rank,rank,old_admin,admin,int(time.time())))
    return True
def claim_owner(db,target):
    if not db.execute('SELECT 1 FROM verified_emails WHERE name=?',(target,)).fetchone():
        raise ValueError('Create and verify your own local account before assigning the Owner role.')
    owner=db.execute('SELECT name FROM profile_roles WHERE admin=3').fetchone()
    if owner and owner[0]!=target:raise ValueError('An Owner already exists. No automatic transfer is allowed.')
    assign(db,'local-owner-bootstrap',target,values(db,target)[0],3)
