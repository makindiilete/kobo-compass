# AGENTS.md — how to work on Kobo Compass

This is the guide for any coding agent (Claude Code, Codex, Cursor, Devin…) and any human contributor.
Read it fully before changing code. `CLAUDE.md` imports this file.

---

## 1. What this app is

Kobo Compass is a personal savings planner for Nigerian money-market products:

| Product | Rules the engine follows |
|---|---|
| **GT MMF (Quarterly)** | Daily interest on units at ₦1.00. Paid as new units at each calendar quarter-end. Each subscription is held **30 days** before it can be withdrawn (oldest first). A withdrawal is requested **2 working days** before it is needed and stops earning on the request day. |
| **GT Fund 724** | 15% simple daily interest on what you put in. Pays out in minutes (up to ₦1m). Holds monthly savings that arrive before they are invested, and for money the MMF's 30-day rule would block. |
| **PiggyVest SafeLock** | Each deposit is its own lock. 16% a year, less **10% tax on the interest**. Pays out to Flexi at maturity and is re-locked by hand. |

Everything runs on **Nigerian working days**: weekends and public holidays don't count, and money sent after **2:00pm** earns from the next working day.

The single most important feature: **change your mind about any transaction and every figure in every menu updates.** Nothing derived is ever stored.

---

## 2. Commands

```bash
npm install
npm run dev        # http://localhost:5173/kobo-compass/
npm test           # Vitest, engine tests (must pass)
npm run test:e2e   # Playwright end-to-end tests (desktop + phone)
npm run typecheck  # tsc, strict
npm run lint       # oxlint
npm run build      # production build into dist/
npm run pull-local # refresh gitignored seed.local.json from your private Gist for local dev
npm run remind     # the Telegram reminder (needs env vars, see README)
```

Run `npm test && npm run typecheck && npm run lint && npm run build` before every commit.

---

## 3. Folder map

```
src/
├── engine/            PURE TypeScript. No React, no browser APIs, no fetch.
│   ├── types.ts       the data model (State, Flow, Pot, PotTxn, RateEntry…)
│   ├── calendar.ts    working days, holidays, value dates, the 2pm cut-off
│   ├── rates.ts       rate in force on a date, daily interest, implied rate
│   ├── simulate.ts    day-by-day run of the plan through one product (incl. bill routing)
│   ├── pots.ts        the REAL value of each pot, from logged transactions
│   ├── record.ts      "What happened?": paid, moved, bill or balance check → one change; preview() shows it before saving
│   ├── derive.ts      everything the menus show, from one call: derive(state, now)
│   ├── monthly.ts     monthly statement cards (Opening + In − Out + Interest = Closing)
│   ├── events.ts      folds the ledger's steps into one row per event; presentation only
│   ├── describe.ts    the next move in plain English
│   ├── reminder.ts    the Telegram message (used by scripts/remind.ts)
│   ├── whatif.ts      your plan vs a what-if trial (compareWhatIf)
│   ├── format.ts      ₦ and date formatting
│   ├── holidays.ts    Nigerian public holidays (public data)
│   └── sample.ts      a FICTIONAL plan for tests and the first-run demo
├── store/             reducer.ts (change log + undo), local.ts, gist.ts, StoreContext.tsx, useStore.ts, whatIf.ts (trial builders)
├── pages/             Today, Compare, Plan, Pots, Settings
├── components/        shared antd-based parts (WhatHappenedModal, CheckBalanceModal, EditTransactionModal, FlowModal, InterestChart, Section, Info, Shell)
└── theme/             antd theme tokens (Night Ledger palette)
scripts/remind.ts      Telegram reminder, run by GitHub Actions (reuses src/engine)
.github/workflows/     deploy.yml (deploy), reminders.yml (weekday cron)
```

---

## 4. Engine rules (invariants — never break these)

1. **No React in `src/engine/`.** It must run in Node (tests, the reminder script) and in the browser.
2. **Money is integer kobo** (`₦1 = 100`). Convert to naira only for display (`format.ts`) and in forms (`toKobo`).
3. **Dates are ISO `YYYY-MM-DD` strings** in Lagos time. Use `calendar.ts` helpers; never `new Date('YYYY-MM-DD')` maths in pages.
4. **Nothing derived is stored.** Balances, interest, next move, coming up, bill notes and plan rows are all worked out by `derive()` from `State`. If you are tempted to save a computed number, add it to `derive()` instead.
5. **One source per figure.** A figure shown in two menus must come from the same field of `Derived`.
6. **Plan vs reality counts money in and out only — never interest.** Rate changes are outside the user's control and must never show as "behind".
7. **Done beats planned.** A `Flow` with `status: 'done'` uses its `actual` date, time and amount everywhere.
8. **Bill routing order:** money parked in Fund 724 → money coming in that day → a request from the product.
9. **Every product sees the same money in and out** (Compare is fair). Only the product rules differ.
10. **Every kobo is kept:** for each product, `balance(end) = money in − money out + interest`. There is a test for it; keep it green.
11. **What-if trials never reach the Gist.** A trial is `WhatIfStep[]` in localStorage (`kobo-compass/what-if`); the store shows `plan + trial` but saves and syncs only the real plan. Only plan edits (`PlanAction`) may go into a trial; real money (transactions, pots, restore) is refused while one is on. **Apply** = one `applyWhatIf` action (one undo step, one change-log line).
12. **Real money is recorded through `record()` only.** The user says what happened (paid, moved, paid a bill); they never choose transaction types. Moving your own money writes two linked transactions (`moveId`) and never raises the total. Editing or deleting one side does the same to the other.
13. **Money on its way is not in the headline.** An MMF deposit is `onTheWay` until its value date, or until the user confirms it shows (`landed`). It earns nothing until then. The headline is `total.landed`; `total.onTheWay` has its own line.
14. **Several transactions can settle one planned flow** (pay split over two pots). The flow's `actual` is their sum.
15. **A balance check never forces a match.** If the provider's figure disagrees, say what looks wrong and change nothing.

### How to add a rule or a product

1. Write the failing test first in `src/engine/*.test.ts`, using `sampleState()` or a tiny inline state.
2. Change `simulate.ts` (plan) and/or `pots.ts` (reality).
3. Expose what the UI needs through `derive.ts`.
4. Only then touch the pages.

---

## 5. UI rules

- **Ant Design only** (antd v6) for every control: `Form`, `Input`, `InputNumber`, `Select`, `DatePicker`, `TimePicker`, `Modal`, `Table`, `Tag`, `Tooltip`, `Alert`, `message`. **No raw `<form>`, `<input>`, `<select>` or `<button>`.**
- Every form is validated with antd `Form` `rules` (required, min, custom validators). No `alert()`, no browser validation bubbles.
- Colours and fonts come from `src/theme/tokens.ts` through `ConfigProvider` and `theme.useToken()`. Don't hard-code new hex colours in pages.
- Every card has an ⓘ `Tooltip` explaining the figure in plain words.
- **Today:** an equal two-column grid. **Upcoming bills must be visible without scrolling** (row 2).
- Phone: bottom tab bar. Laptop: sidebar, full width. On a phone (`useIsPhone()`, ≤900px) tables become `StackedList` rows and `Section` puts its extra under the title; never ship a table that cuts columns off on a phone.
- Pages read `useDerived()`; they never compute money themselves.

---

## 6. Data and privacy (public repo)

- The repo is **public**. It must contain **no personal figures**: no real salaries, balances, statements or names.
- Real data lives only in the user's **private GitHub Gist** (`kobo-compass.json`) and the browser's local cache.
- `seed.local.json` and `*.local.test.ts` are gitignored. Never commit them, never paste their contents into code, docs, issues or logs.
- `scripts/remind.ts` runs in **public** Actions logs: it must print nothing personal (no amounts, no names). It only prints "sent" / "nothing due".
- Tests use `sample.ts`, which is fictional.

---

## 7. Commits

- Conventional commits: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`, `ci:`.
- Small, focused commits. Explain *why* in the body when it isn't obvious.
- Never commit generated `dist/`, secrets, tokens or personal data.
