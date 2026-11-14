"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

type Task = { id: number; title: string; done: boolean; created_at: string };

export default function Home() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await supabase
      .from("tasks")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) setError(error.message);
    else {
      setError(null);
      setTasks(data ?? []);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    const { error } = await supabase.from("tasks").insert({ title: t });
    if (error) return setError(error.message);
    setTitle("");
    load();
  }

  async function toggle(task: Task) {
    const { error } = await supabase
      .from("tasks")
      .update({ done: !task.done })
      .eq("id", task.id);
    if (error) return setError(error.message);
    load();
  }

  return (
    <main className="mx-auto w-full max-w-xl p-6 sm:p-16">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Привет с телефона Моего</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <form onSubmit={add} className="flex gap-2">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Новая задача"
              className="flex-1"
            />
            <Button type="submit">Добавить</Button>
          </form>
          {error && (
            <p className="rounded-lg border border-foreground px-3 py-2 text-sm font-bold">
              Ошибка: {error}
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {tasks.map((t) => (
              <li key={t.id}>
                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox checked={t.done} onCheckedChange={() => toggle(t)} />
                  <span className={t.done ? "line-through" : undefined}>
                    {t.title}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </main>
  );
}
