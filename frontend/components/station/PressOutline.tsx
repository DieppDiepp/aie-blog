"use client";
import { useEffect, useState } from "react";
import type { TocItem } from "@/lib/toc";
import { Toc } from "@/components/post/Toc";

// Use the rendered GFM headings, including links, code, repeated titles
// and setext underlines. The server already emitted unique fragment ids.
export default function PressOutline() {
  const [items, setItems] = useState<TocItem[]>([]);
  useEffect(() => {
    const nodes = document.querySelectorAll(
      ".press-page .community :is(h2,h3)[id]",
    );
    setItems(
      Array.from(
        nodes,
        (heading): TocItem => ({
          id: heading.id,
          level: heading.tagName === "H2" ? 2 : 3,
          text: heading.textContent?.trim() ?? "",
        }),
      ).filter((item) => item.text),
    );
  }, []);
  return <Toc items={items} />;
}
