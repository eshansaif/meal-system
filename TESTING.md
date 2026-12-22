# Manual QA Checklist

No automated test suite was written in this delivery (see README §2). This
checklist covers the same scenarios the spec asked to be tested — run
through it after any change to `src/lib/pricing.ts`, `consumption.ts`,
`settlement.ts`, or the meal-response cutoff logic, since those four files
carry all the financial correctness.

## Auth & Authorization
- [ ] Login with each of the three seeded roles; confirm each lands on the
      correct home page (`/admin/dashboard` vs `/dashboard`)
- [ ] Log in as Employee, try to open `/admin/employees` directly by URL —
      should redirect to `/dashboard`
- [ ] Call `GET /api/employees` with an employee's session cookie via curl —
      should get `403 FORBIDDEN`, not data
- [ ] Deactivate a user (via Employee status), confirm they can no longer
      log in, but their historical meal/payment rows still appear in reports

## Meal Response & Cutoff
- [ ] As an employee, submit "Taking" before cutoff — confirm it saves
- [ ] Change your system clock (or temporarily set a meal type's
      `cutoffTime` to a minute from now), wait, then try to change the
      response — should return `409 CUTOFF_PASSED`
- [ ] Submit the same response twice in a row (simulating a network retry)
      — confirm no duplicate row is created (check `MealResponse` table —
      the `@@unique` constraint plus `upsert` guarantees this)
- [ ] Add a holiday for today via Settings, confirm the employee dashboard
      shows "holiday — no response required" and blocks submission

## Serving & Charges
- [ ] Mark an employee `SERVED` for a date with no price configured — should
      fail with `NO_PRICE_CONFIGURED` (409)
- [ ] Configure a price, mark `SERVED` — confirm `chargeAmount` equals the
      configured unit price, and `unitPriceApplied`/`priceHistoryId` are set
- [ ] Mark the same employee `NOT_SERVED` afterward — confirm `chargeAmount`
      resets to 0 and `isChargeable` becomes false
- [ ] Bulk-select 5 employees, mark all `SERVED` — confirm all 5 update and
      their settlement snapshots recompute (check the Settlement page)

## Price History (the "never rewrite the past" rule)
- [ ] With Sep priced at 100 and Oct at 110 (seeded data), pull up an
      employee's September bill — confirm every September row shows ৳100,
      even after you view/change the October price
- [ ] Try to add a new price period starting on a date that already falls
      inside an existing active period — should still succeed but close the
      old period the day before; verify no gap or overlap in
      `MealPriceHistory` (query the table directly to check date ranges)

## Payments & Settlement
- [ ] Record a payment equal to an employee's meal cost — status → `PAID`
- [ ] Record a partial payment — status → `PARTIALLY_PAID`, outstanding > 0
- [ ] Record zero payments — status → `UNPAID`
- [ ] Record a payment larger than the cost — status → `OVERPAID`, `credit`
      > 0, `outstanding` = 0 (never negative)
- [ ] Void a payment, confirm settlement recomputes back to the pre-payment
      state, and the payment row still exists with `status = VOIDED` and a
      reason
- [ ] Carry an outstanding balance from September into October (don't pay it
      off), confirm October's `previousOutstanding` reflects it correctly

## Reports & Export
- [ ] Compare the on-screen Monthly Report totals to the downloaded Excel
      and PDF for the same month — all three must match exactly (they share
      `src/lib/reports.ts`)
- [ ] Download an employee's bill as an employee (not HR) — confirm you can
      only fetch your own `employeeId`, not someone else's (`403` otherwise)
- [ ] Export the Daily catering sheet, confirm "Expected Meals" matches the
      HR dashboard's "Expected Meals" for the same date

## Search / Filter / Pagination
- [ ] On Employees, Payments, and Daily Roster pages: search by partial
      name, by employee code, and by email — confirm case-insensitive match
- [ ] Set page size boundaries (first page, last page) and confirm the
      "Showing X–Y of Z" text is accurate
- [ ] Combine two filters at once (e.g. department + payment status) and
      confirm both apply together, not just the last one changed

## Monthly Planning & Working Days
- [ ] As an employee, tap "Set Whole Month" — confirm every remaining
      working day this month becomes `TAKING`, and weekends/holidays are
      skipped
- [ ] After planning the month, cancel one specific future day from the
      list — confirm only that day changes to `NOT_TAKING`, the rest stay
      `TAKING`
- [ ] Try to cancel a day that's already past its cutoff (e.g. today after
      cutoff) — the row should show "Locked" with no action available
- [ ] As Super Admin, change the working-days pattern (e.g. remove
      Thursday) — confirm "Set Whole Month" no longer plans Thursdays
- [ ] As Super Admin, add a Holiday for a date that already has `TAKING`
      responses and a `SERVED` consumption recorded — confirm those
      responses flip to `NOT_TAKING`/locked, the consumption is `CANCELLED`
      with `chargeAmount` reset to 0, and the employee's settlement for that
      month recomputes to reflect the removed charge

## Password Change & Roles Without a Portal
- [ ] Change your own password with the correct current password — confirm
      login works with the new one and fails with the old one
- [ ] Try changing password with a wrong current password — confirm a clear
      `401 INVALID_CURRENT_PASSWORD` and no change happens
- [ ] As HR (not Super Admin), open `/admin/calendar` — confirm it loads
      (this moved out of the Super-Admin-only Settings page) and that HR can
      both set working days and add/remove holidays
- [ ] As HR, confirm `/admin/settings` and `/admin/audit` are NOT in the
      sidebar and redirect away if visited directly by URL

## Meal alarms
- [ ] Without the keys set, the **Meal Alarms** page says "not set up on the server yet"; after adding `VAPID_*` + `CRON_SECRET` and redeploying it lets you switch alarms on
- [ ] Android (installed app): *Turn on meal alarms* → allow notifications → **Send me a test alert** — a notification arrives with the logo and two buttons (Yes / No)
- [ ] `curl -H "Authorization: Bearer <CRON_SECRET>" https://YOUR-DOMAIN/api/cron/reminders` returns JSON; without the header it returns 401
- [ ] Set the lunch cutoff a few minutes ahead and do **not** answer: alarm 1, then alarm 2, then an alert **every minute** in the last minutes (the same notification re-rings); nothing after the cutoff
- [ ] Tap **✅ Yes** (or ✖ No) on the notification — "Marked as taking" appears, the answer shows on the Today page, and **no further alarms** arrive
- [ ] Answering inside the app also stops the alarms; an employee who already answered never gets one
- [ ] Change the schedule on the Meal Alarms page (first alarm 20, second 5, every minute off) — the preview sentence updates and the alarms follow it
- [ ] Android Settings → Apps → Smile Meals → Notifications → Sound: pick an alarm tone, press the test alert — it rings with that tone
- [ ] Turning alarms off on the phone stops them; a phone that uninstalled the app disappears from the registered devices after the next attempt
- [ ] No alarms on holidays / off days

## Phone app, calendar and mobile layout
- [ ] On Android Chrome open the live URL: the **Install Smile Meals** banner appears; tap Install — an icon with the company logo is added and the app opens full-screen (no browser bar)
- [ ] iPhone Safari: the banner shows the Share → Add to Home Screen steps; after adding, the app opens full-screen
- [ ] After installing, the banner no longer appears; "Not now" hides it for a week
- [ ] Switch the phone to airplane mode and open the installed app: the friendly **You are offline** page appears (and no old meal or payment data is shown)
- [ ] Chrome DevTools → Lighthouse → "Progressive Web App" (or Application → Manifest): no installability errors; Application → Service Workers shows `sw.js` active
- [ ] Employee: **Calendar** tab shows the month; holidays and off days are coloured; a day you were served is green; tapping a day shows the details and menu; Take / Cancel works on an unlocked day and the grid updates; locked days show the locked note
- [ ] Calendar / List switch shows the same month as a list; month arrows work; **Today** returns to the current month
- [ ] Phone width (360–430px): top bar shows the page title, bottom bar shows Today / Calendar / My Meals + More (HR: Home / Roster / Payments / Catering + More); the page is never hidden behind the bottom bar
- [ ] Open any dialog (add payment, add expense, confirm) on a phone — it slides up as a bottom sheet; tables (payments, employees, settlement…) appear as labelled cards, with no sideways scrolling
- [ ] Every page shows a skeleton immediately when navigating (throttle the network in DevTools to see it); no page is blank while loading
- [ ] Desktop: layout, sidebar and tables look exactly as before

## Meal programmes, catering and menus
- [ ] Settings: each meal shows its three choices; press **Free, bought in bulk** on Nasta — the sentence at the top of the card updates; Lunch still reads "Ordered from the caterer · employees respond · employee pays ৳X"
- [ ] Set a company cost on a price period — the history table shows "Company carries" (amount and %); a Free meal hides the employee-price field
- [ ] A **Free** meal marked Served creates no charge and does not appear in Settlement / the employee Monthly report; a Paid meal still charges as before
- [ ] Users & Access: add a Catering login, log in as it — you land on Orders & Delivery and see **no** employees, payments, prices or reports (try `/admin/dashboard` — it redirects away)
- [ ] Reset a password from Users & Access — the old password stops working, the new one works; deactivating yourself or the last Super Admin is refused
- [ ] Catering & Menu: pick a day — "Employees taking" matches the Daily Roster; add Extra meals (guest 3) — Total to order = employees + 3
- [ ] **Send to caterer** — the vendor portal shows the quantity; add 2 more extras — the planner warns "quantity changed", re-send, the vendor sees "revised from X" and must confirm again
- [ ] Vendor: Confirm, then **Mark delivered** with a smaller quantity — it is flagged short; HR sees ordered / delivered / served side by side; a delivered order cannot be re-sent or cancelled
- [ ] Menu: the vendor saves a menu — employees do **not** see it; HR presses **Save & show to employees** — it appears on the employee's Today card and monthly plan; the vendor can no longer edit it; **Hide** removes it from employees
- [ ] Employee view: Free meals show "Free for employees", paid meals "You pay ৳X"; with two enabled meals the dashboard shows one card per meal
- [ ] Meal Costs & Subsidy: employee revenue, company cost (orders × company rate, or the linked expense head) and subsidy add up; a meal without a cost shows the hint instead of a wrong zero
- [ ] Catering statement (Excel / PDF) is available to HR and to the vendor and shows quantities only

## Report downloads (Excel + PDF)
- [ ] Download the **Monthly** report as Excel: no column text touches the next column, numbers are right-aligned with 2 decimals, the header row stays visible while scrolling, filter arrows work, the Total row is highlighted
- [ ] In Excel click a money cell — it is a real number (SUM / sort work), and a date cell is a real date
- [ ] Download the **Monthly** report as PDF: landscape, summary boxes on top, all 14 columns aligned, numbers right-aligned, status words coloured, header repeats on page 2, "Page x of y" and the credit lines on every page
- [ ] **Daily** report (Excel + PDF): totals plus the employee roster with Response / Serving / Charge, and the roster totals match the summary
- [ ] **Employee statement** and **Department** reports: boxes and tables line up, totals correct
- [ ] **Expenses** report: head-wise table, expense list (long descriptions wrap), funds list; totals match the screen
- [ ] No Taka symbol anywhere in a PDF; money headings say "(Tk)"; the logo shows at the top

## HR Expenses & Funds
- [ ] As HR, open **Expenses & Funds** — an employee login must not see it in the sidebar and `/admin/expenses` must redirect them away
- [ ] On the Categories tab press **Load suggested heads**; press it again — no duplicates are created
- [ ] Add a head named like an existing one in different letter case — rejected as a duplicate
- [ ] Funds tab: record **Took cash from Accounts** ৳20,000 — *Taken from Accounts* and *Cash in Hand* both show ৳20,000 immediately (summary cards refresh without a reload)
- [ ] Record an expense ৳1,000 under a head — *Total Spent* ৳1,000, *Pending Adjustment* ৳1,000, *Cash in Hand* ৳19,000, and the head-wise table lists that head
- [ ] Try an expense dated tomorrow — rejected ("cannot be in the future"); try ৳10.555 — rejected (2 decimals max)
- [ ] Edit the pending expense (amount, place, bill no) — saved; the head-wise table and cards update
- [ ] Select two pending expenses → **Mark as Adjusted** with a voucher ref — both show *Adjusted* with the ref and date; *Adjusted* + *Pending* always equals *Total Spent*
- [ ] An adjusted expense has no Edit / Void button; **Revert** needs a reason and sends it back to Pending (ref cleared)
- [ ] Void a pending expense with a reason — it disappears from totals, still visible under Record status = Voided with the reason
- [ ] Funds tab: try to **return** more than Cash in Hand — rejected; return a valid amount — *Returned* and *Cash in Hand* update
- [ ] Spend more than was received — *Cash in Hand* turns red and the "Accounts owes you" notice appears
- [ ] Month picker: switching month changes the month strip and head-wise table but not the all-time cards; **All months** shows every entry
- [ ] Export Excel and PDF for a month with a head filter — the expense list respects the filter, the logo and footer credit are present, and the totals match the screen
- [ ] Super Admin Audit Log shows EXPENSE_CREATE / UPDATE / VOID / ADJUST / UNADJUST, FUND_RECEIVED / RETURNED / VOID, EXPENSE_CATEGORY_* with the reasons

## Edge Cases (spec §53)
- [ ] Employee with zero meal history this month — dashboard/bill should
      show zeros, not crash
- [ ] Department with zero employees — Department Report should simply omit
      it, not error
- [ ] Two admins mark the same employee `SERVED` then `NOT_SERVED` in quick
      succession — final state should be whichever request completed last
      (Prisma upsert is atomic per row; no partial writes)
