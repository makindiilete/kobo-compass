# Kobo Compass

**A savings planner for the GT Money Market Fund, GT Fund 724 and PiggyVest SafeLock, built on Nigerian working days.**

Live: **https://makindiilete.github.io/kobo-compass/** · installable on your phone and laptop (PWA)

![Today](docs/screenshots/today.png)

> All screenshots show the **made-up sample plan**. Real figures live only in your private Gist; this repository holds none.

---

## Contents

1. [What it does](#1-what-it-does)
2. [The five menus](#2-the-five-menus)
3. [Changing your mind: the main feature](#3-changing-your-mind-the-main-feature)
4. [How the money engine works](#4-how-the-money-engine-works)
5. [The data model](#5-the-data-model)
6. [Set up sync between your phone and laptop (private Gist)](#6-set-up-sync-between-your-phone-and-laptop-private-gist)
7. [Telegram reminders](#7-telegram-reminders)
8. [Install it as an app (PWA)](#8-install-it-as-an-app-pwa)
9. [Everyday tasks](#9-everyday-tasks)
10. [Run it locally, test and deploy](#10-run-it-locally-test-and-deploy)
11. [Troubleshooting](#11-troubleshooting)
12. [Privacy](#12-privacy)
13. [Contributing](#13-contributing)

---

## 1. What it does

You put money in (the part of your salary you save each month, a lump sum), you take money out (school fees, rent, a building), and you choose where it sits in between. Kobo Compass:

- **tells you what to do next and when**, down to "before 2:00pm on Thursday";
- **routes every bill**: from money parked in Fund 724 first, then money coming in that day, then a withdrawal request sent 2 working days early;
- **respects the rules of each product**: GT's 30-day minimum, quarter-end dividends, PiggyVest's 10% tax on interest, the 2:00pm cut-off and Nigerian public holidays;
- **compares the same plan on all three products**, so you can see what each would earn by any date;
- **tracks reality**: log every real move and check it against your statements; "plan vs reality" compares the money you put in and took out with your current plan.

Every number on every page is **worked out from one list of money events**. Nothing calculated is ever saved, so a change anywhere updates everything.

---

## 2. The five menus

| Menu | What you see | Screenshot |
|---|---|---|
| **Today** | The 2:00pm banner · all your money, live (ticks up during the day) · your next move · **upcoming bills (always visible without scrolling)** · coming up · plan vs reality · interest by your one-year date | above |
| **Compare** | Interest each product earns by any date you pick, a chart over time and a table by month-end | ![Compare](docs/screenshots/compare.png) |
| **Plan** | Every money move as its own dated row with "balance that day" · change, cancel or restore any planned move · rates and rate history · non-working days | ![Plan](docs/screenshots/plan.png) |
| **Pots** | What is really where: MMF units and accrued interest, each subscription's 30-day unlock date, each SafeLock's payout · statement check · every transaction · change history with undo | ![Pots](docs/screenshots/pots.png) |
| **Settings** | Gist sync, backup and restore, the rules (cut-off, 30 days, tax…) | |

On a phone the menus move to a bottom tab bar:

<img src="docs/screenshots/phone-today.png" width="300" alt="Today on a phone">

Every card has an **ⓘ**: hover on a laptop, tap on a phone, for a plain-English explanation of the figure.

---

## 3. Changing your mind: the main feature

Example: you took ₦500,000 out on 1 Dec for a trip and planned to return it on 2 Jan. You return it early instead, on Sunday 6 Dec, into the MMF.

1. Press **Log what happened**. There is one question, **What happened?**, with three answers:
   - **I got paid**: new money came in. Say how much, and where it went if it was split.
   - **I moved my own money**: for example PiggyVest to the MMF. Your total can't go up.
   - **I paid a bill**: money left for good.
2. Here, pick **I got paid**, then the planned return.
3. Before you save, it shows your total before and after, and what will change:

![What happened?](docs/screenshots/what-happened.png)

4. Press **Save**. Then:

```
 deposit ₦500,000 · Sun 6 Dec, 11:00
        │
        ▼
 planned return marked DONE (actual date, time, amount)
        │
        ▼  value date: Sunday → earns from Mon 7 Dec
 new MMF subscription, locked 30 days (until 6 Jan)
        │
        ▼
 Today ── next move, coming up, live total, plan vs reality
 Plan ─── the 7 Dec "send" row appears as done; the 4 Jan send drops by ₦500,000
 Compare ─ every product's interest rises (the money earns 4 weeks longer)
 Pots ─── new subscription with its unlock date
 Telegram reminders ─ follow the new plan
```

Money sent to the MMF takes a working day to land. Until then it is listed as **on its way**: it is not in the big total and earns nothing. If GT shows it sooner, press **It's showing now**.

If a SafeLock has matured and you log that money as new pay, the app asks whether it is your PiggyVest money, so it is never counted twice.

Other ways to change your mind:

- **Plan → any row with a pencil**: change the amount, the date or the name of a planned move. A renamed bill renames the whole series (all school fees).
- **Plan → ⦸**: cancel a planned move; it stays greyed out and can be restored.
- **Today → Your next move → I changed my mind**: opens the same editor for the move in front of you.
- **Pots → Transactions**: edit or delete a logged transaction. Deleting one that settled a planned move puts that move back to planned.
- **Undo last change** (Plan and Pots) steps back one change at a time.

### 3.1 Try a what-if (nothing is saved)

Want to see what happens before you decide? Press **What if…** (sidebar on a laptop, top right on a phone) and try a change:

| Trial | Example |
|---|---|
| **Monthly** | *Adding to it:* save ₦500,000 more each month from Dec 2026 (₦570,000 → ₦1,070,000; later, larger months grow by ₦500,000 too). *Setting it to:* every month in the range becomes one amount. Optionally until a month |
| **In once** | Contract gig: +₦500,000 on 28 Dec |
| **Out once** | New laptop: −₦900,000 on 15 Jan |
| **Rate** | GT MMF at 15% from 1 Feb |

```
 your saved plan ──────────────┐
                               ├─► every menu shows plan + trial
 trial changes (this device) ──┘    (banner on every page: "nothing is saved")

 Apply   → the trial becomes ONE change in your plan (one undo step) → syncs to the Gist
 Discard → the trial is dropped; your plan was never touched
```

- Every menu follows the trial: Today, Compare, Plan, next move and bill notes. **Today → What changes** shows your plan against the trial (interest, savings, the next dividend, and bills paid differently).
- **Before → after on every figure:** wherever the trial changes a figure, your saved plan's figure sits above it in small struck-through type (~~₦400,000~~ ₦900,000). Rows the trial adds are tagged *new*, bill notes show the old note struck through, and **Compare → Interest earned over time** draws your saved plan as a dashed line. Outside what-if mode none of this shows.
- You can stack several changes, and edits you make on **Plan** while a trial is on join it. Remove one with its ✕ tag.
- The trial is kept in this browser only. It survives a reload, but it never syncs to your other device or the Gist, and Telegram reminders ignore it.
- You can't log real money while a trial is on. Apply or discard it first.

---

## 4. How the money engine works

All of it is plain TypeScript in [`src/engine/`](src/engine), with no React, tested with Vitest.

```
 ┌───────────────────────────────┐
 │ State (private Gist + cache)  │  flows · pots · transactions · rates · holidays · settings
 └───────────────┬───────────────┘
                 │ any edit (antd form → reducer → change log + undo)
                 ▼
 ┌───────────────────────────────┐
 │ derive(state, now)            │  one call, in a useMemo
 │  ├─ simulate(mmf)             │  day by day, the plan through each product
 │  ├─ simulate(fund724)         │
 │  ├─ simulate(piggyvest)       │
 │  ├─ valuePots()               │  the real value of each pot, from transactions
 │  └─ planVsReality()           │  money in/out only, never interest
 └───────────────┬───────────────┘
                 ▼
  Today · Compare · Plan · Pots · Telegram reminder (all read the same result)
```

### 4.1 Working days, value dates and the 2:00pm cut-off

- A working day is Monday to Friday and not a public holiday (Plan → Non-working days).
- **Value date**: money sent on a working day **before 2:00pm** earns from that day. After 2:00pm, or on a weekend or holiday, it earns from the **next working day**.
- A plan date that falls on a closed day moves to the next working day, and the row says why ("moved from Sat 2 Jan · Saturday").
- Example: Thursday 24 Dec 2026 at 3:00pm → Christmas, the weekend and Boxing Day are closed → earns from **Tuesday 29 Dec**.

### 4.2 Interest

Daily accrual at the rate in force that day:

```
interest for one day = balance × yearly rate ÷ 365
```

| Product | Rules |
|---|---|
| **GT MMF (Quarterly)** | Units at ₦1.00; interest builds up beside them and is paid as **new units at each calendar quarter-end** (31 Mar, 30 Jun, 30 Sep, 31 Dec). Each subscription is held **30 days** before it can be withdrawn, oldest first. A withdrawal is **requested 2 working days before it is needed** and **stops earning on the request day**. No tax. |
| **GT Fund 724** | Simple interest on what you put in (no compounding while it sits). Pays out in minutes, up to ₦1,000,000 instantly. No tax. In Compare it is withdrawn and reinvested at each plan date, so it compounds monthly. |
| **PiggyVest SafeLock** | Each deposit is its own lock. Interest = principal × rate × days ÷ 365, **less 10% tax on the interest**. It pays to Flexi at maturity and you **re-lock it by hand**. In Compare, a new lock runs from each plan date to the next. |

**Break-even**: PiggyVest's rate after tax (16% × 0.9 = 14.4%). The MMF and Fund 724 must beat it.

### 4.3 Savings that arrive early: waiting in Fund 724

If income arrives before its plan date (your monthly savings on the 24th, invested on the plan date), it **waits in Fund 724** and earns there. On the plan date, bills are paid from it first, and the rest plus its interest joins your plan's product on the next working day.

### 4.4 Paying bills

Each bill is paid in this order:

```
 1. money parked in Fund 724      (green: "Paid from your savings waiting in Fund 724")
 2. money coming in that same day (green: "Paid from the money coming in that day")
 3. a request from the product    (lime:  "Request ₦X by Mon 28 Jun, before 2:00pm")
```

**The 30-day rule**: if the MMF can't release enough on the request day because recent subscriptions are still inside their 30 days, the shortfall is **sent to Fund 724 instead of the MMF** on the most recent investment date, rounded up to ₦10,000, and waits there for the bill. If even that can't cover it, the bill turns **red**: "The fund can't release enough in time".

### 4.5 Plan vs reality

```
planned = Σ planned amounts of every move dated on or before today (current plan, your changes included)
actual  = Σ deposits − Σ withdrawals in the pots that count toward the plan
gap     = actual − planned
```

**Interest never counts.** Rates move outside your control, so a lower rate never shows you as "behind". Statuses: **On track** (gap within ₦10,000 above), **Ahead**, or **₦X to put in** (with the moves not yet logged).

### 4.6 The real pots

Pots are valued from **your logged transactions only**, never from the plan:

- **MMF**: units earn daily from their value date. A **statement check** (accrued interest + "posted up to" date) replaces the estimate up to that date and shows the **real average rate**. Add it to the rate history so every figure follows it.
- **Fund 724**: simple interest on what you put in.
- **PiggyVest**: each SafeLock earns (rate less tax) until it matures; its payout is shown.
- The **live total** includes the part of today already earned, so it ticks up during the day.

### 4.7 Rates

Each product has a **rate history**: dated entries (statement, quoted or your estimate). The engine uses the latest entry that has started on each day. Turn an entry off to keep it as history without using it.

---

## 5. The data model

Defined in [`src/engine/types.ts`](src/engine/types.ts). Money is always **integer kobo** (₦1 = 100); dates are `YYYY-MM-DD` in Lagos time.

```jsonc
{
  "version": 1,
  "settings": { "plan": "mmf", "start": "2026-12-01", "end": "2027-12-31", "horizon": "2027-12-31",
                "cutoff": "14:00", "mmfMinHoldDays": 30, "requestLeadDays": 2,
                "overflowRoundTo": 1000000, "piggyvestTaxPercent": 10, "fund724InstantLimit": 100000000 },
  "flows": [   // the plan: every planned or done money move
    { "id": "s-dec", "kind": "income", "amount": 40000000, "date": "2027-01-02",
      "arrivesOn": "2026-12-24", "reason": "December savings", "status": "planned" },
    { "id": "s-back", "kind": "return", "amount": 50000000, "date": "2027-01-02", "linksTo": "s-out",
      "reason": "Holiday money back", "status": "done",
      "actual": { "date": "2026-12-06", "time": "11:00", "amount": 50000000 } }
  ],
  "pots":  [ { "id": "p-mmf", "name": "GT MMF · Quarterly", "product": "mmf", "inPlan": true } ],
  "txns":  [ { "id": "t1", "potId": "p-mmf", "type": "deposit", "date": "2026-12-06", "time": "11:00",
               "amount": 50000000, "settles": "s-back" } ],
  "rates": [ { "id": "r1", "product": "mmf", "from": "2026-12-01", "rate": 17, "source": "quoted" } ],
  "holidays": [ { "date": "2026-12-25", "name": "Christmas Day" } ],
  "changes": [ { "id": "c1", "at": "2026-12-06T10:00:00Z", "summary": "Logged ₦500,000 deposit…" } ]
}
```

| Field | Meaning |
|---|---|
| `flows[].kind` | `income`, `bill`, `takeOut` (money borrowed from savings), `return` (paying it back, `linksTo` the takeOut) |
| `flows[].status` | `planned`, `done` (uses `actual`), `cancelled` |
| `flows[].arrivesOn` | income that lands early and is parked in Fund 724 until `date` |
| `flows[].lockedIn` | money already in a PiggyVest SafeLock when the plan started |
| `txns[].type` | `deposit`, `withdraw`, `statement` (accrued interest with `postedTo`) |
| `txns[].settles` | the planned flow this real move settles |
| `pots[].inPlan` | false for money kept for something else (e.g. construction): excluded from plan vs reality |

---

## 6. Set up sync between your phone and laptop (private Gist)

Your data is one JSON file, `kobo-compass.json`, in a **secret GitHub Gist**. Each browser keeps a copy so the app opens instantly and works offline.

1. **Create a token** with only the gist scope: GitHub → Settings → Developer settings → Personal access tokens → **Tokens (classic)** → Generate new token. Tick **only `gist`**. Pick an expiry you're comfortable with. Copy it (`ghp_…`).
   Direct link: https://github.com/settings/tokens/new?scopes=gist&description=Kobo%20Compass
2. Open the app → **Settings → Sync with a private Gist**.
3. Paste the token and:
   - **the Gist id** if you already have one (the long id at the end of the Gist's URL), to load it; or
   - leave the Gist id empty to **create a new secret Gist** from what this device holds.
4. Repeat on each device with the same token and Gist id.

How saving works:

```
 edit → saved in this browser at once → 1.5 s later → saved to the Gist
                                         │
                       Gist changed on another device since this one last synced?
                                         │ yes
                                         ▼
           Settings shows: "Load the other device's" or "Keep this device's"
```

The sidebar shows the sync status: *Only on this device* (no Gist connected yet), *Loading from your Gist…*, *Saving shortly…* (an edit waiting its 1.5 s), *Saving…*, *Synced · phone and laptop*, *Changed on another device*, or *Couldn't sync*.

---

## 7. Telegram reminders

A GitHub Actions workflow ([`.github/workflows/reminders.yml`](.github/workflows/reminders.yml)) runs on **weekdays at 10:27 and 12:57 Lagos time**. It reads your Gist, runs **the same engine** as the app, and messages you on Telegram:

- Each run knows which schedule started it, so a late start never swaps the messages. A last call that starts after 2:00pm stays quiet; a morning message that starts after 2:00pm says the cut-off has passed.
- **10:27**: what you need to do today and up to the next working day (put savings in Fund 724, send to the MMF, request a withdrawal before 2:00pm…). On a Friday that includes Monday.
- **12:57**: a last call about an hour before the cut-off, when something is due today. On the last working day before a weekend or holiday it always comes, saying when money sent after 2:00pm starts earning and what the wait costs on every ₦1,000,000.
- It stays quiet when nothing is due.

### Setup

1. In Telegram, talk to **@BotFather** → `/newbot` → pick a name → copy the **bot token**.
2. Send your new bot any message (e.g. "hi").
3. Get your **chat id**: open `https://api.telegram.org/bot<BOT_TOKEN>/getUpdates` and copy `message.chat.id`.
4. In this repo → **Settings → Secrets and variables → Actions**, add:

| Secret | Value |
|---|---|
| `GIST_TOKEN` | a classic token with only the `gist` scope (it can be the same one as step 6) |
| `GIST_ID` | your Gist's id |
| `TELEGRAM_BOT_TOKEN` | from @BotFather |
| `TELEGRAM_CHAT_ID` | from step 3 |

5. Test it: **Actions → Telegram reminders → Run workflow** (choose `morning` or `cutoff`). The log only says `sent` or `nothing due`.

> GitHub can start scheduled runs late at busy times, usually by minutes, sometimes by more. The 10:27 run leaves room before 2:00pm, and the rules above cover longer delays.

---

## 8. Install it as an app (PWA)

- **iPhone (Safari)**: open the site → Share → **Add to Home Screen**.
- **Android (Chrome)**: open the site → ⋮ → **Install app**.
- **Mac / Windows (Chrome or Edge)**: open the site → the install icon in the address bar → **Install**.

It opens full screen, works offline from the last copy, and syncs when you're back online.

---

## 9. Everyday tasks

| I want to… | Do this |
|---|---|
| Log money that came in | Today or Pots → **Log what happened** → **I got paid** |
| Log a bill I paid | Log what happened → **I paid a bill** |
| Mark today's move as done | Today → Your next move → **Mark as done** |
| Move money between pots | Log what happened → **I moved my own money** (e.g. PiggyVest → MMF) |
| Check a pot against the GT app | Today or Pots → **Does GT show the same?** → type the balance GT shows. If it doesn't match, it says what looks wrong |
| Record a new rate | Plan → Rates and rules → **New rate** (statement, quoted or estimate) |
| Add or move a public holiday | Plan → Non-working days → **Add a day** or ✎ (≈ marks dates awaiting the Federal Government's announcement) |
| Add a bill | Plan → **Add a planned move** → "Money out for a bill" |
| See a different "one year" date | Plan → Rates and rules → **Measure "one year" by** |
| Switch my plan to another product | Plan → Rates and rules → **Your plan** |
| Back up | Settings → **Download a backup** (JSON) |
| Restore | Settings → **Restore from a file** (can be undone) |
| Undo a mistake | Plan or Pots → **Undo last change** |

---

## 10. Run it locally, test and deploy

Requirements: Node 22+.

```bash
git clone https://github.com/makindiilete/kobo-compass.git
cd kobo-compass
npm install
npm run dev          # http://localhost:5173/kobo-compass/  (opens with the sample plan)
npm test             # engine, reducer and reminder tests (Vitest)
npm run typecheck    # strict TypeScript
npm run lint         # oxlint
npm run build        # production build into dist/
```

Run the reminder by hand:

```bash
GIST_TOKEN=… GIST_ID=… TELEGRAM_BOT_TOKEN=… TELEGRAM_CHAT_ID=… SLOT=morning npm run remind
```

**Deploy**: every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml): lint → test → build → GitHub Pages.

### Project layout

```
src/
├── engine/     pure TypeScript: calendar, rates, simulate, pots, derive, describe, reminder, format
├── store/      reducer (change log + undo), local cache, Gist sync, React context
├── pages/      Today, Compare, Plan, Pots, Settings
├── components/ WhatHappenedModal, CheckBalanceModal, EditTransactionModal, FlowModal, InterestChart, Section, Info, Shell
└── theme/      Night Ledger tokens for antd
scripts/remind.ts            the Telegram reminder
public/                      PWA manifest, icons, service worker
.github/workflows/           deploy.yml, reminders.yml
```

### Private local checks

Two gitignored files are for your own machine only:

- `seed.local.json`: your real starting data (the Gist holds the live copy).
- `src/engine/*.local.test.ts`: tests against your real figures; they skip themselves when the seed is missing.

---

## 11. Troubleshooting

| Problem | Fix |
|---|---|
| "The token was refused" | The token expired or lacks the `gist` scope. Create a new classic token with only `gist`. |
| "Gist not found" | Check the id, and that the token belongs to the Gist's owner. |
| "Changed on another device" | Settings → choose **Load the other device's** or **Keep this device's**. |
| A holiday moved (Eid dates) | Plan → Non-working days → ✎ the day. Every value date and reminder follows. |
| Interest differs a little from GT | Check against your statement (Pots) and add the rate it shows. Plan vs reality is unaffected. |
| The app shows the sample plan | You aren't connected yet: Settings → Sync. |
| Reminder didn't arrive | Actions → Telegram reminders → open the run. `nothing due` is normal on quiet days; an error names the missing secret. |
| The site looks out of date after a deploy | Reload once; the service worker fetches the new page first. |

---

## 12. Privacy

- This repository is **public** and contains **no personal figures**. Tests and screenshots use a fictional sample plan.
- Your data lives in a **secret Gist** and in your browsers. The token is stored only in each browser's local storage and is sent only to GitHub: `api.github.com`, and `gist.githubusercontent.com` when the data file is too large for the API to return in full.
- The service worker never caches GitHub API responses.
- The reminder workflow's public log prints only `sent`, `nothing due` or an error message, never amounts or names.
- A secret Gist is unlisted, not encrypted: anyone with its exact URL can read it. Don't share the link.

---

## 13. Contributing

Read [`AGENTS.md`](AGENTS.md) (for people and coding agents; `CLAUDE.md` points to it). In short:

- Money logic goes in `src/engine/` with a test first; pages only read `derive()`.
- Ant Design for every control and every form's validation.
- Never commit personal figures.
- Conventional commits; run `npm test && npm run typecheck && npm run lint && npm run build` first.
