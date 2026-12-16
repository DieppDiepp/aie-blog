import { notFound } from "next/navigation";
import Link from "next/link";
import Markdown from "@/components/station/Markdown";

export default async function Community({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const url = process.env.API_URL || "http://127.0.0.1:8000";
  const res = await fetch(url + "/studio/public/" + id, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) notFound();
  if (!res.ok) throw Error("Không tải được bài viết");
  const post = await res.json();
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <Link href="/blog">← Thư viện</Link>
      <h1 className="text-4xl md:text-6xl font-bold my-6 tracking-tight break-words">
        {post.title}
      </h1>
      <p className="mb-10">@{post.author}</p>
      <Markdown text={post.body} />
    </main>
  );
}
