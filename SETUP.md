# SK Model High School

## Practice
Open the GitHub Pages site. Use fictional records only. Each browser keeps its own copy. Students → Bulk add downloads the Excel template, checks up to 500 rows and previews balances. Keep completed workbooks private. Never commit them to GitHub.

Set class rates before importing. Blank entry type means Returning. Previous dues add to charges. Already paid reduces the balance without creating a new receipt or increasing today's collection. A supplied roll number is preserved. Imported payments with no roll number get the first free number in file order after explicit numbers are reserved. Promote existing students instead of importing them again next year.

## Local SQLite
Download the repository ZIP, extract it, and run `node office.cjs` with Node 22.13+ from that folder. Open the printed local address, choose Staff sign in and enter the temporary key printed in the terminal. Keep the terminal open. The empty school starts with zero fee rates. Data persists in SK-Office-Data under your home folder. Back up this folder with the server stopped. This single-computer edition is for testing. Do not expose the local server publicly.

## Shared PostgreSQL
Use a dedicated school Supabase project. Run school.sql in its SQL editor. Disable public signups. Create verified staff logins privately and add their UUIDs to sk_private.staff_access using the commented example. Remove the corresponding row to revoke database access. All approved staff currently have the same editing privileges.

Set schoolURL and publicKey in database.js to the HTTPS project origin and the publishable key. Never publish a service role key, secret key, password or completed student workbook. Deploy the updated client. Use Staff sign in. The shared office starts empty, with zero class rates. The demo remains separate. Sign out after use.

The server checks membership on reads and writes and rejects stale revisions. Reload after a conflict before retrying. Ledger corrections append entries. The client refreshes every 30 seconds when idle. Sign in again after session expiry. The current implementation transfers the full school state per save. Test two independent staff accounts, access revocation, receipt printing, recovery and backups before real use. Restrict access to trusted staff until finer permissions and server-side business rules are reviewed.

Run `node test.cjs` for local ledger, import and SQLite checks.
