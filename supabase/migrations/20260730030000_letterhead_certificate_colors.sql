-- Letterhead palette for certificates and official letters.
-- Kept separate from theme_* colours, which drive the dashboard UI and would
-- otherwise push the app's indigo into printed documents.
alter table public.company_settings
  add column if not exists letterhead_primary_color text default '#0a3d4c',
  add column if not exists letterhead_accent_color text default '#c9a227';

update public.company_settings
   set letterhead_primary_color = coalesce(letterhead_primary_color, '#0a3d4c'),
       letterhead_accent_color = coalesce(letterhead_accent_color, '#c9a227');
