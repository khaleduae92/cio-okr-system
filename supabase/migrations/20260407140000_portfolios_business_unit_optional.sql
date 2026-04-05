-- App no longer sends business_unit on insert/update; allow DB default when column exists.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'portfolios'
      and column_name = 'business_unit'
  ) then
    execute 'alter table public.portfolios alter column business_unit drop not null';
    execute 'alter table public.portfolios alter column business_unit set default ''''';
  end if;
end $$;
