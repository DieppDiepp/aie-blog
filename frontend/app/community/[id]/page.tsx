import { cache } from "react";
import ReadingPlace from "@/components/station/ReadingPlace";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { writerPath } from "@/components/station/writers";
import { contribution } from "@/components/station/catalog";
import { formatLongDate, readingTimeMinutes } from "@/lib/format";
import { CodeBlock } from "@/components/mdx/CodeBlock";
import PressPlate from "@/components/station/PressPlate";
import PressOutline from "@/components/station/PressOutline";
import Markdown from "@/components/station/Markdown";
import "./press.css";

type Props = { params: Promise<{ id: string }> };

// Request-scoped only. A withdrawn article must not survive in a static page.
const getStory = cache(async (id: string) => {
  if (!/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(Number(id)))
    notFound();
  const base = process.env.API_URL || "http://127.0.0.1:8000";
  const response = await fetch(base + "/studio/public/" + id, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("Không tải được bài viết");
  const raw = await response.json();
  const post = contribution(raw);
  if (!post || String(post.storyId) !== id || typeof raw.body !== "string")
    notFound();
  return { ...post, body: raw.body as string };
});
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const post = await getStory(id);
  const url = "/community/" + id;
  return {
    title: post.title,
    authors: [{ name: "@" + post.author, url: writerPath(post.author) }],
    description: "Bài cộng tác của @" + post.author + " trên Trạm tri thức.",
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      title: post.title,
      url,
      locale: "vi_VN",
      modifiedTime: new Date(post.updated).toISOString(),
    },
  };
}

export default async function Community({ params }: Props) {
  const { id } = await params;
  const post = await getStory(id);
  const date = new Date(post.updated).toISOString();
  return (
    <main className="reading-page press-page">
      <header className="read-head">
        <div className="read-heading">
          <small>BÀI CỘNG TÁC / {id.padStart(3, "0")}</small>
          <h1>{post.title}</h1>
          <div className="read-meta">
            <Link href={writerPath(post.author)} prefetch={false} rel="author">
              @{post.author}
            </Link>
            <span>
              {post.minutes ?? readingTimeMinutes(post.body)} phút đọc
            </span>
          </div>
          <ReadingPlace key={post.slug} slug={post.slug} />
        </div>
        <div className="read-plate" aria-hidden="true">
          <PressPlate id={post.storyId} />
        </div>
      </header>
      <div className="read-layout">
        <aside className="read-rail">
          <div className="read-aside">
            <PressOutline key={id + "-" + post.updated} />
            <div className="press-links">
              <Link href="/blog">Thư viện ↗</Link>
              <Link href="/studio">Viết bài cộng tác ↗</Link>
            </div>
          </div>
        </aside>
        <div className="read-text">
          <div className="read-prose">
            <Markdown
              text={post.body}
              components={{
                h1: ({ node, children }) => (
                  <h2 id={"section-" + node?.position?.start.offset}>
                    {children}
                  </h2>
                ),
                h2: ({ node, children }) => (
                  <h2 id={"section-" + node?.position?.start.offset}>
                    {children}
                  </h2>
                ),
                h3: ({ node, children }) => (
                  <h3 id={"section-" + node?.position?.start.offset}>
                    {children}
                  </h3>
                ),
                pre: ({ children }) => (
                  <CodeBlock>
                    <pre>{children}</pre>
                  </CodeBlock>
                ),
                a: ({ href, children }) =>
                  href ? (
                    <a href={href} rel="ugc nofollow noreferrer">
                      {children}
                    </a>
                  ) : (
                    <span>{children}</span>
                  ),
              }}
            />
          </div>
          <footer className="read-colophon">
            <time dateTime={date}>Cập nhật ngày {formatLongDate(date)}</time>
            <Link href="#top">Lên đầu bài ↑</Link>
          </footer>
        </div>
      </div>
    </main>
  );
}
