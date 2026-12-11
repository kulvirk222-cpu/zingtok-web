-- Gender (male / female / other) and 18+ confirmation, saved on the profile at sign-up. Applied to the project.
alter table public.profiles
  add column if not exists gender text check (gender is null or gender in ('male', 'female', 'other')),
  add column if not exists is_18_plus boolean check (is_18_plus is null or is_18_plus = true);
