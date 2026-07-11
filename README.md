# Purchase Expense Analyzer

Frappe custom app containing a separate Desk Page:

- Page title: Purchase Expense Analyzer
- Route: purchase-expense-analyzer
- Module: Accounts

## Install

Copy this `purchase_expense_analyzer` folder into your bench apps directory, then run:

```bash
cd /path/to/frappe-bench
bench setup requirements
bench --site app.duxdigitech.in install-app purchase_expense_analyzer
bench --site app.duxdigitech.in clear-cache
bench restart
```

Open:

```text
https://app.duxdigitech.in/app/purchase-expense-analyzer
```

## Development Install

If you want to install from a git repository instead:

```bash
cd /path/to/frappe-bench
bench get-app /path/to/purchase_expense_analyzer
bench --site app.duxdigitech.in install-app purchase_expense_analyzer
bench --site app.duxdigitech.in clear-cache
bench restart
```

## Manual Test Cases

1. Company = DUX Digitech, Financial Year = 2025-2026, Search = pencil, Fuzzy OFF. Expected: only exact `PENCIL`.
2. Search = pencil, Fuzzy ON. Expected: all matching active pencil items, limited to 200.
3. Click selected item row. Expected: right drawer opens with Purchase Receipt entries for that item.
4. Click expense row. Expected: right drawer opens with Purchase Receipt entries for that expense account.
5. Check Selected Item Stock Detail. Expected: stock from Bin, warehouse-wise.
6. Click Create Journal Entry. Expected: modal opens with close, Back, and fixed Save / Create Journal Entry footer.
7. Select Stationery Expense and enter 10000. Expected: draft Journal Entry is created with debit to Capital Account and credit to selected expense account.
8. Save without selecting an expense row. Expected: validation error.
9. Enter adjustment greater than purchase amount. Expected: validation error.
10. After Journal Entry creation. Expected: routed to the created Journal Entry form.
