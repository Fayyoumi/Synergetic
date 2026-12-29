-- English content: rooms remember the language they were created in, and the newer
-- content tables accept English ids (knowme-0001-en, like the trivia questions).
alter table public.rooms add column locale text not null default 'ar' check (locale in ('ar', 'en'));

alter table public.knowme_questions drop constraint knowme_questions_id_check;
alter table public.knowme_questions add constraint knowme_questions_id_check check (id ~ '^knowme-[0-9]{4}(-en)?$');
alter table public.bluff_facts drop constraint bluff_facts_id_check;
alter table public.bluff_facts add constraint bluff_facts_id_check check (id ~ '^bluff-[0-9]{4}(-en)?$');
alter table public.name_lists drop constraint name_lists_id_check;
alter table public.name_lists add constraint name_lists_id_check check (id ~ '^list-[0-9]{4}(-en)?$');
