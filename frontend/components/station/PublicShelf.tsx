"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
export type PublicPost = { id: number; title: string; author: string };
export default function PublicShelf() {
  const [items, set] = useState<PublicPost[]>([]);
  useEffect(() => {
    fetch("/api/studio/public")
      .then((r) => (r.ok ? r.json() : []))
      .then(set)
      .catch(() => {});
  }, []);
  return (
    <section className="mt-12">
      <div className="flex items-center justify-between gap-4 mb-6">
        <h2 className="text-3xl font-bold">Bài cộng tác</h2>
        <Link href="/studio" className="underline">
          Gửi bài ↗
        </Link>
      </div>
      {items.map((p) => (
        <Link key={p.id} className="shelf" href={"/community/" + p.id}>
          <small>///</small>
          <h2>{p.title}</h2>
          <time>{p.author}</time>
        </Link>
      ))}
    </section>
  );
}
