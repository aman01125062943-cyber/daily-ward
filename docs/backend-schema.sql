-- عالم حمزة + الورد اليومي — سكيما مشتركة واحدة
-- الحساب للأب/الأم (Google أو ماجيك لينك)، والطفل بروفايل تحت الحساب.
-- مفيش أي بيانات شخصية للطفل غير الاسم الأول والتقدم.

create extension if not exists pgcrypto;

-- 1) الأهل: صف واحد لكل مستخدم في auth.users
create table if not exists public.parents (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text,
  display_name text check (char_length(display_name) <= 60),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz
);

-- 2) الأطفال: بروفايلات تحت حساب الأب
create table if not exists public.children (
  id         uuid primary key default gen_random_uuid(),
  parent_id  uuid not null references public.parents(id) on delete cascade,
  app        text not null default 'hamza' check (app in ('hamza')),
  name       text not null check (char_length(name) between 1 and 40),
  avatar     text,
  level      text,                          -- kg1 / kg2 / pre
  created_at timestamptz not null default now(),
  unique (parent_id, name)
);
create index if not exists children_parent_idx on public.children(parent_id);

-- 3) تقدم الطفل في تطبيق الأطفال (JSON حر: حروف متعلمة، نجوم، ألعاب، آخر درس)
create table if not exists public.hamza_progress (
  child_id   uuid primary key references public.children(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 4) تقدم الكبير في الورد اليومي (عدّادات بسيطة للترتيب)
create table if not exists public.ward_progress (
  parent_id      uuid primary key references public.parents(id) on delete cascade,
  portions       int  not null default 0 check (portions >= 0),
  dhikr          int  not null default 0 check (dhikr >= 0),
  ayahs          int  not null default 0 check (ayahs >= 0),
  last_active_day date,
  updated_at     timestamptz not null default now()
);

-- 5) إنشاء صف parents تلقائيًا مع أول تسجيل دخول
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.parents (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 6) الترتيب: الاسم الظاهر + الأرقام فقط، من غير إيميلات
create or replace view public.ward_leaderboard as
  select p.id as parent_id,
         coalesce(nullif(p.display_name, ''), 'مستخدم') as name,
         w.portions, w.dhikr, w.ayahs, w.updated_at
  from public.ward_progress w
  join public.parents p on p.id = w.parent_id;

-- 7) لوحة المتابعة لصاحب التطبيق: الأهل، عدد الأطفال، وآخر نشاط
create or replace view public.admin_overview as
  select p.id, p.email, p.display_name, p.created_at, p.last_seen_at,
         (select count(*) from public.children c where c.parent_id = p.id) as children_count,
         (select max(h.updated_at) from public.hamza_progress h
            join public.children c2 on c2.id = h.child_id
           where c2.parent_id = p.id) as last_child_activity,
         (select w.updated_at from public.ward_progress w where w.parent_id = p.id) as last_ward_activity
  from public.parents p;

-- 8) الحماية: كل واحد بيشوف بياناته بس
alter table public.parents        enable row level security;
alter table public.children       enable row level security;
alter table public.hamza_progress enable row level security;
alter table public.ward_progress  enable row level security;

drop policy if exists parents_self on public.parents;
create policy parents_self on public.parents
  for all using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists children_own on public.children;
create policy children_own on public.children
  for all using (parent_id = auth.uid()) with check (parent_id = auth.uid());

drop policy if exists hamza_progress_own on public.hamza_progress;
create policy hamza_progress_own on public.hamza_progress
  for all using (exists (select 1 from public.children c where c.id = child_id and c.parent_id = auth.uid()))
  with check (exists (select 1 from public.children c where c.id = child_id and c.parent_id = auth.uid()));

drop policy if exists ward_progress_own on public.ward_progress;
create policy ward_progress_own on public.ward_progress
  for all using (parent_id = auth.uid()) with check (parent_id = auth.uid());

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.parents, public.children,
      public.hamza_progress, public.ward_progress to authenticated;
grant select on public.ward_leaderboard to authenticated;
