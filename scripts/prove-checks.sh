#!/usr/bin/env bash
# Доказывает, что проверки A-D реально ловят поломки.
# Для каждой проверки: ломаем правило через sed -> тест должен упасть ->
# откатываем через git checkout -> тест должен пройти.
# Требует чистое рабочее дерево и всегда откатывает поломку при выходе.

cd "$(dirname "$0")/.." || exit 1

if [ -n "$(git status --porcelain)" ]; then
  echo "Рабочее дерево не чистое. Закоммитьте или уберите изменения и запустите снова." >&2
  git status --short >&2
  exit 1
fi

MUTATED=()
PROBLEMS=0

restore() {
  if [ "${#MUTATED[@]}" -gt 0 ]; then
    git checkout -- "${MUTATED[@]}" 2>/dev/null
  fi
  find . -name '*.prove-bak' -not -path './node_modules/*' -not -path './.git/*' -delete 2>/dev/null
}
trap restore EXIT
trap 'exit 130' INT TERM

# prove <имя> <файл с правилом> <файл теста> <sed-выражение поломки>
prove() {
  local name="$1" file="$2" test_file="$3" expr="$4"

  echo
  echo "=============================================================="
  MUTATED+=("$file")
  sed -i.prove-bak -e "$expr" "$file"
  rm -f "$file.prove-bak"

  if git diff --quiet -- "$file"; then
    echo "ОШИБКА СКРИПТА: поломка не применилась к $file ($name)"
    PROBLEMS=$((PROBLEMS + 1))
    return
  fi

  echo "СЛОМАНО: $name"
  echo "  файл: $file"
  git diff -U0 -- "$file" | grep -E '^[-+][^-+]' | sed 's/^/  /'
  npx vitest run "$test_file"
  local broken_status=$?

  git checkout -- "$file"

  echo
  echo "ИСПРАВЛЕНО: $name"
  npx vitest run "$test_file"
  local fixed_status=$?

  if [ "$broken_status" -eq 0 ]; then
    echo "ПРОВАЛ ПРОВЕРКИ: тест НЕ упал на поломке ($name)"
    PROBLEMS=$((PROBLEMS + 1))
  elif [ "$fixed_status" -ne 0 ]; then
    echo "ПРОВАЛ ПРОВЕРКИ: тест не проходит после отката ($name)"
    PROBLEMS=$((PROBLEMS + 1))
  else
    echo "-> $name: на поломке падает, после отката проходит"
  fi
}

prove "A) mergeImport не должен перезаписывать заполненное" \
  lib/import-merge.ts tests/import-merge.test.ts \
  's/if (isEmpty(result\[key\]))/if (true)/'

prove "B) только один активный сезон (индекс убран)" \
  supabase/migrations/20261115130000_one_active_season.sql tests/db-constraints.test.ts \
  's/^create unique index/-- create unique index/'

prove "C) canLinkIdentity не должен привязывать неподтверждённое" \
  lib/link-identity.ts tests/link-identity.test.ts \
  's#if (incomingIdentity.verified !== true) return false;#return true;#'

prove "D) код подтверждения одноразовый (verifyCode не помечает использованным)" \
  lib/verification.ts tests/verification.test.ts \
  's/store\.markUsed(record\.id, now())/true/'

prove "E) хук SMS проверяет подпись (проверка подписи всегда считает «валидно»)" \
  lib/send-sms-hook.ts tests/send-sms-hook.test.ts \
  's/if (!verifySignature(deps.secret, rawBody, headers))/if (false)/'

echo
echo "=============================================================="
if [ "$PROBLEMS" -eq 0 ]; then
  echo "ИТОГ: все 5 проверок ловят поломку и проходят после отката."
else
  echo "ИТОГ: проблем: $PROBLEMS" >&2
  exit 1
fi
