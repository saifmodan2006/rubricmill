import { defineConfig } from "@playwright/test";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
process.env.RUBRIC_TEST_DB ||= join(mkdtempSync(join(tmpdir(), "rubricmill-")), "leads.sqlite");

export default defineConfig({
  testDir: "tests",
  use: {
    baseURL: "http://127.0.0.1:4174",
    launchOptions: process.platform === "win32" && existsSync(chrome) ? { executablePath: chrome } : {},
  },
  webServer: {
    command: "node server.mjs",
    url: "http://127.0.0.1:4174",
    env: { PORT: "4174", BIND_HOST: "127.0.0.1", LEAD_DB: process.env.RUBRIC_TEST_DB },
  },
});
