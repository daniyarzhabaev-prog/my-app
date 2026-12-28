# Runbook: восстановление базы my-app из бэкапа

Для кого: любой человек с доступом к GitHub-аккаунту владельца и к менеджеру паролей владельца. Знать наш код не нужно.

Два сценария:

- **Часть А. Пробное восстановление.** Проверка, что бэкап открывается. Делаем раз в квартал и после любых изменений в `backup.yml`. Продакшн не меняем: в него только читаем.
- **Часть Б. Настоящее восстановление.** Продакшн потерян (проект Supabase удалён, база повреждена). Восстанавливаем в НОВЫЙ проект Supabase.

Правило для обеих частей: восстанавливаем только в новую пустую базу. Никогда не поверх продакшна. Адрес базы читаем дважды перед стартом.

## 1. Что где лежит (значений здесь нет)

| Что | Где |
|---|---|
| Зашифрованные копии | приватный репозиторий GitHub `daniyarzhabaev-prog/my-app-backups`, папка `backups/`, последние 30 файлов `my-app-<дата>-<время>.tar.age` |
| Приватный ключ расшифровки (age) | **только менеджер паролей владельца**, запись «my-app backup age key (новый)» (три строки, одна начинается с `AGE-SECRET-KEY-`). Нигде больше его нет. Без него копии нечитаемы |
| Публичный ключ (им только шифруют) | GitHub Secrets репозитория `my-app`: `AGE_PUBLIC_KEY` |
| Строка подключения к базе для бэкапа | GitHub Secrets: `SUPABASE_DB_URL`; пароль продакшн-базы также в менеджере паролей, запись «my-app PROD DB» |
| Доступ бэкапа к репозиторию копий | GitHub Secrets: `BACKUP_REPO_DEPLOY_KEY` |
| Продакшн-проект Supabase | ref `gxznqmveoswrcigcogng`, регион Tokyo (`ap-northeast-1`), пулер `aws-0-ap-northeast-1.pooler.supabase.com:5432` |
| Проект-копия Supabase | `my-app-copy`, ref `dxqozevmgsowspulhjrr`, пулер `aws-1-ap-northeast-1.pooler.supabase.com:5432` (на нём мы проверяли часть Б; **проект общий**: к нему же подключён другой проект владельца `my-app-payments`, поэтому копию не очищать, перед проверкой на ней сначала спросить) |
| Приложение | Vercel, проект `my-app`; код: GitHub `daniyarzhabaev-prog/my-app` |
| Секреты провайдеров (Sensitive в Vercel, потом их не прочитать) | менеджер паролей владельца: `SEND_SMS_HOOK_SECRET`, `SMSC_LOGIN`, `SMSC_PASSWORD`, Google Client ID и Client Secret. Записать туда, если ещё нет |

Что внутри копии: `db.dump` (формат pg_dump custom, схемы `public` и `auth`, с правами GRANT), `code.bundle` (весь git-код), `MANIFEST.txt` (дата, SHA коммита). Загруженных пользователями файлов в проекте нет.

Когда делается копия: каждую ночь в 01:30 по Алматы (20:30 UTC) через GitHub Actions → Backup. Вручную: Actions → Backup → Run workflow.

## 2. Что понадобится на компьютере (macOS)

```bash
brew install age postgresql@17 gh
gh auth login            # войти в аккаунт владельца репозиториев
export LC_ALL=en_US.UTF-8
export PATH="/opt/homebrew/opt/postgresql@17/bin:$PATH"
```

Клиент `pg_restore` должен быть версии 17 (как база). Оболочка в примерах zsh.

## 3. Часть А. Пробное восстановление (продакшн не трогаем)

### А1. Пустая локальная база

```bash
D=~/restore-drill; mkdir -p $D && chmod 700 $D && cd $D
initdb -D $D/pgdata -U postgres --auth=trust -E UTF8
pg_ctl -D $D/pgdata -o "-p 54329 -c listen_addresses=127.0.0.1 -k /tmp" -l $D/pg.log -w start
createdb -h 127.0.0.1 -p 54329 -U postgres restore_test
for r in anon authenticated service_role supabase_auth_admin authenticator; do
  psql -h 127.0.0.1 -p 54329 -U postgres -qc "create role $r nologin"
done
```

### А2. Прочитать адрес дважды (обязательный шаг)

```bash
TARGET="host=127.0.0.1 port=54329 dbname=restore_test user=postgres"
echo "$TARGET"                                       # чтение 1: хост 127.0.0.1, база restore_test
psql "$TARGET" -Atc "select current_database(), inet_server_addr(), inet_server_port()"   # чтение 2: то же глазами сервера
psql "$TARGET" -Atc "select count(*) from information_schema.tables where table_schema in ('public','auth')"   # должно быть 0
```

**Стоп**, если в адресе есть `supabase`, `pooler`, `gxznqmveoswrcigcogng`, или таблиц не 0.

### А3. Скачать последний бэкап

```bash
F=$(gh api repos/daniyarzhabaev-prog/my-app-backups/contents/backups --jq '.[-1].name'); echo $F
gh api -H "Accept: application/vnd.github.raw" repos/daniyarzhabaev-prog/my-app-backups/contents/backups/$F > enc.age
```

### А4. Расшифровать

1. В менеджере паролей откройте запись «my-app backup age key (новый)» и скопируйте её текст (три строки).
2. **Сразу** выполните (ничего не копируйте между шагами и не вставляйте ключ в запросы пароля):

```bash
pbpaste > ~/age-check.txt && chmod 600 ~/age-check.txt
age-keygen -y ~/age-check.txt     # должна напечататься публичная часть, начинается с age1mmqxyr7dkkcl
age -d -i ~/age-check.txt -o backup.tar enc.age && tar -xf backup.tar
cat MANIFEST.txt                  # дата бэкапа и SHA коммита
```

### А5. Восстановить в пустую базу

```bash
pg_restore --no-owner --no-privileges -d "$TARGET" db.dump 2> restore.err; echo "код $?"
grep error restore.err
```

Нормально: код 1 и **одна** ошибка `schema "public" already exists`. Любая другая ошибка это повод остановиться и разобраться.

### А6. Сверить строки с продакшном (продакшн только читаем)

Пароль продакшн-базы из менеджера паролей (запись «my-app PROD DB»), вводится скрыто:

```bash
read -s "PW?Пароль ПРОД-базы: "; echo
ENC=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe=""))' "$PW")
psql "postgresql://postgres.gxznqmveoswrcigcogng:$ENC@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres" -At -F $'\t' -v ON_ERROR_STOP=1 <<'SQL'
begin read only;
show transaction_read_only;   -- должно быть on
select now();
select 'public.inquiries', count(*) from public.inquiries
union all select 'public.profiles', count(*) from public.profiles
union all select 'public.seasons', count(*) from public.seasons
union all select 'public.contact_attempts', count(*) from public.contact_attempts
union all select 'public.inquiry_contacts', count(*) from public.inquiry_contacts
union all select 'public.verification_codes', count(*) from public.verification_codes
union all select 'public.backup_runs', count(*) from public.backup_runs
union all select 'auth.users', count(*) from auth.users
union all select 'auth.identities', count(*) from auth.identities;
commit;
SQL
unset PW ENC
```

`begin read only` обязателен: параметр подключения `PGOPTIONS=-c default_transaction_read_only=on` через пулер Supabase **не работает** (мы это проверили: сервер ответил `off`). Теперь то же на копии:

```bash
psql "$TARGET" -At -F $'\t' <<'SQL'
select 'public.inquiries', count(*) from public.inquiries
union all select 'public.profiles', count(*) from public.profiles
union all select 'public.seasons', count(*) from public.seasons
union all select 'public.contact_attempts', count(*) from public.contact_attempts
union all select 'public.inquiry_contacts', count(*) from public.inquiry_contacts
union all select 'public.verification_codes', count(*) from public.verification_codes
union all select 'public.backup_runs', count(*) from public.backup_runs
union all select 'auth.users', count(*) from auth.users
union all select 'auth.identities', count(*) from auth.identities;
SQL
```

Числа должны совпасть. Допустимое расхождение: `public.backup_runs` в продакшне может быть больше на 1, а также любые таблицы, в которые люди писали между временем бэкапа и подсчётом. Строка о бэкапе пишется уже после выгрузки, поэтому в самом бэкапе её нет.

### А7. Открыть одну настоящую запись

```bash
psql "$TARGET" -x -c "select i.number, i.status, i.substatus, i.channel, i.created_at, i.taken_at from public.inquiries i where i.number = 3"
```

Личные данные туристов (имя, контакт, текст запроса) на скриншоты и в отчёты не выводим, закрываем.

### А8. Убрать за собой

```bash
rm -P ~/age-check.txt
rm -f $D/enc.age $D/backup.tar $D/db.dump $D/code.bundle $D/MANIFEST.txt
pg_ctl -D $D/pgdata stop
```

### Сколько это занимает (замер 27.12.2026, дамп 165 023 байта, зашифрованный файл 532 808 байт)

| Шаг | Время |
|---|---|
| А3 скачать | 3,9 с |
| А4 расшифровать и распаковать | меньше 0,1 с |
| А5 восстановить в локальную базу | 0,2 с |
| А6 сверить | 0,2 с |

Команды выполняются за секунды; основное время уходит на ручные шаги (менеджер паролей, ввод пароля, чтение адреса).

## 4. Часть Б. Настоящее восстановление, если продакшн потерян

Проверено 27.12.2026 на проекте `my-app-copy`, очищенном до пустого состояния: Б1–Б5 (база), Б6 (приложение на превью Vercel, вход по email, вход через Google, чтение и запись заявки) и Б7 (миграции). Б8 (бэкап на новой базе) проверен 28.12.2026. **Не проверено:** доставка настоящего SMS через SMS-хук (причина в Б6, пункт 5).

### Б1. Новый проект Supabase

1. supabase.com → New project, имя например `my-app-restored`, регион Tokyo, пароль сохранить в менеджер паролей. Данные Supabase на старом проекте не трогаем.
2. Запишите ref нового проекта (кусок адреса `supabase.com/dashboard/project/<ref>`).
3. На бесплатном тарифе проектов не больше двух: если лимит исчерпан, освободите место, удалив `my-app-copy` (его заново можно создать позже).
4. Скопируйте хост «Session pooler» из окна Connect (для новых проектов он вида `aws-1-<регион>.pooler.supabase.com:5432`).

### Б2. Скачать и расшифровать

Выполните шаги А3 и А4.

### Б3. Прочитать адрес дважды

```bash
REF=<ref НОВОГО проекта>        # чтение 1
echo "новый проект: $REF, старый продакшн: gxznqmveoswrcigcogng"     # чтение 2: не должны совпадать
```

**Стоп**, если `REF` совпадает с адресом проекта, в котором лежат живые данные.

### Б4. Восстановить (порядок важен: сначала пользователи, потом схема public, потом триггер)

```bash
read -s "PW?Пароль НОВОГО проекта: "; echo
ENC=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe=""))' "$PW")
URL="postgresql://postgres.$REF:$ENC@<хост session pooler>:5432/postgres"; unset PW ENC

# 1. данные auth (пользователи и их входы); служебную таблицу миграций auth не трогаем
pg_restore -l db.dump | grep -v "TABLE DATA auth schema_migrations" > list.txt
pg_restore -L list.txt --data-only --no-owner -n auth -f auth-data.sql db.dump
( echo "set session_replication_role = replica;"; cat auth-data.sql ) | psql "$URL" -v ON_ERROR_STOP=1 -q -o /dev/null

# 2. схема public: таблицы, данные, политики, функции, права GRANT
pg_restore --no-owner -n public -d "$URL" db.dump 2> e-public.txt; grep error e-public.txt

# 3. триггер создания профиля при регистрации (он на auth.users и в дамп данных не входит)
psql "$URL" -v ON_ERROR_STOP=1 -c "create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();"
```

Нормально: в `e-public.txt` три ошибки `permission denied to change default privileges` (и больше ничего). Supabase не даёт менять свои служебные права по умолчанию, на работу они не влияют. Если новый проект не пустой и пишет `already exists`, остановитесь: восстанавливать нужно в проект, где в `public` ещё ничего нет.

### Б5. Проверить результат

```bash
psql "$URL" -At <<'SQL'
select 'ограничений в public: '||count(*) from pg_constraint where connamespace='public'::regnamespace;     -- ожидается 23
select 'политик RLS: '||count(*) from pg_policies where schemaname='public';                                -- 11
select 'триггеров (public и auth.users): '||count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and (n.nspname='public' or (n.nspname='auth' and c.relname='users'));   -- 2
select 'authenticated читает inquiries: '||has_table_privilege('authenticated','public.inquiries','select');   -- true
select 'RLS включена: '||relrowsecurity from pg_class where oid='public.inquiries'::regclass;                -- true
SQL
```

Плюс сверка строк как в А6 (на этот раз сравнивать с последним известным состоянием продакшна).

Замер на `my-app-copy` (по сети, Tokyo): скачать 2,4 с, расшифровать 0,1 с, очистить копию 5,3 с, восстановить `auth` 27,0 с, восстановить `public` и триггер 47,9 с, сверить 12,4 с. Всего около 95 секунд.

### Б6. Подключить код к новой базе (проверено на копии, кроме SMS-хука)

Как проверяли: ветка `restore-test` с превью Vercel и своими переменными только для этой ветки, продакшн не трогали.

1. Supabase нового проекта → Project Settings → API Keys: скопировать URL проекта и публичный ключ (`sb_publishable_…`, публичный, его можно хранить в Vercel как обычную переменную).
2. Vercel → my-app → Settings → Environment Variables: задать `NEXT_PUBLIC_SUPABASE_URL` и `NEXT_PUBLIC_SUPABASE_ANON_KEY` (для боя: Production; для проверки: Preview и конкретная ветка), потом Redeploy. Переменные `NEXT_PUBLIC_…` вшиваются при сборке, без пересборки старые значения останутся.
3. Supabase → Authentication → URL Configuration: **Site URL** (по умолчанию новый проект ставит `http://localhost:3000`, это надо заменить) и **Redirect URLs**: продакшн-адрес и `<превью>/**`.
4. **Вход через Google.** Настройки провайдеров не входят в бэкап, на новом проекте Google выключен. (а) Google Cloud → APIs & Services → Credentials → OAuth-клиент → Authorized redirect URIs: добавить `https://<ref нового проекта>.supabase.co/auth/v1/callback`. (б) Supabase → Authentication → Providers → Google: включить, вписать Client ID, вставить Client Secret. Google **не показывает** секрет после создания (виден только хвост): если секрета нет в менеджере паролей, нажмите «Add secret» у клиента и сразу сохраните новый секрет. Проверено: вход прошёл, открылся список заявок, админка доступна.
5. **SMS-хук (не проверено с настоящим SMS).** Supabase → Authentication → Auth Hooks → Send SMS hook → HTTPS: URL `https://<продакшн-адрес>/api/hooks/send-sms`, Secret. Затем включить провайдер Phone. Секрет хука на новом проекте надо сделать **одинаковым** со значением `SEND_SMS_HOOK_SECRET` в Vercel. Значения `SEND_SMS_HOOK_SECRET`, `SMSC_LOGIN`, `SMSC_PASSWORD` в Vercel имеют тип Sensitive и **прочитать их из Vercel нельзя**; на 27.12.2026 они заданы только для Production. Поэтому: (а) хранить эти три значения в менеджере паролей (записи «my-app SMS hook secret», «SMSC login», «SMSC password»); (б) если записи нет, в форме хука нажать «Generate secret», новое значение вписать в Vercel `SEND_SMS_HOOK_SECRET` (Production) и сделать Redeploy; логин и пароль SMSC взять из личного кабинета SMSC.
6. Проверить: войти по email или через Google, открыть заявку, нажать «Не ответил», перезагрузить страницу: счётчик попыток вырос (так проверяли запись в новую базу).

### Б7. Миграции (проверено на копии)

В новой базе нет истории применённых миграций (`supabase_migrations`), поэтому `supabase db push` попытается применить все. Нужно отметить их применёнными:

```bash
supabase link --project-ref $REF
supabase migration repair --status applied 20261113064127 20261114120000 20261115120000 20261115130000 20261115140000 20261129120000 20261129130000 20261129140000 20261129150000 20261129160000 20261227120000
supabase db push --dry-run     # должно сказать "Remote database is up to date"  (проверено)
```

### Б8. Вернуть бэкап в строй и проверить (проверено на копии 28.12.2026)

1. GitHub → Settings → Secrets: обновить `SUPABASE_DB_URL` (строка нового проекта, порт 5432, session pooler).
2. Actions → Backup → Run workflow: должен стать зелёным. Проверено: с секретом на `my-app-copy` все 9 шагов прошли, файл лёг в `my-app-backups` (655 704 байта).
3. Открыть сайт, войти, открыть заявку. `/api/health` должен вернуть `ok`, а в `/admin` обновиться «Последняя успешная копия».
4. Старые копии в `my-app-backups` остаются читаемыми тем же ключом.
5. Если секрет меняли только для проверки: сразу вернуть его на боевую базу (`gh secret set SUPABASE_DB_URL`), запустить Backup ещё раз и удалить из `my-app-backups` файл, снятый с проверочной базы, иначе он будет выглядеть как «последний бэкап продакшна». Так и сделали 28.12.2026: второй запуск с продакшна зелёный, в `/admin` дата обновилась.

## 5. Если ключа расшифровки нет

Копии нечитаемы, и восстановить из них нельзя: это так задумано. Рекомендация: хранить ключ в менеджере паролей и держать вторую копию в другом надёжном месте (например, распечатка в сейфе), иначе потеря доступа к менеджеру означает потерю всех копий. Сменить ключ: `age-keygen -pq=false -o key.txt`, публичную часть (`age-keygen -y key.txt`) положить в `AGE_PUBLIC_KEY`, приватную в менеджер паролей, удалить файл ключа, запустить Backup вручную, старые копии удалить, если они зашифрованы раскрытым ключом.

## 6. Ошибки, которые уже встречались

| Что видите | Причина и что делать |
|---|---|
| `read: -p: no coprocess` | оболочка zsh, а не bash. Использовать `read -s "PW?Подсказка: "` |
| `password authentication failed` | в буфере обмена лежало не то (часто ключ вместо пароля). Скопировать пароль заново. У `my-app-copy` и продакшна пароли разные |
| `Tenant or user not found` | неверный хост пулера: у новых проектов `aws-1-…`, у старых `aws-0-…` |
| `unknown identity type` при расшифровке | в файле `~/age-check.txt` не ключ, а скопированная команда. Копировать запись из менеджера и сразу запускать `pbpaste > …` |
| `permission denied for table schema_migrations` при очистке auth | служебную таблицу `auth.schema_migrations` очищать нельзя |
| `profiles_id_fkey` не создался | порядок: сначала auth-данные, потом схема public |
| `show transaction_read_only` вернул `off` | параметр подключения игнорируется пулером. Использовать `begin read only;` в самом запросе |
| `permission denied to change default privileges` (3 раза) | нормально, см. Б4 |
| `schema "public" already exists` (1 раз) | нормально, см. А5 |

## 7. Журнал проб восстановления

| Дата | Куда | Что восстановили | Результат |
|---|---|---|---|
| 27.12.2026 | локальный Postgres 17, пустая база `restore_test` | бэкап 17:14 UTC (SHA 9277eaa) | все 9 таблиц совпали с продакшном, время 4,3 с, запись заявки №3 открыта |
| 27.12.2026 | `my-app-copy` (Supabase), очищенный до пустого | тот же бэкап | все 9 таблиц совпали, 23 ограничения, 11 политик, 2 триггера, права на месте, около 95 с |
| 27.12.2026 | превью `restore-test` на `my-app-copy` (Б6, Б7) | та же копия | миграции отмечены (dry-run чистый), вход по email и через Google, 5 заявок, заявка №3, «Не ответил» записан и виден после перезагрузки; SMS-хук с настоящим SMS не проверялся |
| 28.12.2026 | Б8: бэкап на `my-app-copy` и обратно на продакшн | секрет `SUPABASE_DB_URL` временно на копии | запуск с копии зелёный (файл удалён из репозитория копий), запуск с продакшна зелёный, в `/admin` дата 28.12.2026 11:17; запуски по расписанию (`schedule`) в GitHub прошли успешно 27.12 22:29 UTC и 28.12 00:05 UTC |
