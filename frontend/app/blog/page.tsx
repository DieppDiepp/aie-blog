import { getAllPosts } from "@/lib/posts";
import { readingTimeMinutes, formatDotDate } from "@/lib/format";
import { LibraryShelf } from "@/components/station/Bookmarks";

export const metadata = {
  title: "Thư viện",
  alternates: { canonical: "/blog" },
};
export default async function Library() {
  const posts = await getAllPosts();
  return (
    <main className="library">
      <h1>Thư viện</h1>
      <LibraryShelf
        posts={posts.map((p, i) => ({
          slug: p.slug,
          title: p.title,
          summary: p.summary,
          number: String(posts.length - i).padStart(2, "0"),
          date: formatDotDate(p.created_at),
          minutes: readingTimeMinutes(p.body),
        }))}
      />
    </main>
  );
}
