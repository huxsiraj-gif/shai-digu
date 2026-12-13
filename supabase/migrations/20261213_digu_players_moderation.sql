-- Owner moderation: a banned profile can't use online play; a hidden one isn't shown in the People list.
alter table public.digu_players add column if not exists banned boolean not null default false;
alter table public.digu_players add column if not exists hidden boolean not null default false;
