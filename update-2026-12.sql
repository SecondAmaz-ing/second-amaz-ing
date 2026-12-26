-- Erweiterung vom 26.12.2026 für eine bestehende Datenbank, einmal im SQL Editor ausführen.
-- Ergänzt nur. Weichen Anzahl oder Summen danach ab, wird alles zurückgenommen.
begin;
lock table public.articles in access exclusive mode;
create temp table before_update on commit drop as
  select count(*) n, sum(total_cost) cost, sum(profit) profit from public.articles;

alter table public.articles
  drop constraint articles_status_check,
  drop constraint sale_complete,
  drop column total_cost,
  drop column profit,
  alter column purchase_date drop not null,
  add column purchase_month_only boolean not null default false,
  add column purchase_fees numeric(10,2) not null default 0 check (purchase_fees >= 0),
  add column purchase_tax numeric(10,2) not null default 0 check (purchase_tax >= 0),
  add column sale_month_only boolean not null default false,
  add column sale_other numeric(10,2) not null default 0 check (sale_other >= 0),
  add column listing_price numeric(10,2) check (listing_price >= 0),
  add column listings jsonb not null default '{}' check (jsonb_typeof(listings) = 'object'),
  add column more_photos text[] not null default '{}';

alter table public.articles
  add constraint articles_status_check
    check (status in ('Auf Lager', 'Inseriert', 'Reserviert', 'Verkauft', 'Rückgabe', 'Storno')),
  add constraint sale_complete check (status <> 'Verkauft' or sale_price is not null),
  add column total_cost numeric(12,2) generated always as
    (purchase_price + purchase_shipping + purchase_fees + purchase_tax + purchase_customs + purchase_other) stored,
  add column profit numeric(12,2) generated always as
    (case when status = 'Verkauft' then sale_price - sale_fees - sale_shipping - sale_other
     - purchase_price - purchase_shipping - purchase_fees - purchase_tax - purchase_customs - purchase_other end) stored;

create or replace function public.set_article_no() returns trigger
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

do $$ begin
  if exists (select 1 from before_update b,
      (select count(*) n, sum(total_cost) cost, sum(profit) profit from public.articles) a
      where (a.n, a.cost, a.profit) is distinct from (b.n, b.cost, b.profit)) then
    raise exception 'Summen weichen ab, nichts wurde geändert';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
