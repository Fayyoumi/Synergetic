-- Map quiz: maps carry the radius of the round tap targets for their small regions
-- (the targets' positions live in each region: tx, ty).
alter table public.map_sets add column tap_r real not null default 40 check (tap_r between 20 and 80);
