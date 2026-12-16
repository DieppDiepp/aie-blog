import type { Metadata } from "next";
import { getAllPosts } from "@/lib/posts";
import { buildGraph } from "@/lib/graph";
import { KnowledgeGraph } from "@/components/graph/KnowledgeGraph";

export const metadata: Metadata = {
  title: "Đài quan sát · Bản đồ tri thức",
  description:
    "Xoay mô hình thiên văn để tìm chủ đề và các bài viết liên quan tại trạm tri thức.",
  alternates: { canonical: "/graph" },
};

export default async function GraphPage() {
  return <KnowledgeGraph data={buildGraph(await getAllPosts())} />;
}
