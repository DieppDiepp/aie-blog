import { DEFAULT_AUTHOR } from "@/lib/authors";
import { buildGraph } from "@/lib/graph";
import { getAllPosts } from "@/lib/posts";
import { readingTimeMinutes } from "@/lib/format";
import { getAllProjects } from "@/lib/projects";
import Station from "@/components/station/Station";

export default async function Home() {
  const posts = await getAllPosts();
  const graph = buildGraph(posts);
  const projects = await getAllProjects();
  const articles = posts
    .reverse()
    .map(({ title, slug, body, created_at, summary }) => ({
      updated: Date.parse(created_at),
      title,
      summary,
      slug,
      minutes: readingTimeMinutes(body),
    }));
  return (
    <Station
      articles={articles}
      graph={graph}
      projectCount={projects.length}
      portfolio={projects
        .filter((p) => p.author === DEFAULT_AUTHOR)
        .map(({ title, slug, summary }) => ({ title, slug, summary }))}
    />
  );
}
