-- Путь заявки, шаг 6: почему заявку не видно. RLS и для чужой, и для несуществующей
-- заявки отдаёт пустой ответ, а странице нужно писать «Нет доступа» или «Заявка не найдена».
-- Функция отвечает только одним словом и никаких данных заявки не раскрывает.
create function public.inquiry_access(p_number bigint)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (select 1 from public.inquiries where number = p_number) then 'missing'
    when public.is_admin() or exists (
      select 1 from public.inquiries
      where number = p_number and owner_id = (select auth.uid())
    ) then 'ok'
    else 'denied'
  end;
$$;

revoke execute on function public.inquiry_access(bigint) from public, anon, authenticated;
grant execute on function public.inquiry_access(bigint) to authenticated;
