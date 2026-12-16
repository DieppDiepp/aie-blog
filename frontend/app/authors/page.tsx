import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AUTHORS, postsByAuthor } from "@/lib/authors";
import { getAllPosts } from "@/lib/posts";
import { getAllProjects } from "@/lib/projects";
import { formatDotDate } from "@/lib/format";
import { directory } from "@/lib/writer-data";
import {
  pageNumber,
  writerFilter,
  writerPath,
} from "@/components/station/writers";
import {
  Folio,
  Band,
  Pager,
  Pending,
  Portrait,
} from "@/components/author/Folio";
import Imprint from "@/components/author/Imprint";

export const metadata: Metadata = {
  title: "Tác giả",
  description:
    "Gặp những người viết về kỹ thuật, đọc bài và khám phá dự án của họ tại Trạm tri thức.",
  alternates: { canonical: "/authors" },
};
type Search = { q?: string | string[]; page?: string | string[] };
async function Contributors({ term, page }: { term: string; page: number }) {
  const result = await directory(page, term);
  const retry = new URLSearchParams({ q: term, page: String(page) });
  if (!result) return <Pending url={"/authors?" + retry + "#muc-luc"} />;
  const { items, total } = result;
  return (
    <>
      <div className="fo-count" role="status">
        {total ? (
          <>
            {total} người viết {term && "khớp với @" + term}
          </>
        ) : term ? (
          "Không tìm thấy tác giả khớp với @" + term + "."
        ) : (
          "Chưa có bài cộng tác nào được đăng."
        )}
      </div>
      <ol className="fo-list">
        {items.map(({ author, count, updated }) => (
          <li key={author}>
            <Link href={writerPath(author)} prefetch={false}>
              <div className="fo-mini">
                <Imprint small name={author} />
              </div>
              <div>
                <h3>@{author}</h3>
                <small>
                  {count} bài viết · Cập nhật{" "}
                  {formatDotDate(new Date(updated).toISOString())}
                </small>
              </div>
              <span aria-hidden="true" className="fo-arrow">
                ↗
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <Pager page={page} total={total} path="/authors" query={term} />
    </>
  );
}

export default async function Authors({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const [search, posts, work] = await Promise.all([
    searchParams,
    getAllPosts(),
    getAllProjects(),
  ]);
  const page = pageNumber(search.page);
  const term = writerFilter(search.q);
  const query = typeof search.q === "string" ? search.q.slice(0, 33) : "";
  return (
    <Folio
      variant="directory"
      side={
        <>
          <small className="fo-eyebrow">AI ENGINEER BLOG</small>
          <h1>
            Người viết
            <br />ở trạm
          </h1>
          <Link href="/studio" className="fo-button">
            Đến bàn viết <b aria-hidden="true">↗</b>
          </Link>
        </>
      }
    >
      <section>
        <Band title="Tác giả chính" total={AUTHORS.length} />
        {AUTHORS.map((author) => {
          const articles = postsByAuthor(posts, author.slug);
          const count = work.filter((p) => p.author === author.slug).length;
          return (
            <article key={author.slug} className="fo-lead">
              <Link className="fo-profile" href={"/authors/" + author.slug}>
                <Portrait author={author} small />
                <div>
                  <h3>{author.fullName}</h3>
                  <small>
                    {articles.length} bài viết · {count} dự án
                  </small>
                </div>
                <span aria-hidden="true" className="fo-arrow">
                  ↗
                </span>
              </Link>
              <p>{author.role}</p>
              <div className="fo-topics">
                {author.focus.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </div>
              {articles[0] && (
                <Link
                  className="fo-latest"
                  href={"/blog/" + articles[0].slug}
                  prefetch={false}
                >
                  <small>Mới nhất</small>
                  <span>{articles[0].title}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
            </article>
          );
        })}
      </section>
      <section>
        <Band title="Cộng tác viên" id="muc-luc" />
        <form
          role="search"
          className="fo-find"
          action="/authors#muc-luc"
          method="get"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            key={query}
            maxLength={33}
            type="search"
            name="q"
            aria-label="Tìm cộng tác viên"
            placeholder="Tìm theo @tài khoản"
            defaultValue={query}
            autoComplete="off"
          />
          {query && (
            <Link aria-label="Xóa tìm kiếm" href="/authors#muc-luc">
              ×
            </Link>
          )}
          <button type="submit">Tìm</button>
        </form>
        {term === null ? (
          <p role="status" className="fo-note">
            Tìm bằng chữ cái, chữ số hoặc dấu gạch dưới.
          </p>
        ) : (
          <Suspense
            key={term + "-" + page}
            fallback={
              <p className="fo-count" role="status">
                Đang tìm tác giả…
              </p>
            }
          >
            <Contributors page={page} term={term} />
          </Suspense>
        )}
      </section>
      <footer className="fo-invite">
        <div>
          <h2>Viết cùng trạm</h2>
          <p>
            Tạo tài khoản và gửi bản thảo từ bàn viết. Khi bài đầu tiên được
            đăng, bạn sẽ có trang tác giả riêng.
          </p>
        </div>
        <Link href="/studio">Gửi bài ↗</Link>
      </footer>
    </Folio>
  );
}
