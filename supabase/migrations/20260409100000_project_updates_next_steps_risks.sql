-- Executive weekly report: structured lookahead and risk lines per update.
alter table public.project_updates
  add column if not exists next_steps text,
  add column if not exists risks text;
