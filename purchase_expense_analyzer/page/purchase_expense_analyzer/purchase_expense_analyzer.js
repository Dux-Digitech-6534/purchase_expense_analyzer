frappe.pages["purchase-expense-analyzer"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("Purchase Expense Analyzer"),
		single_column: true,
	});

	new PurchaseExpenseAnalyzer(page, wrapper);
};

class PurchaseExpenseAnalyzer {
	constructor(page, wrapper) {
		this.page = page;
		this.wrapper = wrapper;
		this.$wrapper = $(wrapper);
		this.method_root =
			"purchase_expense_analyzer.page.purchase_expense_analyzer.purchase_expense_analyzer";
		this.state = {
			selected_items: [],
			expance_detail: [],
			stock_detail: [],
			full_data_totals: {},
			manual_journal_rows: [],
			issue_stock_options: [],
			manual_issue_rows: [],
			expense_accounts: [],
			capital_accounts: [],
			manual_expense_entry_rows: [],
			issue_mode: "",
			already_adjusted: {},
			last_query: "",
			last_mode: "Single",
			loading: false,
		};

		this.make();
		this.make_controls();
		this.bind_events();
		this.load_filter_options();
		this.render();
	}

	make() {
		this.page.main.empty();
		this.force_full_width();
		this.$root = $(`
			<div class="purchase-expense-analyzer">
				<div class="pea-backdrop" data-close-panels></div>
				<section class="pea-hero">
					<div class="pea-hero-inner">
						<div class="pea-breadcrumb">
							<b>Purchase Expense Analyzer</b>
						</div>
						<div class="pea-user-greeting">${this.get_user_greeting()}</div>
						<div class="pea-eyebrow">Purchase Management</div>
						<div class="pea-title-row">
							<div>
								<h1>Purchase Expense <span>Analyzer</span></h1>
								<p>Search ERP items, review Purchase Receipt expenses, inspect stock, and create draft adjustment Journal Entries.</p>
							</div>
							<div class="pea-header-actions">
								<button class="pea-nav-btn" data-back title="${__("Back")}">
									${this.icon("arrow-left")}<span>${__("Back")}</span>
								</button>
								<button class="pea-nav-btn" data-home title="${__("Home")}">
									${this.icon("home")}<span>${__("Home")}</span>
								</button>
								<button class="pea-round-btn" data-refresh title="${__("Refresh")}">
									${this.icon("refresh")}
								</button>
							</div>
						</div>
					</div>
				</section>

				<section class="pea-content">
					<div class="pea-card pea-filter-card">
						<div class="pea-filter-grid">
							<div class="pea-field pea-filter-company">
								<label class="pea-label">${__("Company")} *</label>
								<select class="pea-input" data-company-select></select>
							</div>
							<div class="pea-field pea-filter-fy">
								<label class="pea-label">${__("Financial Year")} *</label>
								<select class="pea-input" data-financial-year-select></select>
							</div>
							<div class="pea-field pea-filter-item">
								<label class="pea-label">${__("Item Search")}</label>
								<input class="pea-input" data-item-search type="search" placeholder="${__(
									"Type item code"
								)}" autocomplete="off">
							</div>
							<div class="pea-field pea-filter-fuzzy">
								<label class="pea-label">${__("Fuzzy Search")}</label>
								<label class="pea-check pea-fuzzy-field">
									<input type="checkbox" data-fuzzy>
									<span>${__("Enable fuzzy search")}</span>
								</label>
							</div>
							<button class="pea-btn pea-btn-primary pea-search-btn" data-search>
								${this.icon("search")}<span>${__("Search Items")}</span>
							</button>
							<button class="pea-btn pea-clear-btn" data-clear>${__("Clear")}</button>
						</div>
						<div class="pea-loader" data-loader></div>
						<div class="pea-pills" data-filter-pills></div>
					</div>

					<div class="pea-metrics" data-metrics></div>

					<div class="pea-grid pea-selected-items-section">
						<div class="pea-card pea-selected-items-card selected-items-card">
							<div class="pea-card-head">
								<div>
									<h2>${__("Selected Items")}</h2>
									<span data-selected-subtitle>${__("No items selected")}</span>
								</div>
								<div class="pea-head-actions">
									<button class="pea-btn pea-btn-primary" data-open-issue-stock style="display:none;">
										${this.icon("file-plus")}<span>${__("Issue Stock")}</span>
									</button>
									<button class="pea-btn pea-btn-primary" data-open-accounting-action style="display:none;">
										${this.icon("wallet")}<span>${__("Accounting Action")}</span>
									</button>
									<button class="pea-btn pea-btn-danger" data-remove-all>${this.icon("trash")}<span>${__(
										"Remove All"
									)}</span></button>
								</div>
							</div>
							<div class="pea-table-wrap" data-selected-items></div>
						</div>
					</div>

				</section>

				<aside class="pea-drawer" data-drawer>
					<div class="pea-panel-head">
						<div>
							<div class="pea-panel-eyebrow" data-drawer-eyebrow></div>
							<h3 data-drawer-title></h3>
							<p data-drawer-subtitle></p>
						</div>
						<button class="pea-icon-btn" data-close-panels title="${__("Close")}">${this.icon("close")}</button>
					</div>
					<div class="pea-panel-body">
						<div class="pea-mini-grid" data-drawer-kpis></div>
						<div class="pea-table-wrap" data-drawer-table></div>
					</div>
				</aside>

				<section class="pea-modal-wrap" data-accounting-chooser>
					<div class="pea-modal pea-choice-modal" role="dialog" aria-modal="true">
						<button class="pea-icon-btn pea-modal-close" data-close-panels title="${__("Close")}">${this.icon(
							"close"
						)}</button>
						<div class="pea-panel-head">
							<div>
								<div class="pea-panel-eyebrow">${__("Accounting")}</div>
								<h3>${__("Accounting Action")}</h3>
								<p>${__("Choose the accounting entry you want to create.")}</p>
							</div>
						</div>
						<div class="pea-choice-grid">
							<button class="pea-choice-card" data-open-expense-entry>
								<b>${__("Expense Entry")}</b>
								<span>${__("Debit Expense Account, credit Capital / Fixed Asset / Adjustment Account.")}</span>
							</button>
							<button class="pea-choice-card" data-open-capitalization-entry>
								<b>${__("Capitalization Entry")}</b>
								<span>${__("Debit Capital / Fixed Asset Account, credit Source Expense Account.")}</span>
							</button>
						</div>
					</div>
				</section>

				<section class="pea-modal-wrap" data-expense-entry-modal>
					<div class="pea-modal" role="dialog" aria-modal="true">
						<button class="pea-icon-btn pea-modal-close" data-close-panels title="${__("Close")}">${this.icon(
							"close"
						)}</button>
						<div class="pea-panel-head">
							<div>
								<div class="pea-panel-eyebrow">${__("Expense Entry")}</div>
								<h3>${__("Create Expense Entry")}</h3>
								<p>${__(
									"Expense Entry: upar selected Expense Account debit hoga. Neeche table me Capital / Fixed Asset / Adjustment account credit hoga. Purchase Receipt amount change nahi hoga."
								)}</p>
							</div>
						</div>
						<div class="pea-modal-body">
							<div class="pea-form-grid">
								<div class="pea-field">
									<label>${__("Posting Date")} *</label>
									<input class="pea-input pea-mono" data-expense-posting-date type="date">
								</div>
								<div class="pea-field">
									<label>${__("Expense Account")} *</label>
									<select class="pea-input" data-expense-entry-account></select>
								</div>
							</div>
							<div class="pea-field">
								<label>${__("Remarks")}</label>
								<textarea class="pea-textarea" data-expense-entry-remarks rows="2">Expense Entry from Purchase Expense Analyzer</textarea>
							</div>
							<div class="pea-journal-toolbar">
								<button class="pea-btn pea-btn-primary" data-add-expense-entry-row>
									${this.icon("plus")}<span>${__("Add Expense Amount")}</span>
								</button>
							</div>
							<div class="pea-adjustment-summary" data-expense-entry-summary></div>
							<div class="pea-journal-preview" data-expense-entry-preview></div>
						</div>
						<div class="pea-modal-foot">
							<button class="pea-btn" data-close-panels>${__("Back")}</button>
							<div class="pea-foot-actions">
								<div class="pea-total" data-expense-entry-total>Debit = Credit: INR 0.00</div>
								<button class="pea-btn pea-btn-primary" data-create-expense-entry>
									${this.icon("check")}<span>${__("Create Expense Entry")}</span>
								</button>
							</div>
						</div>
					</div>
				</section>

				<section class="pea-modal-wrap" data-journal-modal>
					<div class="pea-modal" role="dialog" aria-modal="true" aria-labelledby="pea-journal-title">
						<button class="pea-icon-btn pea-modal-close" data-close-panels title="${__("Close")}">${this.icon(
							"close"
						)}</button>
						<div class="pea-panel-head">
							<div>
								<div class="pea-panel-eyebrow">${__("Manual Capitalization")}</div>
								<h3 id="pea-journal-title">${__("Create Capitalization Entry")}</h3>
								<p>${__(
									"Capitalization Entry: upar selected Capital / Fixed Asset Account debit hoga. Neeche table me Source Expense Account credit hoga. Purchase Receipt amount change nahi hoga."
								)}</p>
							</div>
						</div>
						<div class="pea-modal-body">
							<div class="pea-form-grid">
								<div class="pea-field">
									<label>${__("Posting Date")} *</label>
									<input class="pea-input pea-mono" data-posting-date type="date">
								</div>
								<div class="pea-control" data-capital-account-control></div>
							</div>
							<div class="pea-field">
								<label>${__("Remarks")}</label>
								<textarea class="pea-textarea" data-remarks rows="3">Auto Journal Entry from Purchase Expense Analyzer</textarea>
							</div>
							<div data-journal-warning></div>
							<div class="pea-journal-toolbar">
								<button class="pea-btn pea-btn-primary" data-add-expense-row>
									${this.icon("plus")}<span>${__("Add Capitalized Amount")}</span>
								</button>
							</div>
							<div class="pea-adjustment-summary" data-adjustment-summary></div>
							<div class="pea-journal-preview" data-journal-preview></div>
						</div>
						<div class="pea-modal-foot">
							<button class="pea-btn" data-close-panels>${__("Back")}</button>
							<div class="pea-foot-actions">
								<div class="pea-total" data-adjustment-total>Debit = Credit: INR 0.00</div>
								<button class="pea-btn pea-btn-primary" data-create-journal>
									${this.icon("check")}<span>${__("Create Capitalization Entry")}</span>
								</button>
							</div>
						</div>
					</div>
				</section>

				<section class="pea-modal-wrap" data-issue-chooser>
					<div class="pea-modal pea-choice-modal" role="dialog" aria-modal="true">
						<button class="pea-icon-btn pea-modal-close" data-close-panels title="${__("Close")}">${this.icon(
							"close"
						)}</button>
						<div class="pea-panel-head">
							<div>
								<div class="pea-panel-eyebrow">${__("Material Issue")}</div>
								<h3>${__("Issue Stock")}</h3>
								<p>${__("Choose how this stock issue should be treated.")}</p>
							</div>
						</div>
						<div class="pea-choice-grid">
							<button class="pea-choice-card" data-open-issue-expense>
								<b>${__("Issue Stock as Expense")}</b>
								<span>${__("Use when selected stock is consumed and should be expensed.")}</span>
							</button>
							<button class="pea-choice-card" data-open-issue-capitalized>
								<b>${__("Issue Stock as Capitalized")}</b>
								<span>${__("Use when selected stock should be treated as capital or fixed asset.")}</span>
							</button>
						</div>
					</div>
				</section>

				<section class="pea-modal-wrap" data-issue-modal>
					<div class="pea-modal" role="dialog" aria-modal="true" aria-labelledby="pea-issue-title">
						<button class="pea-icon-btn pea-modal-close" data-close-panels title="${__("Close")}">${this.icon(
							"close"
						)}</button>
						<div class="pea-panel-head">
							<div>
								<div class="pea-panel-eyebrow">${__("Material Issue")}</div>
								<h3 id="pea-issue-title">${__("Issue Stock")}</h3>
								<p>${__("This will create a Material Issue Stock Entry for selected item quantities.")}</p>
							</div>
						</div>
						<div class="pea-modal-body">
							<div class="pea-form-grid">
								<div class="pea-field">
									<label>${__("Posting Date")} *</label>
									<input class="pea-input pea-mono" data-issue-posting-date type="date">
								</div>
								<div class="pea-field">
									<label>${__("Company")}</label>
									<input class="pea-input" data-issue-company-display type="text" readonly>
								</div>
								<div class="pea-field">
									<label>${__("Purpose")}</label>
									<input class="pea-input" type="text" value="Material Issue" readonly>
								</div>
								<div class="pea-field">
									<label data-issue-account-label>${__("Expense Account")}</label>
									<select class="pea-input" data-issue-account></select>
								</div>
							</div>
							<div class="pea-field">
								<label>${__("Remarks")}</label>
								<textarea class="pea-textarea" data-issue-remarks rows="2">Stock issued from Purchase Expense Analyzer</textarea>
							</div>
							<div class="pea-journal-toolbar">
								<button class="pea-btn pea-btn-primary" data-add-issue-row>
									${this.icon("plus")}<span>${__("Add Issue Row")}</span>
								</button>
							</div>
							<div class="pea-adjustment-summary" data-issue-summary></div>
							<div class="pea-journal-preview pea-issue-preview" data-issue-preview></div>
						</div>
						<div class="pea-modal-foot">
							<button class="pea-btn" data-close-panels>${__("Back")}</button>
							<div class="pea-foot-actions">
								<div class="pea-total" data-issue-total>${__("Total")}: 0</div>
								<button class="pea-btn pea-btn-primary" data-create-issue-stock>
									${this.icon("check")}<span>${__("Issue Stock")}</span>
								</button>
							</div>
						</div>
					</div>
				</section>
			</div>
		`);
		this.page.main.append(this.$root);
		this.force_full_width();
		setTimeout(() => this.force_full_width(), 100);
		setTimeout(() => this.force_full_width(), 600);
	}

	force_full_width() {
		$("body").addClass("purchase-expense-analyzer-route");
		this.inject_full_width_styles();
		const css = {
			width: "100%",
			"max-width": "none",
			"min-width": "0",
			marginLeft: "0",
			marginRight: "0",
		};
		const parent_selectors =
			".container, .container-fluid, .page-container, .page-body, .page-content, .layout-main, .layout-main-section, .layout-main-section-wrapper";
		const collections = [
			this.$wrapper,
			this.$wrapper.closest(parent_selectors),
			this.$wrapper.parents(parent_selectors),
			this.page.main,
			this.page.main.parent(),
			this.page.main.closest(parent_selectors),
			this.page.main.parents(parent_selectors),
		];
		collections.forEach(($el) => {
			if ($el && $el.length) {
				$el.addClass("pea-full-width-host").css(css);
			}
		});
		if (this.$root && this.$root.length) {
			this.$root.css({
				width: "100vw",
				"max-width": "none",
				"margin-left": "calc(50% - 50vw)",
				"margin-right": "calc(50% - 50vw)",
			});
		}
	}

	inject_full_width_styles() {
		if (document.getElementById("pea-full-width-inline-style")) return;
		const style = document.createElement("style");
		style.id = "pea-full-width-inline-style";
		style.textContent = `
			body[data-route="purchase-expense-analyzer"] .layout-main-section-wrapper,
			body[data-route="purchase-expense-analyzer"] .layout-main-section,
			body[data-route="purchase-expense-analyzer"] .page-content,
			body[data-route="purchase-expense-analyzer"] .page-container,
			body.purchase-expense-analyzer-route .layout-main-section-wrapper,
			body.purchase-expense-analyzer-route .layout-main-section,
			body.purchase-expense-analyzer-route .page-content,
			body.purchase-expense-analyzer-route .page-container,
			body.purchase-expense-analyzer-route .container,
			body.purchase-expense-analyzer-route .container-fluid,
			body.purchase-expense-analyzer-route .page-body,
			body.purchase-expense-analyzer-route .layout-main,
			.pea-full-width-host {
				width: 100% !important;
				max-width: none !important;
				min-width: 0 !important;
				margin-left: 0 !important;
				margin-right: 0 !important;
				flex: 1 1 auto !important;
			}
			.purchase-expense-analyzer {
				width: 100vw !important;
				max-width: none !important;
				min-width: 0 !important;
				margin-top: -15px !important;
				margin-left: calc(50% - 50vw) !important;
				margin-right: calc(50% - 50vw) !important;
			}
			.purchase-expense-analyzer .pea-hero,
			.purchase-expense-analyzer .pea-hero-inner,
			.purchase-expense-analyzer .pea-content,
			.purchase-expense-analyzer .pea-filter-card,
			.purchase-expense-analyzer .pea-metrics,
			.purchase-expense-analyzer .pea-grid,
			.purchase-expense-analyzer .pea-card {
				width: 100% !important;
				max-width: none !important;
			}
			.purchase-expense-analyzer .pea-content {
				margin: 0 !important;
				padding: 28px 32px 34px !important;
			}
			.purchase-expense-analyzer .pea-filter-grid {
				display: grid !important;
				grid-template-columns:
					minmax(240px, 1.05fr)
					minmax(210px, 0.9fr)
					minmax(360px, 2.2fr)
					minmax(180px, 0.85fr)
					minmax(150px, auto)
					minmax(100px, auto) !important;
				gap: 16px !important;
				align-items: end !important;
				width: 100% !important;
			}
			.purchase-expense-analyzer .pea-filter-grid > * {
				min-width: 0 !important;
			}
			.purchase-expense-analyzer .pea-field,
			.purchase-expense-analyzer .pea-control,
			.purchase-expense-analyzer .frappe-control {
				min-width: 0 !important;
			}
			.purchase-expense-analyzer .pea-field,
			.purchase-expense-analyzer .pea-control {
				display: flex !important;
				flex-direction: column !important;
				justify-content: flex-end !important;
			}
			.purchase-expense-analyzer .pea-control .frappe-control,
			.purchase-expense-analyzer .pea-control .form-group,
			.purchase-expense-analyzer .pea-control .control-input-wrapper,
			.purchase-expense-analyzer .pea-control .control-input {
				margin: 0 !important;
				width: 100% !important;
			}
			.purchase-expense-analyzer .pea-field label:first-child,
			.purchase-expense-analyzer .pea-control .control-label {
				height: 18px !important;
				line-height: 18px !important;
				margin: 0 0 8px 0 !important;
				font-size: 11px !important;
				font-weight: 700 !important;
				letter-spacing: .08em !important;
				text-transform: uppercase !important;
			}
			.purchase-expense-analyzer .pea-input,
			.purchase-expense-analyzer .control-input,
			.purchase-expense-analyzer .input-with-feedback,
			.purchase-expense-analyzer .link-field,
			.purchase-expense-analyzer .awesomplete,
			.purchase-expense-analyzer .awesomplete > input,
			.purchase-expense-analyzer input[type="text"],
			.purchase-expense-analyzer input[type="search"],
			.purchase-expense-analyzer select,
			.purchase-expense-analyzer .frappe-control input,
			.purchase-expense-analyzer .control-input input,
			.purchase-expense-analyzer .control-input select {
				height: 44px !important;
				min-height: 44px !important;
				width: 100% !important;
				box-sizing: border-box !important;
			}
			.purchase-expense-analyzer .control-input input,
			.purchase-expense-analyzer .form-control,
			.purchase-expense-analyzer .input-with-feedback {
				height: 44px !important;
				min-height: 44px !important;
				border-radius: 12px !important;
				padding: 0 14px !important;
			}
			.purchase-expense-analyzer .pea-check-field {
				height: 70px !important;
				display: flex !important;
				flex-direction: column !important;
				justify-content: flex-end !important;
			}
			.purchase-expense-analyzer .pea-fuzzy-field {
				height: 44px !important;
				display: flex !important;
				align-items: center !important;
				gap: 8px !important;
				padding: 0 !important;
			}
			.purchase-expense-analyzer .pea-check {
				margin: 0 !important;
			}
			.purchase-expense-analyzer .pea-fuzzy-field input[type="checkbox"],
			.purchase-expense-analyzer input[type="checkbox"] {
				width: 15px !important;
				height: 15px !important;
				min-width: 15px !important;
				min-height: 15px !important;
				max-width: 15px !important;
				max-height: 15px !important;
				appearance: auto !important;
				-webkit-appearance: checkbox !important;
				transform: none !important;
			}
			.purchase-expense-analyzer .pea-search-btn,
			.purchase-expense-analyzer .pea-clear-btn {
				height: 44px !important;
				min-height: 44px !important;
				align-self: end !important;
				white-space: nowrap !important;
			}
			.purchase-expense-analyzer .pea-metrics {
				display: grid !important;
				grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
				gap: 16px !important;
				width: 100% !important;
			}
			.purchase-expense-analyzer .pea-grid {
				display: block !important;
				grid-template-columns: none !important;
				gap: 18px !important;
				width: 100% !important;
				max-width: none !important;
			}
			.purchase-expense-analyzer .pea-selected-items-section,
			.purchase-expense-analyzer .pea-selected-items-card,
			.purchase-expense-analyzer .selected-items-card,
			.purchase-expense-analyzer .pea-table-wrap[data-selected-items] {
				width: 100% !important;
				max-width: none !important;
				min-width: 0 !important;
				grid-column: 1 / -1 !important;
			}
			.purchase-expense-analyzer .pea-table-wrap[data-selected-items] {
				overflow-x: auto !important;
			}
			.purchase-expense-analyzer .pea-table-wrap[data-selected-items] table {
				width: 100% !important;
				max-width: none !important;
			}
			@media (max-width: 1200px) {
				.purchase-expense-analyzer .pea-filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
			}
			@media (max-width: 900px) {
				.purchase-expense-analyzer .pea-metrics,
				.purchase-expense-analyzer .pea-grid { grid-template-columns: 1fr !important; }
			}
			@media (max-width: 800px) {
				.purchase-expense-analyzer .pea-filter-grid { grid-template-columns: 1fr !important; }
			}
		`;
		document.head.appendChild(style);
	}

	make_controls() {
		this.capital_account_control = frappe.ui.form.make_control({
			parent: this.$("[data-capital-account-control]").get(0),
			df: {
				fieldtype: "Link",
				label: __("Capital / Fixed Asset Account"),
				options: "Account",
				reqd: 1,
				onchange: () => this.load_already_adjusted_amounts(),
				get_query: () => ({
					query: `${this.method_root}.get_capital_account_query`,
					filters: {
						company: this.get_company(),
					},
				}),
			},
			render_input: true,
		});

		this.$("[data-posting-date]").val(frappe.datetime.get_today());
	}

	bind_events() {
		this.$("[data-search]").on("click", () => this.search_items());
		this.$("[data-refresh]").on("click", () => this.refresh_data());
		this.$("[data-back]").on("click", () => window.history.back());
		this.$("[data-home]").on("click", () => {
			window.location.href = "/app";
		});
		this.$("[data-clear]").on("click", () => this.clear_all());
		this.$("[data-remove-all]").on("click", () => this.remove_all_items());
		this.$("[data-open-accounting-action]").on("click", () => this.open_accounting_chooser());
		this.$("[data-open-expense-entry]").on("click", () => this.open_expense_entry_modal());
		this.$("[data-open-capitalization-entry]").on("click", () => this.open_capitalization_entry_modal());
		this.$("[data-open-issue-stock]").on("click", () => this.open_issue_chooser());
		this.$("[data-open-issue-expense]").on("click", () => this.open_issue_modal("Expense"));
		this.$("[data-open-issue-capitalized]").on("click", () => this.open_issue_modal("Capitalized"));
		this.$("[data-close-panels]").on("click", () => this.close_panels());
		this.$("[data-add-expense-entry-row]").on("click", () => this.add_expense_entry_row());
		this.$("[data-create-expense-entry]").on("click", () => this.create_expense_entry());
		this.$("[data-create-journal]").on("click", () => this.create_journal_entry());
		this.$("[data-add-expense-row]").on("click", () => this.add_journal_row());
		this.$("[data-add-issue-row]").on("click", () => this.add_issue_row());
		this.$("[data-create-issue-stock]").on("click", () => this.create_issue_stock_entry());
		this.$("[data-company-select], [data-financial-year-select]").on("change", () => this.on_filter_change());
		this.$("[data-item-search]").on("keydown", (event) => {
			if (event.key === "Enter") {
				this.search_items();
			}
		});

		this.$("[data-selected-items]").on("click", "[data-remove-item]", (event) => {
			event.stopPropagation();
			this.remove_item($(event.currentTarget).data("remove-item"));
		});

		this.$("[data-selected-items]").on("click", "tbody tr[data-item-code]", (event) => {
			if ($(event.target).closest("button").length) return;
			this.open_purchase_details_drawer($(event.currentTarget).data("item-code"));
		});

		this.$("[data-selected-items]").on("click", "[data-purchase-detail], [data-expense-detail], [data-capitalized-detail]", (event) => {
			event.preventDefault();
			event.stopPropagation();
			const item_code = $(event.currentTarget).closest("tr[data-item-code]").data("item-code");
			if ($(event.currentTarget).is("[data-purchase-detail]")) {
				this.open_purchase_details_drawer(item_code);
			} else if ($(event.currentTarget).is("[data-expense-detail]")) {
				this.open_expense_details_drawer(item_code);
			} else if ($(event.currentTarget).is("[data-capitalized-detail]")) {
				this.open_capitalized_drawer(item_code);
			}
		});

		this.$("[data-expance-detail]").on("click", "tbody tr[data-expense-account]", (event) => {
			const $row = $(event.currentTarget);
			this.open_expense_drawer($row.data("expense-account"), $row.data("item-group"));
		});

		this.$("[data-drawer-table]").on("click", "[data-purchase-receipt]", (event) => {
			event.preventDefault();
			this.open_doc_new_tab("purchase-receipt", $(event.currentTarget).data("purchase-receipt"));
		});
		this.$("[data-drawer-table]").on("click", "[data-purchase-invoice]", (event) => {
			event.preventDefault();
			this.open_doc_new_tab("purchase-invoice", $(event.currentTarget).data("purchase-invoice"));
		});

		this.$("[data-drawer-table], [data-expance-detail]").on("click", "[data-stock-entry]", (event) => {
			event.preventDefault();
			event.stopPropagation();
			this.open_doc_new_tab("stock-entry", $(event.currentTarget).data("stock-entry"));
		});
		this.$("[data-drawer-table]").on("click", "[data-journal-entry]", (event) => {
			event.preventDefault();
			event.stopPropagation();
			this.open_doc_new_tab("journal-entry", $(event.currentTarget).data("journal-entry"));
		});

		this.$("[data-journal-preview]").on("change", "[data-expense-select]", (event) => {
			this.sync_journal_expense_row(event.currentTarget);
			this.update_adjustment_total();
		});
		this.$("[data-journal-preview]").on("input", "[data-adjust-amount]", (event) => {
			this.sync_adjustment_row(event.currentTarget);
			this.update_adjustment_total();
		});
		this.$("[data-journal-preview]").on("click", "[data-remove-journal-row]", (event) => {
			this.remove_journal_row($(event.currentTarget).data("remove-journal-row"));
		});

		this.$("[data-expense-entry-preview]").on("change", "[data-expense-entry-account-row]", (event) => {
			this.sync_expense_entry_account_row(event.currentTarget);
			this.update_expense_entry_total();
		});
		this.$("[data-expense-entry-preview]").on("change", "[data-expense-entry-detail-row]", (event) => {
			this.sync_expense_entry_detail_row(event.currentTarget);
			this.update_expense_entry_total();
		});
		this.$("[data-expense-entry-preview]").on("input", "[data-expense-entry-amount]", (event) => {
			this.sync_expense_entry_amount(event.currentTarget);
			this.update_expense_entry_total();
		});
		this.$("[data-expense-entry-preview]").on("click", "[data-remove-expense-entry-row]", (event) => {
			this.remove_expense_entry_row($(event.currentTarget).data("remove-expense-entry-row"));
		});

		this.$("[data-issue-preview]").on("change", "[data-issue-item]", (event) => {
			this.sync_issue_item(event.currentTarget);
		});
		this.$("[data-issue-preview]").on("change", "[data-issue-warehouse]", (event) => {
			this.sync_issue_warehouse(event.currentTarget);
		});
		this.$("[data-issue-preview]").on("input", "[data-issue-qty]", (event) => {
			this.sync_issue_qty(event.currentTarget);
		});
		this.$("[data-issue-preview]").on("click", "[data-remove-issue-row]", (event) => {
			this.remove_issue_row($(event.currentTarget).data("remove-issue-row"));
		});
		this.$("[data-expense-entry-account]").on("change", () => this.update_expense_entry_total());
	}

	async load_filter_options() {
		try {
			const [company_response, fy_response] = await Promise.all([
				frappe.call({ method: `${this.method_root}.get_companies` }),
				frappe.call({ method: `${this.method_root}.get_fiscal_years` }),
			]);
			this.populate_select(
				this.$("[data-company-select]"),
				company_response.message || [],
				__("Select company")
			);
			this.populate_select(
				this.$("[data-financial-year-select]"),
				fy_response.message || [],
				__("Select year")
			);
			this.render_pills();
		} catch (error) {
			this.show_error(__("Filter options failed to load"), error);
		}
	}

	populate_select($select, rows, placeholder) {
		const current = $select.val();
		const default_row = rows.find((row) => row.is_default) || rows[0];
		$select.html(`
			<option value="">${this.escape(placeholder)}</option>
			${rows
				.map(
					(row) =>
						`<option value="${this.attr(row.name)}">${this.escape(row.label || row.name)}</option>`
				)
				.join("")}
		`);
		$select.val(current || (default_row && default_row.name) || "");
	}

	$(selector) {
		return this.$root.find(selector);
	}

	open_doc_new_tab(route, name) {
		if (!name) return;
		const url = frappe.urllib.get_full_url(`/app/${route}/${encodeURIComponent(name)}`);
		window.open(url, "_blank");
	}

	get_company() {
		return this.$("[data-company-select]").val();
	}

	get_financial_year() {
		return this.$("[data-financial-year-select]").val();
	}

	get_item_codes() {
		return this.state.selected_items.map((item) => item.item_code);
	}

	get_selected_item(item_code) {
		return (this.state.selected_items || []).find((row) => row.item_code === item_code);
	}

	get_search_query() {
		return (this.$("[data-item-search]").val() || "").trim();
	}

	is_fuzzy() {
		return this.$("[data-fuzzy]").is(":checked");
	}

	set_loading(is_loading) {
		this.state.loading = is_loading;
		this.$(".pea-filter-card").toggleClass("is-loading", is_loading);
		this.$("[data-search], [data-refresh]").prop("disabled", is_loading);
	}

	validate_filters() {
		if (!this.get_company()) {
			frappe.msgprint({ title: __("Company Required"), message: __("Please select a company."), indicator: "red" });
			return false;
		}
		if (!this.get_financial_year()) {
			frappe.msgprint({
				title: __("Financial Year Required"),
				message: __("Please select a financial year."),
				indicator: "red",
			});
			return false;
		}
		return true;
	}

	async on_filter_change() {
		this.render_pills();
		if (this.state.selected_items.length) {
			await this.load_data();
		}
	}

	async search_items() {
		if (!this.validate_filters()) return;

		const query = this.get_search_query();
		if (!query) {
			frappe.msgprint({ title: __("Search Required"), message: __("Type item_code or item_name."), indicator: "red" });
			return;
		}

		this.set_loading(true);
		this.state.last_query = query;
		this.state.last_mode = this.is_fuzzy() ? "Fuzzy" : "Single";

		try {
			const response = await frappe.call({
				method: `${this.method_root}.search_items`,
				args: {
					query,
					fuzzy: this.is_fuzzy() ? 1 : 0,
				},
			});

			this.state.selected_items = response.message || [];
			await this.load_data();

			const count = this.state.selected_items.length;
			frappe.show_alert({
				message: count ? __("{0} item(s) selected", [count]) : __("No matching item found"),
				indicator: count ? "green" : "orange",
			});
		} catch (error) {
			this.show_error(__("Item search failed"), error);
		} finally {
			this.set_loading(false);
			this.render();
		}
	}

	async refresh_data() {
		if (!this.state.selected_items.length) {
			this.render();
			return;
		}
		if (!this.validate_filters()) return;
		this.set_loading(true);
		try {
			await this.load_data();
			frappe.show_alert({ message: __("Dashboard refreshed"), indicator: "green" });
		} catch (error) {
			this.show_error(__("Refresh failed"), error);
		} finally {
			this.set_loading(false);
			this.render();
		}
	}

	async load_data() {
		const item_codes = this.get_item_codes();
		if (!item_codes.length || !this.get_company() || !this.get_financial_year()) {
			this.state.expance_detail = [];
			this.state.stock_detail = [];
			this.state.full_data_totals = {};
			this.render();
			return;
		}

		const args = {
			company: this.get_company(),
			financial_year: this.get_financial_year(),
			items: JSON.stringify(item_codes),
		};

		const [full_response, expense_response] = await Promise.all([
			frappe.call({
				method: `${this.method_root}.get_selected_items_full_data`,
				args: {
					company: this.get_company(),
					financial_year: this.get_financial_year(),
					item_codes: JSON.stringify(item_codes),
				},
			}),
			frappe.call({
				method: `${this.method_root}.get_expance_detail`,
				args,
			}),
		]);

		const full_data = full_response.message || {};
		this.state.selected_items = full_data.items || [];
		this.state.full_data_totals = full_data.totals || {};
		this.state.expance_detail = expense_response.message || [];
		this.state.stock_detail = this.state.selected_items.flatMap((item) => item.warehouse_stock || []);
		this.log_full_data_debug();
		this.render();
	}

	log_full_data_debug() {
		if (!window.console || !console.table) return;
		console.table(
			(this.state.selected_items || []).map((item) => ({
				item_code: item.item_code,
				purchase_entries: (item.purchase_entries || []).length,
				purchase_amount: item.purchase_amount || 0,
				expense_entries: (item.expense_entries || []).length,
				expense_amount: item.expense_amount || 0,
				capitalized_entries: (item.capitalized_entries || []).length,
				capitalized_amount: item.capitalized_amount || 0,
			}))
		);
	}

	async refresh_page_data_after_action() {
		if (!this.state.selected_items.length) {
			this.render();
			return;
		}
		if (!this.get_company() || !this.get_financial_year()) {
			this.render();
			return;
		}
		this.set_loading(true);
		try {
			await this.load_data();
		} catch (error) {
			this.show_error(__("Page data refresh failed"), error);
		} finally {
			this.set_loading(false);
			this.render();
		}
	}

	async load_account_options() {
		if (!this.get_company()) return;
		try {
			const [expense_response, capital_response] = await Promise.all([
				frappe.call({
					method: `${this.method_root}.get_expense_accounts`,
					args: { company: this.get_company() },
				}),
				frappe.call({
					method: `${this.method_root}.get_capital_or_fixed_asset_accounts`,
					args: { company: this.get_company() },
				}),
			]);
			this.state.expense_accounts = expense_response.message || [];
			this.state.capital_accounts = capital_response.message || [];
		} catch (error) {
			this.show_error(__("Account options failed to load"), error);
		}
	}

	clear_all() {
		this.$("[data-item-search]").val("");
		this.state.last_query = "";
		this.state.last_mode = this.is_fuzzy() ? "Fuzzy" : "Single";
		this.remove_all_items();
	}

	remove_all_items() {
		this.state.selected_items = [];
		this.state.expance_detail = [];
		this.state.stock_detail = [];
		this.state.full_data_totals = {};
		this.render();
	}

	async remove_item(item_code) {
		this.state.selected_items = this.state.selected_items.filter((item) => item.item_code !== item_code);
		if (this.state.selected_items.length) {
			await this.load_data();
		} else {
			this.state.expance_detail = [];
			this.state.stock_detail = [];
			this.state.full_data_totals = {};
			this.render();
		}
	}

	render() {
		this.render_pills();
		this.render_metrics();
		this.render_selected_items();
	}

	render_pills() {
		const company = this.get_company() || __("Not selected");
		const financial_year = this.get_financial_year() || __("Not selected");
		const search = this.get_search_query() || this.state.last_query || __("Not set");
		const mode = this.is_fuzzy() ? "Fuzzy" : "Single";

		this.$("[data-filter-pills]").html(`
			<span class="pea-pill"><span>${__("Company")}:</span><b>${this.escape(company)}</b></span>
			<span class="pea-pill"><span>${__("Financial Year")}:</span><b class="pea-mono">${this.escape(
				financial_year
			)}</b></span>
			<span class="pea-pill"><span>${__("Search")}:</span><b>${this.escape(search)}</b></span>
			<span class="pea-pill"><span>${__("Mode")}:</span><b>${this.escape(mode)}</b></span>
		`);
	}

	render_metrics() {
		const totals = this.state.full_data_totals || {};
		const purchase_amount = this.to_number(totals.purchase_amount);
		const expense_amount = this.to_number(totals.expense_amount);
		const capitalized_amount = this.to_number(totals.capitalized_amount);

		const metrics = [
			{ label: __("Selected Items"), value: this.state.selected_items.length, icon: "box", sub: __("Active selection") },
			{ label: __("Purchase Amount"), value: this.format_amount(purchase_amount), icon: "rupee", sub: __("From Purchase Receipts") },
			{ label: __("Expense Amount"), value: this.format_amount(expense_amount), icon: "wallet", sub: __("From Stock Entries") },
			{
				label: __("Capitalized Amount"),
				value: this.format_amount(capitalized_amount),
				icon: "layers",
				sub: __("Submitted Journal Entries"),
			},
		];

		this.$("[data-metrics]").html(
			metrics
				.map(
					(metric, index) => `
						<div class="pea-card pea-metric pea-metric-${index + 1}">
							<div class="pea-metric-icon">${this.icon(metric.icon)}</div>
							<div>
								<div class="pea-metric-label">${this.escape(metric.label)}</div>
								<div class="pea-metric-value">${metric.value}</div>
								<div class="pea-metric-sub">${this.escape(metric.sub)}</div>
							</div>
						</div>
					`
				)
				.join("")
		);
	}

	render_selected_items() {
		this.$("[data-open-issue-stock]").toggle(this.has_issueable_stock());
		this.$("[data-open-accounting-action]").toggle(this.state.selected_items.length > 0);
		this.$("[data-selected-subtitle]").text(
			this.state.selected_items.length
				? __("{0} item(s) ready for analysis", [this.state.selected_items.length])
				: __("No items selected")
		);

		if (!this.state.selected_items.length) {
			this.$("[data-selected-items]").html(this.empty_state(__("No items selected yet."), __("Search to load items.")));
			return;
		}

		this.$("[data-selected-items]").html(`
			<table class="pea-table">
				<thead>
					<tr>
						<th>#</th>
						<th>${__("Item Name")}</th>
						<th>${__("Item Group")}</th>
						<th>${__("Stock UOM")}</th>
						<th>${__("Warehouse")}</th>
						<th>${__("Purchase Details")}</th>
						<th>${__("Expense Details")}</th>
						<th>${__("Capitalized Details")}</th>
					</tr>
				</thead>
				<tbody>
					${this.state.selected_items
						.map((item, index) => {
							const stock = this.get_stock_summary(item.item_code);
							return `
								<tr data-item-code="${this.attr(item.item_code)}">
									<td class="pea-mono">${index + 1}</td>
									<td>
										<div class="pea-item-code-cell">
											<span class="pea-code">${this.escape(item.item_code)}</span>
											<button class="pea-icon-btn pea-danger-soft pea-inline-delete" data-remove-item="${this.attr(
												item.item_code
											)}" title="${__("Remove")}">${this.icon("trash")}</button>
										</div>
									</td>
									<td>${this.escape(item.item_group)}</td>
									<td class="pea-mono">${this.escape(item.stock_uom)}</td>
									<td>${stock.warehouses}</td>
									<td><button class="pea-btn pea-btn-soft pea-detail-btn" data-purchase-detail="${this.attr(item.item_code)}">${__("View")}</button></td>
									<td><button class="pea-btn pea-btn-soft pea-detail-btn" data-expense-detail="${this.attr(item.item_code)}">${__("View")}</button></td>
									<td><button class="pea-btn pea-btn-soft pea-detail-btn" data-capitalized-detail="${this.attr(item.item_code)}">${__("View")}</button></td>
								</tr>
							`;
						})
						.join("")}
				</tbody>
			</table>
		`);
	}

	has_issueable_stock() {
		return this.state.stock_detail.some((row) => this.to_number(row.stock_qty) > 0);
	}

	get_stock_summary(item_code) {
		const rows = this.state.stock_detail.filter((row) => row.item_code === item_code);
		if (!rows.length) {
			return {
				warehouses: `<div class="pea-stock-stack"><span class="pea-muted-text">${__("No stock")}</span><span class="pea-stock-total stock-chip total">${__(
					"Total"
				)}: ${this.format_qty(0)}</span></div>`,
				qty: this.format_qty(0),
			};
		}
		const total_qty = rows.reduce((total, row) => total + this.to_number(row.stock_qty), 0);

		return {
			warehouses: `<div class="pea-stock-stack">${rows
				.map(
					(row) =>
						`<span class="pea-stock-chip stock-chip">${this.escape(row.warehouse)}: ${this.format_qty(
							row.stock_qty
						)}</span>`
				)
				.join(" ")}<span class="pea-stock-total stock-chip total">${__("Total")}: ${this.format_qty(total_qty)}</span></div>`,
			qty: this.format_qty(total_qty),
		};
	}

	render_expance_detail() {
		this.$("[data-open-journal]").prop("disabled", !this.state.expance_detail.length);

		if (!this.state.expance_detail.length) {
			this.$("[data-expance-detail]").html(
				this.empty_state(
					__("No Purchase Receipt entries found."),
					__("Submitted Purchase Receipt data will appear here.")
				)
			);
			return;
		}

		const totals = this.state.expance_detail.reduce(
			(acc, row) => {
				acc.qty += this.to_number(row.purchase_qty);
				acc.purchase += this.to_number(row.purchase_amount);
				acc.stock_qty += this.to_number(row.stock_entry_qty);
				acc.expense += this.to_number(row.stock_entry_expense_amount || row.expense_amount);
				acc.capitalized += this.to_number(row.already_capitalized_amount);
				acc.available += this.to_number(row.available_expense_amount);
				acc.items += this.to_number(row.items_count);
				return acc;
			},
			{ items: 0, qty: 0, purchase: 0, stock_qty: 0, expense: 0, capitalized: 0, available: 0 }
		);

		this.$("[data-expance-detail]").html(`
			<table class="pea-table">
				<thead>
					<tr>
						<th>#</th>
						<th>${__("Source Expense Account")}</th>
						<th>${__("Item Group")}</th>
						<th class="pea-right">${__("Items Count")}</th>
						<th class="pea-right">${__("Purchase Qty")}</th>
						<th class="pea-right">${__("Purchase Amount")}</th>
						<th class="pea-right">${__("Stock Entry Qty")}</th>
						<th class="pea-right">${__("Stock Entry Expense Amount")}</th>
						<th class="pea-right">${__("Already Capitalized")}</th>
						<th class="pea-right">${__("Available Expense Amount")}</th>
					</tr>
				</thead>
				<tbody>
					${this.state.expance_detail
						.map(
							(row, index) => `
								<tr data-expense-account="${this.attr(row.expense_account)}" data-item-group="${this.attr(
								row.item_group
							)}">
									<td class="pea-mono">${index + 1}</td>
									<td class="pea-linkish ${row.expense_account === "Not Mapped" ? "pea-warning-text" : ""}">${this.escape(
								row.expense_account
							)}</td>
									<td>${this.escape(row.item_group)}</td>
									<td class="pea-right pea-mono">${this.escape(row.items_count)}</td>
									<td class="pea-right pea-mono">${this.format_qty(row.purchase_qty)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.purchase_amount)}</td>
									<td class="pea-right pea-mono">${this.format_qty(row.stock_entry_qty)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.stock_entry_expense_amount || row.expense_amount)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.already_capitalized_amount)}</td>
									<td class="pea-right pea-amount ${
										this.to_number(row.available_expense_amount) <= 0 ? "pea-warning-text" : ""
									}">${this.to_number(row.available_expense_amount) <= 0 ? __("Fully Capitalized") : this.format_amount(row.available_expense_amount)}</td>
								</tr>
							`
						)
						.join("")}
					<tr class="pea-total-row">
						<td colspan="3"><b>${__("Total")}</b></td>
						<td class="pea-right pea-mono"><b>${this.format_qty(totals.items)}</b></td>
						<td class="pea-right pea-mono"><b>${this.format_qty(totals.qty)}</b></td>
						<td class="pea-right pea-amount"><b>${this.format_amount(totals.purchase)}</b></td>
						<td class="pea-right pea-mono"><b>${this.format_qty(totals.stock_qty)}</b></td>
						<td class="pea-right pea-amount"><b>${this.format_amount(totals.expense)}</b></td>
						<td class="pea-right pea-amount"><b>${this.format_amount(totals.capitalized)}</b></td>
						<td class="pea-right pea-amount"><b>${this.format_amount(totals.available)}</b></td>
					</tr>
				</tbody>
			</table>
		`);
	}

	render_stock_entry_links(links) {
		if (!links || !links.length) {
			return `<span class="pea-muted-text">${__("No Stock Entry")}</span>`;
		}
		return `<div class="pea-doc-chip-row">${links
			.map(
				(name) =>
					`<a href="#" class="pea-doc-chip" data-stock-entry="${this.attr(name)}">${this.escape(name)}</a>`
			)
			.join("")}</div>`;
	}

	render_stock_detail() {
		if (!this.state.selected_items.length) {
			this.$("[data-stock-detail]").html(
				this.empty_state(__("No stock detail."), __("Select items to see warehouse-wise stock."))
			);
			return;
		}

		if (!this.state.stock_detail.length) {
			this.$("[data-stock-detail]").html(
				this.empty_state(__("No stock found."), __("No Bin rows were found for the selected company."))
			);
			return;
		}

		this.$("[data-stock-detail]").html(`
			<table class="pea-table">
				<thead>
					<tr>
						<th>#</th>
						<th>${__("Item Name")}</th>
						<th>${__("Item Group")}</th>
						<th>${__("Warehouse")}</th>
						<th class="pea-right">${__("Stock Qty")}</th>
						<th>${__("UOM")}</th>
					</tr>
				</thead>
				<tbody>
					${this.state.stock_detail
						.map(
							(row, index) => `
								<tr data-item-code="${this.attr(row.item_code)}">
									<td class="pea-mono">${index + 1}</td>
									<td class="pea-code">${this.escape(row.item_code)}</td>
									<td class="pea-strong">${this.escape(row.item_name)}</td>
									<td>${this.escape(row.item_group)}</td>
									<td>${this.escape(row.warehouse)}</td>
									<td class="pea-right pea-amount">${this.format_qty(row.stock_qty)}</td>
									<td class="pea-mono">${this.escape(row.uom)}</td>
								</tr>
							`
						)
						.join("")}
				</tbody>
			</table>
		`);
	}

	open_issue_chooser() {
		if (!this.validate_filters()) return;
		if (!this.state.selected_items.length) {
			frappe.msgprint({ title: __("Items Required"), message: __("Select at least one item first."), indicator: "red" });
			return;
		}
		if (!this.has_issueable_stock()) {
			frappe.msgprint({
				title: __("Stock Required"),
				message: __("No available stock found for selected items."),
				indicator: "orange",
			});
			return;
		}
		this.$(".pea-backdrop").addClass("is-active");
		this.$("[data-issue-chooser]").addClass("is-active");
	}

	async open_issue_modal(mode) {
		if (!this.validate_filters()) return;
		if (!this.state.selected_items.length) {
			frappe.msgprint({ title: __("Items Required"), message: __("Select at least one item first."), indicator: "red" });
			return;
		}
		if (!this.has_issueable_stock()) {
			frappe.msgprint({
				title: __("Stock Required"),
				message: __("No available stock found for selected items."),
				indicator: "orange",
			});
			return;
		}

		await this.load_account_options();
		this.state.issue_mode = mode === "Capitalized" ? "Capitalized" : "Expense";
		const is_capitalized = this.state.issue_mode === "Capitalized";
		this.$("#pea-issue-title").text(is_capitalized ? __("Issue Stock as Capitalized") : __("Issue Stock as Expense"));
		this.$("[data-issue-account-label]").text(is_capitalized ? __("Capital / Fixed Asset Account") : __("Expense Account"));
		this.populate_account_select(
			this.$("[data-issue-account]"),
			is_capitalized ? this.state.capital_accounts : this.state.expense_accounts,
			is_capitalized ? __("Select Capital / Fixed Asset Account") : __("Select Expense Account")
		);
		this.$("[data-issue-posting-date]").val(frappe.datetime.get_today());
		this.$("[data-issue-company-display]").val(this.get_company());
		if (!this.$("[data-issue-remarks]").val()) {
			this.$("[data-issue-remarks]").val("Stock issued from Purchase Expense Analyzer");
		}
		this.state.manual_issue_rows = [];
		this.state.issue_stock_options = [];
		this.$("[data-create-issue-stock]").prop("disabled", true).hide();
		this.$("[data-issue-preview]").html(this.loading_state(__("Loading available stock...")));
		this.$("[data-issue-chooser]").removeClass("is-active");
		this.$(".pea-backdrop").addClass("is-active");
		this.$("[data-issue-modal]").addClass("is-active");

		try {
			const response = await frappe.call({
				method: `${this.method_root}.get_issue_stock_options`,
				args: {
					company: this.get_company(),
					items: JSON.stringify(this.get_item_codes()),
				},
			});
			this.state.issue_stock_options = response.message || [];
			this.render_issue_rows();
			this.update_issue_total();
		} catch (error) {
			this.show_error(__("Could not load available stock"), error);
			this.$("[data-issue-preview]").html(
				this.empty_state(__("Unable to load stock."), __("Please try again."))
			);
		}
	}

	get_issue_item_options() {
		const seen = new Set();
		return this.state.issue_stock_options
			.filter((row) => this.to_number(row.available_qty) > 0)
			.filter((row) => {
				if (seen.has(row.item_code)) return false;
				seen.add(row.item_code);
				return true;
			});
	}

	get_issue_warehouse_options(item_code) {
		return this.state.issue_stock_options.filter(
			(row) => row.item_code === item_code && this.to_number(row.available_qty) > 0
		);
	}

	render_issue_rows() {
		const item_options = this.get_issue_item_options();
		this.$("[data-issue-preview]").html(`
			<table class="pea-table">
				<thead>
					<tr>
						<th>#</th>
						<th>${__("Item")}</th>
						<th>${__("Source Warehouse")}</th>
						<th class="pea-right">${__("Available Qty")}</th>
						<th class="pea-right">${__("Issue Qty")}</th>
						<th>${__("Stock UOM")}</th>
						<th class="pea-right">${__("Basic Rate")}</th>
						<th class="pea-right">${__("Amount")}</th>
						<th class="pea-center">${__("Remove")}</th>
					</tr>
				</thead>
				<tbody>
					${
						this.state.manual_issue_rows.length
							? this.state.manual_issue_rows.map((row, index) => this.render_issue_row(row, index, item_options)).join("")
							: `<tr><td colspan="9">${this.empty_state(
									__("No issue row added yet."),
									__("Click Add Issue Row, select item and source warehouse, then enter issue quantity.")
							  )}</td></tr>`
					}
				</tbody>
			</table>
		`);
	}

	render_issue_row(row, index, item_options) {
		const warehouse_options = row.item_code ? this.get_issue_warehouse_options(row.item_code) : [];
		const amount = this.to_number(row.issue_qty) * this.to_number(row.basic_rate);
		return `
			<tr>
				<td class="pea-mono">${index + 1}</td>
				<td>
					<select class="pea-input pea-select" data-issue-item data-index="${index}">
						<option value="">${__("Select Item")}</option>
						${item_options
							.map(
								(option) => `
									<option value="${this.attr(option.item_code)}" ${option.item_code === row.item_code ? "selected" : ""}>
										${this.escape(option.item_code)} / ${this.escape(option.item_name)}
									</option>
								`
							)
							.join("")}
					</select>
				</td>
				<td>
					<select class="pea-input pea-select" data-issue-warehouse data-index="${index}" ${row.item_code ? "" : "disabled"}>
						<option value="">${__("Select Warehouse")}</option>
						${warehouse_options
							.map(
								(option) => `
									<option value="${this.attr(option.warehouse)}" ${option.warehouse === row.s_warehouse ? "selected" : ""}>
										${this.escape(option.warehouse)}
									</option>
								`
							)
							.join("")}
					</select>
				</td>
				<td class="pea-right pea-mono">${this.format_qty(row.available_qty)}</td>
				<td class="pea-right">
					<input class="pea-input pea-input-small pea-mono" data-issue-qty data-index="${index}" type="number" min="0" max="${this.attr(
						row.available_qty || 0
					)}" step="0.001" value="${this.attr(row.issue_qty || "")}" ${row.s_warehouse ? "" : "disabled"}>
				</td>
				<td class="pea-mono">${this.escape(row.stock_uom || "-")}</td>
				<td class="pea-right pea-amount">${this.format_amount(row.basic_rate)}</td>
				<td class="pea-right pea-amount" data-issue-row-amount data-index="${index}">${this.format_amount(amount)}</td>
				<td class="pea-center">
					<button class="pea-icon-btn pea-danger-soft" data-remove-issue-row="${index}" title="${__("Remove")}">
						${this.icon("trash")}
					</button>
				</td>
			</tr>
		`;
	}

	add_issue_row() {
		if (!this.state.issue_stock_options.length) {
			frappe.msgprint({
				title: __("Stock Required"),
				message: __("No available stock found for selected items."),
				indicator: "orange",
			});
			return;
		}
		this.state.manual_issue_rows.push({
			item_code: "",
			item_name: "",
			s_warehouse: "",
			available_qty: 0,
			issue_qty: "",
			stock_uom: "",
			basic_rate: 0,
		});
		this.render_issue_rows();
		this.update_issue_total();
	}

	remove_issue_row(index) {
		this.state.manual_issue_rows.splice(index, 1);
		this.render_issue_rows();
		this.update_issue_total();
	}

	sync_issue_item(target) {
		const $target = $(target);
		const index = Number($target.data("index"));
		const item_code = $target.val();
		const option = this.get_issue_item_options().find((row) => row.item_code === item_code);
		if (!this.state.manual_issue_rows[index]) return;

		this.state.manual_issue_rows[index] = {
			item_code: option ? option.item_code : "",
			item_name: option ? option.item_name : "",
			s_warehouse: "",
			available_qty: 0,
			issue_qty: "",
			stock_uom: option ? option.stock_uom : "",
			basic_rate: 0,
		};
		this.render_issue_rows();
		this.update_issue_total();
	}

	sync_issue_warehouse(target) {
		const $target = $(target);
		const index = Number($target.data("index"));
		const row = this.state.manual_issue_rows[index];
		if (!row) return;
		const option = this.get_issue_warehouse_options(row.item_code).find(
			(item) => item.warehouse === $target.val()
		);
		row.s_warehouse = option ? option.warehouse : "";
		row.available_qty = option ? this.to_number(option.available_qty) : 0;
		row.stock_uom = option ? option.stock_uom : row.stock_uom;
		row.basic_rate = option ? this.to_number(option.valuation_rate) : 0;
		row.issue_qty = "";
		this.render_issue_rows();
		this.update_issue_total();
	}

	sync_issue_qty(target) {
		const $target = $(target);
		const index = Number($target.data("index"));
		const row = this.state.manual_issue_rows[index];
		if (!row) return;
		let value = this.to_number($target.val());
		if (value < 0) value = 0;
		if (value > this.to_number(row.available_qty)) {
			value = this.to_number(row.available_qty);
			frappe.show_alert({
				message: __("Issue Qty cannot be greater than available stock. Available Qty is {0}.", [
					this.format_qty(row.available_qty),
				]),
				indicator: "orange",
			});
		}
		row.issue_qty = value || "";
		$target.val(row.issue_qty);
		this.$(`[data-issue-row-amount][data-index="${index}"]`).text(
			this.format_amount(this.to_number(row.issue_qty) * this.to_number(row.basic_rate))
		);
		this.update_issue_total();
	}

	get_selected_issue_rows(show_validation) {
		const rows = [];
		for (const row of this.state.manual_issue_rows) {
			const issue_qty = this.to_number(row.issue_qty);
			const available_qty = this.to_number(row.available_qty);
			if (!row.item_code && !row.s_warehouse && issue_qty <= 0) continue;
			if (!row.item_code || !row.s_warehouse) {
				if (show_validation) {
					frappe.msgprint({ title: __("Incomplete Row"), message: __("Select item and source warehouse."), indicator: "red" });
				}
				return [];
			}
			if (issue_qty <= 0) {
				if (show_validation) {
					frappe.msgprint({ title: __("Issue Qty Required"), message: __("Issue Qty must be greater than zero."), indicator: "red" });
				}
				return [];
			}
			if (issue_qty > available_qty) {
				if (show_validation) {
					frappe.msgprint({
						title: __("Invalid Issue Qty"),
						message: __("Issue Qty cannot be greater than available stock. Available Qty is {0}.", [
							this.format_qty(available_qty),
						]),
						indicator: "red",
					});
				}
				return [];
			}
			rows.push({
				item_code: row.item_code,
				s_warehouse: row.s_warehouse,
				available_qty,
				issue_qty,
				stock_uom: row.stock_uom,
				basic_rate: this.to_number(row.basic_rate),
			});
		}
		return rows;
	}

	update_issue_total() {
		const rows = this.get_selected_issue_rows(false);
		const total_qty = rows.reduce((sum, row) => sum + this.to_number(row.issue_qty), 0);
		const total_amount = rows.reduce(
			(sum, row) => sum + this.to_number(row.issue_qty) * this.to_number(row.basic_rate),
			0
		);
		const has_total = rows.length > 0 && total_qty > 0;
		this.$("[data-issue-total]").text(
			`${__("Total Issue Qty")}: ${this.format_qty(total_qty)} | ${__("Amount")}: ${this.format_amount(total_amount)}`
		);
		this.$("[data-issue-summary]").html(
			this.state.manual_issue_rows.length
				? `
			<div class="pea-summary-card">
				<span>${__("Issue Rows")}</span>
				<b>${rows.length}</b>
			</div>
			<div class="pea-summary-card">
				<span>${__("Total Issue Qty")}</span>
				<b>${this.format_qty(total_qty)}</b>
			</div>
			<div class="pea-summary-card">
				<span>${__("Total Amount")}</span>
				<b>${this.format_amount(total_amount)}</b>
			</div>
			<div class="pea-summary-card ${has_total ? "is-ok" : ""}">
				<span>${__("Status")}</span>
				<b>${has_total ? __("Ready") : __("Enter quantity")}</b>
			</div>
		`
				: ""
		);
		this.$("[data-create-issue-stock]").prop("disabled", !has_total).toggle(has_total);
	}

	async create_issue_stock_entry() {
		if (!this.validate_filters()) return;
		const posting_date = this.$("[data-issue-posting-date]").val();
		if (!posting_date) {
			frappe.msgprint({ title: __("Posting Date Required"), message: __("Please select posting date."), indicator: "red" });
			return;
		}
		if (!this.$("[data-issue-account]").val()) {
			frappe.msgprint({
				title: __("Account Required"),
				message: this.state.issue_mode === "Capitalized" ? __("Please select Capital / Fixed Asset Account.") : __("Please select Expense Account."),
				indicator: "red",
			});
			return;
		}
		const issue_rows = this.get_selected_issue_rows(true);
		if (!issue_rows.length) return;

		this.$("[data-create-issue-stock]").prop("disabled", true);
		try {
			const response = await frappe.call({
				method: `${this.method_root}.create_material_issue_stock_entry`,
				args: {
					company: this.get_company(),
					posting_date,
					issue_type: this.state.issue_mode || "Expense",
					account: this.$("[data-issue-account]").val(),
					issue_rows: JSON.stringify(issue_rows),
					remarks: this.$("[data-issue-remarks]").val(),
					submit: 1,
				},
			});
			const stock_entry_name = response.message && response.message.name ? response.message.name : response.message;
			this.close_panels();
			frappe.show_alert({ message: __("Stock Entry submitted successfully."), indicator: "green" });
			await this.refresh_page_data_after_action();
			this.open_doc_new_tab("stock-entry", stock_entry_name);
		} catch (error) {
			this.show_error(__("Stock Issue failed"), error);
		} finally {
			this.update_issue_total();
		}
	}

	async open_item_drawer(item_code) {
		const item = this.state.selected_items.find((row) => row.item_code === item_code);
		const title = item ? item.item_code : item_code;
		const subtitle = item ? `${item.item_name || ""} / ${item.item_group || ""}` : "";
		await this.open_drawer({
			eyebrow: __("Item Purchase Entries"),
			title,
			subtitle,
			args: {
				item_code,
			},
		});
	}

	async open_expense_drawer(expense_account, item_group) {
		await this.open_drawer({
			eyebrow: __("Expense Source Entries"),
			title: expense_account,
			subtitle: __("Item Group: {0}", [item_group || "-"]),
			args: {
				expense_account,
				item_group,
			},
		});
	}

	async open_purchase_details_drawer(item_code) {
		if (!this.validate_filters()) return;
		const item = this.get_selected_item(item_code);
		this.$("[data-drawer-eyebrow]").text(__("Purchase Details"));
		this.$("[data-drawer-title]").text(__("Item Purchase Entries"));
		this.$("[data-drawer-subtitle]").text(item ? `${item.item_code} / ${item.item_name || ""}` : item_code);
		this.$("[data-drawer-kpis]").html("");
		this.$("[data-drawer]").addClass("is-active");
		this.$(".pea-backdrop").addClass("is-active");
		this.render_purchase_details(item ? item.purchase_entries || [] : []);
	}

	render_purchase_details(entries) {
		const total_qty = entries.reduce((sum, row) => sum + this.to_number(row.qty), 0);
		const total_amount = entries.reduce((sum, row) => sum + this.to_number(row.amount), 0);
		this.$("[data-drawer-kpis]").html(`
			<div class="pea-mini"><span>${__("Purchase Entries")}</span><b>${entries.length}</b></div>
			<div class="pea-mini"><span>${__("Total Purchase Qty")}</span><b>${this.format_qty(total_qty)}</b></div>
			<div class="pea-mini"><span>${__("Purchase Amount")}</span><b>${this.format_amount(total_amount)}</b></div>
		`);
		this.$("[data-drawer-table]").html(
			entries.length
				? `
			<table class="pea-table pea-drawer-table">
				<thead>
					<tr>
						<th>${__("Document Type")}</th>
						<th>${__("Document No")}</th>
						<th>${__("Posting Date")}</th>
						<th>${__("Supplier")}</th>
						<th>${__("Item Name")}</th>
						<th>${__("Item Group")}</th>
						<th class="pea-right">${__("Qty")}</th>
						<th class="pea-right">${__("Rate")}</th>
						<th class="pea-right">${__("Purchase Amount")}</th>
					</tr>
				</thead>
				<tbody>
					${entries
						.map((row) => {
							const attr = row.document_type === "Purchase Invoice" ? "purchase-invoice" : "purchase-receipt";
							return `
								<tr>
									<td>${this.escape(row.document_type)}</td>
									<td><a href="#" class="pea-linkish pea-code" data-${attr}="${this.attr(row.document_name)}">${this.escape(row.document_name)}</a></td>
									<td class="pea-mono">${this.escape(row.posting_date)}</td>
									<td>${this.escape(row.supplier)}</td>
									<td class="pea-code">${this.escape(row.item_code)}</td>
									<td>${this.escape(row.item_group)}</td>
									<td class="pea-right pea-mono">${this.format_qty(row.qty)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.rate)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.amount)}</td>
								</tr>
							`;
						})
						.join("")}
				</tbody>
			</table>
		`
				: this.empty_state(__("No purchase entries found."), __("No submitted Purchase Receipt or Purchase Invoice rows matched this item."))
		);
	}

	async open_expense_details_drawer(item_code) {
		if (!this.validate_filters()) return;
		const item = this.get_selected_item(item_code);
		this.$("[data-drawer-eyebrow]").text(__("Expense Details"));
		this.$("[data-drawer-title]").text(__("Item Expense Entries"));
		this.$("[data-drawer-subtitle]").text(item ? `${item.item_code} / ${item.item_name || ""}` : item_code);
		this.$("[data-drawer-kpis]").html("");
		this.$("[data-drawer]").addClass("is-active");
		this.$(".pea-backdrop").addClass("is-active");
		this.render_expense_details(item ? item.expense_entries || [] : []);
	}

	render_expense_details(data) {
		const entries = Array.isArray(data) ? data : [...(data.stock_entries || []), ...(data.journal_entries || [])];
		const expense_qty = entries.reduce((sum, row) => sum + this.to_number(row.qty), 0);
		const expense_amount = entries.reduce((sum, row) => sum + this.to_number(row.expense_amount || row.amount), 0);
		this.$("[data-drawer-kpis]").html(`
			<div class="pea-mini"><span>${__("Expense Entries")}</span><b>${entries.length}</b></div>
			<div class="pea-mini"><span>${__("Expense Qty")}</span><b>${this.format_qty(expense_qty)}</b></div>
			<div class="pea-mini"><span>${__("Expense Amount")}</span><b>${this.format_amount(expense_amount)}</b></div>
		`);
		this.$("[data-drawer-table]").html(
			entries.length
				? this.render_expense_entries_table(entries)
				: this.empty_state(__("No expense entries found."), __("No submitted Stock Entry or Expense Journal Entry rows matched this item."))
		);
	}

	render_expense_entries_table(entries) {
		return `
			<table class="pea-table pea-drawer-table">
				<thead>
					<tr>
						<th>${__("Document Type")}</th>
						<th>${__("Document No")}</th>
						<th>${__("Posting Date")}</th>
						<th>${__("Type / Purpose")}</th>
						<th>${__("Item Name")}</th>
						<th>${__("Item Group")}</th>
						<th>${__("Source Warehouse")}</th>
						<th class="pea-right">${__("Qty")}</th>
						<th>${__("Expense Account")}</th>
						<th class="pea-right">${__("Expense Amount")}</th>
					</tr>
				</thead>
				<tbody>
					${entries
						.map(
							(row) => {
								const attr = row.doctype === "Journal Entry" ? "journal-entry" : "stock-entry";
								return `
								<tr>
									<td>${this.escape(row.doctype || "Stock Entry")}</td>
									<td><a href="#" class="pea-linkish pea-code" data-${attr}="${this.attr(row.document_name)}">${this.escape(row.document_name)}</a></td>
									<td class="pea-mono">${this.escape(row.posting_date)}</td>
									<td>${this.escape(row.stock_entry_type || row.purpose)}</td>
									<td class="pea-code">${this.escape(row.item_code)}</td>
									<td>${this.escape(row.item_group)}</td>
									<td>${this.escape(row.source_warehouse)}</td>
									<td class="pea-right pea-mono">${this.format_qty(row.qty)}</td>
									<td class="${row.expense_account === "Not Mapped" ? "pea-warning-text" : ""}">${this.escape(row.expense_account)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.expense_amount)}</td>
								</tr>
							`;
							}
						)
						.join("")}
				</tbody>
			</table>
		`;
	}

	render_expense_journal_entries_table(entries) {
		return `
			<table class="pea-table pea-drawer-table">
				<thead>
					<tr>
						<th>${__("Journal Entry")}</th>
						<th>${__("Posting Date")}</th>
						<th>${__("Debit Expense Account")}</th>
						<th>${__("Credit Account")}</th>
						<th class="pea-right">${__("Amount")}</th>
					</tr>
				</thead>
				<tbody>
					${entries
						.map(
							(row) => `
								<tr>
									<td><a href="#" class="pea-linkish pea-code" data-journal-entry="${this.attr(row.journal_entry)}">${this.escape(row.journal_entry)}</a></td>
									<td class="pea-mono">${this.escape(row.posting_date)}</td>
									<td>${this.escape(row.expense_account)}</td>
									<td>${this.escape(row.credit_account)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.amount)}</td>
								</tr>
							`
						)
						.join("")}
				</tbody>
			</table>
		`;
	}

	async open_capitalized_drawer(item_code) {
		if (!this.validate_filters()) return;
		const item = this.get_selected_item(item_code);
		this.$("[data-drawer-eyebrow]").text(__("Capitalized Details"));
		this.$("[data-drawer-title]").text(item ? item.item_code : item_code);
		this.$("[data-drawer-subtitle]").text(item ? `${item.item_name || ""} / ${item.item_group || ""}` : "");
		this.$("[data-drawer-kpis]").html("");
		this.$("[data-drawer]").addClass("is-active");
		this.$(".pea-backdrop").addClass("is-active");
		this.render_capitalized_entries(item ? item.capitalized_entries || [] : []);
	}

	render_capitalized_entries(entries) {
		const total = entries.reduce((sum, row) => sum + this.to_number(row.amount), 0);
		this.$("[data-drawer-kpis]").html(`
			<div class="pea-mini"><span>${__("Journal Entries")}</span><b>${entries.length}</b></div>
			<div class="pea-mini"><span>${__("Capitalized Amount")}</span><b>${this.format_amount(total)}</b></div>
		`);
		this.$("[data-drawer-table]").html(
			entries.length
				? `
			<table class="pea-table pea-drawer-table">
				<thead>
					<tr>
						<th>${__("Journal Entry")}</th>
						<th>${__("Posting Date")}</th>
						<th>${__("Capital / Fixed Asset Account")}</th>
						<th>${__("Source Expense Account")}</th>
						<th>${__("Item Name")}</th>
						<th>${__("Item Group")}</th>
						<th class="pea-right">${__("Capitalized Amount")}</th>
						<th>${__("Remarks / Reference")}</th>
					</tr>
				</thead>
				<tbody>
					${entries
						.map(
							(row) => `
								<tr>
									<td><a href="#" class="pea-linkish pea-code" data-journal-entry="${this.attr(row.journal_entry)}">${this.escape(
								row.journal_entry
							)}</a></td>
									<td class="pea-mono">${this.escape(row.posting_date)}</td>
									<td>${this.escape(row.debit_account)}</td>
									<td>${this.escape(row.expense_account)}</td>
									<td class="pea-code">${this.escape(row.item_code)}</td>
									<td>${this.escape(row.item_group)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.amount)}</td>
									<td>${this.escape(row.remarks || "")}</td>
								</tr>
							`
						)
						.join("")}
				</tbody>
			</table>
		`
				: this.empty_state(__("No capitalized entries found."), __("No submitted Journal Entry rows matched this item."))
		);
	}

	async open_drawer(options) {
		if (!this.validate_filters()) return;

		this.$("[data-drawer-eyebrow]").text(options.eyebrow);
		this.$("[data-drawer-title]").text(options.title || "");
		this.$("[data-drawer-subtitle]").text(options.subtitle || "");
		this.$("[data-drawer-kpis]").html("");
		this.$("[data-drawer-table]").html(this.loading_state(__("Loading Purchase Receipt and Stock Entry entries...")));
		this.$("[data-drawer]").addClass("is-active");
		this.$(".pea-backdrop").addClass("is-active");

		try {
			const args = {
					company: this.get_company(),
					financial_year: this.get_financial_year(),
					items: JSON.stringify(this.get_item_codes()),
					...options.args,
			};
			const [purchase_response, stock_response] = await Promise.all([
				frappe.call({
					method: `${this.method_root}.get_purchase_receipt_entries`,
					args,
				}),
				frappe.call({
					method: `${this.method_root}.get_stock_entry_entries`,
					args,
				}),
			]);
			this.render_drawer_entries(purchase_response.message || [], stock_response.message || []);
		} catch (error) {
			this.show_error(__("Could not load linked entries"), error);
			this.$("[data-drawer-table]").html(
				this.empty_state(__("Unable to load entries."), __("Please try again."))
			);
		}
	}

	render_drawer_entries(purchase_entries, stock_entries) {
		const total_amount = purchase_entries.reduce((sum, row) => sum + this.to_number(row.amount), 0);
		const total_qty = purchase_entries.reduce((sum, row) => sum + this.to_number(row.qty), 0);
		const stock_amount = stock_entries.reduce((sum, row) => sum + this.to_number(row.basic_amount), 0);
		const stock_qty = stock_entries.reduce((sum, row) => sum + this.to_number(row.qty), 0);

		this.$("[data-drawer-kpis]").html(`
			<div class="pea-mini"><span>${__("Purchase Entries")}</span><b>${purchase_entries.length}</b></div>
			<div class="pea-mini"><span>${__("Total Qty")}</span><b>${this.format_qty(total_qty)}</b></div>
			<div class="pea-mini"><span>${__("Purchase Amount")}</span><b>${this.format_amount(total_amount)}</b></div>
			<div class="pea-mini"><span>${__("Stock Entry Qty")}</span><b>${this.format_qty(stock_qty)}</b></div>
			<div class="pea-mini"><span>${__("Stock Entry Expense")}</span><b>${this.format_amount(stock_amount)}</b></div>
		`);

		this.$("[data-drawer-table]").html(`
			<h3 class="pea-drawer-section-title">${__("Purchase Receipt Entries")}</h3>
			${
				purchase_entries.length
					? this.render_purchase_entries_table(purchase_entries)
					: this.empty_state(__("No Purchase Receipt entries found."), __("No submitted Purchase Receipt rows matched this selection."))
			}
			<h3 class="pea-drawer-section-title">${__("Stock Entry Entries")}</h3>
			${
				stock_entries.length
					? this.render_stock_entries_table(stock_entries)
					: this.empty_state(__("No Stock Entry entries found."), __("No submitted Stock Entry rows matched this selection."))
			}
		`);
	}

	render_purchase_entries_table(entries) {
		return `
			<table class="pea-table pea-drawer-table">
				<thead>
					<tr>
						<th>${__("Purchase Receipt")}</th>
						<th>${__("Posting Date")}</th>
						<th>${__("Supplier")}</th>
						<th>${__("Item Name")}</th>
						<th>${__("Item Group")}</th>
						<th>${__("Warehouse")}</th>
						<th class="pea-right">${__("Qty")}</th>
						<th class="pea-right">${__("Rate")}</th>
						<th class="pea-right">${__("Amount")}</th>
						<th>${__("Expense Account")}</th>
						<th>${__("Status")}</th>
					</tr>
				</thead>
				<tbody>
					${entries
						.map(
							(row) => `
								<tr>
									<td><a href="#" class="pea-linkish pea-code" data-purchase-receipt="${this.attr(
										row.purchase_receipt
									)}">${this.escape(row.purchase_receipt)}</a></td>
									<td class="pea-mono">${this.escape(row.posting_date)}</td>
									<td>${this.escape(row.supplier)}</td>
									<td class="pea-code">${this.escape(row.item_code)}</td>
									<td>${this.escape(row.item_group)}</td>
									<td>${this.escape(row.warehouse)}</td>
									<td class="pea-right pea-mono">${this.format_qty(row.qty)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.rate)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.amount)}</td>
									<td class="${row.expense_account === "Not Mapped" ? "pea-warning-text" : ""}">${this.escape(
								row.expense_account
							)}</td>
									<td><span class="pea-status">${this.escape(row.status)}</span></td>
								</tr>
							`
						)
						.join("")}
				</tbody>
			</table>
		`;
	}

	render_stock_entries_table(entries) {
		return `
			<table class="pea-table pea-drawer-table">
				<thead>
					<tr>
						<th>${__("Stock Entry")}</th>
						<th>${__("Posting Date")}</th>
						<th>${__("Stock Entry Type")}</th>
						<th>${__("Purpose")}</th>
						<th>${__("Item Name")}</th>
						<th>${__("Item Group")}</th>
						<th class="pea-right">${__("Qty")}</th>
						<th class="pea-right">${__("Basic Amount")}</th>
						<th>${__("Source Warehouse")}</th>
						<th>${__("Target Warehouse")}</th>
						<th>${__("Expense Account")}</th>
					</tr>
				</thead>
				<tbody>
					${entries
						.map(
							(row) => `
								<tr>
									<td><a href="#" class="pea-linkish pea-code" data-stock-entry="${this.attr(
										row.stock_entry
									)}">${this.escape(row.stock_entry)}</a></td>
									<td class="pea-mono">${this.escape(row.posting_date)}</td>
									<td>${this.escape(row.stock_entry_type)}</td>
									<td>${this.escape(row.purpose)}</td>
									<td class="pea-code">${this.escape(row.item_code)}</td>
									<td>${this.escape(row.item_group)}</td>
									<td class="pea-right pea-mono">${this.format_qty(row.qty)}</td>
									<td class="pea-right pea-amount">${this.format_amount(row.basic_amount)}</td>
									<td>${this.escape(row.s_warehouse)}</td>
									<td>${this.escape(row.t_warehouse)}</td>
									<td class="${row.expense_account === "Not Mapped" ? "pea-warning-text" : ""}">${this.escape(
								row.expense_account
							)}</td>
								</tr>
							`
						)
						.join("")}
				</tbody>
			</table>
		`;
	}

	open_accounting_chooser() {
		if (!this.validate_filters()) return;
		if (!this.state.selected_items.length) {
			frappe.msgprint({ title: __("Items Required"), message: __("Select at least one item first."), indicator: "red" });
			return;
		}
		this.$(".pea-backdrop").addClass("is-active");
		this.$("[data-accounting-chooser]").addClass("is-active");
	}

	async open_expense_entry_modal() {
		if (!this.validate_filters()) return;
		if (!this.state.selected_items.length) {
			frappe.msgprint({ title: __("Items Required"), message: __("Select at least one item first."), indicator: "red" });
			return;
		}
		await this.load_account_options();
		this.populate_account_select(this.$("[data-expense-entry-account]"), this.state.expense_accounts, __("Select Expense Account"));
		this.$("[data-expense-posting-date]").val(frappe.datetime.get_today());
		if (!this.$("[data-expense-entry-remarks]").val()) {
			this.$("[data-expense-entry-remarks]").val("Expense Entry from Purchase Expense Analyzer");
		}
		this.state.manual_expense_entry_rows = [];
		this.$("[data-create-expense-entry]").prop("disabled", true).hide();
		this.render_expense_entry_rows();
		this.update_expense_entry_total();
		this.$("[data-accounting-chooser]").removeClass("is-active");
		this.$(".pea-backdrop").addClass("is-active");
		this.$("[data-expense-entry-modal]").addClass("is-active");
	}

	async open_capitalization_entry_modal() {
		this.$("[data-accounting-chooser]").removeClass("is-active");
		this.open_journal_modal();
	}

	populate_account_select($select, rows, placeholder) {
		const current = $select.val();
		$select.html(`
			<option value="">${this.escape(placeholder)}</option>
			${(rows || [])
				.map((row) => `<option value="${this.attr(row.name)}">${this.escape(row.name)}</option>`)
				.join("")}
		`);
		$select.val(current && (rows || []).some((row) => row.name === current) ? current : "");
	}

	get_capital_account_options() {
		return this.state.capital_accounts || [];
	}

	get_expense_entry_available_rows() {
		return this.state.expance_detail
			.filter((row) => this.to_number(row.stock_entry_expense_amount || row.expense_amount) > 0)
			.map((row, index) => ({
				key: `${row.item_group || ""}|||${index}`,
				item_group: row.item_group || "-",
				expense_amount: this.to_number(row.stock_entry_expense_amount || row.expense_amount),
				available_amount: this.to_number(row.stock_entry_expense_amount || row.expense_amount),
			}));
	}

	add_expense_entry_row() {
		if (!this.$("[data-expense-entry-account]").val()) {
			frappe.msgprint({
				title: __("Expense Account Required"),
				message: __("Please select an Expense Account before adding amount rows."),
				indicator: "red",
			});
			return;
		}
		this.state.manual_expense_entry_rows.push({
			account: "",
			item_group: "",
			available_amount: 0,
			manual_amount: "",
		});
		this.render_expense_entry_rows();
		this.update_expense_entry_total();
	}

	remove_expense_entry_row(index) {
		this.state.manual_expense_entry_rows.splice(index, 1);
		this.render_expense_entry_rows();
		this.update_expense_entry_total();
	}

	render_expense_entry_rows() {
		const account_options = this.get_capital_account_options();
		const detail_options = this.get_expense_entry_available_rows();
		this.$("[data-expense-entry-preview]").html(`
			<table class="pea-table pea-journal-table">
				<thead>
					<tr>
						<th>#</th>
						<th>${__("Capital / Fixed Asset / Adjustment Account")}</th>
						<th>${__("Item Group")}</th>
						<th class="pea-right">${__("Available Amount")}</th>
						<th class="pea-right">${__("Manual Amount")}</th>
						<th class="pea-center">${__("Action")}</th>
					</tr>
				</thead>
				<tbody>
					${
						this.state.manual_expense_entry_rows.length
							? this.state.manual_expense_entry_rows
									.map((row, index) => this.render_expense_entry_row(row, index, account_options, detail_options))
									.join("")
							: `<tr><td colspan="6">${this.empty_state(
									__("No expense amount added yet."),
									__("Click Add Expense Amount, select an account, then enter amount.")
							  )}</td></tr>`
					}
				</tbody>
			</table>
		`);
	}

	render_expense_entry_row(row, index, account_options, detail_options) {
		const selected_detail = detail_options.find((option) => option.key === row.key);
		const available = this.to_number(row.available_amount);
		const amount = this.to_number(row.manual_amount);
		return `
			<tr>
				<td class="pea-mono">${index + 1}</td>
				<td>
					<select class="pea-input pea-select" data-expense-entry-account-row data-index="${index}">
						<option value="">${__("Select Account")}</option>
						${account_options
							.map(
								(option) => `
									<option value="${this.attr(option.name)}" ${option.name === row.account ? "selected" : ""}>
										${this.escape(option.name)}
									</option>
								`
							)
							.join("")}
					</select>
				</td>
				<td>
					<select class="pea-input pea-select" data-expense-entry-detail-row data-index="${index}">
						<option value="">${__("Select Item Group")}</option>
						${detail_options
							.map(
								(option) => `
									<option value="${this.attr(option.key)}" ${option.key === row.key ? "selected" : ""}>
										${this.escape(option.item_group)}
									</option>
								`
							)
							.join("")}
					</select>
				</td>
				<td class="pea-right pea-amount">${this.format_amount(selected_detail ? selected_detail.available_amount : available)}</td>
				<td class="pea-right">
					<input class="pea-input pea-input-small pea-mono" data-expense-entry-amount data-index="${index}" type="number" min="0" max="${this.attr(
						available
					)}" step="0.01" value="${this.attr(row.manual_amount || "")}">
					<div class="pea-input-help" data-expense-entry-remaining data-index="${index}">
						${__("Remaining after this entry")}: ${this.format_amount(Math.max(available - amount, 0))}
					</div>
				</td>
				<td class="pea-center">
					<button class="pea-icon-btn pea-danger-soft" data-remove-expense-entry-row="${index}" title="${__("Remove")}">
						${this.icon("trash")}
					</button>
				</td>
			</tr>
		`;
	}

	sync_expense_entry_account_row(target) {
		const $target = $(target);
		const index = Number($target.data("index"));
		if (!this.state.manual_expense_entry_rows[index]) return;
		this.state.manual_expense_entry_rows[index].account = $target.val();
	}

	sync_expense_entry_detail_row(target) {
		const $target = $(target);
		const index = Number($target.data("index"));
		const option = this.get_expense_entry_available_rows().find((row) => row.key === $target.val());
		if (!option || !this.state.manual_expense_entry_rows[index]) return;
		this.state.manual_expense_entry_rows[index] = {
			...this.state.manual_expense_entry_rows[index],
			key: option.key,
			item_group: option.item_group,
			available_amount: option.available_amount,
			manual_amount: "",
		};
		this.render_expense_entry_rows();
	}

	sync_expense_entry_amount(target) {
		const $target = $(target);
		const index = Number($target.data("index"));
		const row = this.state.manual_expense_entry_rows[index];
		if (!row) return;
		let value = this.to_number($target.val());
		const max = this.to_number(row.available_amount);
		if (value < 0) value = 0;
		if (max > 0 && value > max) {
			value = max;
			frappe.show_alert({ message: __("Manual amount cannot be greater than available amount."), indicator: "orange" });
		}
		row.manual_amount = value || "";
		$target.val(row.manual_amount);
		this.$(`[data-expense-entry-remaining][data-index="${index}"]`).text(
			`${__("Remaining after this entry")}: ${this.format_amount(Math.max(max - value, 0))}`
		);
	}

	get_selected_expense_entry_rows(show_validation) {
		const rows = [];
		this.state.manual_expense_entry_rows.forEach((row, index) => {
			const account = row.account;
			const amount = this.to_number(this.$(`[data-expense-entry-amount][data-index="${index}"]`).val());
			const available = this.to_number(row.available_amount);
			if (!account && amount <= 0) return;
			if (!account) {
				if (show_validation) frappe.msgprint({ title: __("Account Required"), message: __("Select Capital / Fixed Asset / Adjustment Account."), indicator: "red" });
				return;
			}
			if (amount <= 0) {
				if (show_validation) frappe.msgprint({ title: __("Amount Required"), message: __("Manual amount must be greater than zero."), indicator: "red" });
				return;
			}
			if (available > 0 && amount > available) {
				if (show_validation) frappe.msgprint({ title: __("Invalid Amount"), message: __("Manual amount cannot be greater than available amount."), indicator: "red" });
				return;
			}
			rows.push({
				account,
				item_group: row.item_group,
				available_amount: available,
				manual_amount: amount,
			});
		});
		return rows;
	}

	update_expense_entry_total() {
		const rows = this.get_selected_expense_entry_rows(false);
		const total = rows.reduce((sum, row) => sum + this.to_number(row.manual_amount), 0);
		const expense_account = this.$("[data-expense-entry-account]").val() || __("Expense Account");
		this.$("[data-expense-entry-total]").text(`${__("Debit = Credit")}: ${this.format_amount(total)}`);
		this.$("[data-expense-entry-summary]").html(
			this.state.manual_expense_entry_rows.length
				? `
			<div class="pea-summary-card">
				<span>${__("Current Entry Total")}</span>
				<b>${this.format_amount(total)}</b>
			</div>
			<div class="pea-summary-card">
				<span>${__("Debit")}</span>
				<b>${this.escape(expense_account)}: ${this.format_amount(total)}</b>
			</div>
			<div class="pea-summary-card">
				<span>${__("Credit")}</span>
				<b>${this.format_amount(total)}</b>
			</div>
			<div class="pea-summary-card ${total > 0 ? "is-ok" : ""}">
				<span>${__("Balance Status")}</span>
				<b>${total > 0 ? __("Debit = Credit") : __("Enter amount")}</b>
			</div>
		`
				: ""
		);
		this.$("[data-create-expense-entry]").prop("disabled", total <= 0).toggle(total > 0);
	}

	async create_expense_entry() {
		if (!this.validate_filters()) return;
		const expense_account = this.$("[data-expense-entry-account]").val();
		if (!expense_account) {
			frappe.msgprint({ title: __("Expense Account Required"), message: __("Please select an Expense Account."), indicator: "red" });
			return;
		}
		const rows = this.get_selected_expense_entry_rows(true);
		if (!rows.length) return;

		this.$("[data-create-expense-entry]").prop("disabled", true);
		try {
			const response = await frappe.call({
				method: `${this.method_root}.create_expense_entry`,
				args: {
					company: this.get_company(),
					posting_date: this.$("[data-expense-posting-date]").val(),
					expense_account,
					rows: JSON.stringify(rows),
					remarks: this.$("[data-expense-entry-remarks]").val(),
				},
			});
			const journal_entry_name = response.message && response.message.name ? response.message.name : response.message;
			this.close_panels();
			frappe.show_alert({ message: __("Expense Entry submitted successfully."), indicator: "green" });
			await this.refresh_page_data_after_action();
			this.open_doc_new_tab("journal-entry", journal_entry_name);
		} catch (error) {
			this.show_error(__("Expense Entry creation failed"), error);
		} finally {
			this.update_expense_entry_total();
		}
	}

	async load_already_adjusted_amounts() {
		const capital_account = this.capital_account_control && this.capital_account_control.get_value();
		if (!capital_account || !this.get_company() || !this.get_financial_year()) {
			this.state.already_adjusted = {};
			this.state.manual_journal_rows.forEach((row) => {
				row.already_je_amount = 0;
			});
			this.render_journal_rows();
			this.update_adjustment_total();
			return;
		}

		const expense_accounts = [
			...new Set(
				this.state.expance_detail
					.map((row) => row.expense_account)
					.filter((account) => account && account !== "Not Mapped")
			),
		];
		if (!expense_accounts.length) return;

		try {
			const response = await frappe.call({
				method: `${this.method_root}.get_already_adjusted_amounts`,
				args: {
					company: this.get_company(),
					financial_year: this.get_financial_year(),
					capital_account,
					expense_accounts: JSON.stringify(expense_accounts),
				},
			});
			this.state.already_adjusted = response.message || {};
			this.state.manual_journal_rows.forEach((row) => {
				row.already_je_amount = this.to_number(this.state.already_adjusted[row.expense_account]);
				row.available_expense_amount = Math.max(this.to_number(row.expense_amount) - row.already_je_amount, 0);
				const available = this.get_available_amount(row);
				if (this.to_number(row.adjustment_amount) > available) {
					row.adjustment_amount = available > 0 ? available : "";
				}
			});
			this.render_journal_rows();
			this.update_adjustment_total();
		} catch (error) {
			this.show_error(__("Already JE amount check failed"), error);
		}
	}

	get_available_amount(row) {
		return Math.max(this.to_number(row.available_expense_amount), 0);
	}

	open_journal_modal() {
		if (!this.validate_filters()) return;
		if (!this.state.selected_items.length) {
			frappe.msgprint({ title: __("Items Required"), message: __("Select at least one item first."), indicator: "red" });
			return;
		}
		if (!this.state.expance_detail.length) {
			frappe.msgprint({
				title: __("Expense Detail Required"),
				message: __("No expense detail is available for Journal Entry creation."),
				indicator: "red",
			});
			return;
		}
		if (!this.state.expance_detail.some((row) => this.to_number(row.stock_entry_expense_amount || row.expense_amount) > 0)) {
			frappe.msgprint({
				title: __("Stock Entry Expense Required"),
				message: __("No Stock Entry expense amount found for selected items."),
				indicator: "orange",
			});
			return;
		}

		this.$("[data-posting-date]").val(frappe.datetime.get_today());
		if (!this.$("[data-remarks]").val()) {
			this.$("[data-remarks]").val("Auto Journal Entry from Purchase Expense Analyzer");
		}
		this.state.manual_journal_rows = [];
		this.state.already_adjusted = {};
		this.$("[data-create-journal]").prop("disabled", true).hide();
		this.load_already_adjusted_amounts();
		this.render_journal_rows();
		this.update_adjustment_total();
		this.$(".pea-backdrop").addClass("is-active");
		this.$("[data-journal-modal]").addClass("is-active");
	}

	render_journal_rows() {
		const has_not_mapped = this.state.expance_detail.some((row) => row.expense_account === "Not Mapped");
		const options = this.get_expense_options();

		this.$("[data-journal-warning]").html(
			`<div class="pea-warning">${this.icon("info")}<span>${__(
				"Purchase Receipt amount will not be changed. This Journal Entry only capitalizes the available Stock Entry Expense Amount."
			)}</span></div>${
				has_not_mapped
					? `<div class="pea-warning">${this.icon("info")}<span>${__(
						"Rows with Not Mapped expense account cannot be selected for Journal Entry."
					  )}</span></div>`
					: ""
			}`
		);

		this.$("[data-journal-preview]").html(`
			<table class="pea-table pea-journal-table">
				<thead>
					<tr>
						<th>#</th>
						<th>${__("Expense Account")}</th>
						<th>${__("Item Group")}</th>
						<th class="pea-right">${__("Expense Amount")}</th>
						<th class="pea-right">${__("Already Capitalized")}</th>
						<th class="pea-right">${__("Available Expense Amount")}</th>
						<th class="pea-right">${__("Manual Capitalization Amount")}</th>
						<th class="pea-center">${__("Action")}</th>
					</tr>
				</thead>
				<tbody>
					${
						this.state.manual_journal_rows.length
							? this.state.manual_journal_rows
									.map((row, index) => this.render_manual_journal_row(row, index, options))
									.join("")
							: `<tr><td colspan="8">${this.empty_state(
									__("No expense row added yet."),
									__("Click Add Capitalized Amount, select an expense account, then enter capitalization amount.")
							  )}</td></tr>`
					}
				</tbody>
			</table>
		`);
	}

	render_manual_journal_row(row, index, options) {
		const available = this.get_available_amount(row);
		const amount = this.to_number(row.adjustment_amount);
		const remaining = Math.max(available - amount, 0);
		const disabled = !row.expense_account || available <= 0;

		return `
			<tr class="${available <= 0 && row.expense_account ? "pea-muted-row" : ""}">
				<td class="pea-mono">${index + 1}</td>
				<td>
					<select class="pea-input pea-select" data-expense-select data-index="${index}">
						<option value="">${__("Select Expense Account")}</option>
						${options
							.map(
								(option) => `
									<option value="${this.attr(option.key)}" ${option.key === row.key ? "selected" : ""}>
										${this.escape(option.label)}
									</option>
								`
							)
							.join("")}
					</select>
				</td>
				<td>${this.escape(row.item_group || "-")}</td>
				<td class="pea-right pea-amount">${this.format_amount(row.stock_entry_expense_amount || row.expense_amount)}</td>
				<td class="pea-right pea-amount">${this.format_amount(row.already_je_amount)}</td>
				<td class="pea-right pea-amount">${this.format_amount(available)}</td>
				<td class="pea-right">
					<input class="pea-input pea-input-small pea-mono" data-adjust-amount data-index="${index}" type="number" min="0" max="${this.attr(
						available
					)}" step="0.01" value="${this.attr(row.adjustment_amount || "")}" ${disabled ? "disabled" : ""}>
					<div class="pea-input-help" data-remaining-amount data-index="${index}">
						${__("Remaining after this JE")}: ${this.format_amount(remaining)}
					</div>
				</td>
				<td class="pea-center">
					<button class="pea-icon-btn pea-danger-soft" data-remove-journal-row="${index}" title="${__("Remove")}">
						${this.icon("trash")}
					</button>
				</td>
			</tr>
		`;
	}

	get_expense_options() {
		return this.state.expance_detail
			.filter((row) => row.expense_account && row.expense_account !== "Not Mapped")
			.map((row, index) => ({
				key: this.get_expense_option_key(row, index),
				label: `${row.expense_account} / ${row.item_group || "-"}`,
				row,
			}));
	}

	get_expense_option_key(row, index) {
		return `${row.expense_account}|||${row.item_group || ""}|||${index}`;
	}

	add_journal_row() {
		if (!this.capital_account_control.get_value()) {
			frappe.msgprint({
				title: __("Capital Account Required"),
				message: __("Please select a Capital Account before adding expense rows."),
				indicator: "red",
			});
			return;
		}
		this.state.manual_journal_rows.push({
			key: "",
			expense_account: "",
			item_group: "",
			purchase_qty: 0,
			purchase_amount: 0,
			expense_amount: 0,
			stock_entry_expense_amount: 0,
			available_expense_amount: 0,
			already_je_amount: 0,
			adjustment_amount: "",
		});
		this.render_journal_rows();
		this.update_adjustment_total();
	}

	remove_journal_row(index) {
		this.state.manual_journal_rows.splice(index, 1);
		this.render_journal_rows();
		this.update_adjustment_total();
	}

	sync_journal_expense_row(target) {
		const $target = $(target);
		const index = Number($target.data("index"));
		const option = this.get_expense_options().find((item) => item.key === $target.val());
		if (!option || !this.state.manual_journal_rows[index]) return;

		const already = this.to_number(this.state.already_adjusted[option.row.expense_account]);
		this.state.manual_journal_rows[index] = {
			key: option.key,
			expense_account: option.row.expense_account,
			item_group: option.row.item_group,
			purchase_qty: this.to_number(option.row.purchase_qty),
			purchase_amount: this.to_number(option.row.purchase_amount),
			expense_amount: this.to_number(option.row.stock_entry_expense_amount || option.row.expense_amount),
			stock_entry_expense_amount: this.to_number(option.row.stock_entry_expense_amount || option.row.expense_amount),
			already_je_amount: already,
			available_expense_amount: Math.max(this.to_number(option.row.stock_entry_expense_amount || option.row.expense_amount) - already, 0),
			adjustment_amount: "",
		};

		if (this.get_available_amount(this.state.manual_journal_rows[index]) <= 0) {
			frappe.msgprint({
				title: __("Fully Capitalized"),
				message: __("This expense account is fully capitalized. No further Journal Entry can be created."),
				indicator: "orange",
			});
		}

		this.render_journal_rows();
	}

	sync_adjustment_row(target) {
		const $target = $(target);
		const index = Number($target.data("index"));
		const row = this.state.manual_journal_rows[index];
		if (!row) return;
		const max = this.get_available_amount(row);
		let value = this.to_number($target.val());
		if (value < 0) value = 0;
		if (value > max) {
			value = max;
			frappe.show_alert({ message: __("Manual Capitalization Amount cannot be greater than Available Expense Amount."), indicator: "orange" });
		}
		row.adjustment_amount = value || "";
		$target.val(row.adjustment_amount);
		this.update_adjustment_row_preview(index);
	}

	update_adjustment_total() {
		this.$("[data-adjust-amount]").each((_, input) => {
			this.update_adjustment_row_preview($(input).data("index"));
		});

		const adjustments = this.get_selected_adjustments(false);
		const total = adjustments.reduce(
			(sum, row) => sum + this.to_number(row.adjustment_amount),
			0
		);
		const capital_account = this.capital_account_control.get_value() || __("Capital Account");
		const is_balanced = total > 0;
		const has_rows = this.state.manual_journal_rows.length > 0;
		this.$("[data-adjustment-total]").text(
			`${__("Debit = Credit")}: ${this.format_amount(total)}`
		);
		this.$("[data-adjustment-summary]").html(
			has_rows
				? `
			<div class="pea-summary-card">
				<span>${__("Current Entry Total")}</span>
				<b>${this.format_amount(total)}</b>
			</div>
			<div class="pea-summary-card">
				<span>${__("Debit")}</span>
				<b>${this.escape(capital_account)}: ${this.format_amount(total)}</b>
			</div>
			<div class="pea-summary-card">
				<span>${__("Credit")}</span>
				<b>${this.format_amount(total)}</b>
			</div>
			<div class="pea-summary-card ${is_balanced ? "is-ok" : ""}">
				<span>${__("Balance Status")}</span>
				<b>${is_balanced ? __("Debit = Credit") : __("Enter adjustment")}</b>
			</div>
		`
				: ""
		);
		this.$("[data-create-journal]").prop("disabled", !is_balanced).toggle(is_balanced);
	}

	update_adjustment_row_preview(index) {
		const row = this.state.manual_journal_rows[index];
		if (!row) return;

		const $amount = this.$(`[data-adjust-amount][data-index="${index}"]`);
		const available = this.get_available_amount(row);
		const adjustment = this.to_number($amount.val());
		const remaining = Math.max(available - adjustment, 0);

		this.$(`[data-remaining-amount][data-index="${index}"]`).text(
			`${__("Remaining after this JE")}: ${this.format_amount(remaining)}`
		);
	}

	get_selected_adjustments(show_validation) {
		const adjustments = [];

		this.state.manual_journal_rows.forEach((row, index) => {
			const amount = this.to_number(this.$(`[data-adjust-amount][data-index="${index}"]`).val());
			const available = this.get_available_amount(row);

			if (!row.expense_account) return;

			if (amount <= 0) {
				if (show_validation) {
					frappe.msgprint({
						title: __("Adjustment Amount Required"),
						message: __("Manual Capitalization Amount must be greater than zero."),
						indicator: "red",
					});
				}
				return;
			}

			if (amount > available) {
				if (show_validation) {
					frappe.msgprint({
						title: __("Invalid Adjustment"),
						message: __("Manual Capitalization Amount cannot be greater than Available Expense Amount."),
						indicator: "red",
					});
				}
				return;
			}

			adjustments.push({
				expense_account: row.expense_account,
				item_group: row.item_group,
				purchase_qty: this.to_number(row.purchase_qty),
				purchase_amount: this.to_number(row.purchase_amount),
				expense_amount: this.to_number(row.expense_amount),
				stock_entry_expense_amount: this.to_number(row.stock_entry_expense_amount || row.expense_amount),
				already_je_amount: this.to_number(row.already_je_amount),
				available_amount: available,
				adjustment_amount: amount,
				remaining_expense_amount: available - amount,
			});
		});

		return adjustments;
	}

	async create_journal_entry() {
		if (!this.validate_filters()) return;

		const capital_account = this.capital_account_control.get_value();
		if (!capital_account) {
			frappe.msgprint({
				title: __("Capital Account Required"),
				message: __("Please select a Capital Account."),
				indicator: "red",
			});
			return;
		}

		if (!this.state.manual_journal_rows.length) {
			frappe.msgprint({
				title: __("Selection Required"),
				message: __("Add at least one expense row."),
				indicator: "red",
			});
			return;
		}

		const adjustments = this.get_selected_adjustments(true);
		if (!adjustments.length) return;

		if (adjustments.some((row) => row.expense_account === "Not Mapped")) {
			frappe.msgprint({
				title: __("Expense Account Missing"),
				message: __("Not Mapped expense account cannot be selected."),
				indicator: "red",
			});
			return;
		}

		this.$("[data-create-journal]").prop("disabled", true);
		try {
			const response = await frappe.call({
				method: `${this.method_root}.create_adjustment_journal_entry`,
				args: {
					company: this.get_company(),
					financial_year: this.get_financial_year(),
					posting_date: this.$("[data-posting-date]").val(),
					capital_account,
					items: JSON.stringify(this.get_item_codes()),
					adjustments: JSON.stringify(adjustments),
					remarks: this.$("[data-remarks]").val(),
				},
			});

			const journal_entry_name = response.message && response.message.name ? response.message.name : response.message;
			this.close_panels();
			frappe.show_alert({ message: __("Journal Entry submitted successfully"), indicator: "green" });
			await this.refresh_page_data_after_action();
			this.open_doc_new_tab("journal-entry", journal_entry_name);
		} catch (error) {
			this.show_error(__("Journal Entry creation failed"), error);
		} finally {
			this.update_adjustment_total();
		}
	}

	close_panels() {
		this.$(".pea-backdrop").removeClass("is-active");
		this.$("[data-drawer]").removeClass("is-active");
		this.$("[data-accounting-chooser]").removeClass("is-active");
		this.$("[data-expense-entry-modal]").removeClass("is-active");
		this.$("[data-issue-chooser]").removeClass("is-active");
		this.$("[data-journal-modal]").removeClass("is-active");
		this.$("[data-issue-modal]").removeClass("is-active");
	}

	empty_state(title, subtitle) {
		return `
			<div class="pea-empty">
				<strong>${this.escape(title)}</strong>
				<span>${this.escape(subtitle)}</span>
			</div>
		`;
	}

	loading_state(text) {
		return `
			<div class="pea-empty">
				<div class="pea-inline-loader"></div>
				<strong>${this.escape(text)}</strong>
			</div>
		`;
	}

	show_error(title, error) {
		let message = error && error.message ? error.message : __("Please check the error log and try again.");
		if (error && error._server_messages) {
			try {
				const server_messages = JSON.parse(error._server_messages).map((item) => JSON.parse(item).message);
				message = server_messages.join("<br>");
			} catch (e) {
				message = error._server_messages;
			}
		}

		frappe.msgprint({
			title,
			message,
			indicator: "red",
		});
	}

	format_amount(value) {
		return `INR ${new Intl.NumberFormat("en-IN", {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2,
		}).format(this.to_number(value))}`;
	}

	format_qty(value) {
		return new Intl.NumberFormat("en-IN", {
			maximumFractionDigits: 3,
		}).format(this.to_number(value));
	}

	to_number(value) {
		const number = Number(value);
		return Number.isFinite(number) ? number : 0;
	}

	get_user_greeting() {
		return `${__("Good morning")}, ${this.escape(this.get_user_first_name())}`;
	}

	get_user_first_name() {
		const session_user = frappe.session && frappe.session.user;
		const boot_user = (frappe.boot && frappe.boot.user) || {};
		const user_info =
			session_user && frappe.user_info && typeof frappe.user_info === "function"
				? frappe.user_info(session_user) || {}
				: {};
		const name =
			boot_user.first_name ||
			user_info.first_name ||
			boot_user.full_name ||
			user_info.fullname ||
			user_info.full_name ||
			session_user ||
			"User";
		const first_name = String(name).trim().split(/\s+/)[0];
		return first_name && first_name !== "Guest" ? first_name : "User";
	}

	escape(value) {
		return String(value == null ? "" : value)
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&#039;");
	}

	attr(value) {
		return this.escape(value);
	}

	icon(name) {
		const paths = {
			"arrow-left": '<path d="M19 12H5"></path><path d="m12 19-7-7 7-7"></path>',
			home: '<path d="m3 11 9-8 9 8"></path><path d="M5 10v10h14V10"></path><path d="M9 20v-6h6v6"></path>',
			search: '<circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>',
			plus: '<path d="M12 5v14"></path><path d="M5 12h14"></path>',
			refresh:
				'<path d="M20 6v5h-5"></path><path d="M4 18v-5h5"></path><path d="M19 11a7 7 0 0 0-12-4l-3 3"></path><path d="M5 13a7 7 0 0 0 12 4l3-3"></path>',
			trash:
				'<path d="M4 7h16"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M6 7l1 14h10l1-14"></path><path d="M9 7V4h6v3"></path>',
			box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"></path><path d="M3 8l9 5 9-5"></path><path d="M12 13v8"></path>',
			layers: '<path d="m12 3 9 5-9 5-9-5z"></path><path d="m3 13 9 5 9-5"></path>',
			wallet:
				'<path d="M4 7h15a2 2 0 0 1 2 2v10H4a2 2 0 0 1-2-2V5a2 2 0 0 0 2 2z"></path><path d="M16 13h5"></path>',
			rupee: '<path d="M7 5h10"></path><path d="M7 9h10"></path><path d="M16 5c0 4-3.5 5-6.5 5L16 19"></path><path d="M7 9h3"></path>',
			"file-plus":
				'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><path d="M14 3v6h6"></path><path d="M12 13v6"></path><path d="M9 16h6"></path>',
			close: '<path d="M6 6l12 12"></path><path d="M18 6 6 18"></path>',
			check: '<path d="M4 12.5 9 17.5 20 6.5"></path>',
			info: '<circle cx="12" cy="12" r="9"></circle><path d="M12 10v7"></path><path d="M12 7h.01"></path>',
		};

		return `<svg class="pea-icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.info}</svg>`;
	}
}
