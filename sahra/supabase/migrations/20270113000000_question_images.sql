-- Picture questions (Milestone 29): an admin uploads an image they own or may use, with its credit.
alter table public.questions
  add column image_path text check (image_path ~ '^[0-9a-f-]{36}\.webp$'),
  add column image_credit text check (char_length(image_credit) between 1 and 200);

-- Approved picture questions always carry their image and its credit; picture categories need an image.
alter table public.questions add constraint questions_image_approved check (
  status <> 'approved'
  or ((image_path is null or image_credit is not null)
      and (category not in ('flags', 'logos', 'maps') or image_path is not null))
);

-- Public bucket for the images (random names, so nothing is guessable). Only the server writes to it.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('question-images', 'question-images', true, 1048576, array['image/webp'])
    on conflict (id) do nothing;
  end if;
end $$;
