-- 大利 CRM 小幫手 POC schema
create table if not exists clients (
  id text primary key,
  name text not null,
  contact text not null,
  who text not null,
  sub text,
  topic text,
  stage int not null default 0,
  amount int not null default 0,
  amount_label text,
  next_step text,
  due_date date,
  summary text,
  sort int not null default 0
);

create table if not exists meetings (
  id text primary key,
  client_id text not null references clients(id) on delete cascade,
  date_label text,
  title text not null,
  started_at text,
  duration_min int,
  source text not null default 'upload',
  transcript jsonb not null default '[]',
  analysis jsonb,
  past_points jsonb,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists todos (
  id text primary key,
  meeting_id text not null references meetings(id) on delete cascade,
  client_id text not null references clients(id) on delete cascade,
  due_label text,
  owner text not null default 'me',
  text text not null,
  done boolean not null default false,
  in_calendar boolean not null default false,
  reminder text,
  sort int not null default 0
);

create index if not exists meetings_client_idx on meetings(client_id, sort);
create index if not exists todos_meeting_idx on todos(meeting_id, sort);

-- 只允許後端（service role）讀寫，瀏覽器拿不到資料
alter table clients enable row level security;
alter table meetings enable row level security;
alter table todos enable row level security;
