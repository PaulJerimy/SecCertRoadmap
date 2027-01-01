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

Signed-in users can vote once per certification in the curated roadmap's details pane. Higher means harder; lower means easier. Click the up or down arrow to vote, click the opposite arrow to replace your vote, or click the selected arrow again to retract it. Each account has at most one active vote per certification. Votes are separate from personal roadmaps and do not modify the published placement. Account deletion removes its votes and report access. No votes does not imply the current placement is correct.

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
