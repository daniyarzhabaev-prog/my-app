// Что показать в админке про последнюю успешную копию. Без обращений к базе, чтобы проверять тестами.

// Копии делаются раз в сутки; если последней больше 36 часов, значит, ночной запуск пропущен.
export const STALE_AFTER_HOURS = 36;

export type BackupStatus = {
  text: string;
  stale: boolean;
};

export function backupStatus(finishedAt: string | null, now: Date = new Date()): BackupStatus {
  if (!finishedAt) {
    return { text: "Успешных копий ещё не было", stale: true };
  }
  const when = new Date(finishedAt);
  const date = when.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Almaty",
  });
  const hours = Math.floor((now.getTime() - when.getTime()) / 3_600_000);
  const stale = hours >= STALE_AFTER_HOURS;
  const ago = hours < 1 ? "меньше часа назад" : `${hours} ч назад`;
  return {
    text: `${date} (Алматы), ${ago}${stale ? ". Копия устарела, проверьте GitHub Actions" : ""}`,
    stale,
  };
}
