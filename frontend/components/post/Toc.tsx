"use client";

import { useEffect, useRef, useState } from "react";
import type { TocItem } from "@/lib/toc";

// The same outline is a sticky rail and a compact disclosure on small screens.
// Its anchors are based on the original headings, even when their labels are
// shortened. Keep all geometry reads before the progress and scroll writes.
export function Toc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLElement>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!items.length) return;
    const article = document.querySelector<HTMLElement>(".read-text");
    if (!article) return;
    const headings = items.map((item) => document.getElementById(item.id));
    let frame = 0,
      offset = 112;
    function measure() {
      offset =
        parseFloat(
          getComputedStyle(document.documentElement).scrollPaddingTop,
        ) || 112;
      schedule();
    }
    function update() {
      frame = 0;
      const bounds = article!.getBoundingClientRect();
      const done = bounds.bottom <= innerHeight + 2;
      const progress = done
        ? 1
        : Math.max(
            0,
            Math.min(
              1,
              (offset - bounds.top) /
                Math.max(1, bounds.height - innerHeight + offset),
            ),
          );
      let index = 0;
      for (let i = 1; i < headings.length; i++) {
        const heading = headings[i];
        if (!heading) continue;
        if (heading.getBoundingClientRect().top > offset + 3) break;
        index = i;
      }
      // At the very end a short final section cannot reach the header.
      if (
        done &&
        headings.at(-1) &&
        headings.at(-1)!.getBoundingClientRect().top < innerHeight
      )
        index = items.length - 1;
      setActive(index);
      if (meter.current)
        meter.current.style.transform = "scaleX(" + progress + ")";
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const resize = new ResizeObserver(measure);
    resize.observe(article);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", measure);
    measure();
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", measure);
    };
  }, [items]);

  useEffect(() => {
    const rail = list.current;
    const row = rail?.children[active] as HTMLLIElement | undefined;
    if (!rail || !row || !rail.clientHeight) return;
    if (row.offsetTop < rail.scrollTop) rail.scrollTop = row.offsetTop;
    else if (
      row.offsetTop + row.offsetHeight >
      rail.scrollTop + rail.clientHeight
    )
      rail.scrollTop = row.offsetTop + row.offsetHeight - rail.clientHeight;
  }, [open, active]);
  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus({ preventScroll: true });
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  if (items.length < 2) return null;
  return (
    <nav
      aria-label="Mục lục"
      ref={root}
      className="read-outline"
      data-open={open}
    >
      <strong>Mục lục</strong>
      <button
        type="button"
        ref={trigger}
        aria-expanded={open}
        aria-controls="read-sections"
        onClick={() => setOpen((v) => !v)}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="19"
          height="19"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M6 5h16M6 12h16M6 19h16M1 5h2M1 12h2M1 19h2" />
        </svg>
        Mục lục
        <span>
          {active + 1} / {items.length}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="m4 7 6 6 6-6" />
        </svg>
      </button>
      <div className="read-meter" aria-hidden="true">
        <span ref={meter} />
      </div>
      <ol id="read-sections" ref={list}>
        {items.map((item, i) => (
          <li key={item.id} data-level={item.level}>
            <a
              data-id={item.id}
              href={"#" + item.id}
              aria-current={i === active ? "location" : undefined}
              onClick={() => setOpen(false)}
            >
              <span>
                {(
                  item.text.match(/^(\d+)\.\s+/)?.[1] ?? String(i + 1)
                ).padStart(2, "0")}
              </span>
              {item.text.replace(/^\d+\.\s+/, "").replaceAll("`", "")}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
