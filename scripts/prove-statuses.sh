#!/usr/bin/env bash
# Задание 24: доказывает, что тесты статусов и «только один раз» ловят поломки.
# Для каждого правила: ломаем его в файле миграции -> тесты падают -> возвращаем -> проходят.
# Меняет только локальные файлы и всегда их возвращает. К настоящей базе не обращается.

cd "$(dirname "$0")/.." || exit 1

M=supabase/migrations
if [ -n "$(git status --porcelain -- $M)" ]; then
  echo "В $M есть несохранённые изменения. Скрипт не запускается, чтобы их не потерять." >&2
  exit 1
fi
trap 'git checkout -q -- $M' EXIT
trap 'exit 130' INT TERM

STATUS_SQL=$M/20261129140000_request_transitions.sql
MATRIX=tests/status-matrix.test.ts
ONCE=tests/only-once.test.ts
N=0
PROBLEMS=0

run() { NO_COLOR=1 npx vitest run "$1" --reporter=verbose 2>&1; }

# prove <название> <файл миграции> <тест> <perl-выражение поломки>
prove() {
  local name="$1" file="$2" test_file="$3" expr="$4" broken fixed broken_code fixed_code
  N=$((N + 1))
  # Только выбранные проверки, например: ONLY="5 6" npm run prove:statuses
  if [ -n "$ONLY" ] && [[ " $ONLY " != *" $N "* ]]; then return; fi
  perl -0pi -e "$expr" "$file"
  if git diff --quiet -- "$file"; then
    echo "ОШИБКА СКРИПТА: поломка не применилась ($name)"
    PROBLEMS=$((PROBLEMS + 1))
    return
  fi
  broken=$(run "$test_file"); broken_code=$?
  git checkout -q -- "$file"
  fixed=$(run "$test_file"); fixed_code=$?

  # На один снимок две проверки.
  [ -t 1 ] && [ $((N % 2)) -eq 1 ] && clear
  echo "ПРОВЕРКА $N: $name"
  echo "тест: $test_file"
  echo
  echo "СЛОМАНО:"
  echo "$broken" | grep -E '^ +×' | sed -E 's/ [0-9]+ms$//' | head -3
  echo "$broken" | grep -E '^ +Tests '
  echo
  echo "ИСПРАВЛЕНО:"
  echo "$fixed" | grep -E '^ +Tests '
  echo
  if [ "$broken_code" -ne 0 ] && [ "$fixed_code" -eq 0 ]; then
    echo "-> на поломке падает, после возврата проходит"
  else
    echo "-> ПРОВАЛ ПРОВЕРКИ"
    PROBLEMS=$((PROBLEMS + 1))
  fi
  # В терминале ждём, пока вы сделаете снимок.
  if [ -t 0 ] && [ -t 1 ] && [ $((N % 2)) -eq 0 ]; then read -r -p "Сделайте снимок и нажмите Enter... "; else echo; fi
}

# Убирает проверку статуса внутри одной функции.
no_check() { printf 's/(function public\\.%s\\(.*?)if q\\.status [^\\n]*wrong_status[^\\n]*\\n/$1/s' "$1"; }

prove "взять можно только новую (убрано условие status = new)" $STATUS_SQL $MATRIX \
  "s/ and status = 'new' and owner_id/ and owner_id/"
prove "назначить нельзя проданную и отказ" $STATUS_SQL $MATRIX "$(no_check assign_inquiry)"
prove "подстатус только в работе" $STATUS_SQL $MATRIX "$(no_check save_substatus)"
prove "попытка только в работе" $STATUS_SQL $MATRIX "$(no_check add_attempt)"
prove "продать можно только из работы" $STATUS_SQL $MATRIX "$(no_check sell_inquiry)"
prove "отказ только из работы" $STATUS_SQL $MATRIX "$(no_check refuse_inquiry)"
prove "вернуть можно только из отказа (из «Продан» никуда)" $STATUS_SQL $MATRIX "$(no_check reopen_inquiry)"
prove "без телефона не создаётся" $STATUS_SQL $MATRIX \
  "s/ or coalesce\\(trim\\(p_phone\\), ''\\) = ''//"
prove "статус нельзя менять напрямую (политика изменения оставлена)" $STATUS_SQL $MATRIX \
  's/^drop policy "inquiries: admin update"[^\n]*$/grant update on public.inquiries to authenticated;/m'
prove "повторное «Взять» отклоняется" $STATUS_SQL $ONCE \
  "s/ and status = 'new' and owner_id/ and owner_id/"
prove "повторная продажа отклоняется" $STATUS_SQL $ONCE "$(no_check sell_inquiry)"
prove "повторный отказ отклоняется" $STATUS_SQL $ONCE "$(no_check refuse_inquiry)"
prove "повторный возврат отклоняется" $STATUS_SQL $ONCE "$(no_check reopen_inquiry)"
prove "одна попытка в день (убран уникальный индекс)" $STATUS_SQL $ONCE \
  's/create unique index contact_attempts_one_per_day_idx[^;]*;//s'
prove "не больше трёх попыток (убран check)" $STATUS_SQL $ONCE \
  's/ check \(attempt_no between 1 and 3\)//'
prove "нет дубля заявки (убрана уникальность ключа создания)" \
  $M/20261129120000_request_statuses.sql $ONCE \
  's/create unique index inquiries_create_key_idx/create index inquiries_create_key_idx/'
prove "номер заявки не повторяется (убрана уникальность)" \
  $M/20261129150000_request_number.sql $ONCE 's/create unique index/create index/'

# Разрешённые переходы: ломаем результат и смотрим, что тест это замечает.
prove "переход new -> work по «Взять»" $STATUS_SQL $MATRIX \
  "s/set status = 'work', taken_at = now\(\)/set taken_at = now()/"
prove "назначение не меняет статус" $STATUS_SQL $MATRIX \
  "s/set owner_id = p_owner where/set owner_id = p_owner, status = 'new' where/"
prove "подстатус сохраняется в работе" $STATUS_SQL $MATRIX \
  's/set substatus = p_substatus,/set status = '\''new'\'', substatus = p_substatus,/'
prove "попытка отмечается в работе" $STATUS_SQL $MATRIX \
  's/(function public\.add_attempt.*?)q\.status <> .work./$1q.status <> '\''new'\''/s'
prove "переход work -> sold по «Продан»" $STATUS_SQL $MATRIX "s/set status = 'sold', /set /"
prove "переход work -> refused по «Отказ»" $STATUS_SQL $MATRIX \
  "s/set status = 'refused', /set /"
prove "переход refused -> work по «Вернуть в работу»" $STATUS_SQL $MATRIX \
  "s/set status = 'work', refusal_reason = null,/set refusal_reason = null,/"
prove "заявка создаётся (создание сломано)" $STATUS_SQL $MATRIX \
  "s/if new_id is null then raise exception 'no_active_season'; end if;/raise exception 'broken';/"
# Повторы, которые держат сразу две защиты или первичный ключ.
prove "вторая попытка за день (убраны и проверка, и индекс)" $STATUS_SQL $ONCE \
  's/create unique index contact_attempts_one_per_day_idx[^;]*;//s; s/raise exception .attempt_today.;/null;/'
prove "повторное создание возвращает ту же заявку" $STATUS_SQL $ONCE \
  's/select id into new_id from public\.inquiries where create_key = p_key;/null;/'
prove "одна запись телефона на заявку (убран первичный ключ)" \
  $M/20261129130000_request_access.sql $ONCE \
  's/inquiry_id uuid primary key references/inquiry_id uuid references/'

echo "ИТОГ: проверок ${ONLY:-$N}, проблем $PROBLEMS"
[ "$PROBLEMS" -eq 0 ]
