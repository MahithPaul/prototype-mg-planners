# MG Planners ERP – Phase 1 clickable prototype

Milestone 1 prototype for the UI/UX review (proposal MGP/ERP/2026/001).

## Run it

Open `index.html` in Chrome, Edge or Safari. No server, build step or internet connection is needed.

Sign in with username `admin` and password `demo123`. This build is admin-only: the other roles exist as people assigned to projects but cannot sign in, and Reports and the guided demo are hidden. To turn them back on, set `ADMIN_ONLY` / `HIDE_REPORTS` to `false` in `js/app.js`.

**Reset demo data** (sidebar) restores the original data after a review session.

## Data

`js/data.js` is generated from the client's own `Kristurajapuram.xlsx` (not included in this repository):

```
python tools/build_seed.py path/to/Kristurajapuram.xlsx js/data.js
```

- The EXP sheet supplies 215 real rows. They are classified into material receipts, labour, expenses and contractor bills, each with a payment.
- The `sft` sheet supplies funds received (₹30.2 L), weekly labour rates (mason ₹1,000, helper ₹800) and the Nagaraju weekly breakdown.
- `Sheet2` and `Sheet3` supply the electrician (Anji) and painter balances.
- The MASTER sheet supplies the pending-works list. The "Cost per Sq Ft" report rebuilds the sheet automatically.
- Rows that mention "sir house" belong to the Sir House project.
- Projects named **Sample** are illustrative only.
- The Paid From accounts for past entries are inferred, and opening balances are balancing figures.

Everything entered during a demo is saved in the browser's localStorage only.

## What's simulated

There is no backend, no real authentication and no email. Excel export downloads a CSV, and PDF export uses the browser's print dialog. Uploaded photos are compressed and kept in the browser.

## Structure

```
index.html            entry page
css/styles.css        design system (brand indigo #13007C + gold #D09514)
js/store.js           data, permissions (proposal §3), posting rules, workflow actions
js/ui.js              formatting, icons, charts, modals, photo capture, CSV export
js/app.js             router, login, role-based shell, notifications, guided demo
js/views-*.js         dashboard & approvals, site entry, materials/labour/expenses,
                      vendors & bank/cash, projects & budget, reports & admin
tools/build_seed.py   Excel → data.js generator
```
