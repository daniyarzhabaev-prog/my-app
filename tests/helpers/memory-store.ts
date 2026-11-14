import type { CodeRecord, CodeStore } from "@/lib/verification";

// In-memory реализация CodeStore для тестов.
export class MemoryCodeStore implements CodeStore {
  records: CodeRecord[] = [];

  async insert(record: CodeRecord) {
    this.records.push({ ...record });
  }

  async findLatest(target: string) {
    const list = this.records
      .filter((r) => r.target === target)
      .sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime());
    return list[0] ? { ...list[0] } : null;
  }

  async registerAttempt(id: string, max: number) {
    const r = this.records.find((x) => x.id === id);
    if (!r || r.attempts >= max) return null;
    r.attempts += 1;
    return r.attempts;
  }

  async markUsed(id: string, at: Date) {
    const r = this.records.find((x) => x.id === id);
    if (!r || r.usedAt) return false;
    r.usedAt = at;
    return true;
  }
}
