-- ADR 0023 (owner, 2026-12-01): the delay colour bands become admin configuration.
--
-- `delay_band_config`: one row per saved version of the bands; the highest version is in force.
-- Append-only — a save (or a restore of an older version) inserts a new row, so every change is
-- kept and the audit log can point at it. What is drawn is worked out from a train's minutes late
-- at read time, from the version in force now, so nothing else is rebuilt when this changes.
--
--   bands    ordered list of { id, fromMinutes, label, colour }; the first band's fromMinutes is
--            null (no lower bound). Checked by the API (`validateDelayBandSettings`); the check
--            here only guarantees the shape is a non-empty list of at most 8.
--   no_info  { label, colour }: "no information"; colour null = the normal occupied-berth blue.
--
-- Version 1 is Milestone 82's bands, so deploying this changes nothing on screen. Keep it in
-- step with DEFAULT_DELAY_BAND_SETTINGS (packages/domain/src/trust/delayBandConfig.ts).
--
-- Also adds the `admin.delay_bands` permission. The admin user type holds every permission
-- (`grants_all`); other types get it by ticking it in Admin › User types.
--
-- Additive only (a new table and a permission row). Re-runnable.

create table if not exists delay_band_config (
  version integer primary key check (version >= 1),
  bands jsonb not null check (
    jsonb_typeof(bands) = 'array' and jsonb_array_length(bands) between 1 and 8
  ),
  no_info jsonb not null check (jsonb_typeof(no_info) = 'object'),
  note text,
  created_by_user_id bigint references app_user (id) on delete set null,
  created_by text not null,
  created_at timestamptz not null default now()
);

insert into delay_band_config (version, bands, no_info, note, created_by)
values (
  1,
  '[
    {"id": "on_time", "fromMinutes": null, "label": "On time", "colour": "#3fb950"},
    {"id": "minor", "fromMinutes": 15, "label": "Minor", "colour": "#e8c93a"},
    {"id": "moderate", "fromMinutes": 30, "label": "Moderate", "colour": "#ec8a1c"},
    {"id": "severe", "fromMinutes": 60, "label": "Severe", "colour": "#dc4a3d"}
  ]'::jsonb,
  '{"label": "No report", "colour": null}'::jsonb,
  'Milestone 82 defaults',
  'migration 0065'
)
on conflict (version) do nothing;

insert into permission (key) values ('admin.delay_bands') on conflict do nothing;
