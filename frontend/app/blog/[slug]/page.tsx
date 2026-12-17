import { notFound } from "next/navigation";
import ReadingPlace from "@/components/station/ReadingPlace";
import type { Metadata } from "next";
import Link from "next/link";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import rehypeShiki from "@shikijs/rehype";
import type { ShikiTransformer } from "shiki";
import { getAllPosts, getPostBySlug } from "@/lib/posts";
import ReaderPlate from "@/components/station/ReaderPlate";
import { Thumbnail } from "@/components/post/Thumbnail";
import { TOPICS, postsForTopic } from "@/lib/topics";
import { Toc } from "@/components/post/Toc";
import { Suggested, PrevNext } from "@/components/post/Suggested";
import { componentsFor } from "@/components/mdx/mdx-components";
import { exhibits } from "@/components/station/cutaway";
import { ReaderModels, ModelCover } from "@/components/station/ReaderModels";
import { formatLongDate, readingTimeMinutes } from "@/lib/format";
import { extractToc } from "@/lib/toc";
import { getAuthor, DEFAULT_AUTHOR } from "@/lib/authors";
import { SITE_URL, SITE_NAME, SITE_AUTHOR } from "@/lib/site";

type Params = { params: Promise<{ slug: string }> };

// Copy the fence language onto the <pre> as data-language so CodeBlock's header
// can name it (bash, yaml) instead of a bare "code". @shikijs/rehype does not
// emit that attribute on its own.
const attachLanguage: ShikiTransformer = {
  name: "attach-language",
  pre(node) {
    const lang = this.options.lang;
    if (lang && lang !== "text" && lang !== "plaintext") {
      node.properties = { ...node.properties, "data-language": lang };
    }
  },
};

// Prerender every published post at build time (see ADR-0004: a post ships
// as a commit and a build, not an on-demand write). A slug outside this
// list (e.g. a draft opened by direct link) still renders on request.
export async function generateStaticParams() {
  const posts = await getAllPosts();
  return posts.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) return { title: "Không tìm thấy bài viết" };

  const url = `${SITE_URL}/blog/${slug}`;
  // Use the post's own cover image for social cards when it has one.
  const images = post.cover ? [post.cover] : undefined;

  return {
    title: post.title,
    description: post.summary,
    // Canonical: tell Google this apex URL is the one true address for the
    // page, even if it is reached via www or with tracking params.
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      title: post.title,
      description: post.summary,
      url,
      publishedTime: post.created_at,
      authors: [SITE_AUTHOR],
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description: post.summary,
      images,
    },
  };
}

export default async function ArticlePage({ params }: Params) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) notFound();

  const allPosts = await getAllPosts();
  const index = allPosts.findIndex((p) => p.slug === slug);
  // allPosts is newest first, so the "previous" post in reading order is the
  // newer neighbour and "next" is the older one.
  const prev = index > 0 ? allPosts[index - 1] : null;
  const next =
    index >= 0 && index < allPosts.length - 1 ? allPosts[index + 1] : null;

  const number =
    index < 0 ? "—" : String(allPosts.length - index).padStart(2, "0");
  const topic = TOPICS.find((t) => postsForTopic([post], t).length);
  const minutes = readingTimeMinutes(post.body);
  const toc = extractToc(post.body);
  const exhibit = exhibits.find((x) => x.slug === slug);
  // Post frontmatter has no author field yet, so every post resolves to the
  // default author (see lib/authors.ts). The byline links to that author page.
  const author = getAuthor(DEFAULT_AUTHOR);
  const authorHref = `/authors/${author?.slug ?? DEFAULT_AUTHOR}`;

  // Structured data (schema.org BlogPosting): a machine-readable summary of the
  // article Google can use for richer search results. It restates fields the
  // page already shows, in the vocabulary crawlers understand.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.summary,
    datePublished: post.created_at,
    author: {
      "@type": "Person",
      name: SITE_AUTHOR,
      url: `${SITE_URL}${authorHref}`,
    },
    publisher: { "@type": "Organization", name: SITE_NAME },
    mainEntityOfPage: `${SITE_URL}/blog/${slug}`,
    ...(post.cover ? { image: post.cover } : {}),
  };

  return (
    <ReaderModels key={slug} exhibit={exhibit}>
      <main className="reading-page">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />

        <header className="read-head">
          <div className="read-heading">
            <small>AIE / {number}</small>
            <h1>{post.title}</h1>
            <div className="read-meta">
              <Link href={authorHref}>{author?.name ?? SITE_AUTHOR}</Link>
              {topic && (
                <Link href={"/topics/" + topic.slug}>{topic.name}</Link>
              )}
              <span>{minutes} phút đọc</span>
            </div>
            {index >= 0 && <ReadingPlace key={slug} slug={slug} />}
          </div>
          {exhibit ? (
            <ModelCover name={exhibit.name}>
              {exhibit.topic === "docker" ? (
                <span className="read-book" aria-hidden="true" />
              ) : (
                <span className="read-plate" aria-hidden="true">
                  <ReaderPlate slug={slug} number={number} />
                </span>
              )}
            </ModelCover>
          ) : (
            post.cover && (
              <div className="read-graphic">
                <Thumbnail
                  src={post.cover}
                  alt={post.title}
                  fit="contain"
                  priority
                />
              </div>
            )
          )}
        </header>
        <div className="read-layout">
          <aside className="read-rail">
            <div className="read-aside">
              <Toc items={toc} />
              <Suggested posts={allPosts} currentSlug={slug} />
            </div>
          </aside>
          <article className="read-text">
            {post.body ? (
              <div className="read-prose">
                <MDXRemote
                  source={post.body}
                  components={componentsFor(exhibit)}
                  options={{
                    mdxOptions: {
                      remarkPlugins: [remarkGfm],
                      // A dark Shiki theme, because fenced blocks render on the
                      // ink field supplied by CodeBlock. The transformer copies the
                      // fence language onto the <pre> as data-language so CodeBlock's
                      // header can name it (bash, yaml) instead of a bare "code".
                      rehypePlugins: [
                        [
                          rehypeShiki,
                          {
                            theme: "github-dark",
                            transformers: [attachLanguage],
                          },
                        ],
                      ],
                    },
                  }}
                />
              </div>
            ) : (
              <p className="font-serif text-[19px] leading-[1.72] text-muted">
                Bài viết này chưa có nội dung.
              </p>
            )}
            <footer className="read-colophon">
              <time dateTime={post.created_at}>
                Đăng ngày {formatLongDate(post.created_at)}
              </time>
              <Link href="#top">Lên đầu bài ↑</Link>
            </footer>
          </article>
        </div>

        <PrevNext prev={prev} next={next} />
      </main>
    </ReaderModels>
  );
}
