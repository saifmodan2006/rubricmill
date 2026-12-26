import { test, expect } from "@playwright/test";

test("live Exa findings can be selected and used in generation", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("https://rubricmill.vercel.app/builder");
  const description = page.getByLabel("Job description", { exact: true });
  await description.fill("Design a fictional hiring exercise for a warehouse team lead.");
  await page.getByText("Research a job role", { exact: true }).click();
  await page.getByLabel("Job title", { exact: true }).fill("Warehouse supervisor");
  const request = page.waitForRequest(event => event.url().endsWith("/api/research") && event.method() === "POST");
  await page.getByRole("button", { name: "Find sources" }).click();
  expect((await request).postDataJSON()).toEqual({ role: "Warehouse supervisor" });
  const results = page.getByRole("list", { name: "Role research sources" });
  const firstSource = results.getByRole("link").first();
  await expect(firstSource).toHaveAttribute("href", /^https:\/\//, { timeout: 20000 });
  await expect(description).toHaveValue("Design a fictional hiring exercise for a warehouse team lead.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const row = results.getByRole("listitem").filter({has: page.getByRole("checkbox", {name: /Use this finding/})}).first();
  const selection = row.getByRole("checkbox");
  const finding = {
    title: (await row.getByRole("link").textContent()).trim(),
    excerpt: (await row.locator("p").textContent()).trim(),
  };
  await selection.check();
  await expect(page.getByText("1 research finding selected for generation.")).toBeVisible();
  await page.getByRole("button", { name: "Clear selected findings" }).click();
  await expect(selection).not.toBeChecked();
  await selection.check();
  const generation = page.waitForResponse(event => event.url().endsWith("/api/assessment") && event.request().method() === "POST");
  await page.getByRole("button", { name: "Generate assessment", exact: true }).click();
  const response = await generation;
  expect(response.request().postDataJSON()).toEqual({
    description: "Design a fictional hiring exercise for a warehouse team lead.",
    minutes: 60,
    findings: [finding],
  });
  expect(response.ok()).toBeTruthy();
  await expect(page.getByLabel("Candidate task")).toHaveValue(/warehouse|inventory|stock|shipment/i);
  await page.getByRole("button", { name: "Interviewer guide" }).click();
  await expect(page.getByLabel("Rubric · Strong evidence")).toHaveValue(/warehouse|inventory|stock|shipment|safety|logistics/i);
});

test("live AI generates the candidate and interviewer documents", async ({ page }) => {
  const expectedProvider = process.env.RUBRIC_EXPECTED_GENERATION_PROVIDER;
  if (expectedProvider) {
    const response = await page.request.get("https://rubricmill.vercel.app/api/drafts");
    expect(response.ok()).toBeTruthy();
    expect(response.headers()["x-generation"]).toBe(expectedProvider);
  }
  await page.goto("https://rubricmill.vercel.app/builder");
  await page.getByLabel("Job description").fill(
    "Podcast producer who schedules remote documentary interviews, edits episodes, and fact-checks transcripts before Friday."
  );
  await page.getByRole("button", { name: "45 min" }).click();
  const generation = page.waitForRequest(event => event.url().endsWith("/api/assessment") && event.method() === "POST");
  await page.getByRole("button", { name: "Generate assessment", exact: true }).click();
  expect((await generation).postDataJSON()).not.toHaveProperty("findings");
  await expect(page.getByLabel("Pack title")).toHaveValue(/podcast/i, { timeout: 50000 });
  await expect(page.getByLabel("Candidate task")).toHaveValue(/interview|transcript|episode|edit/i);
  await page.getByRole("button", { name: "Interviewer guide" }).click();
  await expect(page.getByLabel("Rubric · Strong evidence")).not.toHaveValue("");
  const questions = await page.getByLabel("Walkthrough questions (one per line)").inputValue();
  expect(questions.trim().split(/\r?\n/).filter(Boolean)).toHaveLength(3);
});

test("live sample can be edited, saved privately, reopened and removed", async ({ page, browser }) => {
  const url = "https://rubricmill.vercel.app/builder?role=Engineering";
  await page.goto(url);
  await expect(page.getByText("No saved drafts yet.")).toBeVisible();
  await page.getByRole("button", {name:"Edit engineering sample"}).click();
  const name = "QA " + crypto.randomUUID();
  await page.getByLabel("Pack title").fill(name);
  await page.getByLabel("Candidate task").fill("Review the failed customer import.");
  await page.getByRole("button",{name:"Save draft"}).click();
  await expect(page.getByText("Draft saved to your private library.")).toBeVisible();
  await page.reload();
  await page.getByRole("button",{name,exact:true}).click();
  await expect(page.getByLabel("Candidate task")).toHaveValue("Review the failed customer import.");
  await page.getByLabel("Candidate task").fill("Review the second import.");
  await page.getByRole("button",{name:"Save draft"}).click();
  await expect(page.getByText("Draft saved to your private library.")).toBeVisible();
  await page.reload();
  await page.getByRole("button",{name,exact:true}).click();
  await expect(page.getByLabel("Candidate task")).toHaveValue("Review the second import.");
  const other = await browser.newPage();
  await other.goto(url);
  await expect(other.getByText("No saved drafts yet.")).toBeVisible();
  await other.close();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button",{name:"Remove "+name}).click();
  await expect(page.getByText("No saved drafts yet.")).toBeVisible();
  await page.setViewportSize({width:375,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});


