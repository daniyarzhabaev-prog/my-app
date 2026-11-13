"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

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
    <main style={{ padding: "4rem", fontFamily: "sans-serif", maxWidth: 560 }}>
      <h1>Привет с телефона Моего</h1>
      <form onSubmit={add} style={{ display: "flex", gap: 8, margin: "1rem 0" }}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Новая задача"
          style={{ flex: 1, padding: 8 }}
        />
        <button type="submit">Добавить</button>
      </form>
      {error && <p style={{ color: "crimson" }}>Ошибка: {error}</p>}
      <ul style={{ listStyle: "none", padding: 0 }}>
        {tasks.map((t) => (
          <li key={t.id} style={{ padding: "4px 0" }}>
            <label>
              <input type="checkbox" checked={t.done} onChange={() => toggle(t)} />{" "}
              <span style={{ textDecoration: t.done ? "line-through" : "none" }}>
                {t.title}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </main>
  );
}
