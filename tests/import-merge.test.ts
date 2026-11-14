import { describe, expect, test } from "vitest";
import { mergeImport } from "@/lib/import-merge";

describe("A) mergeImport: заполняет только пустые поля", () => {
  test("заполненные поля не меняются", () => {
    const existing = { tourist_name: "Айгуль", contact: "+77001112233", request_text: "Тур в Дубай" };
    const incoming = { tourist_name: "Другое имя", contact: "+70000000000", request_text: "Другой текст" };
    expect(mergeImport(existing, incoming)).toEqual(existing);
  });

  test("пустые поля (null, undefined, пустая строка) заполняются", () => {
    const existing = { a: null, b: undefined, c: "", d: "уже есть" } as Record<string, unknown>;
    const incoming = { a: "1", b: "2", c: "3", d: "не должно попасть" };
    expect(mergeImport(existing, incoming)).toEqual({ a: "1", b: "2", c: "3", d: "уже есть" });
  });

  test("поля, которых не было в существующей записи, добавляются", () => {
    const existing = { name: "Ерлан" } as Record<string, unknown>;
    expect(mergeImport(existing, { name: "X", phone: "+77" })).toEqual({ name: "Ерлан", phone: "+77" });
  });

  test("ноль и false считаются заполненными и не перезаписываются", () => {
    const existing = { attempts: 0, done: false };
    expect(mergeImport(existing, { attempts: 5, done: true })).toEqual({ attempts: 0, done: false });
  });

  test("исходный объект не мутируется", () => {
    const existing = { a: "" };
    mergeImport(existing, { a: "x" });
    expect(existing).toEqual({ a: "" });
  });
});
