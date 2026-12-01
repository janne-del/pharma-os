// End-to-end UI test (requires a running app with demo data: `npm run db:seed:demo && npm run dev`).
// Run: node tests/e2e/pos-flow.e2e.cjs [baseUrl]
const { chromium } = require("playwright");

(async () => {
const BASE = process.argv[2] ?? "http://localhost:3000";
const assert = (c, m) => { if (!c) { console.error("✗ " + m); process.exit(1); } console.log("✓ " + m); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
await ctx.addCookies([{ name: "locale", value: "en", url: BASE }]);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

// 1. Sign in as the demo cashier → lands on POS (cashier has no dashboard permission).
await page.goto(`${BASE}/login`);
await page.fill("#u", "nour");
await page.fill("#p", process.env.DEMO_PASSWORD ?? "Demo12345");
await page.click("button[type=submit]");
await page.waitForURL((u) => u.pathname === "/pos", { timeout: 60000 });
assert(true, "cashier signed in and was routed to POS");

// 2. Dashboard is not accessible to a cashier (server returns 403 for its API).
const dash = await page.evaluate(async () => (await fetch("/api/dashboard")).status);
assert(dash === 403, `dashboard API forbidden for cashier (got ${dash})`);

// Stock before
const before = await page.evaluate(async () => (await (await fetch("/api/medicines/search?q=6221155000011")).json()).data[0].stock);

// 3. Scan a barcode (scanner = keyboard input + Enter).
const search = page.getByTestId("pos-search");
await search.fill("6221155000011");
await search.press("Enter");
await page.getByTestId("cart-line").first().waitFor();
assert(true, "barcode scan added item to cart");

// 4. Pay (F9) and complete.
await page.keyboard.press("F9");
await page.getByTestId("pos-complete").click();
await page.getByTestId("pos-invoice").waitFor({ timeout: 30000 });
const invoice = await page.getByTestId("pos-invoice").textContent();
assert(/INV-\d{4}-\d{6}/.test(invoice ?? ""), `invoice number shown (${invoice})`);

// 5. Server-side effects: stock decreased by exactly 1 and the sale exists.
const after = await page.evaluate(async () => (await (await fetch("/api/medicines/search?q=6221155000011")).json()).data[0].stock);
assert(after === before - 1, `stock decreased ${before} → ${after}`);
const sales = await page.evaluate(async (inv) => (await (await fetch(`/api/sales?q=${inv}`)).json()).data.rows.length, invoice);
assert(sales === 1, "sale recorded exactly once");

// 6. Cashier cannot open payroll.
const payroll = await page.evaluate(async () => (await fetch("/api/payroll")).status);
assert(payroll === 403, "payroll API forbidden for cashier");

assert(errors.length === 0, `no page errors (${errors.join("; ")})`);
await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
