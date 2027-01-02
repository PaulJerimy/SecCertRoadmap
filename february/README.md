# February 2027 local preview

Double-click **Start-February.cmd** on Windows with Python 3.12 installed. The launcher rebuilds the pages and opens http://127.0.0.1:8727/ in your browser. Keep the console open. Stop with Ctrl+C. Opening the HTML files directly skips the server and will fail.

Use **Sign in → Create profile** with a disposable username and a unique test password of 12–128 characters. This preview uses local accounts only. It has no email verification, recovery workflow or public registration protections. Never expose the Python server to the internet.

- **My roadmaps** links the four pages and lets you sign out. Guest work and account work stay separate. Signing in does not import guest work.
- **My profile** opens http://127.0.0.1:8727/profile.html from any roadmap. The overview shows saved maps, plan progress and saved views. Account settings allow the user to edit a display name and optional unverified email, change their password, sign out other sessions, export profile data, and delete the local account after password and username confirmation. Username is read-only.
- **Custom roadmaps** manages the current working copy and five saved versions. **Personal roadmaps** supports up to 20 named snapshots of the active plan, including layout, certification statuses, dates, costs and tasks. Use View roadmap to expand a read-only preview of the active or saved roadmap, including the original columns, rows and prerequisite arrows. A snapshot is independent; opening it explicitly replaces the active shared plan. Save a copy before opening or starting a blank plan. **Certification plan** shows and filters the active certifications, task progress, dates and status, and supports status/date edits. It sorts by target date (renewal date for earned certifications) by default, with undated items last. Alphabetical and difficulty sorting are also available; the adjacent button reverses the order. The builder remains the advanced plan editor.
- **Saved views** on the certification and IT career maps lets you name, reopen, overwrite by name or delete settings. A view references current data.
- **Personal roadmap** shares planning data with the certification map. The custom editor retains its draft, five version slots and theme. Career drafts are separate for each framework.
- Wait for **Saved to profile** before leaving. On a conflict, export pending changes from My roadmaps before reloading. The pending export contains raw records for manual recovery. There is no automatic merge.
- The local SQLite database is at %LOCALAPPDATA%\PaulJerimy\february.sqlite outside the project. It contains private roadmap data, password hashes and session records. Use test data only. Local sessions last eight hours.

## Certification rank feedback

Verified members at Practitioner or higher can vote once per certification in the curated roadmap's details pane. Higher means harder; lower means easier. Click the up or down arrow to vote, click the opposite arrow to replace your vote, or click the selected arrow again to retract it. Each account has at most one active vote per certification. Votes are separate from personal roadmaps and do not modify the published placement. Account deletion removes its votes and report access. No votes does not imply the current placement is correct.

To view results locally, create your test account, then run the following from the February directory (replace `yourusername` with the existing local username):

```powershell
python server.py --grant-rank-admin yourusername
```

Reload My profile and open Rank feedback. The report shows the current row, row or range when votes were cast, higher and lower counts, net votes and total votes per certification. Search, sort, refresh and export the report as JSON. Only explicitly granted accounts can retrieve aggregate votes. Revoke access using `python server.py --revoke-rank-admin yourusername`. No client-side setting can grant this permission.

## Files and verification

The baseline directory contains January production page templates (embedded catalog payloads are omitted because the build loads the canonical root `roadmap.json`, or `roadmapDRAFt.json` in the original local workspace). The January toolbar and theme styles/scripts are included during the build. Update templates deliberately when adopting markup changes. The January standalone pages at the repository root remain usable independently. Edit the February scripts, bar.html and build.py here. Running python build.py overwrites only public and wordpress outputs. Implementation changes in generated files will be lost on restart.

Run python test.py for HTTP and account checks with a temporary database. Run node test-rank-feedback.js for voting controls, node test-client.js for script syntax and isolated state tests, and node test-profile.js for dashboard action and snapshot tests. For an interactive smoke test run python test.py --browser and visit http://127.0.0.1:8728/test in a separate browser profile. The test creates temporary records and exercises the four roadmaps and the profile. Stop with Ctrl+C. The Python and JavaScript checks do not verify visual layout.

## Future WordPress integration

Do not paste the wordpress fragments into staging yet. They expect a plugin to provide window.pjWordPress before page initialization. No WordPress plugin or Bluehost configuration is installed by this preview. Keep the Python database and test accounts local.

Provide these properties on the adapter object.

- urls is an array of site-aware URLs in the order security certification, personal certification, custom editor and IT careers. loginUrl leads to WordPress login with a return URL.
- load() returns a promise for {user,session,records}. Guests receive {user:null,session:null,records:{}}. For members use a display name, an opaque session binding and a dictionary keyed by record name. Each entry is {version,value}. Values are strings or null for a deletion.
- save({key,value,version,session}) returns a promise for {version} after committing. Start absent records at version zero. Check ownership from the current WordPress session, validate the request nonce, key, size and data shape, and atomically increment only the expected version. Retain deletion versions. Reject expired sessions and stale updates with a readable error.
- logout() ends the WordPress session. The client then reloads. Delegate registration, password reset and authentication to WordPress.
- profileUrl points to the new profile page; accountUrl points to the WordPress account/security settings. load() should additionally return account:{displayName,email,sessions} when signed in. The local account(action,fields) API implements profile changes, password rotation, other-session revocation and deletion. Do not expose these local endpoints on a public host. In WordPress either omit account() to use the native account-management link, or implement authenticated, nonce-protected equivalents with current-password reauthentication, email verification and session invalidation. Serve profile scripts through the plugin or verify WordPress preserves inline JavaScript unchanged.

The storage keys are plan, editor, editor:versions, editor:theme, career, career:common:2026, views0, views3 and personal:versions. See server.py for the local contract. Keep personalized responses out of page and CDN caches. Test two subscriber accounts, guests, session expiry, overlapping saves and deletion on an isolated staging copy. Review privacy, export, account erasure, retention and backup behavior before opening registration.

### WordPress rank feedback contract

The adapter may implement `rankVote({session,certId,direction})` returning `{direction,accepted}` and `rankReport({session})` returning `{rows:[{certId,higher,lower,minRank,maxRank}]}`. `load()` adds `rankVotes` (the signed-in account's own mapping of certification IDs to signed directions) and `rankAdmin` (boolean). Without these capabilities, voting and reporting are hidden. The server must authenticate the current WordPress user and validate the REST nonce/session, certification ID, and direction; enforce a unique database constraint on immutable WordPress user ID plus stable certification ID; accept direction 1 (higher), -1 (lower) or 0 (retract); atomically upsert the unique row on a new or changed vote and delete it on retraction. An identical submission must be a no-op. Return the resulting direction (0 for no active vote) and accepted (true only when the record changed). Record the server-side rank when a new or changed vote is cast. Restrict aggregate reporting with a dedicated admin capability, not a client-provided flag. Include votes in data export and remove the account's votes on deletion. Verify email addresses and implement rate limits and bot protections for public registration before enabling voting; one account per vote does not establish one person per vote. Review old votes against rank changes.

## Baseline account safeguards (February)

The loopback preview requires a unique case-insensitive email address, a registration challenge, and a one-time verification code valid for one hour. The terminal prints the code; no real message is sent. Test email addresses are sufficient. Unverified profiles cannot save server-side roadmaps or submit rank votes. Existing records remain available for export, and pre-existing accounts are not deleted. Newly registered, unverified accounts are purged after 72 hours during startup or later registrations. A verified address change requires the current password and confirmation of the replacement address.

Default quotas are defined in roles.py and returned by the profile API, ready for future rank-based policy: for Novices, five custom versions, five personal versions, five named views total across the certification and career maps, and 5 MiB total UTF-8 saved-record storage (including drafts and plans). No separate certification count limit. A request cannot exceed 4 MiB. Existing over-quota records may be reduced rather than forcibly deleted. Guests save to their own browser, not the server.

Sliding-window attempts: 3 registrations per IP per hour, 30 logins per IP per 15 minutes, 5 failed logins per username per 15 minutes, 3 verification email requests per account per hour, 100 verification deliveries attempted globally per hour, 10 verification attempts per account per hour, 30 saves per account per minute, 10 vote operations per minute, 30 newly cast votes per account per day, and 120 POST attempts per IP per minute. Password-sensitive operations are capped at 5 per account per 15 minutes. Retraction and switching are permitted within the operation limits. No claim of one human per account is made.

For loopback tests the challenge is explicitly simulated. To test a real Turnstile widget, set PJ_TURNSTILE_SITE_KEY, PJ_TURNSTILE_SECRET_KEY and PJ_TURNSTILE_HOSTNAME in the server environment. Keep the secret out of Git and browser code. The server verifies the response with Cloudflare, including the configured hostname and register action; incomplete configuration or verification failure rejects registration. For Bluehost, use a real widget and real email delivery; replace the local adapter rather than deploying this Python server. Production must enforce all policy on the server with persistent atomic rate limits, trusted proxy configuration, time-based cleanup, email delivery and bounce handling, verified identity, and quota enforcement; use WordPress native authentication and nonce protections. Expose account.emailVerified and quotas from the adapter, and route pending verification to the production account provider. Configure HTTPS and do not expose preview verification codes. These controls do not require a new outside service beyond Cloudflare and existing host email delivery, provided Bluehost mail is configured and reliable.


## Community ranks and administrative roles

Every account begins at Level 1 (Novice). Community rank and administrative authority are independent, server-managed fields. Contribution earning is implemented; automatic promotion and additional perks are not yet implemented. The verified Novice baseline includes saving and sharing. Certification voting unlocks at Practitioner; Fellow votes carry weight two. Existing rate limits remain. The quotas are custom saved copies, personal saved copies, total named views across both maps, and total saved record storage respectively. The per-request cap stays 4 MiB.

| Level | Rank | Custom | Personal | Saved views | Storage |
| --- | --- | --- | --- | --- | --- |
| 1 | Novice | 5 | 5 | 5 | 5 MiB |
| 2 | Associate | 10 | 10 | 10 | 10 MiB |
| 3 | Practitioner | 15 | 15 | 15 | 15 MiB |
| 4 | Senior | 20 | 20 | 20 | 20 MiB |
| 5 | Lead | 30 | 30 | 30 | 30 MiB |
| 6 | Principal | 40 | 40 | 40 | 40 MiB |
| 7 | Fellow | 50 | 50 | 50 | 50 MiB |

The editor and profile can display additional slots when promoted. Demotion retains saved copies and permits existing copies to be opened, exported, edited without increasing quota usage, or deleted; further quota growth is rejected. No automatic data deletion occurs when rank changes.

Administrative roles, distinct from ranks:
- **Moderator (1):** View and export the aggregate certification rank feedback report. Previous report-only grants migrate to Moderator.
- **Administrator (2):** Moderator permissions plus change community ranks of verified, non-admin accounts. Cannot appoint admins, edit admin accounts, or change their own role.
- **Owner (3):** Administrator permissions plus appoint or remove Moderator and Administrator roles and change their community ranks. Exactly one Owner may exist; nobody can self-promote, promote another account to Owner through a website endpoint, demote the Owner, or delete the Owner through the profile. No admin role is granted by contribution points or community rank.

Bootstrap is a trusted local-terminal operation, not a web route. For Paul's account, first create/sign in to and verify the actual local profile named pauljerimy, then run from the February directory:

```powershell
python server.py --claim-owner pauljerimy
```

This requires an existing verified account and refuses a second Owner. Never use a username alone as proof of ownership on the live site. Do not assign Owner to a public signup without out-of-band confirmation. Existing report-grant CLI commands grant/revoke Moderator only. Role changes in the profile require the actor's password, authenticated session and authorization on the server; changes are written to role_audit (actor, target, old/new levels, time). The preview audit is not an immutable production audit log; retain a protected, appropriately pseudonymized history in production.

WordPress adapter additions: load() returns profileRank:{level,title,adminLevel,adminTitle,canManageRanks,canManageAdmins}, rankCatalog (level/title/custom/personal/views/bytes), quotas using the actor's trusted rank and usedBytes. Optional roleLookup({session,target}) and roleChange({session,target,level,adminLevel,password}) map to authenticated, nonce-protected server operations. Use immutable WordPress user IDs and capability checks, separate roles from WordPress administrator privileges, and bootstrap the sole owner from a trusted hosting administration session. Reauthenticate privileged changes, rate limit, audit, and test privilege boundaries before staging release. The local account data and roles do not transfer automatically to WordPress.


## Contribution points, certification voting and community sharing

Weekly credit is one point per verified account per Monday–Sunday week, using UTC. Successful authenticated login, email verification or a valid authenticated profile/session visit credits that week atomically and idempotently. No points accrue simply because a cookie exists without a visit. The streak counts consecutive credited weeks, remains current through the next week's opportunity to log in, and resets after a missed week. Bonuses of 2, 5 and 10 points are credited at consecutive weeks 4, 8 and 12 respectively, once per milestone per uninterrupted streak, on top of the weekly point. There is no further bonus after week 12 until a new streak starts. Points and streak are displayed in Overview and Profile ranks. No point-to-rank thresholds have been selected yet.

Certification placement votes require Practitioner (3) or higher. Fellow's active vote has weight 2; all other eligible votes have weight 1. Votes remain unique and retractable. Aggregation uses the voter's current rank: demotion below Practitioner suppresses existing votes without deleting them, and a promotion/demotion adjusts their weight. This is independent of community item upvotes, which are always worth one point.

Server-issued itemId and creatorRank identify named custom roadmaps, personal roadmaps and saved certification/career views. Creation rank is fixed at creation; rename and overwrite preserve it; creating an independent copy assigns the current creator rank. Legacy items with no reliable creation history are marked unknown, not guessed. Working drafts are not community items.

All saved items remain private by default. In the profile inventory, explicitly Publish a saved item to create a read-only snapshot visible to verified members in Community. The snapshot shows the owner's username, title and creation rank. Personal roadmap snapshots omit statuses, dates, notes, budgets, tasks and costs; review titles/column labels before sharing. Custom roadmaps and views share their saved configuration, including user-entered text; review before publishing. Update shared copy republishes explicitly; private edits never automatically update the shared snapshot. Unpublish hides the snapshot but retains its active votes and report history. Deleting the saved item removes its publication, votes and reports. Shared snapshots count toward total storage and have a 256 KiB per-item cap.

Each verified member can upvote another member's shared item once or retract the vote; self-votes and duplicate credits are prohibited. Each active received upvote adds one point to the creator; retraction or deletion removes that point. Hiding or unpublishing does not erase earned active upvotes. Each member can report an item once with a predefined reason; moderators review reported items and may hide or restore visibility. Owners cannot republish around a moderator hide. No automatic report-based removal. Community operations are rate limited (30 operations/minute, 30 vote operations/day, 5 reports/day). A report is not a downvote and does not change points.

WordPress integration must implement these endpoints with verified immutable account IDs, atomic weekly-credit and unique vote constraints, server-managed creator metadata, pagination, authenticated nonce checks, privacy and moderation controls. The adapter's load response includes contribution and publications, save returns canonical value along with version, and community(action,payload) maps to the local contract. Local preview data is not production data.

## Custom roadmap gallery

The Custom roadmap gallery is linked from the February toolbar and profile. It shows public custom roadmap snapshots only, with a read-only layout preview, creator username/rank, tile count, unique upvotes, report, and JSON download. Filter by creator rank or search name/creator; sort by most upvoted or most recent. Gallery browsing and reactions require a verified profile (same audience as the community library).

New named custom roadmap saves and copies default to Public when signed in with a verified account, with a clearly labeled Private alternative. Existing private roadmaps remain private by default when overwritten; existing public roadmaps keep their visibility. Guests' local saves never publish. Private working drafts, personal roadmaps, and saved views are unchanged. A public save creates or updates the gallery snapshot atomically with the named version; choosing Private unpublishes it. Users can also change visibility through their profile. Hidden-by-moderator status persists through republishing. Existing published custom snapshots appear in the gallery without duplicating storage or votes. Public snapshots expose custom tile content, including user-entered text; check the save dialog notice before publishing.

The adapter save payload for custom versions may include a transient per-entry publishOnSave boolean, stripped from canonical storage by the server. Apply publication changes in the same transaction as the versioned save, enforcing ownership, quota, and moderation; response includes canonical value and publications. community list accepts gallery=true, query, rank (null=all, 0=unknown, 1–7), sort=popular/recent, and offset. Do not grant guest publishing or voting.
