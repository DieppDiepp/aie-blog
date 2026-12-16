import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { AUTHORS, getAuthor, postsByAuthor } from "@/lib/authors";
import { getProjectsByAuthor } from "@/lib/projects";
import { getAllPosts } from "@/lib/posts";
import {
  Folio,
  Portrait,
  Band,
  Register,
  Work,
} from "@/components/author/Folio";
import { readingTimeMinutes } from "@/lib/format";
import { SITE_URL, SITE_NAME } from "@/lib/site";

export async function generateStaticParams() {
  return AUTHORS.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const author = getAuthor(slug);
  if (!author) return {};
  return {
    title: author.fullName,
    description: author.role,
    alternates: { canonical: `/authors/${author.slug}` },
    openGraph: {
      type: "profile",
      title: author.fullName,
      description: author.role,
      url: `/authors/${author.slug}`,
      images: author.avatar ? [author.avatar] : undefined,
    },
  };
}

export default async function AuthorPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const author = getAuthor(slug);
  if (!author) notFound();

  const [projects, allPosts] = await Promise.all([
    getProjectsByAuthor(slug),
    getAllPosts(),
  ]);
  const posts = postsByAuthor(allPosts, slug);

  // Structured data: a Person entity for this author, so the byline links on
  // articles resolve to a machine-readable profile.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: author.fullName,
    alternateName: author.name,
    description: author.role,
    url: `${SITE_URL}/authors/${author.slug}`,
    ...(author.avatar ? { image: `${SITE_URL}${author.avatar}` } : {}),
    worksFor: { "@type": "Organization", name: SITE_NAME },
    sameAs: [author.links?.linkedin, author.links?.github].filter(Boolean),
  };

  const contacts = author.links;
  const count = posts.length;
  return (
    <Folio
      side={
        <>
          <Portrait author={author} />
          <small className="fo-eyebrow">Tác giả chính</small>
          <h1 className="fo-name">{author.fullName}</h1>
          <span className="fo-since">
            {count} bài viết · {projects.length} dự án
            {author.writingSince && " · Từ " + author.writingSince}
          </span>
          {contacts && (
            <nav className="fo-social" aria-label="Liên hệ">
              {contacts.github && <a href={contacts.github}>GitHub ↗</a>}
              {contacts.linkedin && <a href={contacts.linkedin}>LinkedIn ↗</a>}
              {contacts.email && <a href={contacts.email}>Email ↗</a>}
            </nav>
          )}
        </>
      }
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <section className="fo-about">
        <Band title="Giới thiệu" />
        <p>{author.bio[0]}</p>
        <details>
          <summary>Vì sao mình viết</summary>
          <p>{author.bio[1]}</p>
        </details>
        <div className="fo-topics">
          {author.focus.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
        <nav className="fo-skip" aria-label="Xem nhanh">
          {projects.length > 0 && <a href="#du-an">Dự án ↓</a>}
          {posts.length > 0 && <a href="#bai-viet">Bài viết ↓</a>}
          <Link href="/#desk">Phòng tác giả ↗</Link>
        </nav>
      </section>
      <Work projects={projects} />
      <section>
        <Band title="Bài viết" total={count} id="bai-viet" />
        <Register
          entries={posts.map((post, i) => ({
            title: post.title,
            url: "/blog/" + post.slug,
            date: post.created_at,
            minutes: readingTimeMinutes(post.body),
            label: String(count - i).padStart(2, "0"),
          }))}
        />
      </section>
      <footer className="fo-invite">
        <h2>Cùng viết với {author.name}</h2>
        <Link href="/studio">Đến bàn viết ↗</Link>
      </footer>
    </Folio>
  );
}
