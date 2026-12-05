-- رفيقة الحفظ — المرحلة الثالثة: المحفّظة والطالبات
-- شغّليه مرة وحدة كامل في: Supabase ← SQL Editor ← New query ← الصقي ← Run
-- آمن لو انشغّل أكتر من مرة.

-- ============ الحسابات ============
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null default 'student' check (role in ('student', 'teacher')),
  name text not null default '',
  phone text,
  teacher_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists profiles_teacher_idx on public.profiles(teacher_id);

-- ينعمل الملف تلقائياً عند إنشاء الحساب
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, name, phone)
  values (
    new.id,
    case when new.raw_user_meta_data->>'role' = 'teacher' then 'teacher' else 'student' end,
    coalesce(new.raw_user_meta_data->>'name', ''),
    new.raw_user_meta_data->>'phone'
  ) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- هل هاي الطالبة تابعة للمحفّظة الحالية؟
create or replace function public.is_my_student(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = sid and teacher_id = auth.uid());
$$;
create or replace function public.my_teacher_id() returns uuid
language sql stable security definer set search_path = public as $$
  select teacher_id from public.profiles where id = auth.uid();
$$;

alter table public.profiles enable row level security;
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or teacher_id = auth.uid() or id = public.my_teacher_id());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name, phone) on public.profiles to authenticated;

-- ============ كود الدعوة ============
create table if not exists public.teacher_codes (
  teacher_id uuid primary key references public.profiles(id) on delete cascade,
  code text unique not null,
  created_at timestamptz not null default now()
);
alter table public.teacher_codes enable row level security;
drop policy if exists codes_select on public.teacher_codes;
create policy codes_select on public.teacher_codes for select to authenticated using (teacher_id = auth.uid());
revoke all on public.teacher_codes from anon, authenticated;
grant select on public.teacher_codes to authenticated;

-- المحفّظة بتعمل كود جديد (بيلغي القديم)
create or replace function public.make_invite_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'teacher') then
    raise exception 'not_teacher';
  end if;
  loop
    c := translate(upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)), '01', 'XY');
    exit when not exists (select 1 from public.teacher_codes where code = c);
  end loop;
  insert into public.teacher_codes (teacher_id, code) values (auth.uid(), c)
    on conflict (teacher_id) do update set code = excluded.code, created_at = now();
  return c;
end $$;

-- الطالبة بتدخل الكود لترتبط بالمحفّظة
create or replace function public.join_teacher(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare t uuid; tname text;
begin
  select teacher_id into t from public.teacher_codes where code = upper(trim(p_code));
  if t is null then raise exception 'invalid_code'; end if;
  update public.profiles set teacher_id = t where id = auth.uid() and role = 'student';
  if not found then raise exception 'not_student'; end if;
  select name into tname from public.profiles where id = t;
  return tname;
end $$;

create or replace function public.leave_teacher() returns void
language sql security definer set search_path = public as $$
  update public.profiles set teacher_id = null where id = auth.uid();
$$;

create or replace function public.remove_student(sid uuid) returns void
language sql security definer set search_path = public as $$
  update public.profiles set teacher_id = null where id = sid and teacher_id = auth.uid();
$$;

-- ============ بيانات الطالبة (مزامنة) ============
-- كل سجل من سجلات التطبيق (الخطة، المحفوظ، الأيام، الأخطاء، الجلسات...) سطر هون
create table if not exists public.records (
  user_id uuid not null references auth.users on delete cascade,
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp(),
  author uuid default auth.uid(),
  primary key (user_id, col, id)
);
create index if not exists records_sync_idx on public.records(user_id, synced_at);

create or replace function public.touch_synced_at() returns trigger
language plpgsql as $$
begin new.synced_at := clock_timestamp(); new.author := auth.uid(); return new; end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.touch_synced_at();

alter table public.records enable row level security;
-- الطالبة: بياناتها كلها، ما عدا إعدادات المحفّظة واعتذارها (بتقرأهم بس)
-- المحفّظة: بتقرأ بيانات طالباتها، وبتكتب الأخطاء والجلسات والإعادة والإعدادات والاعتذار والتسميع المؤجّل
drop policy if exists records_select on public.records;
create policy records_select on public.records for select to authenticated
  using (user_id = auth.uid() or public.is_my_student(user_id));
drop policy if exists records_insert on public.records;
create policy records_insert on public.records for insert to authenticated
  with check (
    (user_id = auth.uid() and col not in ('tsettings', 'texcuse'))
    or (public.is_my_student(user_id) and col in ('mistakes', 'sessions', 'redo', 'texcuse', 'tsettings', 'deferred'))
  );
drop policy if exists records_update on public.records;
create policy records_update on public.records for update to authenticated
  using (user_id = auth.uid() or public.is_my_student(user_id))
  with check (
    (user_id = auth.uid() and col not in ('tsettings', 'texcuse'))
    or (public.is_my_student(user_id) and col in ('mistakes', 'sessions', 'redo', 'texcuse', 'tsettings', 'deferred'))
  );
revoke all on public.records from anon, authenticated;
grant select, insert, update on public.records to authenticated;

-- رفع دفعة سجلات: الأحدث بيربح (حسب updated_at) فما بيضيع شي
create or replace function public.push_records(rows jsonb) returns integer
language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  insert into public.records (user_id, col, id, data, updated_at, deleted)
  select (r->>'user_id')::uuid, r->>'col', r->>'id', coalesce(r->'data', '{}'::jsonb),
         (r->>'updated_at')::timestamptz, coalesce((r->>'deleted')::boolean, false)
  from jsonb_array_elements(rows) r
  on conflict (user_id, col, id) do update
    set data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted
    where public.records.updated_at < excluded.updated_at;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.push_records(jsonb), public.make_invite_code(), public.join_teacher(text),
  public.leave_teacher(), public.remove_student(uuid), public.is_my_student(uuid), public.my_teacher_id() from anon, public;
grant execute on function public.push_records(jsonb), public.make_invite_code(), public.join_teacher(text),
  public.leave_teacher(), public.remove_student(uuid), public.is_my_student(uuid), public.my_teacher_id() to authenticated;

-- ============ تسجيلات التسميع المؤجّل ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recordings', 'recordings', false, 26214400, array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a'])
on conflict (id) do nothing;

drop policy if exists "rafiqa rec insert" on storage.objects;
create policy "rafiqa rec insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "rafiqa rec select" on storage.objects;
create policy "rafiqa rec select" on storage.objects for select to authenticated
  using (bucket_id = 'recordings' and ((storage.foldername(name))[1] = auth.uid()::text
         or public.is_my_student(((storage.foldername(name))[1])::uuid)));
drop policy if exists "rafiqa rec delete" on storage.objects;
create policy "rafiqa rec delete" on storage.objects for delete to authenticated
  using (bucket_id = 'recordings' and ((storage.foldername(name))[1] = auth.uid()::text
         or public.is_my_student(((storage.foldername(name))[1])::uuid)));
