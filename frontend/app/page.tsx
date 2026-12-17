import { buildGraph } from "@/lib/graph";
import { getAllPosts } from "@/lib/posts";
import { readingTimeMinutes } from "@/lib/format";
import { getAllProjects } from "@/lib/projects";
import Station from "@/components/station/Station";

export default async function Home() {
  const posts = await getAllPosts();
  const graph = buildGraph(posts);
  const articles = posts.reverse().map(({ title, slug, body, created_at }) => ({
    updated: Date.parse(created_at),
    title,
    slug,
    minutes: readingTimeMinutes(body),
  }));
  return (
    <Station
      articles={articles}
      graph={graph}
      projectCount={(await getAllProjects()).length}
    />
  );
}
