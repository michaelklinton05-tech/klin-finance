# Klin Finance: Michael Klin's Personal Finance & Expense Tracker

A personal finance dashboard built with HTML, CSS and vanilla JavaScript. It tracks income, expenses, budgets and spending habits in Nigerian Naira (₦). Charts use Chart.js, and all data is saved in the browser's Local Storage.

## Project structure

```
index.html   Page layout: sidebar, five views, transaction form, confirm dialog
style.css    Design tokens (light/dark), components, responsive breakpoints
script.js    App logic, organised into numbered sections:
             1 Config & categories   2 Utilities        3 State & storage
             4 Finance calculations  5 Toasts & dialogs 6 Charts
             7 Navigation & theme    8 Dashboard        9 Transactions
             10 Add/edit/delete      11 Budgets         12 Analytics
             13 Settings & import/export                14 Events   15 Boot
```

## Running it locally

There's no build step. You need an internet connection the first time so the Chart.js, Lucide icon and Google Font files can load from their CDNs.

**Option A: open the file.** Double-click `index.html`.

**Option B: run a local server (recommended).** From this folder, run one of these:

```powershell
python -m http.server 5500
```

```powershell
npx serve .
```

Then open http://localhost:5500 (or the address `serve` prints).

To try every feature with realistic data, click **Load demo data** on the dashboard or in Settings. Demo data is added alongside your own entries and tagged, so **Remove demo data** (in the banner at the top or in Settings) takes out only the demo, with an Undo. Sample budgets are only added if you have none, and they're removed with the demo unless you've edited them.

## Features

- **Dashboard:** total balance, total income, total expenses, this month's savings with month-over-month changes, 6-month income vs expense chart, expense doughnut, cumulative spending (this month vs last month), activity stats with a 7-day spending chart, recent transactions and a budget snapshot.
- **Transactions:** add, edit and delete, with a confirmation dialog and an Undo button after deleting. You can search, filter by type, category and date range, sort, page through results and export the filtered list to CSV.
- **Analytics:** 3M / 6M / 12M / YTD / All-time / custom date ranges. Includes KPIs, a monthly income and expense bar chart, a category doughnut, weekly spending, a savings trend line and a ranked category table.
- **Budgets:** an overall monthly limit (progress ring, money left, safe daily spend) plus per-category limits. Warnings appear at 80%, and over-budget alerts show on the budgets page, in a sidebar badge and as a notice after you save an expense.
- **Settings:** display name, light/dark/system theme, CSV export, JSON backup and restore, demo data and "delete all".
- **Validation:** amounts must be positive with at most 2 decimal places (commas are allowed). The category must match the type. Dates can't be in the future. Descriptions are capped at 80 characters.

## Calculation rules

- Total Balance = Total Income − Total Expenses
- Savings = Income − Expenses (the dashboard card shows the current month)
- Budget Remaining = Budget Limit − Actual Expenses (for the selected month)

Totals are added up in kobo (whole numbers) so decimal amounts don't pick up rounding errors. Dates are stored as local `YYYY-MM-DD` strings, so filtering by month and date range isn't affected by time zones.
