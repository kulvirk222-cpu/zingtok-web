-- Profile name and city, collected after sign-up. Applied to the project.
alter table public.profiles
  add column if not exists display_name text check (display_name is null or char_length(display_name) between 2 and 24),
  add column if not exists city text check (city is null or char_length(city) <= 60);
