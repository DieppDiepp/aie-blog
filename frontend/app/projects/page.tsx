import type { Metadata } from "next";
import Link from "next/link";
import { getAllProjects } from "@/lib/projects";
import {
  PROJECT_FIELDS,
  projectsForField,
  projectHref,
  type Project,
} from "@/lib/project-types";
import { getAuthor } from "@/lib/authors";
import { formatYearMonth } from "@/lib/format";
import { Band, Folio } from "@/components/author/Folio";
import { TagList } from "@/components/ui/Tag";
import Cover from "@/components/project/Cover";
import "./bench.css";

export const metadata: Metadata = {
  title: "Dự án",
  description:
    "Khám phá các dự án của tác giả tại trạm qua bài toán, kỹ thuật và kết quả thực nghiệm.",
  alternates: { canonical: "/projects" },
};

function RecordSheet({ project }: { project: Project }) {
  const author = getAuthor(project.author);
  return (
    <article
      id={"project-" + project.slug}
      className="bench-record"
      tabIndex={-1}
    >
      <div className="bench-by">
        {author ? (
          <Link href={"/authors/" + author.slug} rel="author">
            {author.fullName} ↗
          </Link>
        ) : (
          <span>{project.author}</span>
        )}
        <time dateTime={project.created_at}>
          {formatYearMonth(project.created_at)}
        </time>
      </div>
      <h3>
        <a href={projectHref(project.slug)}>{project.title}</a>
      </h3>
      <p>{project.summary}</p>
      <dl>
        {project.metrics.map(({ value, label, unit, accent }) => (
          <div key={label} data-accent={!!accent}>
            <dt>{label}</dt>
            <dd>
              {value}
              {unit && <sup>{unit}</sup>}
            </dd>
          </div>
        ))}
      </dl>
      <TagList tags={project.tags ?? []} />
      {project.cover && <Cover src={project.cover} title={project.title} />}
    </article>
  );
}

export default async function ProjectsPage() {
  const projects = await getAllProjects();
  const groups = PROJECT_FIELDS.map((field) => ({
    ...field,
    items: projectsForField(projects, field),
  }));
  return (
    <Folio
      variant="lab"
      side={
        <>
          <small className="fo-eyebrow">Phòng thí nghiệm</small>
          <h1>Dự án</h1>
          <Link href="/#lab" prefetch={false} className="fo-button">
            Thử Physics QA <b aria-hidden="true">↗</b>
          </Link>
        </>
      }
    >
      <nav className="bench-fields" aria-label="Lĩnh vực dự án">
        {groups.map(({ slug, name, items }) =>
          items.length ? (
            <a key={slug} href={"#" + slug}>
              {name} <span>↓</span>
            </a>
          ) : (
            <span key={slug} aria-disabled="true">
              {name} · 0
            </span>
          ),
        )}
      </nav>
      {groups.map(
        ({ slug, name, items }) =>
          items.length > 0 && (
            <section key={slug}>
              <Band title={name} total={items.length} id={slug} />
              {items.map((project) => (
                <RecordSheet project={project} key={project.slug} />
              ))}
            </section>
          ),
      )}
      {projects.length === 0 && <p>Chưa có dự án nào được đăng.</p>}
      <footer className="fo-invite">
        <h2>Gặp người thực hiện</h2>
        <Link href="/authors" prefetch={false}>
          Tất cả tác giả ↗
        </Link>
      </footer>
    </Folio>
  );
}
