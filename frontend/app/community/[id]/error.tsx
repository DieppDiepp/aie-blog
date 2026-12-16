"use client";
import Link from "next/link";
export default function StoryError({ reset }: { reset: () => void }) {
  return (
    <main className="library">
      <h1>Chưa tải được bài cộng tác</h1>
      <p role="alert">
        Bạn có thể thử lại hoặc đọc các bài khác trong thư viện.
      </p>
      <div className="mt-8 flex flex-wrap gap-6">
        <button className="cursor-pointer font-bold underline" onClick={reset}>
          Thử lại
        </button>
        <Link href="/blog">Đến thư viện →</Link>
      </div>
    </main>
  );
}
