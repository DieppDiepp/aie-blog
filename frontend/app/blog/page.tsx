import Link from "next/link";
import { getAllPosts } from "@/lib/posts";
import { readingTimeMinutes, formatDotDate } from "@/lib/format";
import PublicShelf from "@/components/station/PublicShelf";

export const metadata = {
  title: "Thư viện",
  alternates: { canonical: "/blog" },
};
export default async function Library() {
  const posts = await getAllPosts();
  return (
    <main className="library">
      <h1>Thư viện</h1>
      {posts.map((p, i) => (
        <Link key={p.slug} href={"/blog/" + p.slug} className="shelf">
          <small>{String(posts.length - i).padStart(2, "0")}</small>
          <div>
            <h2>{p.title}</h2>
            <p>{p.summary}</p>
          </div>
          <time>
            {formatDotDate(p.created_at)} / {readingTimeMinutes(p.body)} phút
          </time>
        </Link>
      ))}
      <PublicShelf />
    </main>
  );
}
