begin;
create schema if not exists rubricmill;
revoke all on schema rubricmill from public;
create table if not exists rubricmill.leads (
  email text not null,
  source text not null,
  tier text not null,
  created_at timestamptz not null default now(),
  primary key(email,source,tier)
);
create table if not exists rubricmill.drafts (
  owner_id text not null,
  id uuid not null,
  content jsonb not null,
  updated_at timestamptz not null default now(),
  primary key(owner_id,id)
);
create table if not exists rubricmill.usage (
  bucket text primary key,
  expires_at timestamptz not null,
  hits integer not null
);
alter table rubricmill.drafts enable row level security;
drop policy if exists own_drafts on rubricmill.drafts;
create policy own_drafts on rubricmill.drafts to rubricmill_app
using (owner_id = current_setting('rubricmill.owner_id', true))
with check (owner_id = current_setting('rubricmill.owner_id', true));
revoke all on all tables in schema rubricmill from public, anon, authenticated;
grant usage on schema rubricmill to rubricmill_app;
grant insert on rubricmill.leads to rubricmill_app;
grant select,insert,update,delete on rubricmill.drafts,rubricmill.usage to rubricmill_app;
commit;
