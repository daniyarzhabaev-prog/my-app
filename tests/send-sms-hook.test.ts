import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Webhook } from "standardwebhooks";
import { handleSendSmsHook } from "@/lib/send-sms-hook";

const SECRET_B64 = Buffer.from("test-secret-bytes-0123456789abcdef").toString("base64");
const SECRET = `v1,whsec_${SECRET_B64}`;
const LOGIN = "agent-login";
const PASSWORD = "S3cretPassw0rd";
const PHONE = "+77001112233";
const OTP = "482915";

const payload = JSON.stringify({ user: { phone: PHONE }, sms: { otp: OTP } });

function signedHeaders(body: string, secretB64 = SECRET_B64) {
  const id = "msg_test_1";
  const ts = new Date();
  return {
    "webhook-id": id,
    "webhook-timestamp": String(Math.floor(ts.getTime() / 1000)),
    "webhook-signature": new Webhook(secretB64).sign(id, ts, body),
  };
}

function deps(fetchImpl: typeof fetch) {
  return { secret: SECRET, smscLogin: LOGIN, smscPassword: PASSWORD, fetchImpl };
}

const okFetch = () => vi.fn(async () => Response.json({ id: 1, cnt: 1 })) as unknown as typeof fetch;

let logSpies: ReturnType<typeof vi.spyOn>[];
beforeEach(() => {
  logSpies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation(() => {})
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});

const loggedText = () => JSON.stringify(logSpies.map((s) => s.mock.calls));

describe("E) Send SMS Hook: подпись и отправка через SMSC", () => {
  test("неверная подпись: 401 и SMSC не вызывается", async () => {
    const fetchMock = okFetch();
    const wrong = signedHeaders(payload, Buffer.from("another-secret-another-secret-1234").toString("base64"));
    const res = await handleSendSmsHook(payload, wrong, deps(fetchMock));
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("нет заголовков подписи: 401 и SMSC не вызывается", async () => {
    const fetchMock = okFetch();
    const res = await handleSendSmsHook(payload, {}, deps(fetchMock));
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("подпись от другого тела (подмена): 401 и SMSC не вызывается", async () => {
    const fetchMock = okFetch();
    const headers = signedHeaders(payload);
    const tampered = JSON.stringify({ user: { phone: "+77009999999" }, sms: { otp: OTP } });
    const res = await handleSendSmsHook(tampered, headers, deps(fetchMock));
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("верная подпись: SMSC вызван с phones без плюса и нужным текстом, ответ 200 {}", async () => {
    const fetchMock = okFetch();
    const res = await handleSendSmsHook(payload, signedHeaders(payload), deps(fetchMock));
    expect(res).toEqual({ status: 200, body: {} });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = (fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://smsc.kz/sys/send.php");
    expect(init.method).toBe("POST");
    const params = new URLSearchParams(init.body as string);
    expect(params.get("phones")).toBe("77001112233");
    expect(params.get("phones")).not.toContain("+");
    expect(params.get("mes")).toBe(`Код входа: ${OTP}. Никому не сообщайте.`);
    expect(params.get("fmt")).toBe("3");
    expect(params.get("login")).toBe(LOGIN);
    expect(params.get("psw")).toBe(PASSWORD);
  });

  test("при смене телефона код уходит на новый номер (user.new_phone), а не на старый", async () => {
    const fetchMock = okFetch();
    const body = JSON.stringify({
      user: { phone: "+77000000000", new_phone: "77001112233" },
      sms: { otp: OTP },
    });
    const res = await handleSendSmsHook(body, signedHeaders(body), deps(fetchMock));
    expect(res.status).toBe(200);
    const [, init] = (fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(new URLSearchParams(init.body as string).get("phones")).toBe("77001112233");
  });

  test("ошибка SMSC (error в ответе): не 2xx с JSON-ошибкой", async () => {
    const fetchMock = vi.fn(async () => Response.json({ error: "authorise error", error_code: 2 })) as unknown as typeof fetch;
    const res = await handleSendSmsHook(payload, signedHeaders(payload), deps(fetchMock));
    expect(res.status).toBe(500);
    expect(res.body).toHaveProperty("error");
  });

  test("ошибка сети: 500 с JSON-ошибкой", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("ECONNRESET");
    }) as unknown as typeof fetch;
    const res = await handleSendSmsHook(payload, signedHeaders(payload), deps(fetchMock));
    expect(res.status).toBe(500);
    expect(res.body).toHaveProperty("error");
  });

  test("HTTP-ошибка SMSC (5xx): 500", async () => {
    const fetchMock = vi.fn(async () => new Response("oops", { status: 502 })) as unknown as typeof fetch;
    const res = await handleSendSmsHook(payload, signedHeaders(payload), deps(fetchMock));
    expect(res.status).toBe(500);
  });

  test("пароль не попадает в URL, а пароль, код, номер и логин не попадают в логи и ответ", async () => {
    const failing = vi.fn(async () => Response.json({ error: "boom", error_code: 9 })) as unknown as typeof fetch;
    const scenarios = [
      await handleSendSmsHook(payload, signedHeaders(payload), deps(okFetch())),
      await handleSendSmsHook(payload, signedHeaders(payload), deps(failing)),
      await handleSendSmsHook(payload, {}, deps(okFetch())),
    ];

    const urlChecked = okFetch();
    await handleSendSmsHook(payload, signedHeaders(payload), deps(urlChecked));
    const [url] = (urlChecked as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string];
    expect(url).not.toContain(PASSWORD);
    expect(url).not.toContain("psw");
    expect(url).not.toContain(LOGIN);

    const everything = loggedText() + JSON.stringify(scenarios);
    for (const secret of [PASSWORD, OTP, PHONE, "77001112233", LOGIN]) {
      expect(everything).not.toContain(secret);
    }
  });

  test("секрет хука не задан: 500 и SMS не отправляется (хук не открыт всем)", async () => {
    const fetchMock = okFetch();
    const res = await handleSendSmsHook(payload, signedHeaders(payload), { ...deps(fetchMock), secret: undefined });
    expect(res.status).toBe(500);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("верная подпись, но тело без телефона или кода: 400 без отправки", async () => {
    const fetchMock = okFetch();
    const bad = JSON.stringify({ user: {}, sms: {} });
    const res = await handleSendSmsHook(bad, signedHeaders(bad), deps(fetchMock));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
