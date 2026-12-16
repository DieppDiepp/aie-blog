import Link from "next/link";
import Image from "next/image";
import type { ReactNode } from "react";
import type { Author } from "@/lib/authors";
import type { Project } from "@/lib/project-types";
import { getProjectField, projectHref } from "@/lib/project-types";
import { formatDotDate } from "@/lib/format";
import { writerPageSize } from "@/components/station/writers";
import Imprint from "./Imprint";
import "./folio.css";

export function Portrait({
  author,
  small = false,
}: {
  author: Author;
  small?: boolean;
}) {
  return (
    <div className="fo-portrait" data-small={small}>
      {author.avatar ? (
        <Image
          src={author.avatar}
          alt={author.fullName}
          width={small ? 144 : 384}
          height={small ? 144 : 384}
          priority={!small}
        />
      ) : (
        <Imprint name={author.slug} small={small} />
      )}
    </div>
  );
}

export function Folio({
  children,
  side,
  variant = "writer",
}: {
  children: ReactNode;
  side: ReactNode;
  variant?: "directory" | "lab" | "writer";
}) {
  const [room, href, back] = (
    {
      lab: [7, "/", "Toàn cảnh"],
      directory: [5, "/#desk", "Phòng tác giả"],
      writer: [5, "/authors", "Tất cả tác giả"],
    } as const
  )[variant];
  return (
    <main className="folio" data-variant={variant}>
      <header className="fo-front">
        <picture>
          <source
            media="(max-width: 850px)"
            srcSet={"/station/" + room + "-900.webp"}
          />
          <img
            alt=""
            src={"/station/" + room + "-1672.webp"}
            fetchPriority="high"
          />
        </picture>
        <div className="fo-frame" aria-hidden="true">
          <b />
          <b />
          <b />
          <b />
        </div>
        <div className="fo-top">
          <Link href={href} prefetch={false}>
            ← {back}
          </Link>
          <span aria-hidden="true">AIE &nbsp; / &nbsp; 0{room}</span>
        </div>
        <div className="fo-caption">{side}</div>
      </header>
      <div className="fo-pages">{children}</div>
    </main>
  );
}

export function Band({
  title,
  total,
  id,
}: {
  title: string;
  total?: number;
  id?: string;
}) {
  return (
    <div className="fo-band" id={id}>
      <h2>{title}</h2>
      {total !== undefined && <span>{String(total).padStart(2, "0")}</span>}
    </div>
  );
}
export function Register({
  entries,
}: {
  entries: {
    title: string;
    url: string;
    date: string;
    minutes: number | null;
    label: string;
  }[];
}) {
  return (
    <ol className="fo-register">
      {entries.map(({ title, url, date, minutes, label }) => (
        <li key={url}>
          <Link href={url} prefetch={false}>
            <span className="fo-code">{label}</span>
            <div>
              <h3>{title}</h3>
              <small>
                <time dateTime={date}>{formatDotDate(date)}</time>
                {minutes && "  ·  " + minutes + " phút đọc"}
              </small>
            </div>
            <span className="fo-arrow" aria-hidden="true">
              ↗
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
export function Work({ projects }: { projects: Project[] }) {
  if (!projects.length) return null;
  return (
    <section>
      <Band title="Dự án" total={projects.length} id="du-an" />
      <div className="fo-work">
        {projects.map((project) => (
          <Link
            key={project.slug}
            href={projectHref(project.slug)}
            prefetch={false}
          >
            <small>
              {getProjectField(project.field)?.name ?? project.field}{" "}
              <span aria-hidden="true">↗</span>
            </small>
            <h3>{project.title}</h3>
            <p>{project.summary}</p>
            <dl>
              {project.metrics.map(({ label, value, unit }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {value}
                    {unit && <sup>{unit}</sup>}
                  </dd>
                </div>
              ))}
            </dl>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function Pending({ url }: { url: string }) {
  return (
    <p role="status" className="fo-note">
      Chưa tải được dữ liệu từ bàn viết. <a href={url}>Thử lại</a>
    </p>
  );
}
export function Pager({
  page,
  total,
  path,
  query = "",
}: {
  page: number;
  total: number;
  path: string;
  query?: string;
}) {
  const last = Math.ceil(total / writerPageSize);
  const href = (n: number) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (n > 1) params.set("page", String(n));
    return path + (params.size ? "?" + params : "") + "#muc-luc";
  };
  if (page > Math.max(1, last))
    return (
      <p className="fo-note">
        Trang này không có kết quả. <Link href={href(1)}>Về trang đầu</Link>
      </p>
    );
  if (last <= 1) return null;
  return (
    <nav className="fo-pager" aria-label="Phân trang">
      {page > 1 ? (
        <Link prefetch={false} href={href(page - 1)}>
          ← Trước
        </Link>
      ) : (
        <span />
      )}
      <span>
        {page} / {last}
      </span>
      {page < last ? (
        <Link prefetch={false} href={href(page + 1)}>
          Tiếp →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
