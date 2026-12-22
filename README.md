# 🍽 Office Employee Meal & Cost Management System

A production-grade web application for managing daily office lunch responses,
serving/consumption tracking, meal pricing (with immutable history), employee
payments, monthly settlement, and full reporting (Excel/PDF) — built for a
single organization's HR/Admin team and its employees.

> **Honesty note (please read):** this codebase was generated in an
> environment with no internet access, so it could not be `npm install`-ed,
> built, or run here to verify it compiles end‑to‑end. The code follows
> well‑established, standard APIs (Next.js App Router, Prisma, ExcelJS,
> PDFKit) and every business calculation is written and documented
> carefully, but you should follow **Local Setup** below and treat first run
> as your own verification step. If something doesn't compile, it is almost
> certainly a small, easy-to-fix mismatch (a Prisma type name, an import
> path) — see **Troubleshooting** at the bottom.

---

## 1. Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend + Backend | **Next.js 14** (App Router, TypeScript) | One codebase, deploys to Vercel free tier natively, API routes = backend |
| Database | **PostgreSQL** | Relational integrity for financial data; free tier available on Neon/Supabase |
| ORM | **Prisma** | Type-safe queries, migrations, easy to read schema |
| Auth | JWT in an httpOnly cookie + bcrypt | Simple, no external auth service dependency, works on Vercel serverless |
| Styling | Tailwind CSS | Fast, consistent design system |
| Excel export | ExcelJS | Real `.xlsx` generation, styled headers, auto-filter |
| PDF export | PDFKit | Real `.pdf` generation, tables, print-friendly |
| Charts | Recharts (wired for dashboard extension) | Composable React charts |

---

## 2. Changelog

**v1.10** — Meal alarms (push notifications before the cutoff) + schema fix:
- **Fixed:** three `/** … */` comments in `prisma/schema.prisma` made Prisma stop with *P1012 "This line is invalid"*. Prisma only accepts `//` and `///` comments; they are now `///`.
- **Meal alarms.** An employee who switches alarms on (Account menu → **Meal Alarms**, or the 🔔 banner on the Today page) gets, while they have **not yet answered Yes / No** for a meal: **alarm 1** (default 30 min before the cutoff), **alarm 2** (default 10 min before) and then — if "keep alerting" is on — **an alert every minute for the last 5 minutes**. They stop the moment the employee answers or the cutoff passes. The notification is loud and sticky (vibrates, re-rings on every repeat) and has **✅ Yes / ✖ No buttons, so the employee can answer straight from the notification** without opening the app. Times are the employee's own choice (first alarm 15–60 min, second 3–15 min, every-minute window off / 3 / 5 / 10 min); a "Send me a test alert" button shows exactly how it will look.
- **Alarm sound.** A web app cannot set a phone's clock alarm; the alert uses the phone's own notification sound for the app, and on Android the employee can pick **any tone, including their alarm ringtone**, under Settings → Apps → Smile Meals → Notifications → Sound (the page shows the steps). On iPhone (iOS 16.4+, app added to the Home Screen) the standard notification sound is used. It will not ring on a switched-off phone or in Do Not Disturb unless the app is allowed to override it.
- **How it works.** Web Push (VAPID) + a scheduler that calls `GET /api/cron/reminders` **every minute**. A late or missed run sends *one* alert for the situation the employee is in now (never a burst), duplicates are blocked by `ReminderLog`, dead phones are removed automatically, and holidays / non-working days are skipped. New tables `PushSubscription`, `ReminderPreference`, `ReminderLog`; new package **`web-push`**.
- **One-time server set-up** — see "Meal alarms set-up" below.

**v1.9** — Installable phone app, Meal Calendar, mobile app-style layout, faster loading:
- **Install as an app (PWA).** The site now has a web-app manifest, the company logo as its icon, a small service worker and an offline page. On Android Chrome an **"Install Smile Meals"** banner appears when someone opens the URL (tap Install → logo on the home screen, opens full-screen); on iPhone / iPad Safari the banner shows the *Share → Add to Home Screen* steps. It is hidden once installed and re-offered a week after "Not now". Requires HTTPS (Vercel provides it). The service worker caches only static build files (JS, CSS, fonts, icons, logo) so repeat visits are quick; it **never caches API responses or pages** (private meal / payment data, shared phones) — offline it shows a friendly "You are offline" page. Bump `VERSION` in `public/sw.js` to force every phone to refresh the cached files.
- **Meal Calendar for employees** (`/my-calendar`, also "📅 Calendar view" on the Today page). A month grid showing, per day, the employee's answer (Yes / No), what was Served / Not served, Holidays and Off days, a 🍴 marker when HR has published a menu, month navigation, a Calendar / List switch, month totals, and a day sheet with answer, serving, charge (or Free), menu and **Take / Cancel** while the day is not locked. Backed by one query-efficient endpoint, `GET /api/meal-response/calendar?month=`. All existing screens are unchanged.
- **Mobile app feel.** On phones the layout is now an app: a top app bar (logo + page title + profile), a **bottom tab bar** (Employees: Today / Calendar / My Meals; HR: Home / Roster / Payments / Catering; plus **More** for everything else), safe-area support for notched phones, 44px tap targets, 16px inputs (no iOS zoom), **every dialog becomes a bottom sheet**, toasts sit above the tab bar, and **every data table becomes a stack of labelled cards** (a tiny `ResponsiveTables` component copies each column heading onto its cells, so no table needed hand-editing and nothing scrolls sideways). Desktop layout is unchanged.
- **Faster, never blank.** Instant skeleton screens for every page (`loading.tsx`) while the server prepares it — previously a page could stay blank until the data arrived; the Inter font is now self-hosted via `next/font` (no render-blocking Google Fonts request); compression on; long-lived caching headers for icons; the service worker's static cache. Pages that load data in the browser already had skeletons — a full audit found no page without one.
- No database change and **no new packages**: copy the files, deploy. For the app to be installable the site must be served over HTTPS (Vercel is) and the icons in `public/icons` must be reachable.

**v1.8** — Catering vendor, extra meals, menus and configurable meal programmes:
- **Meal programmes (Settings → Meal types).** Every meal is configured with three independent choices, so the system fits how *your* company runs each meal:
  - *Who supplies it* — **Ordered from the caterer**, or **Bought by HR** in bulk (cost is recorded under Expenses & Funds);
  - *Do employees pay* — **Employee pays the unit price** (e.g. half-subsidised lunch), or **Free** (fully subsidised — nobody is charged, nothing enters settlement);
  - *How it is tracked* — **Each employee responds** (HR marks who was served), or **Headcount only**.
  Four one-click presets cover the usual cases (paid meal; free meal from the caterer; free bulk-bought nasta; free per-employee). **Nasta** is now a meal type of its own (off by default). Today: Lunch = caterer + employee pays + per employee (half-subsidised); Nasta = HR purchase + free + headcount.
- **Employee price vs company cost.** Each price period holds what the employee pays *and* (optionally) what the company pays the caterer per meal, so the half-subsidy is explicit (e.g. employee ৳55, company ৳110, company carries ৳55 = 50%). Free meals need no employee price. Meals already served keep their day's price.
- **Catering vendor portal** (`/catering/orders`, role CATERING). The caterer sees **quantities only** — never an employee name, payment or price: today's quantity, upcoming orders, confirm, mark delivered (actual quantity + remarks), recent deliveries with the difference, a monthly order-vs-delivery statement (Excel / PDF), and the menu they propose.
- **HR Catering & Menu page** (`/admin/catering`). For any day: employees taking (live), **extra meals**, the total to order, **Send to caterer**, re-send when the quantity changes (the caterer sees "revised from X" and must confirm again), cancel with a reason, and ordered / delivered / served side by side. A "next 10 days" forecast table shows planned quantities, order status and menu per day.
- **Extra meals** — guests, recruitment interviews, meetings, other: added by HR with a quantity, purpose and note. They are added to the order total and are **never charged to any employee** (separate from an employee getting an Extra serving).
- **Menus.** The caterer proposes a menu (draft); HR can edit it, and **only HR decides whether employees see it** (Save & show to employees / Save as draft / Hide). Once HR publishes, the caterer can no longer change it. Employees see a published menu on Today's card and against each day of their monthly plan.
- **Meal Costs & Subsidy** (`/admin/meal-costs`). Per meal and month: employee meals and what they paid, extra meals by purpose, company cost (caterer orders × the company rate that day, or the linked expense head for bulk purchases) and the subsidy the company carries.
- **Users & Access** (`/admin/users`, Super Admin). Create HR / Catering / Super Admin logins, deactivate / reactivate them (never yourself or the last Super Admin) and **reset any forgotten password** — this closes the earlier "no forgot-password" and "no way to create admin accounts" gaps.
- **Employee dashboard** shows one card per enabled meal that takes responses (with "You pay ৳X" / "Free"); the HR roster, dashboard and daily report have a meal selector. The employee Monthly / Department reports count **billed** meals only, so a free meal never distorts them.
- **Database changes (additive):** `SNACKS` added to `MealTypeCode`; new fields on `MealType` (`supplyMode`, `employeeBilling`, `trackingMode`, `expenseCategoryId`), `MealPriceHistory.unitCost` and `User.name`; new tables `CateringOrder`, `MealExtra`, `DailyMenu`. Existing rows keep today's behaviour (defaults = caterer + employee pays + per employee). See "Upgrading an existing install".

**v1.7**:
- **Excel and PDF reports redesigned** (daily, monthly, department, employee statement, HR expenses & funds):
  - **Excel** — column widths are now worked out from the real content (header + every value) plus padding, so columns no longer touch each other. Every cell is bordered, vertically centred and indented; numbers are right-aligned real numbers (`1,234.00`, still sortable / summable), dates are real dates, status words are colour-coded (Paid green, Unpaid red…). The header row is frozen, filterable and repeats on every printed page; sheets print on A4 (landscape for wide tables, fit to one page wide) with the credit line and page numbers in the footer. Totals rows are highlighted.
  - **PDF** — rebuilt on a small layout engine (`src/lib/export/pdfLayout.ts`): summaries are bordered stat boxes (label on top, big value below) instead of loose text; table columns are sized from the content, numbers are right-aligned, status words coloured, long text wraps inside its cell, the header repeats on every page, wide reports (monthly, department, expenses) print landscape, every page has the logo header / "Page x of y" / credit footer. Nothing relies on pdfkit's own text flow any more.
  - **No Taka symbol in PDFs or Excel** — the built-in PDF fonts cannot draw it (it used to break the layout). Amounts are plain numbers and every money heading says "(Tk)". Text the PDF fonts cannot draw (Bengali letters) prints as "?" in the PDF; Excel shows it normally.
  - The **daily report** now also lists every active employee with their response, serving status and charge (the printable "who is eating" sheet), not just the totals. The monthly PDF now shows all 14 columns of the Excel report.
- The layout code was verified offline by rendering the real builders with real font metrics (Arial/Helvetica-compatible for PDF, Calibri-compatible for Excel) and checking no cell is clipped.

**v1.6**:
- **New module: HR Expenses & Funds** (`/admin/expenses`, HR/Admin and Super Admin only). Cost management for the money HR handles day to day, built as a petty-cash / imprest ledger:
  - **Heads (categories)** — HR creates the buckets costs are booked against (regular snacks / nasta, tea, electricity, internet, stationery, repairs, guest entertainment, anything else). One click loads a suggested list. Heads are deactivated, never deleted, so old expenses keep their head. Works for any item, not just meals.
  - **Expenses** — date, head, amount, *paid to / place*, bill number, description. Search, filter (head, adjustment status, voided), pagination, edit (while still pending), void with a reason.
  - **Funds from Accounts** — cash *taken from* Accounts and leftover cash *returned*. A return can never exceed the cash actually in hand.
  - **Adjustment with Accounts** — select pending expenses and mark them adjusted with the Accounts voucher/reference and date; revert (with a reason) if Accounts rejects a bill. An adjusted expense is locked from editing/voiding until reverted.
  - **Live position** — Taken, Returned, Spent, **Cash in Hand**, Adjusted, Pending Adjustment (all time), plus the selected month and a head-wise table showing where the money went. A negative Cash in Hand is shown as "Accounts owes you" instead of being hidden.
  - **Excel / PDF export** of the current month / filters (Summary, Expenses and Funds sheets), with the company logo and footer credit like every other report.
  - Fully audited (create / edit / void / adjust / revert / fund entries / category changes); nothing is hard-deleted.
  - **Database change (additive only):** 3 new tables (`ExpenseCategory`, `Expense`, `FundTransaction`) and 3 new enums. See "Upgrading an existing install" under Local Setup.
- Small fix: the shared confirmation dialog no longer remembers the reason typed in a previous use.

**v1.5**:
- **Payment form now shows each employee's current due, and auto-fills the Amount.** The employee dropdown on "Record Payment" shows `(Due: ৳X)` — or `(Credit: ৳X)` / `(No due)` — right next to each name, computed from their latest settlement (`getCurrentDueByEmployee()` in `settlement.ts`, exposed via `GET /api/employees?includeDue=true`, opt-in so the plain Employees list page doesn't pay for the extra query). Selecting an employee auto-fills the Amount field with that due amount; HR can still edit it before submitting, e.g. for a partial payment.

**v1.4**:
- **Fixed: "Set Whole Month" / the main Take-Lunch buttons didn't update the on-screen monthly plan until reload.** Root cause: the employee dashboard's "This Month's Lunch Plan" list is a child component that fetches its own day-by-day data independently. Actions in the parent (the big Yes/No buttons, and the "Set Whole Month" bulk action) were correctly saving to the database and refreshing the parent's own summary, but had no way to tell that child component its data was now stale — so the list kept showing the old status until the page was reloaded and the child remounted. Fixed with a `refreshKey` that the parent bumps after either action, which the child now watches and re-fetches on. (Checked every other page for the same parent/child split-fetch pattern — this was the only instance.)
- **Company branding added throughout:** the Smile Food Products Limited logo now appears in the app sidebar (desktop and mobile), the mobile top bar, the login page, the top of every generated PDF report, and the top-left of every generated Excel report sheet. A footer credit — "Developed by the IT Department, Smile Food Products Limited" / "Designed & Developed by Md. Shanjeed Saif, Officer – IT" — appears in the app sidebar, the login page, the bottom of every page of every PDF export, and the last row of every Excel export sheet. All branding constants live in one place (`src/lib/brand.ts`) so the logo/credit can be swapped in a single spot if it ever needs to change.

**v1.3**:
- **Cleaned up noisy (but harmless) build-log errors.** During `npm run build`, Next.js's static-generation check throws an internal `DYNAMIC_SERVER_USAGE` signal for every route that uses `cookies()` — expected and correct for an authenticated app, and the build already completed successfully and marked every such route dynamic (`ƒ`) either way. However, this app's own `withRoute()` error wrapper (and the two export routes' manual try/catch) was catching that internal signal indiscriminately and logging it as `"Unhandled API error"`, which looked alarming in build output even though nothing was actually broken. All three now explicitly detect and re-throw Next.js's own control-flow errors (`DYNAMIC_SERVER_USAGE`, `NEXT_REDIRECT`, `NEXT_NOT_FOUND`) instead of swallowing them, so a clean build produces a clean log.

**v1.2** (this delivery):
- **Fixed 4 Vercel build failures** reported after deploying v1.1, with root causes addressed (not just patched):
  - `react/no-unescaped-entities` — fixed every raw `'`/`"` inside JSX text across the app (curly quotes or a JS-string wrapper), including one extra instance the report didn't catch
  - `Shell.tsx` role type mismatch — now imports Prisma's actual `Role` type instead of a hand-rolled 3-value union. Doing this surfaced a **real bug**: a `CATERING`-role account would have infinite-redirect-looped between `/login` and `/admin/dashboard`, since that role has no page. Fixed with a shared `homeFor()` helper and a new `/pending-access` page for any role without a built portal
  - `Buffer`/`Response` type error in the Excel export route — applied `new Uint8Array(buffer)`, and also applied the identical fix to the **PDF** export route, which had the same issue but wasn't in the original report
  - `formatCurrency()` didn't accept Prisma `Decimal` — widened its type to `number | string | Prisma.Decimal`
- **Mobile: proper hamburger menu.** `Shell.tsx` rewritten with a real slide-in drawer (backdrop, closes on navigation, locks background scroll) instead of a bottom tab bar. Every table now scrolls horizontally within its own card on narrow screens instead of clipping (`overflow-x-auto`), filter/search inputs go full-width on mobile, and modals (Add Employee, Record Payment, confirmation dialogs) cap their height and scroll internally so they never get cut off on short screens.
- **Every account can change its own password** — `POST /api/auth/change-password` (re-verifies the current password, audited) plus a `/account/password` page linked from the sidebar for every role.
- **Calendar & Holidays page** (`/admin/calendar`, shared by HR and Super Admin — previously Super-Admin-only): set the company's standing weekly working-day pattern (applies to every month automatically) and block/unblock specific dates. Blocking a date (Holiday) still cascades to cancel that date's responses and un-charge consumption, as in v1.1; the page now also supports removing an entry and makes the "office closed vs. opens specially" distinction explicit in the copy.
- **Color-coded action buttons.** Added `btn-success` (green), `btn-warning` (amber), `btn-info` (blue), `btn-purple` (violet), and outline variants to the design system, and applied them by intent across the app: Excel exports are green, PDF exports are purple, "take/mark served"-type actions are green, "cancel/void/deactivate"-type actions are red, "recompute" is blue — so the action a button performs is visually obvious at a glance, not just from its label.

**v1.1**:
- Bumped Next.js to `^14.2.25` — the earlier `14.2.15` pin had known, since-patched
  security advisories (including a middleware authorization bypass); the caret
  range means `npm install` always pulls the latest patched 14.2.x.
- **Plan-the-whole-month meal responses.** Employees can tap "Set Whole Month"
  on the dashboard to mark every remaining working day as "Taking Lunch" in
  one action, then cancel any individual future day from the new "This
  Month's Lunch Plan" list — each day stays editable up until *that day's*
  own cutoff, not just today's (`POST /api/meal-response/monthly`,
  `GET /api/meal-response/range`, and `POST /api/meal-response` now accepts
  any future date instead of only today).
- **Configurable working days + office-closed dates.** Added an `OrgSetting`
  key/value table (`GET/PATCH /api/settings/working-days`) so the weekly
  pattern (default Sun–Thu) isn't hardcoded. Marking a date a **Holiday**
  under Settings now cascades: it auto-cancels every employee's response for
  that date, un-charges any consumption already recorded, and recomputes the
  affected settlements — so "office is closed this day" reliably means
  nobody is charged for a meal that day, no manual cleanup needed.
- **Fixed: HR/Admin clicking "Settings" appeared to silently fail.** Settings
  and Audit Log are Super-Admin-only pages, but the sidebar was showing them
  to HR/Admin too, so clicking them triggered a real (correct) redirect that
  looked like a bug. The sidebar now only shows those two links to Super Admin.
- **Fixed: pages felt slow / stuck on "Loading…" repeatedly.** Every page
  was a client component that first fetched `/api/auth/me` to check who was
  logged in *before* rendering anything, so every navigation showed a loading
  flash for auth, then another for the page's own data. All pages are now
  Server Components that resolve the session on the server (zero extra
  round-trip, nothing to flash) and hand it down to a client component as a
  prop. The heavier list/table pages (Daily Roster, Employees, Payments,
  Settlement, Audit, Reports, My Meals, HR Dashboard) also now show proper
  skeleton placeholders instead of blank tables while their data loads.

## 3. What's included vs. simplified (read this before judging "completeness")

The original spec (60 sections) describes a multi-week enterprise build.
This delivery implements the **entire financial and operational core** for
real — nothing here is a fake button — but the following were intentionally
**scoped down or deferred** so that what exists is genuinely correct rather
than broadly fake:

**Fully implemented, real, server-calculated:**
- Auth + RBAC (Super Admin / HR-Admin / Employee / Catering enum ready)
- Employee & Department CRUD, soft-deactivate (never hard-deletes history)
- Configurable meal types, enable/disable, cutoff time, **immutable price
  history** (effective-dated, prevents overlaps)
- Daily meal response with **server-enforced cutoff** and idempotent upsert
  (network retries never duplicate a response)
- Serving/consumption tracking, separate from response, bulk update
- Server-side meal cost calculation (frontend never sends a charge amount)
- Payments (create, void-with-reason, audited), searchable employee picker
- Monthly settlement engine: previous outstanding → this month's cost →
  payments → outstanding/credit/status, exactly as specified in section 13
- Reports: Daily / Monthly / Department / Employee bill — all four are
  **downloadable as both Excel and PDF**, using the *same* data functions the
  on-screen tables use (so numbers always reconcile)
- Audit log for all financial/critical actions (price change, payment
  void, serving override, employee deactivate, etc.)
- Search + filter + server-side pagination on every large table
- Monthly meal planning: employees can bulk-set a whole month to "Taking
  Lunch" and cancel individual future days any time before that day's own
  cutoff; configurable working-week pattern; marking a date a Holiday
  cascades to cancel that day's responses and un-charge consumption
- Seed script with 20 employees, realistic Sept 2026 meal history, a real
  price change (Sep ৳100 → Oct ৳110), and all four payment states

**Deferred (architecture supports adding later, not built this round):**
- SMS/WhatsApp/email notification delivery (the data model has everything
  needed; no delivery integration was wired up)
- CSV/Excel *employee import* UI (single-employee create form exists;
  bulk import endpoint was not built)
- An automated test suite (section 48's test list is documented as a
  **manual QA checklist** in `TESTING.md` instead of Jest/Playwright code)
- "Finalize month" lock UI (the `isFinalized` field and guard exist in
  `settlement.ts`, but there's no button for it yet — recompute always
  works safely because finalized months are protected in code)

If you need any of these, they're a normal follow-up increment on top of
this codebase, not a rewrite.

---

## 4. Business Rules (the parts that must never be "wrong")

**Meal cost.** A meal is only chargeable when its serving status is `SERVED`
or `EXTRA` (configurable per meal type via `chargeOnServedOnly`). An
employee who said "yes" but wasn't actually served is **not** charged.

**Price history.** Prices are never overwritten. Setting a new price closes
the previous open period the day before the new `effectiveFrom`. A meal's
`unitPriceApplied` and `chargeAmount` are captured **once, at the moment
serving status is set**, and never recalculated afterward — so changing
today's price never rewrites last month's bills.

**Settlement math** (per employee per month):
```
previousOutstanding = last month's (outstanding − credit), floored at 0
net = mealCost + previousOutstanding − paymentsThisMonth
if net < 0:  outstanding = 0,        credit = −net   → OVERPAID
if net == 0: outstanding = 0,        credit = 0       → PAID
if net > 0 and some payment made:    → PARTIALLY_PAID
if net > 0 and no payment made:      → UNPAID
```

**Cutoff.** Enforced server-side in `/api/meal-response` (see
`src/lib/dates.ts#isPastCutoff`), not just in the UI countdown. A request
arriving after the configured cutoff time (organization timezone) is
rejected with `409 CUTOFF_PASSED` regardless of what the client thinks the
time is.

**Never hard-delete.** Departments and employees are deactivated, not
deleted, once they have any historical record — this preserves report
consistency permanently.

**Payments are reversed, not edited.** Voiding a payment sets
`status = VOIDED` and requires a reason; the original amount/date/method
stay on the row forever. Settlement totals exclude voided payments.

---

**HR expenses & funds (petty cash).** HR takes cash from Accounts, spends it on different heads, later hands the bills to Accounts to be *adjusted* against that advance, and returns what is left:
```
Cash in Hand        = Taken from Accounts - Returned to Accounts - Spent
Spent               = Adjusted (cleared by Accounts) + Pending (bills not yet adjusted)
```
Only *active* records count — voided expenses and voided fund entries are excluded from every figure. Month figures group expenses by the month the expense happened in (not the month Accounts adjusted it). Expense and fund dates cannot be in the future. Like payments, nothing is deleted: entries are voided with a reason, and adjusted expenses are locked until the adjustment is reverted (also with a reason).

---

## 5. Roles & Permission Summary

| Action | Super Admin | HR/Admin | Employee |
|---|---|---|---|
| Manage employees/departments | ✅ | ✅ (employee accounts only) | ❌ |
| Create HR/Admin/Catering accounts | ✅ | ❌ | ❌ |
| Configure meal types / cutoff / enable-disable | ✅ | ❌ | ❌ |
| Set meal price | ✅ | ❌ | ❌ |
| Set weekly working-day pattern / block-unblock dates | ✅ | ✅ | ❌ |
| Submit / modify own meal response (incl. plan-the-month) | — | — | ✅ (per-day, before that day's cutoff) |
| Mark serving status | ✅ | ✅ | ❌ |
| Record / void payments | ✅ | ✅ | ❌ |
| HR expenses & funds (record, adjust with Accounts, export) | ✅ | ✅ | ❌ |
| View all employees' financials | ✅ | ✅ | ❌ (own only) |
| View own meals/payments/bill | — | — | ✅ |
| Catering & Menu (send orders, extra meals, menu) | ✅ | ✅ | ❌ |
| Meal Costs & Subsidy report | ✅ | ✅ | ❌ |
| Users & Access (create logins, reset passwords) | ✅ | ❌ | ❌ |
| Change own password | ✅ | ✅ | ✅ |
| View audit log | ✅ | ❌ | ❌ |
| Export reports (Excel/PDF) | ✅ | ✅ | ✅ (own bill only) |

---

## 6. Database Schema (ERD, text form)

```
Department 1───* Employee 1───1 User
MealType 1───* MealPriceHistory
MealType 1───* MealResponse *───1 Employee
MealType 1───* MealConsumption *───1 Employee
MealPriceHistory 1───* MealConsumption   (immutable price snapshot)
Employee 1───* Payment
Employee 1───* Settlement  (one row per employee per "YYYY-MM")
User 1───* AuditLog
CalendarException (holidays / special working days, standalone)
ExpenseCategory 1───* Expense        (HR petty-cash spending, adjusted later with Accounts)
FundTransaction  (cash RECEIVED from / RETURNED to Accounts, standalone)
MealType 1───* CateringOrder    (one per meal per date: quantity sent to the caterer, status, delivery)
MealType 1───* MealExtra        (guest / recruitment / meeting meals, not charged to employees)
MealType 1───* DailyMenu        (menu text per day: DRAFT or PUBLISHED to employees)
MealPriceHistory: unitPrice (employee pays) + unitCost (company pays the caterer)
```

Full field-level definitions are in [`prisma/schema.prisma`](./prisma/schema.prisma)
— it is the single source of truth and is commented section-by-section.

Key constraints:
- `MealResponse` and `MealConsumption` each have a
  `@@unique([employeeId, mealTypeId, date])` constraint — the database
  itself refuses a duplicate, so a retried network request can never create
  two rows (all writes to these tables use Prisma `upsert`).
- `Settlement` has `@@unique([employeeId, settlementMonth])`.
- `MealPriceHistory` periods are prevented from overlapping in application
  code (`src/lib/pricing.ts#setMealPrice`), inside a transaction.

---

## 7. API Overview

All endpoints return `{ success, message, data? , code? }`. Errors use
appropriate HTTP status codes (`401`, `403`, `404`, `409`, `422`, `500`).

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/login` | Login, sets httpOnly session cookie |
| POST | `/api/auth/logout` | Clears session |
| GET | `/api/auth/me` | Current user |
| GET/POST | `/api/departments` | List / create departments |
| PATCH/DELETE | `/api/departments/:id` | Update / deactivate |
| GET/POST | `/api/employees` | List (search/filter/paginate) / create |
| GET/PATCH | `/api/employees/:id` | View / update / (de)activate |
| GET | `/api/meal-types` | List meal types + current price |
| PATCH | `/api/meal-types/:id` | Enable/disable, cutoff, rules |
| GET/POST | `/api/meal-types/:id/price` | Price history / set new price |
| GET | `/api/meal-response/today` | Today's status for logged-in employee |
| POST | `/api/meal-response` | Submit/modify a response for today or any future date (cutoff enforced per-date) |
| POST | `/api/meal-response/monthly` | "Set Whole Month" bulk plan (skips holidays/weekends/explicit cancellations) |
| GET | `/api/meal-response/range` | Per-day status across a date range, for the "This Month's Plan" list |
| GET/POST | `/api/serving` | Daily roster / bulk mark serving status |
| GET/POST | `/api/payments` | List (search/filter/paginate) / record |
| POST | `/api/payments/:id/void` | Void with required reason |
| GET/POST | `/api/settlement` | Monthly table / recompute |
| GET/POST | `/api/holidays` | List / add calendar exceptions (adding a HOLIDAY cascades: cancels that date's responses & un-charges consumption) |
| DELETE | `/api/holidays/:id` | Remove a calendar exception |
| GET/PATCH | `/api/settings/working-days` | View / set which weekdays count as working days (Super Admin & HR/Admin) |
| POST | `/api/auth/change-password` | Any authenticated account changes its own password |
| GET | `/api/reports/daily` \| `monthly` \| `department` | Report JSON |
| GET | `/api/reports/employee/:id` | Employee bill JSON |
| GET | `/api/export/excel?report=...` | Excel download (daily/monthly/department/employee-bill) |
| GET | `/api/export/pdf?report=...` | PDF download (same report types) |
| GET/POST | `/api/expense-categories` | List / create expense heads (`?includeInactive=true`) |
| PATCH | `/api/expense-categories/:id` | Rename, describe, activate / deactivate a head |
| POST | `/api/expense-categories/defaults` | Load the suggested heads (existing names skipped) |
| GET/POST | `/api/expenses` | List (search / head / month / adjustment / status, paginated, with filtered total) / record an expense |
| PATCH | `/api/expenses/:id` | Edit an expense (only while active and not adjusted) |
| POST | `/api/expenses/:id/void` | Void with a required reason (an adjusted expense must be reverted first) |
| POST | `/api/expenses/adjust` | Mark a batch of pending expenses adjusted by Accounts (voucher ref + date) |
| POST | `/api/expenses/:id/unadjust` | Revert an adjustment (required reason) |
| GET/POST | `/api/expense-funds` | List / record cash received from or returned to Accounts |
| POST | `/api/expense-funds/:id/void` | Void a fund entry (required reason) |
| GET | `/api/expense-summary?month=` | Fund position, month activity and head-wise breakdown |
| GET | `/api/export/excel?report=expenses&month=&categoryId=&adjustment=` (and `/pdf`) | Expenses & funds report (empty `month=` = all time) |
| GET | `/api/catering/plan?mealTypeId=&date=` | HR planner for one day (live count, extras, order, menu) |
| GET | `/api/catering/upcoming?mealTypeId=&from=&days=` | Forecast table for the next days |
| POST | `/api/catering/orders` | Send / re-send the quantity to the caterer (computed server-side) |
| POST | `/api/catering/orders/:id/cancel` | Cancel an order (reason) |
| POST | `/api/catering/orders/:id/confirm` | Caterer confirms (CATERING only) |
| POST | `/api/catering/orders/:id/deliver` | Mark delivered with the actual quantity (caterer; HR on their behalf) |
| GET | `/api/catering/vendor-orders?from=&to=` | Orders as the caterer sees them — quantities only |
| POST | `/api/catering/extras` · `/api/catering/extras/:id/void` | Add / remove guest-recruitment-meeting meals |
| GET/PUT | `/api/catering/menu` | Menus; the caterer saves drafts, HR also publishes / hides |
| GET | `/api/meal-costs?month=` | Employee revenue vs company cost vs subsidy |
| GET/POST | `/api/users` · PATCH `/api/users/:id` · POST `/api/users/:id/reset-password` | Logins, activate / deactivate, password reset (Super Admin) |
| GET | `/api/export/excel?report=catering&month=&mealTypeId=` (and `/pdf`) | Order-vs-delivery statement (HR and caterer) |
| GET | `/api/push/config` | Alarm page data: public key, this employee's settings, device count, cutoffs |
| POST | `/api/push/subscribe` · `/api/push/unsubscribe` | Register / remove this phone for alarms |
| PATCH | `/api/push/preferences` | First alarm, second alarm, every-minute window |
| POST | `/api/push/test` | Send a test alert to the employee's own phones |
| GET/POST | `/api/cron/reminders` | Called every minute by a scheduler (needs `CRON_SECRET`) |
| GET | `/api/audit` | Audit log (Super Admin only) |
| GET | `/api/dashboard/hr` \| `/api/dashboard/employee` | Dashboard summaries |

---

## 8. Local Setup

### Prerequisites
- Node.js 20+
- Docker (optional, for local Postgres) — or any Postgres 14+ instance

### Steps

```bash
# 1. Install dependencies
npm install

# 2. Start a local Postgres (or point DATABASE_URL at one you already have)
docker compose up -d

# 3. Configure environment
cp .env.example .env
# edit .env: set JWT_SECRET to a random string, e.g.
openssl rand -base64 48

# 4. Create the database schema
npm run prisma:migrate -- --name init

# 5. Seed realistic demo data (20 employees, Sep/Oct 2026 price change, etc.)
npm run seed

# 6. Run the app
npm run dev
```

Open http://localhost:3000 — you'll land on `/login`.

**Demo logins (from the seed script):**
| Role | Email | Password |
|---|---|---|
| Super Admin | `superadmin@company.com` | `SuperAdmin@123` |
| HR/Admin | `hr@company.com` | `HrAdmin@123` |
| Employee | any seeded email, e.g. `rahim.islam0@company.com` | `Employee@123` |

> Change every demo password before using this anywhere near real data.

### Meal alarms set-up (one time)

1. **Install the new package** (it is added to `package.json`): run `pnpm install` (or `npm install`) and **commit the updated lockfile** — Vercel refuses a build whose lockfile does not match `package.json`.
2. **Create the alarm keys** once and keep them: `npx web-push generate-vapid-keys`. Put them in your environment (`.env` locally, and Vercel → Project → Settings → Environment Variables):
   ```
   VAPID_PUBLIC_KEY=...
   VAPID_PRIVATE_KEY=...
   VAPID_SUBJECT=mailto:it@yourcompany.com
   CRON_SECRET=<any long random text>
   ```
   Redeploy after adding them. Without the keys the Meal Alarms page says alarms are not set up yet.
3. **Update the database** (adds the three small tables): `npx prisma db push` (works with Neon without a shadow database), or `npx prisma migrate deploy` if you use migrations.
4. **Start the every-minute scheduler.** Vercel's free (Hobby) plan can only run cron once a day, so use a free external scheduler such as **cron-job.org**: create a job that calls `https://YOUR-DOMAIN/api/cron/reminders` **every minute** with the request header `Authorization: Bearer <your CRON_SECRET>` (or, if the service cannot set headers, the URL `https://YOUR-DOMAIN/api/cron/reminders?secret=<your CRON_SECRET>`). On Vercel Pro you can use `vercel.json` crons instead (`"* * * * *"`). Check it with a browser or `curl`: the reply shows how many alerts were sent.
5. Employees open **Meal Alarms**, press *Turn on meal alarms*, allow notifications and press *Send me a test alert*.

Do **not** add a per-minute cron to `vercel.json` on the Hobby plan — Vercel rejects the deployment.

---

### Upgrading an existing install (catering, menus and meal programmes — v1.8)

All changes are additive and existing meals, payments and settlements are untouched (existing meal types keep behaving as today). Copy the new/changed files over your project (**keep your own `prisma/migrations` folder**), then run the same commands as below:

```bash
npx prisma generate
npx prisma migrate dev --name catering_and_meal_programs    # local; commit the generated folder
npx prisma migrate deploy                                   # production, once   (or: npx prisma db push)
```

Then: Settings → check each meal's three choices (Lunch is already caterer + employee pays + per employee) → optionally enter the company cost per meal → Users & Access → add the catering vendor's login → Catering & Menu. Opening Settings creates the **Nasta** meal type if your database does not have it yet.

### Upgrading an existing install (adding the HR Expenses & Funds module)

The module only **adds** 3 tables and 3 enums — nothing existing is changed or dropped, so your meals, payments and settlements are untouched. **Copy the new/changed files over your project (do not replace your `prisma/migrations` folder)**, then:

```bash
npm install                      # nothing new is required, but harmless
npx prisma generate              # regenerate the client with the new models

# A) If you manage the database with migrations (recommended):
npx prisma migrate dev --name add_expense_module     # local database
git add prisma/migrations && git commit -m "Add expense module migration"
npx prisma migrate deploy                            # production database (run once, with the production DATABASE_URL)

# B) If you originally set the database up with `prisma db push`:
npx prisma db push                                   # additive only — safe
```

Then open **Expenses & Funds** in the sidebar and press **Load suggested heads** on the Categories tab (a fresh `npm run seed` also loads the heads plus a small September demo).

---

## 9. Deploying to Vercel (free tier, step by step)

**8.1 — Push this project to GitHub** (Vercel deploys from a Git repo).
```bash
git init
git add .
git commit -m "Initial commit"
git remote add origin <your-empty-github-repo-url>
git push -u origin main
```

**8.2 — Create a free Postgres database.** Vercel's own free Postgres
(via the "Storage" tab, Neon-backed) or https://neon.tech directly both work
with no credit card. Create a database and copy its **pooled** connection
string (it usually looks like
`postgresql://user:pass@ep-xxxx-pooler.region.aws.neon.tech/dbname?sslmode=require`).

**8.3 — Import the project into Vercel.**
1. Go to https://vercel.com/new, sign in with GitHub, select your repo.
2. Framework preset: Vercel auto-detects **Next.js** — leave defaults.
3. Before clicking Deploy, open **Environment Variables** and add:
   - `DATABASE_URL` = the Neon/Vercel Postgres connection string from 8.2
   - `JWT_SECRET` = a long random string (`openssl rand -base64 48`)
   - `ORG_TIMEZONE` = `Asia/Dhaka` (or your org's timezone)
   - `CURRENCY_SYMBOL` = `৳`
4. Click **Deploy**.

**8.4 — Run the migration against the production database** (one-time, from
your own machine — Vercel doesn't run migrations automatically):
```bash
# In your local .env, temporarily point DATABASE_URL at the SAME
# Neon/Vercel Postgres URL from step 8.2, then:
npm run prisma:deploy
npm run seed          # optional — only if you want demo data in production
```

**8.5 — Done.** Your app is live at `https://<project>.vercel.app`. Every
subsequent `git push` to `main` redeploys automatically.

**Notes for the free tier:**
- Vercel's Hobby (free) plan is sufficient for this app's traffic (150–500
  employees). Serverless function execution time and Postgres connection
  limits are the two things to watch as you scale — Prisma's connection
  pooling via the "pooled" Neon URL handles this correctly.
- PDFKit/ExcelJS run fine in Vercel's Node.js serverless runtime (already
  configured via `serverComponentsExternalPackages` in `next.config.js`).

---

## 10. Project Structure

```
prisma/
  schema.prisma        — full data model (see comments per section)
  seed.ts               — demo data generator
src/
  lib/
    db.ts                — Prisma client singleton
    auth.ts              — JWT session, password hashing
    dates.ts              — timezone-aware date helpers, cutoff logic
    api.ts                — requireRole/ApiError/withRoute helpers
    audit.ts              — audit log writer
    pricing.ts            — price history logic (the "never overlap" rule)
    consumption.ts        — serving status → charge calculation
    settlement.ts         — the monthly settlement accounting engine
    reports.ts            — shared report-data functions (used by UI + export)
    validation.ts         — all zod input schemas
    export/excel.ts, pdf.ts — what goes on each report
    export/excelLayout.ts  — Excel look & feel (widths, borders, number formats, freeze, print)
    export/pdfLayout.ts    — PDF layout engine (stat boxes, auto-width tables, pagination)
    brand.ts               — company name, logo (base64), footer credit — edit here to rebrand
    reminders.ts           — meal alarms: who gets an alert now, and sending it (Web Push)
    employeeCalendar.ts   — one employee's month as a calendar (answers, served, holidays, menus)
    catering.ts            — catering orders, extra meals, menus
    mealPrograms.ts        — meal-type defaults (Lunch, Nasta, ...)
    mealCosts.ts           — meal cost & subsidy report
    expenses.ts            — HR expenses & funds: cash-in-hand / adjusted / pending math, report data
    expenseDefaults.ts     — suggested expense heads (used by the one-click loader and the seed)
  components/            — Shell, SearchableSelect, DataTable bits, etc.
  app/
    login/, dashboard/, my-meals/        — employee-facing pages
    admin/                                — HR/Admin/Super-Admin pages
    api/                                  — all backend route handlers
```

---

## 11. Troubleshooting

- **"Cannot find module '@prisma/client'"** — run `npm install` then
  `npx prisma generate` (also runs automatically via `postinstall`).
- **"No meal price is configured for this date"** — an admin must add a
  price under Settings → Meal Pricing before any serving status can be
  marked `SERVED`/`EXTRA` for that date.
- **Cutoff seems off by a few hours** — check `ORG_TIMEZONE` in `.env`;
  all cutoff/holiday logic is anchored to that timezone, not server local
  time or UTC.
- **Prisma decimal math looks like `"100.00"` strings in the API** — this is
  expected; `Decimal` fields serialize as strings over JSON so no precision
  is lost. The frontend calls `Number(...)` before formatting for display.

---

## 12. Security Checklist Before Going Live

- [ ] Rotate `JWT_SECRET` and every seeded demo password
- [ ] Put the app behind HTTPS (Vercel does this by default)
- [ ] Restrict the Postgres instance to accept connections only from Vercel
- [ ] Review `src/lib/api.ts#requireRole` usage on any new route you add —
      every route must call it; there is no global middleware gate
- [ ] Set up regular Postgres backups (Neon/Vercel Postgres both offer this
      on paid tiers; export critical tables periodically otherwise)
