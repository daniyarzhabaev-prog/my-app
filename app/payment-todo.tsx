import Link from "next/link";
import { AckButton } from "@/app/ack-button";
import { RetryButton } from "@/app/retry-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { almatyToday, daysUntil, missingReceipts, money, overdue, ruDate, summary, type ScheduleRow } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

type Row = {
  id: string;
  number: number;
  tourist_name: string;
  owner_id: string | null;
  tour_price: number;
  tour_currency: string;
  departure_date: string | null;
  paid_full: string | null;
  payments: {
    id: string;
    status: string;
    amount_kzt: number;
    amount_cur: number;
    reason: string | null;
    reason_seen: boolean;
    receipt_at: string | null;
  }[];
  payment_schedule: ScheduleRow[];
  price_requests: {
    id: string;
    status: string;
    new_price: number;
    decision_reason: string | null;
    seen: boolean;
  }[];
};

type Line = { key: string; number: number; text: string; ack?: { fn: string; args: Record<string, string> } };

// Строки по платежам, ценам и срокам. Чужих заявок база менеджеру не отдает.
export async function PaymentTodo() {
  const user = await requireUser();
  const admin = user.role === "admin";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inquiries")
    .select(
      "id, number, tourist_name, owner_id, tour_price, tour_currency, departure_date, paid_full, payments(id, status, amount_kzt, amount_cur, reason, reason_seen, receipt_at), payment_schedule(due_date, amount), price_requests(id, status, new_price, decision_reason, seen)"
    )
    .eq("status", "sold")
    .order("departure_date");
  if (error) {
    console.error("Дела по платежам:", error);
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>Дела по платежам не загрузились.</p>
        <RetryButton />
      </div>
    );
  }

  const today = almatyToday();
  const lines: Line[] = [];
  for (const q of data as unknown as Row[]) {
    const own = q.owner_id === user.id;
    const price = Number(q.tour_price);
    const { paid, rest } = summary(price, q.payments);
    const add = (key: string, text: string, ack?: Line["ack"]) =>
      lines.push({ key: `${q.id}-${key}`, number: q.number, text: `${q.tourist_name}: ${text}`, ack });

    for (const p of q.payments) {
      const sum = `${money(Number(p.amount_kzt))} ₸`;
      if (admin && p.status === "pending") add(p.id, `платеж ${sum} ждет подтверждения`);
      if (own && p.status === "rejected" && !p.reason_seen) {
        add(p.id, `платеж ${sum} отклонен: ${p.reason}`, { fn: "ack_payment", args: { p_payment: p.id } });
      }
    }
    const noReceipt = missingReceipts(q.payments);
    if (noReceipt) add("receipt", `чеков не пробито: ${noReceipt}`);
    for (const r of q.price_requests) {
      if (admin && r.status === "pending") {
        add(r.id, `новая цена ${money(Number(r.new_price))} ${q.tour_currency} ждет согласования`);
      }
      if (own && r.status === "rejected" && !r.seen) {
        add(r.id, `новая цена отклонена: ${r.decision_reason}`, { fn: "ack_price", args: { p_request: r.id } });
      }
    }
    if (admin && q.paid_full === "requested") add("full", "полная оплата ждет подтверждения");

    const late = overdue(q.payment_schedule, price, paid, today, q.paid_full);
    if (late > 0) add("late", `просрочено ${money(late)} ${q.tour_currency}`);
    // Напоминание за 21 день до вылета для неоплаченного тура.
    if (q.paid_full !== "done" && rest > 0 && q.departure_date) {
      const days = daysUntil(q.departure_date, today);
      if (days >= 0 && days <= 21) {
        add("departure", `вылет ${ruDate(q.departure_date)}, остаток ${money(rest)} ${q.tour_currency}`);
      }
    }
  }

  if (lines.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h2>Платежи, цены и сроки</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul>
          {lines.map((l) => (
            <li key={l.key} className="flex flex-wrap items-center gap-2 border-b last:border-b-0">
              <Link href={`/requests/${l.number}`} className="flex min-h-11 min-w-0 flex-1 basis-48 items-center py-2 text-sm break-words hover:bg-muted">
                {l.text}
              </Link>
              {l.ack && <AckButton fn={l.ack.fn} args={l.ack.args} />}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
