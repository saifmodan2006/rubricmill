import { test, expect } from "@playwright/test";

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
  await page.getByRole("button", { name: "Generate assessment", exact: true }).click();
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


