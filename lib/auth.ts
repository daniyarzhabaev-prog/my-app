import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string | undefined;
  role: "user" | "admin";
  // Подтверждённый телефон (в формате +7...) или null.
  phone: string | null;
};

// Серверная проверка: getUser() проверяет токен на стороне Supabase,
// роль берётся из таблицы profiles (а не из того, что прислал клиент).
export async function requireUser(): Promise<CurrentUser> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();

  return {
    id: data.user.id,
    email: data.user.email,
    role: profile?.role === "admin" ? "admin" : "user",
    phone:
      data.user.phone && data.user.phone_confirmed_at
        ? data.user.phone.startsWith("+")
          ? data.user.phone
          : `+${data.user.phone}`
        : null,
  };
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}
