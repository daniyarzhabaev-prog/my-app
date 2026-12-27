import { PaymentsPanel } from "@/app/requests/[number]/payments-panel";
import { RetryButton } from "@/app/retry-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { almatyToday, type Payment, type ScheduleRow } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

export type Tour = {
  tour_price: number;
  tour_currency: string;
  departure_date: string | null;
  contract_number: string | null;
  contract_date: string | null;
  contract_none: boolean;
  paid_full: "requested" | "done" | null;
};

export type PriceRequest = {
  id: string;
  old_price: number;
  new_price: number;
  reason: string;
  status: "pending" | "approved" | "rejected";
  decision_reason: string | null;
  created_at: string;
};

export type HistoryRow = { id: number; changed_at: string; action: string; old: Record<string, unknown> };

// Что кому видно, решает база (RLS): комиссия и история менеджеру не приходят.
export async function Payments({ id, role, name }: { id: string; role: "admin" | "user"; name: string }) {
  const supabase = await createClient();
  const [tour, payments, methods, schedule, prices, history] = await Promise.all([
    supabase
      .from("inquiries")
      .select(
        "tour_price, tour_currency, departure_date, contract_number, contract_date, contract_none, paid_full"
      )
      .eq("id", id)
      .single(),
    supabase
      .from("payments")
      .select(
        "id, payer_name, payer_iin, paid_on, amount_kzt, rate, amount_cur, method_id, status, reason, receipt_at, payment_fees(fee_kzt, pct)"
      )
      .eq("inquiry_id", id)
      .order("created_at"),
    supabase.from("payment_methods").select("id, name, active").order("name"),
    supabase.from("payment_schedule").select("due_date, amount").eq("inquiry_id", id).order("due_date"),
    supabase
      .from("price_requests")
      .select("id, old_price, new_price, reason, status, decision_reason, created_at")
      .eq("inquiry_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("payment_history")
      .select("id, changed_at, action, old")
      .eq("inquiry_id", id)
      .order("changed_at", { ascending: false }),
  ]);
  const failed = [tour, payments, methods, schedule, prices, history].find((r) => r.error);
  if (failed || !tour.data) {
    console.error("Платежи:", failed?.error);
    return (
      <Card role="alert">
        <CardHeader>
          <CardTitle className="text-lg">
            <h2>Платежи: не удалось загрузить</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <RetryButton />
        </CardContent>
      </Card>
    );
  }

  return (
    <PaymentsPanel
      // После смены валюты формы и введенный курс начинаются заново.
      key={`${id}-${(tour.data as unknown as Tour).tour_currency}`}
      id={id}
      admin={role === "admin"}
      tourist={name}
      today={almatyToday()}
      tour={tour.data as unknown as Tour}
      payments={(payments.data ?? []) as unknown as Payment[]}
      methods={(methods.data ?? []) as { id: string; name: string; active: boolean }[]}
      schedule={(schedule.data ?? []) as ScheduleRow[]}
      prices={(prices.data ?? []) as PriceRequest[]}
      history={(history.data ?? []) as HistoryRow[]}
    />
  );
}
