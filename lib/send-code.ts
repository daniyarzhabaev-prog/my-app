import type { Channel, SendCode } from "@/lib/verification";

// Адаптер отправки кода. По умолчанию пишет код в серверный лог.
// TODO Twilio/WhatsApp: заменить на реальную отправку и убрать вывод кода в лог.
export const sendCode: SendCode = async (target: string, channel: Channel, code: string) => {
  console.log(`[verification] код ${code} для ${target} (${channel})`);
};
