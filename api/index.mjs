import { get, put } from "@vercel/blob";
import postgres from "postgres";
import { readFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import express from "express";
import { generateAssessment, generationProvider } from "../generate.mjs";
import { fields } from "../assessment.mjs";
import { accountId, teams, validId } from "../accounts.mjs";

const app = express();
app.disable("x-powered-by");
const projectDatabase = process.env.RUBRIC_PROJECT_DATABASE_URL;
const databaseUrl = projectDatabase || process.env.RUBRIC_DEDICATED_DATABASE_URL || process.env.RUBRIC_DATABASE_URL;
const db = databaseUrl && postgres(databaseUrl, {
  ssl: { ca: readFileSync(new URL("./supabase-ca.pem", import.meta.url)), rejectUnauthorized: true },
  prepare: false, max: 2, idle_timeout: 10, connect_timeout: 8,
});
const hash = value => createHash("sha256").update(value).digest("hex");
const tiers = new Map([["early-access", ""], ["team", "Hiring Team"], ["single-role", "Single Role"]]);

// Also cap transcription during first-time provisioning, before Postgres is connected.
const provisional = new Map();
async function withinLimit(action, ip, limit) {
  const bucket = hash(action + ":" + ip + ":" + Math.floor(Date.now() / 3600000));
  if (!db) {
    for (const [id, entry] of provisional) if (entry.until < Date.now()) provisional.delete(id);
    const entry = provisional.get(bucket) || {hits:0, until:Date.now() + 3600000};
    provisional.set(bucket, entry);
    return ++entry.hits <= limit;
  }
  const rows = await db`
    insert into rubricmill.usage as u (bucket, hits, expires_at) values (${bucket}, 1, now() + interval '1 hour')
    on conflict (bucket) do update set hits = u.hits + 1 where u.hits < ${limit}
    returning hits`;
  if (Math.random() < 0.05) await db`delete from rubricmill.usage where expires_at < now()`;
  return rows.length > 0;
}

const privateFile = { access: "private", contentType: "application/json", addRandomSuffix: false };

async function blobDrafts(req, res, owner, method) {
  const path = "drafts/" + owner + ".json";
  const current = await get(path, { access: "private", useCache: false });
  const list = current ? await new Response(current.stream).json() : [];
  if (method === "GET") return res.json(list);
  const { id, pack, fields } = req.body;
  const next = list.filter(item => item.id !== id);
  if (method === "PUT") next.unshift({id, pack, fields});
  const data = JSON.stringify(next);
  if (Buffer.byteLength(data) > 3000000) return res.status(413).json({error:"Your library is full. Remove a draft before saving."});
  // Compressed Blob GETs prefix the stored ETag with W/. Conditional writes require the original tag.
  await put(path, data, { ...privateFile, allowOverwrite: Boolean(current), ifMatch: current?.blob.etag.replace(/^W\//, "") });
  res.json(next);
}

async function drafts(req, res, method) {
  res.set("X-Generation", generationProvider());
  const teamId = req.query.team;
  const authenticatedScope = Boolean(req.headers.authorization || teamId);
  if (teamId !== undefined && !validId(teamId)) return res.sendStatus(400);
  if (authenticatedScope && !projectDatabase) return res.sendStatus(503);
  const userId = authenticatedScope ? await accountId(req) : null;
  if (authenticatedScope && !userId) return res.status(401).json({error:"Sign in to open these drafts."});
  const token = req.headers.cookie?.match(/(?:^|;\s*)__Host-rubric=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session = token || randomBytes(32).toString("hex");
  const owner = teamId ? "team:" + teamId : userId ? "user:" + userId : hash(session);
  if (!token && !authenticatedScope) res.cookie("__Host-rubric", session, {
    secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 31536000000,
  });
  const { id, pack, fields: input, version } = req.body || {};
  if (method !== "GET" && !token && !authenticatedScope) return res.status(409).json({error:"Enable cookies to save drafts."});
  if (method !== "GET" && !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
    return res.status(400).json({error:"Invalid draft ID."});
  }
  if (method === "PUT" && (!fields.every(key => typeof pack?.[key] === "string") ||
    !pack.title.trim() || pack.minutes !== input?.minutes || typeof input?.description !== "string" || ![30,45,60,90].includes(input.minutes))) {
    return res.status(400).json({error:"Check the draft title and contents."});
  }
  if (!db) return blobDrafts(req, res, owner, method);
  if (authenticatedScope) {
    const result = await db.begin(async sql => {
      if (teamId) {
        const [member] = await sql`select 1 from rubricmill.team_members where team_id=${teamId} and user_id=${userId}`;
        if (!member) return { forbidden:true };
      }
      await sql`select set_config('rubricmill.owner_id', ${owner}, true)`;
      if (method === "PUT" || method === "DELETE") {
        if (method === "PUT" && version === undefined) {
          const rows = await sql`insert into rubricmill.drafts(owner_id,id,content)
            values (${owner},${id},${sql.json({id,pack,fields:input})}) on conflict do nothing returning id`;
          if (!rows.length) return { conflict:true };
        } else {
          if (!Number.isSafeInteger(version) || version < 1) return { conflict:true };
          const rows = method === "PUT"
            ? await sql`update rubricmill.drafts set content=${sql.json({id,pack,fields:input})},
                version=version+1, updated_at=now() where owner_id=${owner} and id=${id} and version=${version} returning id`
            : await sql`delete from rubricmill.drafts where owner_id=${owner} and id=${id} and version=${version} returning id`;
          if (!rows.length) return { conflict:true };
        }
      }
      const list = await sql`select content, version from rubricmill.drafts where owner_id=${owner} order by updated_at desc`;
      return { list:list.map(row => ({...row.content, version:row.version})) };
    });
    if (result.forbidden) return res.status(403).json({error:"You do not have access to this team."});
    if (result.conflict) return res.status(409).json({error:"This draft changed. Reload the library and save a copy if you want to keep your edits."});
    return res.json(result.list);
  }
  const list = await db.begin(async sql => {
    await sql`select set_config('rubricmill.owner_id', ${owner}, true)`;
    if (method === "PUT") {
      await sql`insert into rubricmill.drafts(owner_id,id,content)
        values (${owner},${id},${sql.json({id,pack,fields:input})})
        on conflict(owner_id,id) do update set content = excluded.content, updated_at = now()`;
    } else if (method === "DELETE") {
      await sql`delete from rubricmill.drafts where owner_id=${owner} and id=${id}`;
    }
    return sql`select content from rubricmill.drafts where owner_id=${owner} order by updated_at desc`;
  });
  res.json(list.map(row => row.content));
}

async function transcribe(req, res) {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({error:"Record a voice note first."});
  const response = await fetch("https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&language=multi&mip_opt_out=true", {
    method: "POST", signal: AbortSignal.timeout(35000),
    headers: { Authorization: "Token " + process.env.DEEPGRAM_API_KEY.trim(), "Content-Type": req.headers["content-type"] },
    body: req.body,
  });
  if (!response.ok) {
    console.error("Deepgram HTTP", response.status);
    return res.status(502).json({error:"Transcription unavailable. Please type the description."});
  }
  const text = (await response.json()).results?.channels?.[0]?.alternatives?.[0]?.transcript;
  if (!text) return res.status(422).json({error:"No speech detected. Try again."});
  res.json({text});
}

async function research(req, res, ip) {
  const role = typeof req.body?.role === "string" ? req.body.role.trim() : "";
  if (role.length < 3 || role.length > 100 || /[\r\n]/.test(role)) {
    return res.status(400).json({error:"Enter a job title between 3 and 100 characters."});
  }
  const key = process.env.EXA_API_KEY?.trim();
  if (!key) return res.status(503).json({error:"Role research is unavailable right now."});
  if (!await withinLimit("research", ip, 8) || !await withinLimit("research", "global", 50)) {
    return res.status(429).json({error:"Research limit reached. Try again later."});
  }

  try {
    const response = await fetch("https://api.exa.ai/search", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {"x-api-key": key, "Content-Type": "application/json"},
      body: JSON.stringify({
        query: `Occupational guide for the job role ${JSON.stringify(role)}. Typical responsibilities, essential skills, and examples of work.`,
        type: "auto",
        numResults: 5,
        contents: { highlights: true },
      }),
    });
    if (!response.ok) {
      console.warn("Exa search HTTP", response.status);
      if (response.status === 429) return res.status(429).json({error:"Exa is busy. Try your search again later."});
      return res.status(502).json({error:"Exa research is temporarily unavailable."});
    }
    const body = await response.json();
    const sources = [];
    const seen = new Set();
    for (const item of Array.isArray(body.results) ? body.results : []) {
      const url = URL.parse(item?.url);
      if (url?.protocol !== "https:" || url.username || url.password || seen.has(url.href)) continue;
      seen.add(url.href);
      const title = typeof item.title === "string" ? item.title.trim().slice(0, 180) : "";
      const excerpt = Array.isArray(item.highlights) ? item.highlights.find(value => typeof value === "string" && value.trim()) : "";
      sources.push({title: title || url.hostname, url: url.href, domain: url.hostname, excerpt: excerpt?.trim().slice(0, 280) || ""});
      if (sources.length === 5) break;
    }
    return res.json({sources});
  } catch {
    return res.status(502).json({error:"Exa research could not be completed. Try again."});
  }
}

async function health(res) {
  const providersConfigured = generationProvider() !== "offline" &&
    Boolean(process.env.DEEPGRAM_API_KEY?.trim() && process.env.EXA_API_KEY?.trim());
  if (!db || !providersConfigured) {
    return res.status(503).json({ status: "unavailable" });
  }
  try {
    await db.begin(async sql => {
      await sql`set local statement_timeout = '3s'`;
      await sql`select 1 from rubricmill.drafts limit 0`;
      await sql`select 1 from rubricmill.usage limit 0`;
    });
    return res.json({ status: "ok" });
  } catch (error) {
    console.error("Database readiness check failed", error.code || error.name);
    return res.status(503).json({ status: "unavailable" });
  }
}

app.use(express.json({limit:"128kb"}));
app.use(express.raw({type:"audio/*",limit:"3mb"}));
app.use(async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  if (req.headers.origin && req.headers.origin !== "https://" + req.headers.host) return res.sendStatus(403);
  const action = req.path.split("/").pop();
  const route = action === "index" || !action ? req.query.action : action;
  const ip = req.headers["x-real-ip"] || req.ip;

  if (route === "health" && req.method === "GET") return health(res);
  if (route === "teams" && ["GET","POST"].includes(req.method)) return teams(req, res, db, withinLimit, ip);
  if (route === "drafts" && ["GET","PUT","DELETE"].includes(req.method)) {

    if (req.method !== "GET" && !await withinLimit("save", ip, 120)) return res.sendStatus(429);
    return drafts(req, res, req.method);
  }
  if (req.method !== "POST") return res.sendStatus(404);
  if (route === "research") return research(req, res, ip);
  if (route === "leads") {
    const {email, source, website} = req.body || {};
    if (website) return res.sendStatus(204);
    if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim()) || !tiers.has(source)) {
      return res.status(400).json({error:"Enter a valid email address."});
    }

    if (!await withinLimit("signup", ip, 20)) return res.sendStatus(429);
    if (!db) {
      const lead = { email:email.trim().toLowerCase(), source, tier:tiers.get(source), created_at:new Date().toISOString() };
      const path = "leads/" + hash(lead.email + ":" + source) + ".json";
      await put(path, JSON.stringify(lead), {...privateFile, allowOverwrite:true});
      return res.sendStatus(204);
    }
    await db`insert into rubricmill.leads(email,source,tier) values (${email.trim().toLowerCase()},${source},${tiers.get(source)}) on conflict do nothing`;
    return res.sendStatus(204);
  }
  if (!["assessment","voice"].includes(route)) return res.sendStatus(404);

  if (!await withinLimit(route, ip, 10) || !await withinLimit(route, "global", 80)) {
    return res.status(429).json({error:"Hourly usage limit reached. Try again later."});
  }
  if (route === "voice") return transcribe(req, res);
  return generateAssessment(req, res);
});
app.use((error, req, res, next) => {
  console.error("Request failed", error.code || error.name);
  res.status(error.status === 413 ? 413 : 500).json({error:"Unable to complete the request. Please retry."});
});
export default app;




