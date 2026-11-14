import "server-only";
import { createVerification } from "@/lib/verification";
import { SqlCodeStore } from "@/lib/code-store-pg";
import { sendCode } from "@/lib/send-code";
import { getServerDb } from "@/lib/server-db";

export function getPhoneVerification() {
  return createVerification({ store: new SqlCodeStore(getServerDb()), sendCode });
}
