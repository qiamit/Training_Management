-- Re-issuing a certificate replaces the stored file, so QI staff need update and
-- delete rights on the certificates bucket (only insert/select existed before).
drop policy if exists "certificates_storage_update" on storage.objects;
create policy "certificates_storage_update"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'certificates' and private.is_qi_staff())
  with check (bucket_id = 'certificates' and private.is_qi_staff());

drop policy if exists "certificates_storage_delete" on storage.objects;
create policy "certificates_storage_delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'certificates' and private.is_qi_staff());
