# Putting it online

**Online since 31 December 2026: the showcase only**, at [sandeep-rout-dev.github.io/BERTHSWAP/](https://sandeep-rout-dev.github.io/BERTHSWAP/), on GitHub Pages. The full demo is not online and was tried on this computer only. Publishing it needs the owner's clear yes.

## Two things can be hosted

| | The showcase | The full demo |
|---|---|---|
| What people see | Four puzzles solved live, expected beside actual, and a decision they can check themselves | Riders, consent, staff, chat, everything |
| What it needs | A place for plain files | A server that runs all the time, and a PostgreSQL database |
| What it stores | Nothing | Made-up trains, and whatever visitors type, for 24 hours |
| What can go wrong | Very little | Misuse, running costs, a server to keep up to date |
| Advice | **Publish this one first** | Only if someone will look after it |

## The showcase

```
npm run build:showcase
```

This makes the folder `apps/web/dist-showcase`. It works in any folder of any host for plain files, such as GitHub Pages, and asks no server for anything. A test opens it from a subfolder with nothing behind it, plays all four cases and checks that it asks for no other address.

The live page is the branch `gh-pages`, which holds only that folder and an empty `.nojekyll` file. Pushing to `main` does not change it.

**To update it:** build the folder, put its contents in the `gh-pages` branch, commit and push. It takes about a minute to appear.

**To go back:** revert the last commit on `gh-pages` and push.

**To take it down:** on GitHub, open Settings, then Pages, and unpublish the site. Copies made by others may remain.

## The full demo

| Setting | Meaning |
|---|---|
| `HOSTED=yes` | Turns on the rules for a public address, below |
| `DATABASE_URL` | Required when hosted. PostgreSQL 13 or newer with `btree_gist`. Use an encrypted connection if the database is on another computer. It is a secret: keep it in the host's settings, never in a file here |
| `PORT` | Where the server listens |
| `HOST` | Set to `127.0.0.1` if the program that adds HTTPS runs on the same computer |

Install with `npm ci`, build once with `npm run build:web`, then run `npm run server`. It creates its own tables. Ask `/v1/health` to see if it is alive.

What `HOSTED=yes` changes:

- It refuses to start on the practice database, whose password is public.
- Browsers are told to use only HTTPS for this address.
- Each visitor may make 10 demos in a row, then one every few seconds. At most 300 demos exist at once.
- Visitors are told apart by the address the host passes on. An address the visitor makes up is ignored.

**HTTPS must be added in front, by the host.** There must be exactly one such program between visitors and the server. With none, a visitor could invent addresses; with two, all visitors would look like one.

**Going back:** stop the server and start the earlier version with a new, empty database. Demos last only a day, so nothing of value is lost.

## Before saying yes to the full demo

- Anyone who makes a demo gets the staff keys **of that demo**. Nobody can reach another one.
- Visitors can type words into requests, reports and chat. A filter refuses phone numbers and links, but can be fooled. People should be told to type nothing real.
- Limits are kept in the server's memory, so run one server only.
- It was never tested under heavy load, nor reviewed by an outside security specialist.
- Costs were not compared. Look at the host's current prices first.
- Check that the name BerthSwap is free to use.
