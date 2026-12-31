# Operations runbook

For the demo on one computer. For a public address, see [HOSTING.md](docs/HOSTING.md). Only the [showcase](https://sandeep-rout-dev.github.io/BERTHSWAP/) is online.

| Task | How |
|---|---|
| Start | `npm install`, then `npm start`, which builds the website and starts the server. The first start also builds a database and can take up to a minute. `npm run server` skips the build |
| Check | Open `http://127.0.0.1:4310/v1/health` |
| See it work | `npm run walkthrough`, or open `/replay` for four cases solved live |
| Stop | Ctrl+C. If a window was closed or crashed, `npm run db:stop` closes the database left running |
| Start again from nothing | Stop the server and the database, then delete the folder `berthswap-pg18-dev` in the system's temporary folder. It holds only made-up data |
| Use another PostgreSQL | Set `DATABASE_URL`. It needs version 13 or newer and the `btree_gist` extension |
| Phone app | See [PHONE.md](PHONE.md). Its build copy is the folder `bs-phone` in the system's temporary folder, and can be deleted at any time |
| Another port | Set `PORT` |

**Where the database is.** The program comes from `node_modules`. Nothing is installed on the computer. Its files are in the system's temporary folder, because a syncing folder such as OneDrive would lock them.

**Every 30 seconds** the server ends offers, readiness checks and handovers whose time has passed, checks watches, and deletes demos unused for 24 hours.

**If the database restarts**, the server says so and carries on with the next request.

**If something goes wrong during a demo**

1. As the practice operator, choose **Freeze this train**. Riders can still read their tickets; nothing can change.
2. Open the practice auditor and read the record.
3. As the operator, confirm the present train and choose **Start matching again**.

A plan in `DISPUTED` is never reversed by the system. A moderator closes its case with a note.
