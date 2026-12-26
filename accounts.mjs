import { createHash, randomBytes, randomUUID } from "node:crypto";

export const validId = value => typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const hash = value => createHash("sha256").update(value).digest("hex");

export async function accountId(req) {
  const apiKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const url = process.env.VITE_SUPABASE_URL;
  const token = req.headers.authorization?.match(/^Bearer ([A-Za-z0-9._-]{20,8192})$/i)?.[1];
  if (!token || !apiKey || !url) return null;
  const response = await fetch(new URL("/auth/v1/user", url), {
    headers: { apikey: apiKey, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (response.status >= 500) throw new Error("Supabase Auth unavailable");
  if (!response.ok) return null;
  const user = await response.json();
  return validId(user.id) && !user.is_anonymous ? user.id : null;
}

export async function listTeams(db, userId) {
  return db`select t.id, t.name, (t.owner_id = ${userId}::uuid) as owner
    from rubricmill.teams t join rubricmill.team_members m on m.team_id = t.id
    where m.user_id = ${userId} order by t.name, t.id`;
}

export async function teams(req, res, db, withinLimit, ip) {
  if (!db || !process.env.RUBRIC_PROJECT_DATABASE_URL) return res.sendStatus(503);
  if (!await withinLimit("accounts", ip, 100)) return res.sendStatus(429);
  const userId = await accountId(req);
  if (!userId) return res.status(401).json({error:"Sign in to use teams."});
  if (req.method === "GET") return res.json({teams:await listTeams(db, userId)});
  if (!await withinLimit("teams", userId, 20)) return res.status(429).json({error:"Try again later."});
  const { action, name, code, teamId } = req.body || {};

  if (action === "create") {
    if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 80) {
      return res.status(400).json({error:"Enter a team name between 2 and 80 characters."});
    }
    const id = randomUUID();
    await db.begin(async sql => {
      await sql`insert into rubricmill.teams(id,name,owner_id) values (${id},${name.trim()},${userId})`;
      await sql`insert into rubricmill.team_members(team_id,user_id) values (${id},${userId})`;
    });
    return res.status(201).json({teamId:id,teams:await listTeams(db, userId)});
  }
  if (action === "join") {
    if (typeof code !== "string" || !/^[a-f0-9]{32}$/i.test(code.trim())) {
      return res.status(400).json({error:"Enter a valid team invite code."});
    }
    const [joined] = await db`with valid_invite as (
        select t.id from rubricmill.teams t
        where t.invite_hash=${hash(code.trim().toLowerCase())} and t.invite_expires_at>now()
      ), membership as (
        insert into rubricmill.team_members(team_id,user_id)
        select id,${userId}::uuid from valid_invite on conflict do nothing
      )
      select id as team_id from valid_invite`;
    if (!joined) return res.status(404).json({error:"That invite is invalid or has expired."});
    return res.json({teamId:joined.team_id,teams:await listTeams(db, userId)});
  }
  if (!validId(teamId)) return res.status(400).json({error:"Choose a team first."});
  if (action === "invite") {
    const invite = randomBytes(16).toString("hex");
    const [team] = await db`update rubricmill.teams set invite_hash=${hash(invite)}, invite_expires_at=now()+interval '7 days'
      where id=${teamId} and owner_id=${userId} returning id`;
    if (!team) return res.sendStatus(403);
    return res.json({invite});
  }
  if (action === "revoke") {
    const [team] = await db`update rubricmill.teams set invite_hash=null, invite_expires_at=null
      where id=${teamId} and owner_id=${userId} returning id`;
    if (!team) return res.sendStatus(403);
    return res.sendStatus(204);
  }
  if (action === "leave") {
    const rows = await db`delete from rubricmill.team_members m using rubricmill.teams t
      where m.team_id=t.id and t.id=${teamId} and m.user_id=${userId} and t.owner_id<>${userId} returning m.user_id`;
    if (!rows.length) return res.status(403).json({error:"Only team members can leave. The owner keeps access."});
    return res.json({teams:await listTeams(db, userId)});
  }
  return res.sendStatus(400);
}
