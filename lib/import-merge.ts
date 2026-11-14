// Слияние импортированных данных с существующей записью.
// Заполняет только пустые поля (null, undefined, пустая строка);
// уже заполненные поля никогда не перезаписываются.

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === "";
}

export function mergeImport<T extends Record<string, unknown>>(
  existing: T,
  incoming: Partial<T>
): T {
  const result: Record<string, unknown> = { ...existing };
  for (const key of Object.keys(incoming)) {
    if (isEmpty(result[key])) result[key] = incoming[key];
  }
  return result as T;
}
