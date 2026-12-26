import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

test("live Supabase sign-in and team draft permissions", async ({ page, request }) => {
  const { RUBRIC_QA_ADMIN_KEY, RUBRIC_QA_SUPABASE_URL, RUBRIC_QA_PUBLIC_KEY, RUBRIC_QA_TEAM_NAME } = process.env;
  test.skip(!RUBRIC_QA_ADMIN_KEY || !RUBRIC_QA_SUPABASE_URL || !RUBRIC_QA_PUBLIC_KEY || !RUBRIC_QA_TEAM_NAME,
    "Temporary credentials for the dedicated Supabase project are required.");
  test.setTimeout(120000);
  const authOptions = {auth:{persistSession:false,autoRefreshToken:false}};
  const admin = createClient(RUBRIC_QA_SUPABASE_URL,RUBRIC_QA_ADMIN_KEY,authOptions);
  const auth = createClient(RUBRIC_QA_SUPABASE_URL,RUBRIC_QA_PUBLIC_KEY,authOptions);
  const base = "https://rubricmill.vercel.app";
  const users = [];
  try {
    for (const name of ["owner", "member", "outsider"]) {
      const email = `rubricmill-qa-${name}-${crypto.randomUUID()}@example.com`;
      const password = "Qa1!" + randomBytes(24).toString("hex");
      const created = await admin.auth.admin.createUser({email,password,email_confirm:true});
      expect(created.error?.message).toBeUndefined();
      users.push({id:created.data.user.id,email,password});
    }
    const [owner,member,outsider] = users;
    async function login(user) {
      const result = await auth.auth.signInWithPassword({email:user.email,password:user.password});
      expect(result.error?.message).toBeUndefined();
      return {Authorization:"Bearer " + result.data.session.access_token};
    }
    const ownerHeaders = await login(owner);
    const memberHeaders = await login(member);
    const outsiderHeaders = await login(outsider);

    await page.goto(base + "/builder");
    await page.getByText("Account and teams",{exact:true}).click();
    await page.getByLabel("Email",{exact:true}).fill(owner.email);
    await page.getByLabel("Password",{exact:true}).fill(owner.password);
    await page.getByRole("button",{name:"Sign in",exact:true}).click();
    await expect(page.getByRole("button",{name:"Sign out",exact:true})).toBeVisible();
    await page.getByLabel("New team name").fill(RUBRIC_QA_TEAM_NAME);
    await page.getByRole("button",{name:"Create team",exact:true}).click();
    const select = page.getByLabel("Draft workspace");
    const option = select.getByRole("option",{name:RUBRIC_QA_TEAM_NAME,exact:true});
    await expect(option).toHaveCount(1);
    const team = await option.getAttribute("value");
    await expect(select).toHaveValue(team);

    await page.getByRole("button",{name:"Generate invite code"}).click();
    const invite = page.getByLabel("Generated invite code");
    await expect(invite).toHaveValue(/^[a-f0-9]{32}$/);
    const code = await invite.inputValue();
    const path = base + "/api/drafts?team=" + team;
    expect((await request.get(path,{headers:memberHeaders})).status()).toBe(403);
    expect((await request.get(path,{headers:outsiderHeaders})).status()).toBe(403);
    expect((await request.get(path)).status()).toBe(401);
    expect((await request.post(base+"/api/teams",{headers:memberHeaders,data:{action:"join",code}})).status()).toBe(200);
    expect((await request.post(base+"/api/teams",{headers:memberHeaders,data:{action:"invite",teamId:team}})).status()).toBe(403);

    await page.getByRole("button",{name:"Edit marketing sample"}).click();
    await page.getByRole("button",{name:"Save draft",exact:true}).click();
    await expect(page.getByText("Draft saved to your team library.")).toBeVisible();
    const docs = await (await request.get(path,{headers:memberHeaders})).json();
    expect(docs).toHaveLength(1);
    const edit = { ...docs[0], pack:{...docs[0].pack,title:"Team revision"} };
    expect((await request.put(path,{headers:memberHeaders,data:edit})).status()).toBe(200);
    expect((await request.put(path,{headers:ownerHeaders,data:docs[0]})).status()).toBe(409);
    const privateDocs = await (await request.get(base+"/api/drafts",{headers:ownerHeaders})).json();
    expect(privateDocs).toEqual([]);
    expect((await request.post(base+"/api/teams",{headers:ownerHeaders,data:{action:"revoke",teamId:team}})).status()).toBe(204);
    expect((await request.post(base+"/api/teams",{headers:outsiderHeaders,data:{action:"join",code}})).status()).toBe(404);
    expect((await request.post(base+"/api/teams",{headers:memberHeaders,data:{action:"leave",teamId:team}})).status()).toBe(200);
    expect((await request.get(path,{headers:memberHeaders})).status()).toBe(403);

    const [updated] = await (await request.get(path,{headers:ownerHeaders})).json();
    expect(updated.pack.title).toBe("Team revision");
    expect((await request.delete(path,{headers:ownerHeaders,data:{id:updated.id,version:updated.version}})).status()).toBe(200);
    await page.getByRole("button",{name:"Sign out",exact:true}).click();
    await expect(page.getByRole("button",{name:"Sign in",exact:true})).toBeVisible();
  } finally {
    for (const user of users) await admin.auth.admin.deleteUser(user.id);
  }
});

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


