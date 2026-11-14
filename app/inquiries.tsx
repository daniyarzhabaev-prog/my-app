"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type Season = { id: string; name: string; is_active: boolean };
type Channel = "whatsapp" | "instagram";
type Status = "new" | "replied" | "offer_sent" | "booked" | "lost";
type Inquiry = {
  id: string;
  season_id: string;
  tourist_name: string;
  contact: string;
  channel: Channel;
  request_text: string;
  status: Status;
  reply_by: string | null;
  created_at: string;
};

const STATUS_LABELS: Record<Status, string> = {
  new: "Новый",
  replied: "Отвечено",
  offer_sent: "Отправлено предложение",
  booked: "Забронировано",
  lost: "Потерян",
};
const CHANNEL_LABELS: Record<Channel, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
};
const ALL = "all";

// ISO-время из базы -> значение для <input type="datetime-local"> (локальное).
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

// Значение из <input type="datetime-local"> -> ISO для базы.
function fromLocalInput(value: string) {
  return value ? new Date(value).toISOString() : null;
}

function formatDeadline(iso: string | null) {
  if (!iso) return "не задан";
  return new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function Inquiries() {
  const [supabase] = useState(() => createClient());
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [filterSeason, setFilterSeason] = useState<string>(ALL);
  const [now, setNow] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [requestText, setRequestText] = useState("");
  const [replyBy, setReplyBy] = useState("");
  const [formSeason, setFormSeason] = useState<string>("");

  const load = useCallback(async () => {
    const [s, i] = await Promise.all([
      supabase
        .from("seasons")
        .select("id, name, is_active")
        .order("starts_on", { ascending: false }),
      supabase
        .from("inquiries")
        .select("*")
        .order("reply_by", { ascending: true, nullsFirst: false }),
    ]);
    if (s.error) return setError(s.error.message);
    if (i.error) return setError(i.error.message);
    setError(null);
    setSeasons(s.data ?? []);
    setInquiries(i.data ?? []);
    setNow(Date.now());
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // Сезон по умолчанию для формы: выбранный в фильтре, иначе активный, иначе первый.
  const defaultSeasonId =
    (filterSeason !== ALL ? filterSeason : undefined) ??
    seasons.find((s) => s.is_active)?.id ??
    seasons[0]?.id ??
    "";
  const effectiveFormSeason = formSeason || defaultSeasonId;

  const visible =
    filterSeason === ALL
      ? inquiries
      : inquiries.filter((q) => q.season_id === filterSeason);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const tourist = name.trim();
    const contactValue = contact.trim();
    if (!tourist || !contactValue || !effectiveFormSeason) return;
    const { error } = await supabase.from("inquiries").insert({
      season_id: effectiveFormSeason,
      tourist_name: tourist,
      contact: contactValue,
      channel,
      request_text: requestText.trim(),
      reply_by: fromLocalInput(replyBy),
    });
    if (error) return setError(error.message);
    setName("");
    setContact("");
    setRequestText("");
    setReplyBy("");
    load();
  }

  async function update(id: string, patch: Partial<Inquiry>) {
    const { error } = await supabase.from("inquiries").update(patch).eq("id", id);
    if (error) return setError(error.message);
    load();
  }

  async function remove(id: string) {
    const { error } = await supabase.from("inquiries").delete().eq("id", id);
    if (error) return setError(error.message);
    load();
  }

  function isOverdue(q: Inquiry) {
    return (
      q.status === "new" && q.reply_by !== null && new Date(q.reply_by).getTime() < now
    );
  }

  const seasonName = (id: string) => seasons.find((s) => s.id === id)?.name ?? "—";

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <p className="rounded-lg border border-foreground px-3 py-2 text-sm font-bold">
          Ошибка: {error}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Новый запрос</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={add} className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Имя туриста</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="contact">Контакт</Label>
              <Input
                id="contact"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Телефон или @ник"
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Канал</Label>
              <Select value={channel} onValueChange={(v) => setChannel(v as Channel)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(CHANNEL_LABELS) as Channel[]).map((c) => (
                    <SelectItem key={c} value={c}>
                      {CHANNEL_LABELS[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Сезон</Label>
              <Select value={effectiveFormSeason} onValueChange={setFormSeason}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Выберите сезон" />
                </SelectTrigger>
                <SelectContent>
                  {seasons.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="request">Текст запроса</Label>
              <Textarea
                id="request"
                value={requestText}
                onChange={(e) => setRequestText(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="reply-by">Ответить до</Label>
              <Input
                id="reply-by"
                type="datetime-local"
                value={replyBy}
                onChange={(e) => setReplyBy(e.target.value)}
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                Добавить запрос
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="flex items-center gap-3">
        <Label>Сезон</Label>
        <Select value={filterSeason} onValueChange={setFilterSeason}>
          <SelectTrigger className="w-60">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Все сезоны</SelectItem>
            {seasons.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <ul className="flex flex-col gap-3">
        {visible.length === 0 && (
          <li className="text-muted-foreground">Запросов пока нет.</li>
        )}
        {visible.map((q) => {
          const overdue = isOverdue(q);
          return (
            <li key={q.id}>
              <Card
                className={overdue ? "border-2 border-foreground font-bold" : undefined}
              >
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-base">{q.tourist_name}</span>
                    <div className="flex items-center gap-2">
                      {overdue && <Badge variant="outline">Просрочен</Badge>}
                      <Badge variant="secondary">{CHANNEL_LABELS[q.channel]}</Badge>
                    </div>
                  </div>
                  <div className="text-sm">Контакт: {q.contact}</div>
                  <div className="text-sm">Сезон: {seasonName(q.season_id)}</div>
                  {q.request_text && <p className="text-sm">{q.request_text}</p>}
                  <div className="text-sm">
                    Ответить до: {formatDeadline(q.reply_by)}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
                    <div className="flex flex-col gap-2">
                      <Label>Статус</Label>
                      <Select
                        value={q.status}
                        onValueChange={(v) => update(q.id, { status: v as Status })}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(Object.keys(STATUS_LABELS) as Status[]).map((s) => (
                            <SelectItem key={s} value={s}>
                              {STATUS_LABELS[s]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor={`reply-${q.id}`}>Срок ответа</Label>
                      <Input
                        id={`reply-${q.id}`}
                        type="datetime-local"
                        defaultValue={toLocalInput(q.reply_by)}
                        key={q.reply_by ?? "none"}
                        onBlur={(e) => {
                          const next = fromLocalInput(e.target.value);
                          if (next !== q.reply_by) update(q.id, { reply_by: next });
                        }}
                      />
                    </div>
                    {q.reply_by && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => update(q.id, { reply_by: null })}
                      >
                        Сбросить срок
                      </Button>
                    )}
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="outline">Удалить</Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Удалить запрос?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Запрос туриста «{q.tourist_name}» будет удалён без
                            возможности восстановления.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Отмена</AlertDialogCancel>
                          <AlertDialogAction onClick={() => remove(q.id)}>
                            Удалить
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
