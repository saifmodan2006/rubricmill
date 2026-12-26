begin;
create table if not exists rubricmill.teams (
  id uuid primary key,
  name text not null check (char_length(name) between 2 and 80),
  owner_id uuid not null,
  invite_hash text unique,
  invite_expires_at timestamptz
);
create table if not exists rubricmill.team_members (
  team_id uuid not null references rubricmill.teams on delete cascade,
  user_id uuid not null,
  primary key(team_id, user_id)
);
create index if not exists team_members_user_idx on rubricmill.team_members(user_id);
alter table rubricmill.drafts add column if not exists version integer not null default 1;
revoke all on rubricmill.teams, rubricmill.team_members from public, anon, authenticated;
grant select, insert, update on rubricmill.teams to rubricmill_app;
grant select, insert, delete on rubricmill.team_members to rubricmill_app;
commit;
