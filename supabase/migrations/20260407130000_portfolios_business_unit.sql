-- Required business unit on portfolios (matches app payload).
alter table public.portfolios
  add column if not exists business_unit text;

update public.portfolios
set business_unit = ''
where business_unit is null;

alter table public.portfolios
  alter column business_unit set default '',
  alter column business_unit set not null;
