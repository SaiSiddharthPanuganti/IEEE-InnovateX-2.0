# Innovate-X 2.0

Department of Information Technology, Vasavi College of Engineering, Hyderabad.

## Local preview

Use Node 24. Run `npm ci` once and `npm start`. Open http://127.0.0.1:3000 or the configured PORT. Run a single local process. Use sample data only. Without SMTP, the code appears on screen for testing. Local data is kept in private/db using PGlite. First launch generates six unique passwords in private/staff.json. Keep this folder private and out of Git.

| Username | Access |
| --- | --- |
| coordinator | All registrations, team members, abstract responses, scores and workbook |
| faculty1 | Blockchain & Cyber Security |
| faculty2 | Generative AI & Agentic AI |
| faculty3 | Finance & Economics |
| faculty4 | Health & Agriculture |
| faculty5 | Quantum Computing |

Faculty see submitted abstracts and record one editable score per team within their domain. Coordinator oversight is read-only. Excel files are generated on download. Save a copy to retain a dated snapshot. Faculty sheets exclude student records. The first listed student is the leader. Each leader email can register once. Student years are self-reported. Roll numbers must be distinct inside the team.

## Deployment

Use a single Node service behind HTTPS with a managed PostgreSQL database and backups. Build with npm ci --omit=dev and start with npm start, or use the Dockerfile. Sessions and verification codes are held in server memory and expire on restart. Use a shared session and verification store before scaling to multiple instances.

Set the following in the hosting provider's secret and environment settings. Do not commit passwords.

- NODE_ENV=production
- DATABASE_URL for managed PostgreSQL with certificate verification enabled. The app creates the teams table on startup. Local test data stays local.
- SMTP_URL for authenticated outbound email and MAIL_FROM for a verified sender.
- ORIGIN equal to the public HTTPS origin without a trailing slash.
- STAFF_JSON containing a JSON object with the six usernames above as keys. Use new unique random passwords of at least 16 characters. Store only in the secret manager.
- PORT if required by the host. PROXY_HOPS must match the number of trusted reverse proxies when deployed behind a proxy.

Check sender delivery, HTTPS, staff access, data retention and exports with test records before announcing the link. Confirm the poster QR destinations before publication. The original poster still reads ₹50,000+. The site uses the three current awards totaling ₹60,000.

## Later phases

Leave ABSTRACT_FIELDS and MAX_SCORE unset until rules are confirmed. ABSTRACT_FIELDS accepts a JSON array of required text fields, for example `[{"label":"Project title","limit":120}]`. Limits count characters. One submission per verified leader. A prescribed document template or file upload will need additional validation. MAX_SCORE enables one numeric score from zero up to that maximum. A weighted rubric will require additional work.

Run npm test for isolated in-memory checks using sample rules. The tests cover registration constraints, code reuse, five separate faculty logins, domain isolation, scoring, coordinator access and XLSX contents.


## Shareable preview

The docs folder contains a static GitHub Pages build. Run `node build-preview.js` after changes and commit docs together with the source. This preview only uses sample teams. It never submits personal information or accepts staff credentials. For live registrations use the production deployment instructions above.
