import { describe, expect, test } from "vitest";
import { attemptFor, parsePhone, saveErrorText, type NewRequest } from "@/lib/new-request";

describe("телефон новой заявки", () => {
  test("одинаковый номер в разной записи приводится к одному виду", () => {
    for (const raw of ["+7 777 123 45 67", "8 (777) 123-45-67", "77771234567"]) {
      expect(parsePhone(raw)).toBe("+77771234567");
    }
  });

  test("пустой, короткий, длинный и с буквами не принимается", () => {
    for (const raw of ["", "   ", "+7 777", "777712345678", "7777123456a"]) {
      expect(parsePhone(raw)).toBeNull();
    }
  });
});

describe("ключ повтора", () => {
  const request: NewRequest = {
    p_name: "Айгерим",
    p_phone: "+77771234567",
    p_request: "Турция",
    p_owner: null,
  };
  let n = 0;
  const makeKey = () => `key-${++n}`;

  test("повтор тех же данных идёт с прежним ключом", () => {
    const first = attemptFor(null, request, makeKey);
    expect(attemptFor(first, { ...request }, makeKey).key).toBe(first.key);
  });

  test("изменённые данные получают новый ключ", () => {
    const first = attemptFor(null, request, makeKey);
    const edited = attemptFor(first, { ...request, p_phone: "+77770000000" }, makeKey);
    expect(edited.key).not.toBe(first.key);
  });
});

describe("сообщение, когда не сохранилось", () => {
  test("без сети говорим, что ввод остался", () => {
    expect(saveErrorText("TypeError: Failed to fetch")).toContain("остались на экране");
  });

  test("код из базы переводится в понятный текст", () => {
    expect(saveErrorText("no_active_season")).toContain("сезона");
  });
});
