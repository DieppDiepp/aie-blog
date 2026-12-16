import type { Metadata } from "next";
import Link from "next/link";
import { publications } from "@/lib/writer-data";
import { pageNumber, writerPath } from "@/components/station/writers";
import { articlePath } from "@/components/station/catalog";
import {
  Folio,
  Band,
  Pager,
  Pending,
  Register,
} from "@/components/author/Folio";
import Imprint from "@/components/author/Imprint";
type Props = {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
};
async function profile({ params, searchParams }: Props) {
  const [{ username }, search] = await Promise.all([params, searchParams]);
  const page = pageNumber(search.page);
  const data = await publications(username, page);
  const path = writerPath(username);
  return {
    data,
    page,
    username,
    path,
    url: path + (page > 1 ? "?page=" + page : ""),
  };
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { username, url, data } = await profile(props);
  if (!data) return { title: "Trang cộng tác viên", robots: { index: false } };
  return {
    title: "@" + username,
    description: "Bài viết đã đăng của @" + username + " tại Trạm tri thức.",
    alternates: { canonical: url },
    openGraph: { type: "profile", username, url, title: "@" + username },
  };
}
export default async function Contributor(props: Props) {
  const { data, page, username, path, url } = await profile(props);
  return (
    <Folio
      side={
        <>
          {data && (
            <div className="fo-seal">
              <Imprint name={username} />
            </div>
          )}
          <small className="fo-eyebrow">Cộng tác viên</small>
          <h1 className="fo-handle">{data ? "@" + username : "Bàn viết"}</h1>
          {data && <span className="fo-since">{data.total} bài đã đăng</span>}
        </>
      }
    >
      <section>
        <Band title="Bài viết" id="muc-luc" total={data?.total} />
        {data ? (
          <>
            <Register
              entries={data.items.map((item) => ({
                title: item.title,
                url: articlePath(item),
                minutes: item.minutes,
                date: new Date(item.updated).toISOString(),
                label: "#" + String(item.storyId).padStart(3, "0"),
              }))}
            />
            <Pager page={page} total={data.total} path={path} />
          </>
        ) : (
          <Pending url={url} />
        )}
      </section>
      <footer className="fo-invite">
        <h2>Đọc tiếp tại trạm</h2>
        <Link href="/blog">Thư viện ↗</Link>
      </footer>
    </Folio>
  );
}
