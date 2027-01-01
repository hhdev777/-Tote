# Tote

A business app for a distributor with several branches. Two versions share one database:
React (`app/`, `lib/store.ts`, `lib/reports.ts`, port 3401) and Python (`port/`, port 3410).

- The two versions must answer alike. A rule changed in `lib/store.ts` or `lib/reports.ts` is changed in `port/` in the same commit.
- The pages are written once, in `app/`. The Python version serves the plain-file build of them (`ui-build/`).
- `app/api/route.ts` is the only server file under `app/`; other files there must end in `.tsx`, or the Python build fails.
- `lib/kinds.json` lists the documents and how they follow each other, `lib/permissions.json` the access, `lib/menu.json` the menu,
  `lib/profile.json` what the first screen is filled in with.
- Every request is checked for permission and branch in the store. Hiding a button is never the only guard.
- The app is called Tote everywhere. Never add another company's data, names, accounts or codes, and no demo records.
- Do not invent tax, stock or accounting rules. This app's own choices are listed in `README.md`.
- Charts: `app/charts.tsx`. The eight colours are checked for colour-blind readers; keep their order, and grey after the eighth.
- The live database is outside this folder, because the folder is synced to another computer. Never move it in here.
- Tests use throwaway databases only. Never run them against the live one.

## The original system is the guide

Haitham's standing rule (1 January 2027): anything planned, adjusted or created in Tote follows the guidelines of the original
system it is modelled on, in how the app is architected and structured. This covers modules and menu, documents and the order they
follow each other in, screens, sections, fields, columns, buttons, criteria, statuses and wording, drill-downs, and rules.

- Look first, then build: before planning or changing a function, find how the original does it and say so in the plan.
  The reference copy is kept outside this repository and is read only. Take its structure, never its data, names, accounts or codes.
- Use its words and its order. Example: a purchase order is "Not received", a sales order is "Not delivered".
- Only the look and the data are Tote's own. Where Haitham asks for something the original does not have, do it, place it where the
  original would, and list it as this app's own choice in `README.md`.
- Where the original cannot be checked, or differs from what is asked, say so before building. Never guess a rule.

Plan, still missing against the original:

- Need data or rules from Haitham first: Dimensions, Accounts by dimension, Commission, Insurance report.
- Not built yet: Return validation, Walking customers, Batch entry.

Before calling a change done:

    npm run typecheck && npm run build
    npm test
    npm run test:pages      # one part: PART=ceo npm run test:pages
