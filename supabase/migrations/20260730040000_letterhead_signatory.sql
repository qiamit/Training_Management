-- Signatory details shown under the Authorized Signatory line on certificates.
alter table public.company_settings
  add column if not exists letterhead_signatory_name text,
  add column if not exists letterhead_signatory_designation text;
