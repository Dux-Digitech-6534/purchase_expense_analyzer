import frappe
from frappe import _
from frappe.utils import cint, flt, getdate, nowdate


NOT_MAPPED = "Not Mapped"


def _has_field(doctype, fieldname):
	try:
		return bool(frappe.db.has_column(doctype, fieldname))
	except Exception:
		return bool(frappe.get_meta(doctype).has_field(fieldname))


def _table_exists(doctype):
	try:
		return bool(frappe.db.table_exists(doctype))
	except Exception:
		return frappe.db.exists("DocType", doctype)


def _require_permission(doctype, permtype):
	if not frappe.has_permission(doctype, permtype):
		frappe.throw(
			_("You do not have {0} permission for {1}.").format(_(permtype), _(doctype)),
			frappe.PermissionError,
		)


def _debug_source_log(source, company, financial_year, start_date, end_date, item_code, row_count, total_amount):
	frappe.logger("purchase_expense_analyzer").info(
		{
			"source": source,
			"company": company,
			"financial_year": financial_year,
			"from_date": str(start_date) if start_date else "",
			"to_date": str(end_date) if end_date else "",
			"item_code": item_code,
			"returned_row_count": cint(row_count),
			"total_amount": flt(total_amount, 2),
		}
	)


def _validate_company(company):
	company = (company or "").strip()
	if not company:
		frappe.throw(_("Company is required."))
	if not frappe.db.exists("Company", company):
		frappe.throw(_("Company {0} does not exist.").format(frappe.bold(company)))
	return company


def _get_fiscal_year_dates(financial_year):
	financial_year = (financial_year or "").strip()
	if not financial_year:
		frappe.throw(_("Financial Year is required."))

	fy = frappe.db.get_value(
		"Fiscal Year",
		financial_year,
		["year_start_date", "year_end_date"],
		as_dict=True,
	)
	if not fy:
		frappe.throw(_("Fiscal Year {0} does not exist.").format(frappe.bold(financial_year)))
	if not fy.year_start_date or not fy.year_end_date:
		frappe.throw(_("Fiscal Year {0} is missing start or end date.").format(frappe.bold(financial_year)))

	return getdate(fy.year_start_date), getdate(fy.year_end_date)


def _parse_items(items):
	if isinstance(items, str):
		items = frappe.parse_json(items) if items else []

	if not items:
		return []

	item_codes = []
	for item in items:
		if isinstance(item, dict):
			code = item.get("item_code") or item.get("name")
		else:
			code = item
		code = (code or "").strip()
		if code and code not in item_codes:
			item_codes.append(code)

	return item_codes


def _parse_accounts(accounts):
	if isinstance(accounts, str):
		accounts = frappe.parse_json(accounts) if accounts else []

	if not accounts:
		return []

	result = []
	for account in accounts:
		account = (account or "").strip()
		if account and account not in result:
			result.append(account)

	return result


@frappe.whitelist()
def get_companies():
	_require_permission("Company", "read")
	default_company = frappe.defaults.get_user_default("Company")
	rows = frappe.get_all(
		"Company",
		fields=["name", "company_name"],
		order_by="name asc",
	)
	return [
		{
			"name": row.name,
			"label": row.company_name or row.name,
			"is_default": row.name == default_company,
		}
		for row in rows
	]


@frappe.whitelist()
def get_fiscal_years():
	_require_permission("Fiscal Year", "read")
	today = getdate(nowdate())
	rows = frappe.get_all(
		"Fiscal Year",
		fields=["name", "year_start_date", "year_end_date"],
		order_by="year_start_date desc",
		limit_page_length=50,
	)
	return [
		{
			"name": row.name,
			"label": row.name,
			"is_default": bool(row.year_start_date and row.year_end_date and getdate(row.year_start_date) <= today <= getdate(row.year_end_date)),
		}
		for row in rows
	]


def _get_item_default_expense_account(item_code, company):
	if not _table_exists("Item Default") or not _has_field("Item Default", "expense_account"):
		return None

	return frappe.db.get_value(
		"Item Default",
		{
			"parent": item_code,
			"parenttype": "Item",
			"company": company,
		},
		"expense_account",
	)


def _get_item_group_default_expense_account(item_group, company):
	if not item_group:
		return None

	if _table_exists("Item Default") and _has_field("Item Default", "expense_account"):
		account = frappe.db.get_value(
			"Item Default",
			{
				"parent": item_group,
				"parenttype": "Item Group",
				"company": company,
			},
			"expense_account",
		)
		if account:
			return account

	for fieldname in ("expense_account", "default_expense_account"):
		if _has_field("Item Group", fieldname):
			account = frappe.db.get_value("Item Group", item_group, fieldname)
			if account:
				return account

	return None


def _get_company_default_expense_account(company):
	for fieldname in ("default_expense_account",):
		if _has_field("Company", fieldname):
			account = frappe.db.get_value("Company", company, fieldname)
			if account:
				return account
	return None


def _resolve_expense_account(row, company, cache):
	if row.get("expense_account"):
		return row.get("expense_account")

	item_code = row.get("item_code")
	item_group = row.get("item_group")
	cache_key = (item_code, item_group, company)
	if cache_key in cache:
		return cache[cache_key]

	account = (
		_get_item_default_expense_account(item_code, company)
		or _get_item_group_default_expense_account(item_group, company)
		or _get_company_default_expense_account(company)
		or NOT_MAPPED
	)
	cache[cache_key] = account
	return account


def _pr_item_field(fieldname, fallback="NULL"):
	return f"pri.`{fieldname}`" if _has_field("Purchase Receipt Item", fieldname) else fallback


def _pr_field(fieldname, fallback="NULL"):
	return f"pr.`{fieldname}`" if _has_field("Purchase Receipt", fieldname) else fallback


def _se_field(fieldname, fallback="NULL"):
	return f"se.`{fieldname}`" if _has_field("Stock Entry", fieldname) else fallback


def _sed_field(fieldname, fallback="NULL"):
	return f"sed.`{fieldname}`" if _has_field("Stock Entry Detail", fieldname) else fallback


def _fetch_purchase_receipt_rows(company, financial_year, item_codes, item_code=None, item_group=None):
	company = _validate_company(company)
	start_date, end_date = _get_fiscal_year_dates(financial_year)
	item_codes = _parse_items(item_codes)
	if not item_codes:
		return []

	conditions = [
		"pr.docstatus = 1",
		"pr.company = %(company)s",
		"pr.posting_date BETWEEN %(start_date)s AND %(end_date)s",
		"pri.item_code IN %(item_codes)s",
	]
	params = {
		"company": company,
		"start_date": start_date,
		"end_date": end_date,
		"item_codes": tuple(item_codes),
	}

	if item_code:
		conditions.append("pri.item_code = %(item_code)s")
		params["item_code"] = item_code

	if item_group:
		conditions.append("pri.item_group = %(item_group)s")
		params["item_group"] = item_group

	expense_expr = _pr_item_field("expense_account")
	warehouse_expr = _pr_item_field("warehouse")
	rate_expr = _pr_item_field("rate", _pr_item_field("base_rate", "0"))
	amount_expr = _pr_item_field("amount", _pr_item_field("base_amount", "0"))
	status_expr = _pr_field("status", "'Submitted'")

	rows = frappe.db.sql(
		f"""
		SELECT
			pr.name AS purchase_receipt,
			pr.posting_date,
			pr.supplier,
			pri.item_code,
			pri.item_name,
			pri.item_group,
			{warehouse_expr} AS warehouse,
			pri.qty,
			{rate_expr} AS rate,
			{amount_expr} AS amount,
			{expense_expr} AS expense_account,
			{status_expr} AS status
		FROM `tabPurchase Receipt` pr
		INNER JOIN `tabPurchase Receipt Item` pri
			ON pri.parent = pr.name
			AND pri.parenttype = 'Purchase Receipt'
		WHERE {" AND ".join(conditions)}
		ORDER BY pr.posting_date DESC, pr.name DESC, pri.idx ASC
		""",
		params,
		as_dict=True,
	)

	cache = {}
	for row in rows:
		row.expense_account = _resolve_expense_account(row, company, cache)
		row.posting_date = str(row.posting_date) if row.posting_date else ""
		row.qty = flt(row.qty)
		row.rate = flt(row.rate)
		row.amount = flt(row.amount)
		row.status = row.status or "Submitted"

	return rows


def _fetch_purchase_invoice_rows(company, financial_year, item_codes, item_code=None, item_group=None):
	company = _validate_company(company)
	start_date, end_date = _get_fiscal_year_dates(financial_year)
	item_codes = _parse_items(item_codes)
	if not item_codes or not _table_exists("Purchase Invoice") or not _table_exists("Purchase Invoice Item"):
		return []

	conditions = [
		"pi.docstatus = 1",
		"pi.company = %(company)s",
		"pi.posting_date BETWEEN %(start_date)s AND %(end_date)s",
		"pii.item_code IN %(item_codes)s",
	]
	params = {
		"company": company,
		"start_date": start_date,
		"end_date": end_date,
		"item_codes": tuple(item_codes),
	}
	if item_code:
		conditions.append("pii.item_code = %(item_code)s")
		params["item_code"] = item_code
	if item_group:
		conditions.append("pii.item_group = %(item_group)s")
		params["item_group"] = item_group

	rate_expr = "pii.`rate`" if _has_field("Purchase Invoice Item", "rate") else ("pii.`base_rate`" if _has_field("Purchase Invoice Item", "base_rate") else "0")
	amount_expr = "pii.`amount`" if _has_field("Purchase Invoice Item", "amount") else ("pii.`base_amount`" if _has_field("Purchase Invoice Item", "base_amount") else "0")
	item_group_expr = "pii.`item_group`" if _has_field("Purchase Invoice Item", "item_group") else "item.item_group"
	supplier_expr = "pi.`supplier`" if _has_field("Purchase Invoice", "supplier") else "''"

	rows = frappe.db.sql(
		f"""
		SELECT
			pi.name AS purchase_invoice,
			pi.posting_date,
			{supplier_expr} AS supplier,
			pii.item_code,
			pii.item_name,
			{item_group_expr} AS item_group,
			pii.qty,
			{rate_expr} AS rate,
			{amount_expr} AS amount
		FROM `tabPurchase Invoice` pi
		INNER JOIN `tabPurchase Invoice Item` pii
			ON pii.parent = pi.name
			AND pii.parenttype = 'Purchase Invoice'
		LEFT JOIN `tabItem` item
			ON item.name = pii.item_code
		WHERE {" AND ".join(conditions)}
		ORDER BY pi.posting_date DESC, pi.name DESC, pii.idx ASC
		""",
		params,
		as_dict=True,
	)
	for row in rows:
		row.posting_date = str(row.posting_date) if row.posting_date else ""
		row.qty = flt(row.qty)
		row.rate = flt(row.rate)
		row.amount = flt(row.amount)
	return rows


def _fetch_stock_entry_rows(company, financial_year, item_codes, item_code=None, item_group=None):
	company = _validate_company(company)
	start_date, end_date = _get_fiscal_year_dates(financial_year)
	item_codes = _parse_items(item_codes)
	if not item_codes:
		return []

	conditions = [
		"se.docstatus = 1",
		"se.company = %(company)s",
		"se.posting_date BETWEEN %(start_date)s AND %(end_date)s",
		"sed.item_code IN %(item_codes)s",
	]
	params = {
		"company": company,
		"start_date": start_date,
		"end_date": end_date,
		"item_codes": tuple(item_codes),
	}

	if item_code:
		conditions.append("sed.item_code = %(item_code)s")
		params["item_code"] = item_code

	if item_group:
		conditions.append("sed.item_group = %(item_group)s")
		params["item_group"] = item_group

	expense_expr = _sed_field("expense_account", _se_field("difference_account"))
	amount_expr = _sed_field("basic_amount", _sed_field("amount", "0"))
	rate_expr = _sed_field("basic_rate", _sed_field("rate", "0"))
	se_type_expr = _se_field("stock_entry_type", "se.purpose")
	s_warehouse_expr = _sed_field("s_warehouse")
	t_warehouse_expr = _sed_field("t_warehouse")

	rows = frappe.db.sql(
		f"""
		SELECT
			se.name AS stock_entry,
			se.posting_date,
			{se_type_expr} AS stock_entry_type,
			se.purpose,
			{_se_field("difference_account")} AS difference_account,
			sed.item_code,
			sed.item_name,
			sed.item_group,
			sed.qty,
			{rate_expr} AS basic_rate,
			{amount_expr} AS basic_amount,
			{expense_expr} AS expense_account,
			{s_warehouse_expr} AS s_warehouse,
			{t_warehouse_expr} AS t_warehouse
		FROM `tabStock Entry` se
		INNER JOIN `tabStock Entry Detail` sed
			ON sed.parent = se.name
			AND sed.parenttype = 'Stock Entry'
		WHERE {" AND ".join(conditions)}
		ORDER BY se.posting_date DESC, se.name DESC, sed.idx ASC
		""",
		params,
		as_dict=True,
	)

	cache = {}
	for row in rows:
		row.expense_account = _resolve_expense_account(row, company, cache)
		row.posting_date = str(row.posting_date) if row.posting_date else ""
		row.qty = flt(row.qty)
		row.basic_rate = flt(row.basic_rate)
		row.basic_amount = flt(row.basic_amount)

	return rows


@frappe.whitelist()
def search_items(query=None, fuzzy=0):
	_require_permission("Item", "read")

	query = (query or "").strip()
	if not query:
		return []

	fields = ["item_code", "item_name", "item_group", "stock_uom"]

	if cint(fuzzy):
		# Fuzzy means item_code LIKE only. Do not search item name, group, description, or spell-correct.
		like = f"%{query}%"
		return frappe.db.sql(
			"""
			SELECT item_code, item_name, item_group, stock_uom
			FROM `tabItem`
			WHERE IFNULL(disabled, 0) = 0
				AND item_code LIKE %(like)s
			ORDER BY
				CASE
					WHEN item_code = %(query)s THEN 0
					ELSE 2
				END,
				item_code ASC
			LIMIT 200
			""",
			{"query": query, "like": like},
			as_dict=True,
		)

	exact_item = frappe.get_all(
		"Item",
		filters={"disabled": 0, "item_code": query},
		fields=fields,
		limit_page_length=1,
	)
	if exact_item:
		return exact_item

	return []


@frappe.whitelist()
def get_expance_detail(company=None, financial_year=None, items=None):
	_require_permission("Purchase Receipt", "read")
	_require_permission("Stock Entry", "read")

	item_codes = _parse_items(items)
	if not item_codes:
		return []

	pr_rows = _fetch_purchase_receipt_rows(company, financial_year, item_codes)
	se_rows = _fetch_stock_entry_rows(company, financial_year, item_codes)
	summary = {}

	def ensure_row(expense_account, item_group):
		key = (expense_account or NOT_MAPPED, item_group or "")
		if key not in summary:
			summary[key] = {
				"expense_account": key[0],
				"item_group": key[1],
				"item_codes": set(),
				"purchase_qty": 0,
				"purchase_amount": 0,
				"stock_entry_qty": 0,
				"stock_entry_expense_amount": 0,
				"stock_entry_links": [],
			}
		return summary[key]

	for row in pr_rows:
		key = (row.expense_account or NOT_MAPPED, row.item_group or "")
		group = ensure_row(key[0], key[1])
		group["item_codes"].add(row.item_code)
		group["purchase_qty"] += flt(row.qty)
		group["purchase_amount"] += flt(row.amount)

	for row in se_rows:
		key = (row.expense_account or NOT_MAPPED, row.item_group or "")
		group = ensure_row(key[0], key[1])
		group["item_codes"].add(row.item_code)
		group["stock_entry_qty"] += flt(row.qty)
		group["stock_entry_expense_amount"] += flt(row.basic_amount)
		if row.stock_entry and row.stock_entry not in group["stock_entry_links"]:
			group["stock_entry_links"].append(row.stock_entry)

	already_capitalized = _get_already_capitalized_amount_map(
		company,
		financial_year,
		[row["expense_account"] for row in summary.values()],
	)

	result = []
	for row in summary.values():
		already = flt(already_capitalized.get(row["expense_account"]), 2)
		expense_amount = flt(row["stock_entry_expense_amount"], 2)
		available = flt(expense_amount - already, 2)
		result.append(
			{
				"expense_account": row["expense_account"],
				"item_group": row["item_group"],
				"items_count": len(row["item_codes"]),
				"purchase_qty": flt(row["purchase_qty"], 2),
				"purchase_amount": flt(row["purchase_amount"], 2),
				"stock_entry_qty": flt(row["stock_entry_qty"], 2),
				"stock_entry_expense_amount": expense_amount,
				"stock_entry_links": row["stock_entry_links"],
				"expense_amount": expense_amount,
				"already_capitalized_amount": already,
				"available_expense_amount": max(available, 0),
				"capitalization_status": _("Fully Capitalized") if available <= 0 else _("Available"),
			}
		)

	return sorted(result, key=lambda item: item["stock_entry_expense_amount"], reverse=True)


@frappe.whitelist()
def get_purchase_receipt_entries(
	company=None,
	financial_year=None,
	items=None,
	expense_account=None,
	item_code=None,
	item_group=None,
):
	_require_permission("Purchase Receipt", "read")

	item_codes = _parse_items(items)
	if not item_codes:
		return []

	rows = _fetch_purchase_receipt_rows(
		company=company,
		financial_year=financial_year,
		item_codes=item_codes,
		item_code=(item_code or "").strip() or None,
		item_group=(item_group or "").strip() or None,
	)

	expense_account = (expense_account or "").strip()
	if expense_account:
		rows = [row for row in rows if (row.expense_account or NOT_MAPPED) == expense_account]

	return [
		{
			"purchase_receipt": row.purchase_receipt,
			"posting_date": row.posting_date,
			"supplier": row.supplier,
			"item_code": row.item_code,
			"item_name": row.item_name,
			"item_group": row.item_group,
			"warehouse": row.warehouse,
			"qty": flt(row.qty),
			"rate": flt(row.rate),
			"amount": flt(row.amount),
			"expense_account": row.expense_account or NOT_MAPPED,
			"status": row.status,
		}
		for row in rows
	]


@frappe.whitelist()
def get_stock_entry_entries(
	company=None,
	financial_year=None,
	items=None,
	expense_account=None,
	item_code=None,
	item_group=None,
):
	_require_permission("Stock Entry", "read")

	item_codes = _parse_items(items)
	if not item_codes:
		return []

	rows = _fetch_stock_entry_rows(
		company=company,
		financial_year=financial_year,
		item_codes=item_codes,
		item_code=(item_code or "").strip() or None,
		item_group=(item_group or "").strip() or None,
	)

	expense_account = (expense_account or "").strip()
	if expense_account:
		rows = [row for row in rows if (row.expense_account or NOT_MAPPED) == expense_account]

	return [
		{
			"stock_entry": row.stock_entry,
			"posting_date": row.posting_date,
			"stock_entry_type": row.stock_entry_type,
			"purpose": row.purpose,
			"item_code": row.item_code,
			"item_name": row.item_name,
			"item_group": row.item_group,
			"qty": flt(row.qty),
			"basic_rate": flt(row.basic_rate),
			"basic_amount": flt(row.basic_amount),
			"expense_account": row.expense_account or NOT_MAPPED,
			"s_warehouse": row.s_warehouse,
			"t_warehouse": row.t_warehouse,
		}
		for row in rows
	]


@frappe.whitelist()
def get_purchase_details(company=None, financial_year=None, item_code=None):
	_require_permission("Purchase Receipt", "read")
	company = _validate_company(company)
	start_date, end_date = _get_fiscal_year_dates(financial_year)
	item_code = (item_code or "").strip()
	if not item_code:
		return []

	rows = []
	pr_rows = _fetch_purchase_receipt_rows(
		company=company,
		financial_year=financial_year,
		item_codes=[item_code],
		item_code=item_code,
	)
	for row in pr_rows:
		rows.append(
			{
				"document_type": "Purchase Receipt",
				"document_name": row.purchase_receipt,
				"posting_date": row.posting_date,
				"supplier": row.supplier,
				"item_code": row.item_code,
				"item_name": row.item_name,
				"item_group": row.item_group,
				"qty": flt(row.qty),
				"rate": flt(row.rate),
				"amount": flt(row.amount),
			}
		)

	if _table_exists("Purchase Invoice") and _table_exists("Purchase Invoice Item") and frappe.has_permission("Purchase Invoice", "read"):
		pi_rows = _fetch_purchase_invoice_rows(company, financial_year, [item_code], item_code=item_code)
		for row in pi_rows:
			rows.append(
				{
					"document_type": "Purchase Invoice",
					"document_name": row.purchase_invoice,
					"posting_date": row.posting_date,
					"supplier": row.supplier,
					"item_code": row.item_code,
					"item_name": row.item_name,
					"item_group": row.item_group,
					"qty": flt(row.qty),
					"rate": flt(row.rate),
					"amount": flt(row.amount),
				}
			)

	_debug_source_log(
		"purchase_details",
		company,
		financial_year,
		start_date,
		end_date,
		item_code,
		len(rows),
		sum(flt(row.get("amount")) for row in rows),
	)
	return rows


@frappe.whitelist()
def get_expense_details(company=None, financial_year=None, item_code=None):
	_require_permission("Stock Entry", "read")
	company = _validate_company(company)
	start_date, end_date = _get_fiscal_year_dates(financial_year)
	item_code = (item_code or "").strip()
	if not item_code:
		return {"stock_entries": [], "journal_entries": []}

	stock_rows = _fetch_stock_entry_rows(
		company=company,
		financial_year=financial_year,
		item_codes=[item_code],
		item_code=item_code,
	)
	stock_entries = []
	for row in stock_rows:
		purpose_text = f"{row.stock_entry_type or ''} {row.purpose or ''}".lower()
		if "material issue" not in purpose_text:
			continue
		stock_entries.append(
			{
				"stock_entry": row.stock_entry,
				"posting_date": row.posting_date,
				"stock_entry_type": row.stock_entry_type,
				"purpose": row.purpose,
				"item_code": row.item_code,
				"item_name": row.item_name,
				"item_group": row.item_group,
				"s_warehouse": row.s_warehouse,
				"qty": flt(row.qty),
				"expense_account": row.expense_account or NOT_MAPPED,
				"expense_amount": flt(row.basic_amount),
			}
		)

	journal_entries = []
	if frappe.has_permission("Journal Entry", "read"):
		detail_rows = get_expance_detail(company=company, financial_year=financial_year, items=[item_code])
		expense_accounts = [
			(row.get("expense_account") or "").strip()
			for row in detail_rows
			if (row.get("expense_account") or "").strip() and row.get("expense_account") != NOT_MAPPED
		]
		if expense_accounts:
			journal_entries = frappe.db.sql(
				"""
				SELECT
					journal.name AS journal_entry,
					journal.posting_date,
					expense.account AS expense_account,
					credit.account AS credit_account,
					expense.debit_in_account_currency AS amount
				FROM `tabJournal Entry Account` expense
				INNER JOIN `tabJournal Entry Account` credit
					ON credit.parent = expense.parent
				INNER JOIN `tabJournal Entry` journal
					ON journal.name = expense.parent
				WHERE journal.docstatus = 1
					AND journal.company = %(company)s
					AND journal.posting_date BETWEEN %(start_date)s AND %(end_date)s
					AND expense.account IN %(expense_accounts)s
					AND expense.debit_in_account_currency > 0
					AND credit.credit_in_account_currency > 0
				ORDER BY journal.posting_date DESC, journal.name DESC
				""",
				{
					"company": company,
					"start_date": start_date,
					"end_date": end_date,
					"expense_accounts": tuple(expense_accounts),
				},
				as_dict=True,
			)

	_debug_source_log(
		"expense_details",
		company,
		financial_year,
		start_date,
		end_date,
		item_code,
		len(stock_entries) + len(journal_entries),
		sum(flt(row.get("expense_amount")) for row in stock_entries)
		+ sum(flt(row.get("amount")) for row in journal_entries),
	)
	return {"stock_entries": stock_entries, "journal_entries": journal_entries}


@frappe.whitelist()
def get_capitalized_details(company=None, financial_year=None, item_code=None):
	_require_permission("Journal Entry", "read")
	company = _validate_company(company)
	start_date, end_date = _get_fiscal_year_dates(financial_year)
	item_code = (item_code or "").strip()
	if not item_code:
		return []

	detail_rows = get_expance_detail(company=company, financial_year=financial_year, items=[item_code])
	expense_accounts = [
		(row.get("expense_account") or "").strip()
		for row in detail_rows
		if (row.get("expense_account") or "").strip() and row.get("expense_account") != NOT_MAPPED
	]
	if not expense_accounts:
		return []

	remarks_expr = "''"
	if _has_field("Journal Entry", "user_remark"):
		remarks_expr = "journal.user_remark"
	elif _has_field("Journal Entry", "remark"):
		remarks_expr = "journal.remark"
	item = frappe.db.get_value("Item", item_code, ["item_code", "item_name", "item_group", "stock_uom"], as_dict=True) or {}
	rows = frappe.db.sql(
		"""
		SELECT
			journal.name AS journal_entry,
			journal.posting_date,
			capital.account AS debit_account,
			expense.account AS expense_account,
			expense.credit_in_account_currency AS amount,
			{remarks_expr} AS remarks
		FROM `tabJournal Entry Account` capital
		INNER JOIN `tabJournal Entry Account` expense
			ON expense.parent = capital.parent
		INNER JOIN `tabJournal Entry` journal
			ON journal.name = capital.parent
		INNER JOIN `tabAccount` capital_account
			ON capital_account.name = capital.account
		WHERE journal.docstatus = 1
			AND journal.company = %(company)s
			AND journal.posting_date BETWEEN %(start_date)s AND %(end_date)s
			AND capital.debit_in_account_currency > 0
			AND expense.credit_in_account_currency > 0
			AND expense.account IN %(expense_accounts)s
			AND capital_account.company = %(company)s
			AND capital_account.is_group = 0
			AND (
				capital_account.root_type IN ('Asset', 'Equity')
				OR capital_account.account_type = 'Fixed Asset'
			)
		ORDER BY journal.posting_date DESC, journal.name DESC
		""".format(remarks_expr=remarks_expr),
		{
			"company": company,
			"start_date": start_date,
			"end_date": end_date,
			"expense_accounts": tuple(expense_accounts),
		},
		as_dict=True,
	)
	for row in rows:
		row.posting_date = str(row.posting_date) if row.posting_date else ""
		row.item_code = item.get("item_code") or item_code
		row.item_name = item.get("item_name") or ""
		row.item_group = item.get("item_group") or ""
		row.amount = flt(row.amount)
	_debug_source_log(
		"capitalized_details",
		company,
		financial_year,
		start_date,
		end_date,
		item_code,
		len(rows),
		sum(flt(row.get("amount")) for row in rows),
	)
	return rows


@frappe.whitelist()
def get_selected_items_summary(company=None, financial_year=None, item_codes=None):
	_require_permission("Item", "read")
	company = _validate_company(company)
	start_date, end_date = _get_fiscal_year_dates(financial_year)
	item_codes = _parse_items(item_codes)
	if not item_codes:
		return []

	items = frappe.get_all(
		"Item",
		filters={"name": ["in", item_codes]},
		fields=["item_code", "item_name", "item_group", "stock_uom"],
		limit_page_length=0,
	)
	item_map = {row.item_code: row for row in items}
	result = []
	for item_code in item_codes:
		item = item_map.get(item_code) or frappe._dict({"item_code": item_code})
		purchase_rows = get_purchase_details(company=company, financial_year=financial_year, item_code=item_code)
		expense_data = get_expense_details(company=company, financial_year=financial_year, item_code=item_code)
		capitalized_rows = get_capitalized_details(company=company, financial_year=financial_year, item_code=item_code)
		stock_rows = get_stock_detail(company=company, items=[item_code])

		expense_stock_rows = expense_data.get("stock_entries") or []
		expense_journal_rows = expense_data.get("journal_entries") or []
		purchase_amount = sum(flt(row.get("amount")) for row in purchase_rows)
		purchase_qty = sum(flt(row.get("qty")) for row in purchase_rows)
		expense_amount = (
			sum(flt(row.get("expense_amount")) for row in expense_stock_rows)
			+ sum(flt(row.get("amount")) for row in expense_journal_rows)
		)
		expense_qty = sum(flt(row.get("qty")) for row in expense_stock_rows)
		capitalized_amount = sum(flt(row.get("amount")) for row in capitalized_rows)
		result.append(
			{
				"item_code": item_code,
				"item_name": item.get("item_name") or "",
				"item_group": item.get("item_group") or "",
				"stock_uom": item.get("stock_uom") or "",
				"purchase_amount": flt(purchase_amount, 2),
				"purchase_qty": flt(purchase_qty, 2),
				"expense_amount": flt(expense_amount, 2),
				"expense_qty": flt(expense_qty, 2),
				"capitalized_amount": flt(capitalized_amount, 2),
				"warehouse_stock": stock_rows,
			}
		)

	_debug_source_log(
		"selected_items_summary",
		company,
		financial_year,
		start_date,
		end_date,
		",".join(item_codes),
		len(result),
		sum(flt(row.get("purchase_amount")) + flt(row.get("expense_amount")) + flt(row.get("capitalized_amount")) for row in result),
	)
	return result


@frappe.whitelist()
def get_selected_items_full_data(company=None, financial_year=None, item_codes=None):
	_require_permission("Item", "read")
	company = _validate_company(company)
	start_date, end_date = _get_fiscal_year_dates(financial_year)
	item_codes = _parse_items(item_codes)
	if not item_codes:
		return {"items": [], "totals": {}}

	items = frappe.get_all(
		"Item",
		filters={"name": ["in", item_codes]},
		fields=["item_code", "item_name", "item_group", "stock_uom"],
		limit_page_length=0,
	)
	item_map = {row.item_code: row for row in items}
	full_items = []

	for item_code in item_codes:
		item = item_map.get(item_code) or frappe._dict({"item_code": item_code})
		purchase_entries = get_purchase_details(company=company, financial_year=financial_year, item_code=item_code)
		expense_data = get_expense_details(company=company, financial_year=financial_year, item_code=item_code)
		stock_expense_entries = []
		for row in expense_data.get("stock_entries") or []:
			stock_expense_entries.append(
				{
					"doctype": "Stock Entry",
					"document_name": row.get("stock_entry"),
					"posting_date": row.get("posting_date"),
					"stock_entry_type": row.get("stock_entry_type"),
					"purpose": row.get("purpose"),
					"item_code": row.get("item_code"),
					"item_name": row.get("item_name"),
					"item_group": row.get("item_group"),
					"source_warehouse": row.get("s_warehouse"),
					"qty": flt(row.get("qty")),
					"expense_account": row.get("expense_account"),
					"expense_amount": flt(row.get("expense_amount")),
				}
			)
		journal_expense_entries = []
		for row in expense_data.get("journal_entries") or []:
			journal_expense_entries.append(
				{
					"doctype": "Journal Entry",
					"document_name": row.get("journal_entry"),
					"posting_date": str(row.get("posting_date")) if row.get("posting_date") else "",
					"stock_entry_type": "Expense Journal Entry",
					"purpose": "Expense Entry",
					"item_code": item_code,
					"item_name": item.get("item_name") or "",
					"item_group": item.get("item_group") or "",
					"source_warehouse": "",
					"qty": 0,
					"expense_account": row.get("expense_account"),
					"credit_account": row.get("credit_account"),
					"expense_amount": flt(row.get("amount")),
				}
			)
		expense_entries = stock_expense_entries + journal_expense_entries
		capitalized_entries = get_capitalized_details(company=company, financial_year=financial_year, item_code=item_code)
		warehouse_stock = get_stock_detail(company=company, items=[item_code])

		purchase_qty = sum(flt(row.get("qty")) for row in purchase_entries)
		purchase_amount = sum(flt(row.get("amount")) for row in purchase_entries)
		expense_qty = sum(flt(row.get("qty")) for row in stock_expense_entries)
		expense_amount = sum(flt(row.get("expense_amount")) for row in expense_entries)
		capitalized_amount = sum(flt(row.get("amount")) for row in capitalized_entries)

		full_items.append(
			{
				"item_code": item_code,
				"item_name": item.get("item_name") or "",
				"item_group": item.get("item_group") or "",
				"stock_uom": item.get("stock_uom") or "",
				"warehouse_stock": warehouse_stock,
				"purchase_entries": purchase_entries,
				"purchase_qty": flt(purchase_qty, 2),
				"purchase_amount": flt(purchase_amount, 2),
				"expense_entries": expense_entries,
				"expense_stock_entries": stock_expense_entries,
				"expense_journal_entries": journal_expense_entries,
				"expense_qty": flt(expense_qty, 2),
				"expense_amount": flt(expense_amount, 2),
				"capitalized_entries": capitalized_entries,
				"capitalized_amount": flt(capitalized_amount, 2),
			}
		)

	totals = {
		"selected_items": len(full_items),
		"purchase_amount": flt(sum(flt(row.get("purchase_amount")) for row in full_items), 2),
		"expense_amount": flt(sum(flt(row.get("expense_amount")) for row in full_items), 2),
		"capitalized_amount": flt(sum(flt(row.get("capitalized_amount")) for row in full_items), 2),
	}
	_debug_source_log(
		"selected_items_full_data",
		company,
		financial_year,
		start_date,
		end_date,
		",".join(item_codes),
		len(full_items),
		totals["purchase_amount"] + totals["expense_amount"] + totals["capitalized_amount"],
	)
	return {"items": full_items, "totals": totals}


@frappe.whitelist()
def get_stock_detail(company=None, items=None):
	_require_permission("Bin", "read")
	_require_permission("Item", "read")

	company = _validate_company(company)
	item_codes = _parse_items(items)
	if not item_codes:
		return []

	warehouse_company_condition = ""
	if _has_field("Warehouse", "company"):
		warehouse_company_condition = "AND wh.company = %(company)s"

	return frappe.db.sql(
		f"""
		SELECT
			bin.item_code,
			item.item_name,
			item.item_group,
			bin.warehouse,
			bin.actual_qty AS stock_qty,
			item.stock_uom AS uom
		FROM `tabBin` bin
		INNER JOIN `tabItem` item
			ON item.name = bin.item_code
		LEFT JOIN `tabWarehouse` wh
			ON wh.name = bin.warehouse
		WHERE bin.item_code IN %(item_codes)s
			{warehouse_company_condition}
		ORDER BY bin.item_code ASC, bin.warehouse ASC
		""",
		{"company": company, "item_codes": tuple(item_codes)},
		as_dict=True,
	)


@frappe.whitelist()
def get_issue_stock_options(company=None, items=None):
	_require_permission("Bin", "read")
	_require_permission("Item", "read")

	company = _validate_company(company)
	item_codes = _parse_items(items)
	if not item_codes:
		return []

	warehouse_company_condition = ""
	if _has_field("Warehouse", "company"):
		warehouse_company_condition = "AND wh.company = %(company)s"

	valuation_expr = "bin.valuation_rate" if _has_field("Bin", "valuation_rate") else "0"
	return frappe.db.sql(
		f"""
		SELECT
			bin.item_code,
			item.item_name,
			item.stock_uom,
			bin.warehouse,
			bin.actual_qty AS available_qty,
			{valuation_expr} AS valuation_rate,
			(bin.actual_qty * {valuation_expr}) AS amount
		FROM `tabBin` bin
		INNER JOIN `tabItem` item
			ON item.name = bin.item_code
		LEFT JOIN `tabWarehouse` wh
			ON wh.name = bin.warehouse
		WHERE bin.item_code IN %(item_codes)s
			AND IFNULL(item.disabled, 0) = 0
			AND bin.actual_qty > 0
			{warehouse_company_condition}
		ORDER BY bin.item_code ASC, bin.warehouse ASC
		""",
		{"company": company, "item_codes": tuple(item_codes)},
		as_dict=True,
	)


def _validate_account(account, company, label):
	account = (account or "").strip()
	if not account:
		frappe.throw(_("{0} is required.").format(label))
	if account == NOT_MAPPED:
		frappe.throw(_("Not Mapped expense account cannot be used in Journal Entry."))

	account_doc = frappe.db.get_value(
		"Account",
		account,
		["name", "company", "is_group", "account_currency", "root_type"],
		as_dict=True,
	)
	if not account_doc:
		frappe.throw(_("{0} {1} does not exist.").format(label, frappe.bold(account)))
	if account_doc.company != company:
		frappe.throw(_("{0} must belong to company {1}.").format(label, frappe.bold(company)))
	if cint(account_doc.is_group):
		frappe.throw(_("{0} must not be a group account.").format(label))

	return account_doc


def _validate_source_warehouse(warehouse, company):
	warehouse = (warehouse or "").strip()
	if not warehouse:
		frappe.throw(_("Source Warehouse is required."))

	fields = ["name", "is_group"]
	if _has_field("Warehouse", "company"):
		fields.append("company")
	warehouse_doc = frappe.db.get_value("Warehouse", warehouse, fields, as_dict=True)
	if not warehouse_doc:
		frappe.throw(_("Warehouse {0} does not exist.").format(frappe.bold(warehouse)))
	if cint(warehouse_doc.get("is_group")):
		frappe.throw(_("Source Warehouse cannot be a group warehouse."))
	if _has_field("Warehouse", "company") and warehouse_doc.get("company") and warehouse_doc.get("company") != company:
		frappe.throw(_("Source Warehouse {0} does not belong to company {1}.").format(frappe.bold(warehouse), frappe.bold(company)))
	return warehouse


def _get_bin_actual_qty(item_code, warehouse):
	return flt(
		frappe.db.get_value(
			"Bin",
			{
				"item_code": item_code,
				"warehouse": warehouse,
			},
			"actual_qty",
		)
	)


def _get_bin_valuation_rate(item_code, warehouse):
	if not _has_field("Bin", "valuation_rate"):
		return 0
	return flt(
		frappe.db.get_value(
			"Bin",
			{
				"item_code": item_code,
				"warehouse": warehouse,
			},
			"valuation_rate",
		)
	)


def _validate_issue_rows(company, issue_rows):
	issue_rows = frappe.parse_json(issue_rows) if isinstance(issue_rows, str) else issue_rows
	if not issue_rows:
		frappe.throw(_("At least one issue row must be added."))

	valid_rows = []
	for row in issue_rows:
		item_code = (row.get("item_code") or "").strip()
		warehouse = _validate_source_warehouse(row.get("s_warehouse"), company)
		issue_qty = flt(row.get("issue_qty"), 3)

		if not item_code:
			frappe.throw(_("Item is required."))
		item = frappe.db.get_value("Item", item_code, ["name", "disabled", "stock_uom"], as_dict=True)
		if not item:
			frappe.throw(_("Item {0} does not exist.").format(frappe.bold(item_code)))
		if cint(item.disabled):
			frappe.throw(_("Item {0} is disabled.").format(frappe.bold(item_code)))
		if issue_qty <= 0:
			frappe.throw(_("Issue Qty must be greater than zero."))

		available_qty = _get_bin_actual_qty(item_code, warehouse)
		if issue_qty > available_qty:
			frappe.throw(
				_("Issue Qty cannot be greater than available stock. Available Qty is {0}.").format(
					frappe.bold(flt(available_qty, 3))
				)
			)

		valid_rows.append(
			{
				"item_code": item_code,
				"s_warehouse": warehouse,
				"issue_qty": issue_qty,
				"available_qty": available_qty,
				"stock_uom": item.stock_uom or row.get("stock_uom"),
				"basic_rate": flt(row.get("basic_rate")) or _get_bin_valuation_rate(item_code, warehouse),
			}
		)

	return valid_rows


@frappe.whitelist()
def create_material_issue_stock_entry(
	company=None,
	posting_date=None,
	issue_rows=None,
	remarks=None,
	submit=1,
	issue_type=None,
	account=None,
):
	_require_permission("Stock Entry", "create")
	if cint(submit) and not frappe.has_permission("Stock Entry", "submit"):
		frappe.throw(_("You do not have permission to submit Stock Entry."), frappe.PermissionError)

	company = _validate_company(company)
	posting_date = getdate(posting_date or nowdate())
	valid_rows = _validate_issue_rows(company, issue_rows)
	issue_type = (issue_type or "Expense").strip()
	if issue_type == "Capitalized":
		issue_account_doc = _validate_capital_or_fixed_asset_account(account, company)
	else:
		issue_account_doc = _validate_expense_account(account, company)

	stock_entry = frappe.new_doc("Stock Entry")
	stock_entry.company = company
	if stock_entry.meta.has_field("posting_date"):
		stock_entry.posting_date = posting_date
	if stock_entry.meta.has_field("stock_entry_type"):
		stock_entry.stock_entry_type = "Material Issue"
	if stock_entry.meta.has_field("purpose"):
		stock_entry.purpose = "Material Issue"
	if stock_entry.meta.has_field("remarks"):
		stock_entry.remarks = (remarks or "").strip() or "Stock issued from Purchase Expense Analyzer"

	item_meta = frappe.get_meta("Stock Entry Detail")
	for row in valid_rows:
		child = {
			"item_code": row["item_code"],
			"s_warehouse": row["s_warehouse"],
			"qty": row["issue_qty"],
		}
		if item_meta.has_field("uom") and row.get("stock_uom"):
			child["uom"] = row["stock_uom"]
		if item_meta.has_field("stock_uom") and row.get("stock_uom"):
			child["stock_uom"] = row["stock_uom"]
		if item_meta.has_field("conversion_factor"):
			child["conversion_factor"] = 1
		if item_meta.has_field("basic_rate") and row.get("basic_rate"):
			child["basic_rate"] = row["basic_rate"]
		if item_meta.has_field("expense_account"):
			child["expense_account"] = issue_account_doc.name
		stock_entry.append("items", child)

	stock_entry.insert()
	if cint(submit):
		stock_entry.submit()

	return {"name": stock_entry.name, "docstatus": stock_entry.docstatus}


def _validate_capital_or_fixed_asset_account(account, company):
	account_doc = _validate_account(account, company, _("Capital Account"))
	account_name = frappe.db.get_value("Account", account_doc.name, "account_name") or account_doc.name
	account_type = frappe.db.get_value("Account", account_doc.name, "account_type") or ""
	search_text = f"{account_doc.name} {account_name}".lower()

	is_capital = (
		account_doc.root_type == "Equity"
		or account_type == "Capital Account"
		or "capital" in search_text
	)
	is_fixed_asset = (
		account_doc.root_type == "Asset"
		and (account_type == "Fixed Asset" or "fixed asset" in search_text)
	)
	if not is_capital and not is_fixed_asset:
		frappe.throw(_("Select only Capital/Equity or Fixed Asset account for Capital Account."))

	return account_doc


def _validate_capital_fixed_asset_or_adjustment_account(account, company):
	account_doc = _validate_account(account, company, _("Capital / Fixed Asset / Adjustment Account"))
	account_name = frappe.db.get_value("Account", account_doc.name, "account_name") or account_doc.name
	account_type = frappe.db.get_value("Account", account_doc.name, "account_type") or ""
	search_text = f"{account_doc.name} {account_name}".lower()

	is_capital = (
		account_doc.root_type == "Equity"
		or account_type == "Capital Account"
		or "capital" in search_text
	)
	is_fixed_asset = (
		account_doc.root_type == "Asset"
		and (account_type == "Fixed Asset" or "fixed asset" in search_text)
	)
	is_adjustment = "adjustment" in search_text
	if not is_capital and not is_fixed_asset and not is_adjustment:
		frappe.throw(_("Select only Capital, Fixed Asset, or Adjustment account."))

	return account_doc


def _validate_expense_account(account, company):
	account_doc = _validate_account(account, company, _("Expense Account"))
	if account_doc.root_type != "Expense":
		frappe.throw(_("Expense Account must be an Expense root type account."))
	return account_doc


@frappe.whitelist()
def get_expense_accounts(company=None):
	_require_permission("Account", "read")
	company = _validate_company(company)
	return frappe.get_all(
		"Account",
		filters={
			"company": company,
			"is_group": 0,
			"root_type": "Expense",
		},
		fields=["name", "account_name", "root_type", "account_type"],
		order_by="name asc",
		limit_page_length=500,
	)


@frappe.whitelist()
def get_capital_or_fixed_asset_accounts(company=None):
	_require_permission("Account", "read")
	company = _validate_company(company)
	rows = frappe.db.sql(
		"""
		SELECT name, account_name, root_type, account_type
		FROM `tabAccount`
		WHERE company = %(company)s
			AND is_group = 0
			AND (
				root_type = 'Equity'
			OR account_type = 'Capital Account'
			OR account_name LIKE '%%Capital%%'
			OR name LIKE '%%Capital%%'
			OR account_name LIKE '%%Adjustment%%'
			OR name LIKE '%%Adjustment%%'
			OR (
				root_type = 'Asset'
				AND (
						account_type = 'Fixed Asset'
						OR account_name LIKE '%%Fixed Asset%%'
						OR name LIKE '%%Fixed Asset%%'
					)
				)
			)
		ORDER BY
			CASE
				WHEN root_type = 'Equity' THEN 0
				WHEN account_type = 'Capital Account' THEN 1
				WHEN root_type = 'Asset' THEN 2
				ELSE 3
			END,
			name ASC
		""",
		{"company": company},
		as_dict=True,
	)
	return rows


@frappe.whitelist()
def get_capital_account_query(doctype, txt, searchfield, start, page_len, filters):
	_require_permission("Account", "read")
	company = _validate_company((filters or {}).get("company"))
	txt = (txt or "").strip()
	like = f"%{txt}%"
	params = {
		"company": company,
		"like": like,
		"start": cint(start),
		"page_len": cint(page_len) or 20,
	}

	capital_rows = frappe.db.sql(
		"""
		SELECT name, account_name
		FROM `tabAccount`
		WHERE company = %(company)s
			AND is_group = 0
			AND (
				root_type = 'Equity'
				OR account_type = 'Capital Account'
				OR account_name LIKE '%%Capital%%'
				OR name LIKE '%%Capital%%'
			)
			AND (name LIKE %(like)s OR account_name LIKE %(like)s)
		ORDER BY
			CASE WHEN root_type = 'Equity' THEN 0 ELSE 1 END,
			name ASC
		LIMIT %(start)s, %(page_len)s
		""",
		params,
	)
	if capital_rows:
		return capital_rows

	fixed_asset_rows = frappe.db.sql(
		"""
		SELECT name, account_name
		FROM `tabAccount`
		WHERE company = %(company)s
			AND is_group = 0
			AND root_type = 'Asset'
			AND (
				account_type = 'Fixed Asset'
				OR account_name LIKE '%%Fixed Asset%%'
				OR name LIKE '%%Fixed Asset%%'
			)
			AND (name LIKE %(like)s OR account_name LIKE %(like)s)
		ORDER BY name ASC
		LIMIT %(start)s, %(page_len)s
		""",
		params,
	)
	if fixed_asset_rows:
		return fixed_asset_rows

	frappe.msgprint(_("No Capital or Fixed Asset Account found for selected company."))
	return []


def _get_already_adjusted_amount_map(company, financial_year, capital_account, expense_accounts):
	company = _validate_company(company)
	start_date, end_date = _get_fiscal_year_dates(financial_year)
	capital_account = _validate_capital_or_fixed_asset_account(capital_account, company).name
	expense_accounts = _parse_accounts(expense_accounts)
	if not expense_accounts:
		return {}

	rows = frappe.db.sql(
		"""
		SELECT expense.account AS expense_account,
			SUM(expense.credit_in_account_currency) AS amount
		FROM `tabJournal Entry Account` capital
		INNER JOIN `tabJournal Entry Account` expense
			ON expense.parent = capital.parent
		INNER JOIN `tabJournal Entry` journal
			ON journal.name = capital.parent
		WHERE journal.docstatus = 1
			AND journal.company = %(company)s
			AND journal.posting_date BETWEEN %(start_date)s AND %(end_date)s
			AND capital.account = %(capital_account)s
			AND capital.debit_in_account_currency > 0
			AND expense.account IN %(expense_accounts)s
			AND expense.credit_in_account_currency > 0
		GROUP BY expense.account
		""",
		{
			"company": company,
			"start_date": start_date,
			"end_date": end_date,
			"capital_account": capital_account,
			"expense_accounts": tuple(expense_accounts),
		},
		as_dict=True,
	)
	return {row.expense_account: flt(row.amount, 2) for row in rows}


def _get_already_capitalized_amount_map(company, financial_year, expense_accounts):
	company = _validate_company(company)
	start_date, end_date = _get_fiscal_year_dates(financial_year)
	expense_accounts = _parse_accounts(expense_accounts)
	if not expense_accounts:
		return {}

	rows = frappe.db.sql(
		"""
		SELECT expense.account AS expense_account,
			SUM(expense.credit_in_account_currency) AS amount
		FROM `tabJournal Entry Account` capital
		INNER JOIN `tabJournal Entry Account` expense
			ON expense.parent = capital.parent
		INNER JOIN `tabJournal Entry` journal
			ON journal.name = capital.parent
		INNER JOIN `tabAccount` capital_account
			ON capital_account.name = capital.account
		WHERE journal.docstatus = 1
			AND journal.company = %(company)s
			AND journal.posting_date BETWEEN %(start_date)s AND %(end_date)s
			AND capital.debit_in_account_currency > 0
			AND capital_account.company = %(company)s
			AND capital_account.is_group = 0
			AND (
				capital_account.root_type IN ('Asset', 'Equity')
				OR capital_account.account_type = 'Fixed Asset'
			)
			AND expense.account IN %(expense_accounts)s
			AND expense.credit_in_account_currency > 0
		GROUP BY expense.account
		""",
		{
			"company": company,
			"start_date": start_date,
			"end_date": end_date,
			"expense_accounts": tuple(expense_accounts),
		},
		as_dict=True,
	)
	return {row.expense_account: flt(row.amount, 2) for row in rows}


@frappe.whitelist()
def get_already_adjusted_amounts(company=None, financial_year=None, capital_account=None, expense_accounts=None):
	_require_permission("Journal Entry", "read")
	return _get_already_adjusted_amount_map(company, financial_year, capital_account, expense_accounts)


def _get_default_cost_center(company):
	for fieldname in ("cost_center", "default_cost_center"):
		if _has_field("Company", fieldname):
			cost_center = frappe.db.get_value("Company", company, fieldname)
			if cost_center:
				return cost_center
	return None


@frappe.whitelist()
def create_expense_entry(
	company=None,
	posting_date=None,
	expense_account=None,
	rows=None,
	remarks=None,
):
	_require_permission("Journal Entry", "create")
	if not frappe.has_permission("Journal Entry", "submit"):
		frappe.throw(_("You do not have permission to submit Journal Entry."), frappe.PermissionError)

	company = _validate_company(company)
	posting_date = getdate(posting_date or nowdate())
	expense_account_doc = _validate_expense_account(expense_account, company)
	rows = frappe.parse_json(rows) if isinstance(rows, str) else rows
	if not rows:
		frappe.throw(_("At least one expense amount row must be added."))

	valid_rows = []
	total = 0
	for row in rows:
		credit_account = (row.get("account") or row.get("capital_account") or "").strip()
		item_group = (row.get("item_group") or "").strip()
		available_amount = flt(row.get("available_amount"), 2)
		manual_amount = flt(row.get("manual_amount") or row.get("adjustment_amount"), 2)

		if manual_amount <= 0:
			continue
		if available_amount > 0 and manual_amount > available_amount:
			frappe.throw(_("Manual amount cannot be greater than Available Amount."))

		credit_doc = _validate_capital_fixed_asset_or_adjustment_account(credit_account, company)
		valid_rows.append(
			{
				"account": credit_doc.name,
				"item_group": item_group,
				"amount": manual_amount,
				"root_type": credit_doc.root_type,
				"account_currency": credit_doc.account_currency,
			}
		)
		total += manual_amount

	if not valid_rows:
		frappe.throw(_("At least one manual amount must be greater than zero."))

	je = frappe.new_doc("Journal Entry")
	je.voucher_type = "Journal Entry"
	je.company = company
	je.posting_date = posting_date
	if je.meta.has_field("user_remark"):
		je.user_remark = (remarks or "").strip() or "Expense Entry from Purchase Expense Analyzer"
	elif je.meta.has_field("remark"):
		je.remark = (remarks or "").strip() or "Expense Entry from Purchase Expense Analyzer"

	je_account_meta = frappe.get_meta("Journal Entry Account")
	debit_row = {
		"account": expense_account_doc.name,
		"debit_in_account_currency": total,
		"credit_in_account_currency": 0,
	}
	if expense_account_doc.account_currency and je_account_meta.has_field("account_currency"):
		debit_row["account_currency"] = expense_account_doc.account_currency
	default_cost_center = _get_default_cost_center(company)
	if default_cost_center and je_account_meta.has_field("cost_center"):
		debit_row["cost_center"] = default_cost_center
	je.append("accounts", debit_row)

	for row in valid_rows:
		credit_row = {
			"account": row["account"],
			"debit_in_account_currency": 0,
			"credit_in_account_currency": row["amount"],
		}
		if row.get("account_currency") and je_account_meta.has_field("account_currency"):
			credit_row["account_currency"] = row["account_currency"]
		if je_account_meta.has_field("user_remark"):
			credit_row["user_remark"] = _("Expense Entry for Item Group: {0}").format(row["item_group"] or "-")
		je.append("accounts", credit_row)

	je.insert()
	je.submit()
	return {"name": je.name, "docstatus": je.docstatus}


@frappe.whitelist()
def create_adjustment_journal_entry(
	company=None,
	financial_year=None,
	posting_date=None,
	capital_account=None,
	items=None,
	adjustments=None,
	remarks=None,
):
	_require_permission("Journal Entry", "create")
	if not frappe.has_permission("Journal Entry", "submit"):
		frappe.throw(_("You do not have permission to submit Journal Entry."), frappe.PermissionError)

	company = _validate_company(company)
	posting_date = getdate(posting_date or nowdate())
	capital_account_doc = _validate_capital_or_fixed_asset_account(capital_account, company)
	adjustments = frappe.parse_json(adjustments) if isinstance(adjustments, str) else adjustments

	if not adjustments:
		frappe.throw(_("At least one expense row must be selected."))

	item_codes = _parse_items(items)
	if not item_codes:
		frappe.throw(_("At least one selected item is required."))

	current_detail = {
		(row["expense_account"], row.get("item_group") or ""): row
		for row in get_expance_detail(company=company, financial_year=financial_year, items=item_codes)
	}
	expense_accounts = [
		(row.get("expense_account") or "").strip()
		for row in adjustments
		if (row.get("expense_account") or "").strip()
	]
	already_adjusted = _get_already_adjusted_amount_map(
		company, financial_year, capital_account_doc.name, expense_accounts
	)
	requested_by_account = {}
	expense_by_account = {}

	valid_rows = []
	total_debit = 0
	total_credit = 0

	for row in adjustments:
		expense_account = (row.get("expense_account") or "").strip()
		item_group = (row.get("item_group") or "").strip()
		detail = current_detail.get((expense_account, item_group))
		if not detail:
			frappe.throw(_("Selected expense row is no longer available. Please refresh and try again."))

		purchase_amount = flt(detail.get("purchase_amount"), 2)
		expense_amount = flt(detail.get("expense_amount"), 2)
		already_je_amount = flt(already_adjusted.get(expense_account), 2)
		available_amount = flt(expense_amount - already_je_amount, 2)
		adjustment_amount = flt(row.get("adjustment_amount"), 2)

		if adjustment_amount <= 0:
			continue
		if available_amount <= 0:
			frappe.throw(_("This expense account is fully capitalized. No further Journal Entry can be created."))
		if adjustment_amount > available_amount:
			frappe.throw(
				_(
					"Capitalization amount cannot be greater than available expense amount. Expense Amount: INR {0}, Already Capitalized: INR {1}, Available: INR {2}."
				).format(
					frappe.bold(flt(expense_amount, 2)),
					frappe.bold(flt(already_je_amount, 2)),
					frappe.bold(flt(available_amount, 2)),
				)
			)
		requested_by_account[expense_account] = flt(
			requested_by_account.get(expense_account, 0) + adjustment_amount,
			2,
		)
		expense_by_account[expense_account] = flt(
			expense_by_account.get(expense_account, 0) + expense_amount,
			2,
		)
		account_available_amount = flt(
			expense_by_account[expense_account] - already_adjusted.get(expense_account, 0),
			2,
		)
		if requested_by_account[expense_account] > account_available_amount:
			frappe.throw(
				_(
					"Capitalization amount cannot be greater than available expense amount. Expense Amount: INR {0}, Already Capitalized: INR {1}, Available: INR {2}."
				).format(
					frappe.bold(flt(expense_by_account[expense_account], 2)),
					frappe.bold(flt(already_adjusted.get(expense_account), 2)),
					frappe.bold(flt(account_available_amount, 2)),
				)
			)
		remaining_expense_amount = flt(available_amount - adjustment_amount, 2)

		expense_account_doc = _validate_account(expense_account, company, _("Expense Account"))
		valid_rows.append(
			{
				"expense_account": expense_account_doc.name,
				"item_group": item_group,
				"purchase_amount": purchase_amount,
				"expense_amount": expense_amount,
				"already_je_amount": already_je_amount,
				"available_amount": available_amount,
				"adjustment_amount": adjustment_amount,
				"remaining_expense_amount": remaining_expense_amount,
				"root_type": expense_account_doc.root_type,
				"account_currency": expense_account_doc.account_currency,
			}
		)
		total_credit += adjustment_amount

	if not valid_rows:
		frappe.throw(_("At least one selected adjustment amount must be greater than zero."))

	total_debit = total_credit
	if flt(total_debit, 2) != flt(total_credit, 2):
		frappe.throw(_("Total debit must equal total credit."))

	default_cost_center = _get_default_cost_center(company)
	remarks = (remarks or "").strip() or "Auto Journal Entry from Purchase Expense Analyzer"

	je = frappe.new_doc("Journal Entry")
	je.voucher_type = "Journal Entry"
	je.company = company
	je.posting_date = posting_date
	if je.meta.has_field("user_remark"):
		je.user_remark = remarks
	elif je.meta.has_field("remark"):
		je.remark = remarks

	debit_row = {
		"account": capital_account_doc.name,
		"debit_in_account_currency": total_debit,
		"credit_in_account_currency": 0,
	}
	je_account_meta = frappe.get_meta("Journal Entry Account")
	if capital_account_doc.account_currency and je_account_meta.has_field("account_currency"):
		debit_row["account_currency"] = capital_account_doc.account_currency
	je.append("accounts", debit_row)

	for row in valid_rows:
		credit_row = {
			"account": row["expense_account"],
			"debit_in_account_currency": 0,
			"credit_in_account_currency": row["adjustment_amount"],
		}
		if row.get("account_currency") and je_account_meta.has_field("account_currency"):
			credit_row["account_currency"] = row["account_currency"]
		if default_cost_center and row.get("root_type") in ("Expense", "Income") and je_account_meta.has_field("cost_center"):
			credit_row["cost_center"] = default_cost_center
		if je_account_meta.has_field("user_remark"):
			credit_row["user_remark"] = _("Adjustment for Item Group: {0}").format(row["item_group"] or "-")
		je.append("accounts", credit_row)

	je.insert()
	je.submit()
	return {"name": je.name, "docstatus": je.docstatus}
