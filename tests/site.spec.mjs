import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";

// Keep layout and export checks deterministic and independent of paid inference.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/assessment", async route => {
    const { description, minutes } = route.request().postDataJSON();
    await route.fulfill({ json: {
      title: description.split("\n")[0], minutes, scenario: "Plan a new release.",
      task: "Write a plan.", policy: "AI is allowed.", materials: "Item | Count\nA | 2",
      target: "Release planning", strong: "Explains the trade-off.", weak: "No rationale.",
      questions: "Why this scope?\nHow did you check it?\nWhat changes with a delay?",
    } });
  });
});

test("custom job description and timing reach generation, errors preserve input", async ({ page }) => {
  await page.goto("/builder");
  const description = "Theater producer coordinating local rehearsals, casting and wardrobe budgets.";
  await page.getByLabel("Job description").fill(description);
  await page.getByRole("button", { name: "45 min" }).click();
  await page.route("**/api/assessment", route => route.fulfill({
    status: 502, json: { error: "Try again." },
  }), { times: 1 });
  const submit = page.getByRole("button", { name: "Generate assessment" });
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText("Try again.");
  await expect(page.getByLabel("Job description")).toHaveValue(description);
  const request = page.waitForRequest("**/api/assessment");
  await submit.click();
  expect((await request).postDataJSON()).toEqual({ description, minutes: 45 });
  await expect(page.getByLabel("Pack title")).toHaveValue(description);
});

test("landing and populated builder fit each requested width", async ({ page }) => {
  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 950 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `Landing at ${width}px`).toBeLessThanOrEqual(width);
    await page.goto("/builder?role=Engineering");
    await page.getByRole("button", { name: "Generate assessment" }).click();
    await expect(page.getByLabel("Pack title")).toHaveValue("Software Engineer");
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `Builder at ${width}px`).toBeLessThanOrEqual(width);
  }
});

test("mobile nav, sample toggles, and FAQ are keyboard operable", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 850 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Open navigation" });
  await menu.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("navigation").getByRole("link", { name: "Sample pack" }).focus();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("navigation").getByRole("link", { name: "Sample pack" }).click();
  await expect(page).toHaveURL(/#example/);
  await page.getByLabel("Example role").selectOption("Data");
  await page.getByRole("button", { name: "Interviewer guide" }).click();
  await expect(page.getByText("How would you tell a tracking defect from a behavior change?")).toBeVisible();
  await page.locator("summary").filter({ hasText: "Can candidates use AI?" }).press("Enter");
  await expect(page.getByText(/default policy asks candidates/)).toBeVisible();
});

test("drafts can be edited, saved, reopened, and exported separately", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/builder?role=Marketing");
  await page.getByRole("button", { name: "Generate assessment" }).click();
  await page.getByRole("textbox", { name: "Candidate task" }).fill("Submit two prioritized experiments.");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status")).toHaveText("Draft saved in this browser.");
  await page.reload();
  await page.getByRole("button", { name: "Growth Marketing Manager", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Candidate task" })).toHaveValue("Submit two prioritized experiments.");
  await page.getByRole("button", { name: "Copy Markdown" }).click();
  await expect(page.getByRole("status")).toHaveText("Markdown copied.");
  const candidate = await page.evaluate(() => navigator.clipboard.readText());
  expect(candidate).toContain("Submit two prioritized experiments.");
  expect(candidate).not.toContain("Scoring anchors");
  await page.getByRole("button", { name: "Interviewer guide" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const guide = await readFile(await download.path(), "utf8");
  expect(guide).toContain("Scoring anchors");
  expect(guide).not.toContain("Submit two prioritized experiments.");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".print-pack")).toBeVisible();
  await expect(page.locator(".builder-grid")).toBeHidden();
  const pdf = await page.pdf();
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
});

test("tier signup is written once and public reads are unavailable", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Register interest in Hiring Team" }).click();
  const email = "qa-rubricmill@example.test";
  await page.getByLabel("Work email · Hiring Team").fill(email);
  await page.getByRole("button", { name: "Join early access" }).click();
  await expect(page.getByRole("status")).toHaveText("Interest in Hiring Team saved. No payment taken.");
  const post = (data) => request.post("/api/leads", { data });
  expect((await post({ email, source: "team" })).status()).toBe(204);
  expect((await post({ email: "bad", source: "team" })).status()).toBe(400);
  expect((await post({ email: "bot@example.test", source: "team", website: "bot" })).status()).toBe(204);
  expect((await request.get("/api/leads")).status()).toBe(404);
  const db = new DatabaseSync(process.env.RUBRIC_TEST_DB, { readOnly: true });
  try {
    expect(db.prepare("SELECT email, source, tier FROM leads").all()).toEqual([{ email, source: "team", tier: "Hiring Team" }]);
  } finally { db.close(); }
});

test("landing and generated builder pass automated WCAG AA checks", async ({ page }) => {
  const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations).toEqual([]);
  await page.setViewportSize({ width: 375, height: 850 });
  await page.goto("/builder?role=Data");
  await page.getByRole("button", { name: "Generate assessment" }).click();
  await expect(page.getByLabel("Candidate task")).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations).toEqual([]);
});
