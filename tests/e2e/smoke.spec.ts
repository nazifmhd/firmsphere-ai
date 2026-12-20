import { expect, test, type Page } from "@playwright/test";

// Wording that must never appear to a client.
const BANNED = /\b(demo|synthetic|persona|lorem|mock data|fake data|sample data|undefined|NaN|\[object Object\])\b/i;
const IGNORE = /favicon|Download the React DevTools/;
const SHOTS = process.env.SHOTS; // folder for screenshots, optional

async function as(page: Page, name: string) {
  await page.goto("/signin");
  await page.getByRole("button", { name: new RegExp(name) }).first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/signin"));
  await expect(page.locator("h1").first()).toBeVisible();
}
function watch(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`${page.url()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  return errors;
}
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
async function clean(page: Page, path: string, name?: string) {
  await page.goto(path);
  await expect(page.locator("h1").first()).toBeVisible();
  await page.waitForTimeout(150);
  const text = await page.locator("body").innerText();
  expect(text, `banned wording on ${path}`).not.toMatch(BANNED);
  expect(text, `access refused on ${path}`).not.toMatch(/You don.t have access|couldn.t find that/i);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(1);
  if (name) await shot(page, name);
}
/** Opens the first record linked from a list page and checks it. */
async function firstRecord(page: Page, list: string, name: string) {
  await page.goto(list);
  const link = page.locator(`main table a[href^="${list.split("?")[0]}/"]`).first();
  await expect(link).toBeVisible();
  const href = (await link.getAttribute("href"))!;
  await clean(page, href, name);
}

const PLAN: [string, string[], string[]][] = [
  ["Arvind Khanna", ["/", "/crm", "/leads", "/opportunities", "/opportunities?tab=list", "/clients", "/matters", "/mandates", "/work", "/work?tab=team", "/work?tab=approvals", "/work?tab=workflows", "/work?tab=runs", "/work?tab=sla", "/opportunities?tab=forecast", "/performance", "/performance?tab=sales", "/reports", "/reports?tab=leads", "/reports?tab=people", "/reports?tab=legal", "/reports?tab=banking", "/reports?tab=payroll", "/reports?tab=inventory", "/people", "/people?tab=leave", "/people?tab=departments", "/payroll", "/assets", "/ai", "/ai?tab=oversight", "/ai?tab=limits", "/admin", "/profile"], ["/leads", "/opportunities?tab=list", "/clients", "/matters", "/mandates"]],
  ["Sanjana Iyer", ["/", "/crm", "/leads", "/opportunities", "/clients", "/work", "/performance", "/ai", "/profile"], ["/leads", "/opportunities?tab=list"]],
  ["Neha Kulkarni", ["/", "/crm", "/leads", "/work?tab=team", "/work?tab=workflows", "/work?tab=runs", "/work?tab=sla", "/performance", "/performance?tab=sales", "/reports", "/ai?agent=knowledge"], []],
  ["Meera Krishnan", ["/", "/matters", "/clients", "/work?tab=approvals", "/performance", "/reports?tab=legal", "/people"], ["/matters"]],
  ["Ishaan Deshmukh", ["/", "/matters", "/clients", "/work", "/performance", "/ai?agent=document"], ["/matters"]],
  ["Varun Bhatt", ["/", "/mandates", "/clients"], ["/mandates"]],
  ["Farah Siddiqui", ["/", "/people", "/people?tab=leave", "/performance", "/reports?tab=people"], []],
  ["Gopal Pillai", ["/", "/payroll", "/reports?tab=payroll"], []],
  ["Lakshmi Subramanian", ["/", "/payroll", "/work?tab=approvals", "/assets?tab=purchases", "/reports"], []],
  ["Dev Chauhan", ["/", "/assets", "/assets?tab=stock", "/assets?tab=purchases", "/reports?tab=inventory"], []],
  ["Tara Joshi", ["/", "/work", "/performance", "/profile", "/ai"], []],
  ["Devika Menon", ["/", "/admin", "/admin?tab=roles", "/admin?tab=departments", "/admin?tab=integrations", "/admin?tab=settings", "/admin?tab=import", "/admin?tab=audit", "/ai?tab=oversight"], []],
  ["Cyrus Daruwala", ["/", "/leads", "/clients", "/matters", "/reports", "/admin", "/admin?tab=audit", "/ai?tab=oversight"], []],
];

test("every page renders for each role without errors or banned wording", async ({ page }) => {
  test.setTimeout(900_000);
  const errors = watch(page);
  for (const p of ["/signin", "/enquire"]) {
    await clean(page, p, p.slice(1));
  }
  for (const [who, paths, lists] of PLAN) {
    await as(page, who);
    const tag = who.split(" ")[0].toLowerCase();
    for (const p of paths) await clean(page, p, `${tag}${p === "/" ? "-home" : p.replace(/[^\w]+/g, "-")}`);
    for (const l of lists) await firstRecord(page, l, `${tag}${l.replace(/[^\w]+/g, "-")}-record`);
  }
  // A permission boundary is explained, not a crash.
  await as(page, "Sanjana Iyer");
  await page.goto("/payroll");
  await expect(page.locator("body")).toContainText(/don.t have access/i);
  await as(page, "Meera Krishnan");
  await page.goto("/mandates");
  await expect(page.locator("body")).not.toContainText("Project Osprey");
  expect(errors.filter((e) => !IGNORE.test(e))).toEqual([]);
});

test("phone layouts don't scroll sideways", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = watch(page);
  await clean(page, "/signin", "m-signin");
  await clean(page, "/enquire", "m-enquire");
  await as(page, "Arvind Khanna");
  for (const p of ["/", "/leads", "/opportunities", "/clients", "/matters", "/work?tab=approvals", "/performance", "/reports", "/payroll", "/assets", "/ai", "/admin?tab=audit"]) await clean(page, p, `m${p === "/" ? "-home" : p.replace(/[^\w]+/g, "-")}`);
  await firstRecord(page, "/matters", "m-matter");
  await firstRecord(page, "/opportunities?tab=list", "m-opportunity");
  expect(errors.filter((e) => !IGNORE.test(e))).toEqual([]);
});

test("enquiry to engagement, payroll, a laptop and the partner's summary, through the interface", async ({ page }) => {
  test.setTimeout(600_000);
  const errors = watch(page);
  const ok = async (text: RegExp) => expect(page.getByText(text).first()).toBeVisible();

  // Sanjana records the Halcyon enquiry, triages it and converts it.
  await as(page, "Sanjana Iyer");
  await page.goto("/leads?new=1&example=1");
  await page.getByRole("button", { name: "Save lead" }).click();
  await page.waitForURL(/\/leads\/LD-/);
  await page.getByRole("button", { name: "Triage this enquiry" }).click();
  await page.getByRole("button", { name: "Confirm and qualify" }).click();
  await ok(/Lead qualified/);
  await page.getByRole("button", { name: "Convert to opportunity" }).click();
  await page.getByRole("button", { name: "Create opportunity" }).click();
  await page.waitForURL(/\/opportunities\/OP-/);
  const opp = page.url();
  await page.getByRole("button", { name: /^Draft with AI$/ }).click();
  await expect(page.getByRole("button", { name: "Submit for review" })).toBeVisible();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await shot(page, "flow-1-proposal");

  // Meera approves it; Sanjana records it as sent and wins it.
  await as(page, "Meera Krishnan");
  await page.goto("/work?tab=approvals");
  await page.getByRole("button", { name: /Halcyon/ }).first().click();
  await page.getByRole("button", { name: "Approve" }).click();
  await ok(/Approved/);
  await as(page, "Sanjana Iyer");
  await page.goto(opp);
  await page.getByRole("button", { name: "Record as sent" }).click();
  await page.getByRole("button", { name: "Mark as won" }).click();
  await ok(/Won/);

  // Meera opens the matter for Ishaan.
  await as(page, "Meera Krishnan");
  await page.goto("/matters?new=1");
  await page.getByRole("dialog").getByLabel(/^Client/).selectOption({ label: "Halcyon Grid Storage Pvt. Ltd." });
  const partner = page.getByRole("dialog").getByLabel(/^Responsible partner/);
  await partner.selectOption((await partner.locator("option", { hasText: "Ishaan Deshmukh" }).first().getAttribute("value"))!);
  await page.getByRole("button", { name: "Open matter" }).click();
  await page.waitForURL(/\/matters\/MT-/);
  const matter = page.url();

  // Ishaan clears the conflict check, adds the term sheet and checks the AI's reading.
  await as(page, "Ishaan Deshmukh");
  await page.goto(matter);
  await page.getByRole("button", { name: "Run the conflict check" }).click();
  await ok(/No conflict found/);
  await page.goto(`${matter}?tab=documents`);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Term sheet" }).click();
  await page.getByRole("button", { name: "Add document" }).click();
  await page.getByRole("button", { name: "Read with AI" }).click();
  await expect(page.getByRole("button", { name: /checked these findings/ })).toBeVisible();
  await shot(page, "flow-2-document");
  await page.getByRole("button", { name: /checked these findings/ }).click();
  await ok(/Checked by Ishaan Deshmukh/);

  // Neha checks her team.
  await as(page, "Neha Kulkarni");
  await page.goto("/performance");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Payroll: Gopal can't submit early, resolves three exceptions; Lakshmi approves; Gopal releases.
  await as(page, "Gopal Pillai");
  await page.goto("/payroll");
  await page.getByRole("button", { name: "Submit for approval" }).click();
  await ok(/open exception/);
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Resolve", exact: true }).first().click();
    await page.getByRole("dialog").getByLabel(/How was this checked/).fill("Confirmed with the line manager");
    await page.getByRole("dialog").getByRole("button", { name: "Resolve" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Submit for approval" }).click();
  await ok(/Submitted for approval/);
  await as(page, "Lakshmi Subramanian");
  await page.goto("/work?tab=approvals");
  await page.getByRole("button", { name: /payroll/ }).first().click();
  await page.getByRole("button", { name: "Approve" }).click();
  await as(page, "Gopal Pillai");
  await page.goto("/payroll");
  await page.getByRole("button", { name: "Release payslips" }).click();
  await ok(/Payslips released/);

  // Dev gives Tara a laptop that is available.
  await as(page, "Dev Chauhan");
  await page.goto("/assets");
  await page.getByLabel("Category").selectOption("Laptops");
  await page.getByLabel("Status").selectOption("Available");
  await page.locator("main table button").first().click();
  await page.getByLabel("Find a person").fill("Tara");
  await page.getByLabel("Person", { exact: true }).selectOption({ index: 1 });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await ok(/Assigned to Tara Joshi/);

  // Arvind asks for the management summary; the tour has ticked every step.
  await as(page, "Arvind Khanna");
  await page.getByRole("button", { name: "Write the summary" }).click();
  await expect(page.locator('[data-answer="management"]')).toBeVisible();
  await shot(page, "flow-3-summary");
  await page.getByRole("button", { name: "Guided tour" }).click();
  await expect(page.getByText("14/14")).toBeVisible();
  expect(errors.filter((e) => !IGNORE.test(e))).toEqual([]);
});
