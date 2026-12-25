import { generateAssessment } from "./generate.mjs";
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const app = express();
const port = Number(process.env.PORT || 4173);
const databasePath = resolve(process.env.LEAD_DB || "data/leads.sqlite");
mkdirSync(dirname(databasePath), { recursive: true });
const database = new DatabaseSync(databasePath);
database.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS leads (
    email TEXT NOT NULL,
    source TEXT NOT NULL,
    tier TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (email, source, tier)
  );
`);
const insert = database.prepare("INSERT OR IGNORE INTO leads VALUES (?, ?, ?, ?)");
const tiers = new Map([
  ["early-access", ""],
  ["single-role", "Single Role"],
  ["team", "Hiring Team"],
]);

app.disable("x-powered-by");
app.post("/api/assessment", express.json({ limit: "80kb" }), generateAssessment);
app.use("/api", express.json({ limit: "4kb" }));
app.post("/api/leads", (request, response, next) => {
  const { email, source, website } = request.body ?? {};
  if (website) return response.sendStatus(204);
  const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (normalized.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(normalized)) {
    return response.status(400).json({ error: "Enter a valid email address." });
  }
  if (!tiers.has(source)) return response.status(400).json({ error: "Choose a valid signup option." });
  try {
    insert.run(normalized, source, tiers.get(source), new Date().toISOString());
    return response.sendStatus(204);
  } catch (error) {
    return next(error);
  }
});
app.use("/api", (_request, response) => response.sendStatus(404));
app.use("/api", (error, _request, response, _next) => {
  const status = error.status === 400 || error.status === 413 ? error.status : 500;
  if (status === 500) console.error(error);
  response.status(status).json({ error: status === 500 ? "Signup could not be saved. Try again." : "The request could not be read." });
});

if (process.argv.includes("--dev")) {
  const { createServer } = await import("vite");
  const vite = await createServer({ server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
} else {
  app.use(express.static("dist"));
  app.get(["/", "/builder"], (_request, response) => response.sendFile(resolve("dist/index.html")));
}

app.listen(port, process.env.BIND_HOST || "127.0.0.1", () => {
  console.log(`RubricMill is running on port ${port}`);
});

