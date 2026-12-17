import { getAllPosts } from "@/lib/posts";

// Build a small, cacheable reading copy. Never use a URL as a file path
// or expose a draft through the public journal.
export const dynamic = "force-static";
export const dynamicParams = false;
export async function generateStaticParams() {
  return (await getAllPosts()).map(({ slug }) => ({ slug }));
}
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const post = (await getAllPosts()).find((item) => item.slug === slug);
  if (!post) return new Response(null, { status: 404 });
  return Response.json({ slug, body: post.body });
}
