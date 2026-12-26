-- SECOND AMAZ-ING: einmal im Supabase SQL Editor ausführen.

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id),
  article_no text not null,
  created_at timestamptz not null default now(),

  name text not null check (btrim(name) <> ''),
  brand text not null default '',
  category text not null default '',
  notes text not null default '',
  photo_path text, -- Titelbild
  more_photos text[] not null default '{}',
  status text not null default 'Auf Lager'
    check (status in ('Auf Lager', 'Inseriert', 'Reserviert', 'Verkauft', 'Rückgabe', 'Storno')),

  -- Inserat: {"Vinted": "Link oder Artikel-ID", "eBay": ""}
  listing_price numeric(10,2) check (listing_price >= 0),
  listings jsonb not null default '{}' check (jsonb_typeof(listings) = 'object'),

  -- Einkauf, alles in Euro
  -- month_only: nur Monat und Jahr sind bekannt, gespeichert ist der Monatserste.
  purchase_date date,
  purchase_month_only boolean not null default false,
  purchase_platform text not null default '',
  purchase_price numeric(10,2) not null check (purchase_price >= 0),
  purchase_shipping numeric(10,2) not null default 0 check (purchase_shipping >= 0),
  purchase_fees numeric(10,2) not null default 0 check (purchase_fees >= 0),
  purchase_tax numeric(10,2) not null default 0 check (purchase_tax >= 0),
  purchase_customs numeric(10,2) not null default 0 check (purchase_customs >= 0),
  purchase_other numeric(10,2) not null default 0 check (purchase_other >= 0),

  -- Verkauf, alles in Euro
  sale_date date,
  sale_month_only boolean not null default false,
  sale_platform text not null default '',
  sale_price numeric(10,2) check (sale_price >= 0),
  sale_fees numeric(10,2) not null default 0 check (sale_fees >= 0),
  sale_shipping numeric(10,2) not null default 0 check (sale_shipping >= 0),
  sale_other numeric(10,2) not null default 0 check (sale_other >= 0),

  total_cost numeric(12,2) generated always as
    (purchase_price + purchase_shipping + purchase_fees + purchase_tax + purchase_customs + purchase_other) stored,
  -- Gewinn gibt es nur bei Status Verkauft, sonst ist er leer, nicht 0.
  profit numeric(12,2) generated always as
    (case when status = 'Verkauft' then sale_price - sale_fees - sale_shipping - sale_other
     - purchase_price - purchase_shipping - purchase_fees - purchase_tax - purchase_customs - purchase_other end) stored,

  unique (user_id, article_no),
  constraint sale_complete check (status <> 'Verkauft' or sale_price is not null)
);

-- Vergibt ART-2026-0001, ART-2026-0002, ... und hält die Nummer danach fest.
create function public.set_article_no() returns trigger
language plpgsql set search_path = '' as $$
declare
  prefix text := 'ART-' || to_char(now() at time zone 'Europe/Berlin', 'YYYY') || '-';
  next_no int;
begin
  if tg_op = 'UPDATE' then
    new.article_no := old.article_no;
    return new;
  end if;
  -- Beim Einspielen eines Backups bleibt die alte Nummer erhalten.
  if new.article_no ~ '^ART-[0-9]{4}-[0-9]{4,6}$' then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('article_no'));
  select coalesce(max(substring(a.article_no from 10)::int), 0) + 1 into next_no
    from public.articles a
    where a.user_id = new.user_id and a.article_no like prefix || '%';
  new.article_no := prefix || lpad(next_no::text, greatest(4, length(next_no::text)), '0');
  return new;
end $$;

create trigger articles_no before insert or update on public.articles
  for each row execute function public.set_article_no();

-- Jeder Login sieht nur die eigenen Daten, ohne Login sieht man nichts.
alter table public.articles enable row level security;
revoke all on public.articles from anon;
grant select, insert, update, delete on public.articles to authenticated;
create policy own_articles on public.articles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Privater Speicher für Fotos: <user_id>/<datei>.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('photos', 'photos', false, 5242880, array['image/jpeg']);
create policy own_photos on storage.objects for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
