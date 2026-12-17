"use client";

import Link from "next/link";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
} from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { extractToc } from "@/lib/toc";
import { CodeBlock } from "../mdx/CodeBlock";
import { Diagram } from "../mdx/Diagram";
import { articlePath } from "./catalog";
import { Bookmark } from "./Bookmarks";
import { spines } from "./zones";
import { loadSheet } from "./sheet-data";
import ReaderPlate from "./ReaderPlate";
import {
  readingBlocks,
  anchorOffset,
  locateBlock,
  captureAnchor,
  readingPercent,
  type ReadingMark,
} from "./reading-data";
import { snapshot, rememberReading } from "./reading-log";
import type { BookPort } from "./instrument-frame";
import type { StationSound } from "./sound";
import type { Leaf } from "./journal";
import "./article-sheet.css";

// The five published originals are GFM. Do not evaluate JSX in the reader.
const components: Components = {
  p: ({ node, children }) =>
    node?.children.length === 1 &&
    node.children[0].type === "element" &&
    node.children[0].tagName === "img" ? (
      <>{children}</>
    ) : (
      <p>{children}</p>
    ),
  img: ({ src, alt }) =>
    typeof src === "string" ? <Diagram src={src} alt={alt ?? ""} /> : null,
  table: ({ children }) => (
    <div className="paper-table">
      <table>{children}</table>
    </div>
  ),
  pre: ({ node, children }) => {
    const code = node?.children[0];
    const name =
      code?.type === "element" ? code.properties.className : undefined;
    return (
      <CodeBlock
        lang={
          Array.isArray(name)
            ? String(name[0]).replace(/^language-/, "")
            : undefined
        }
      >
        <pre>{children}</pre>
      </CodeBlock>
    );
  },
};
const Prose = memo(function Prose({ text }: { text: string }) {
  return (
    <div className="paper-copy">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={components}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
export default function ArticleSheet({
  leaf,
  port,
  live,
  sound,
  close,
}: {
  leaf: Leaf;
  port: BookPort | null;
  live: boolean;
  sound: StationSound;
  close: () => void;
}) {
  const { entry, number } = leaf;
  const { slug, title } = entry;
  const modal = useRef<HTMLDialogElement>(null);
  const paper = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const headings = useRef<HTMLElement[]>([]);
  const marker = useRef(0);
  const imprint = useRef(() => {});
  const track = useRef<HTMLInputElement>(null);
  const [body, show] = useState<string>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [outline, toggle] = useState(false);
  const chapters = useMemo(
    () =>
      body
        ? extractToc(body)
            .filter((h) => h.level === 2)
            .map((h) => h.text.replace(/[`*_]/g, ""))
        : [],
    [body],
  );
  const [current, pick] = useState(0);
  const [percent, setPercent] = useState(0);
  const [place, resume] = useState<ReadingMark>();
  useEffect(() => {
    if (!live) {
      marker.current = 0;
      setPercent(0);
      pick(0);
      toggle(false);
      resume(undefined);
    }
  }, [live]);
  useEffect(() => {
    if (body !== undefined) return;
    let active = true;
    // Skip intermediate leaves during rapid flipping. A shot starts the same
    // request immediately and shares its result with the mounted reader.
    const id = window.setTimeout(
      () => {
        loadSheet(slug).then(
          (text) => {
            if (active) show(text);
          },
          () => {
            if (active) fail(true);
          },
        );
      },
      live ? 0 : 450,
    );
    return () => {
      active = false;
      window.clearTimeout(id);
    };
  }, [slug, attempt, live, body]);
  useLayoutEffect(() => {
    if (!live) return;
    const dialog = modal.current!;
    const page = paper.current!;
    dialog.showModal();
    scroll.current?.focus({ preventScroll: true });
    port?.draw({ turn: 1, angle: 0, read: marker.current });
    // Browser Back may unmount the whole dialog. Capture before React
    // removes its DOM from the document.
    let captured = false;
    const save = () => {
      if (
        !captured &&
        page.isConnected &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        captured = true;
        port?.imprint(page);
      }
    };
    imprint.current = save;
    window.addEventListener("popstate", save);
    return () => {
      window.removeEventListener("popstate", save);
      save();
      imprint.current = () => {};
      dialog.close();
    };
  }, [live, port]);
  useLayoutEffect(() => {
    if (!live || !body) return;
    const area = scroll.current!;
    const prose = area.querySelector<HTMLElement>(".paper-copy")!;
    const blocks = readingBlocks(prose);
    const sections = Array.from(prose.querySelectorAll("h2"));
    headings.current = sections;
    const { mark } = snapshot(slug);
    resume(mark);
    let expected = mark?.at;
    let frame = 0,
      timer = 0,
      pending: ReadingMark | undefined;
    function flush() {
      clearTimeout(timer);
      if (pending && rememberReading(pending, expected)) expected = pending.at;
      pending = undefined;
    }
    function update(save: boolean) {
      const top = area.getBoundingClientRect().top;
      const line = top + 5;
      const pos =
        area.scrollTop / Math.max(1, area.scrollHeight - area.clientHeight);
      marker.current = Math.max(0, Math.min(1, pos));
      setPercent(Math.round(marker.current * 100));
      if (track.current)
        track.current.value = String(Math.round(marker.current * 1000));
      port?.draw({ turn: 1, angle: 0, read: marker.current });
      pick(
        sections.filter((h) => h.getBoundingClientRect().top <= line).length,
      );
      if (!save || !area.scrollTop) return;
      resume(undefined);
      const r = prose.getBoundingClientRect();
      const pct = readingPercent(
        r.top,
        r.bottom,
        top + area.clientHeight,
        line,
      );
      const anchor = captureAnchor(blocks, line);
      if (!pct || !anchor) return;
      pending = { slug, at: Date.now(), percent: pct, ...anchor };
      clearTimeout(timer);
      timer = window.setTimeout(flush, 470);
    }
    function schedule() {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          update(true);
        });
    }
    const observer = new ResizeObserver(() => update(false));
    observer.observe(area);
    observer.observe(prose);
    area.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("pagehide", flush);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      area.removeEventListener("scroll", schedule);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [live, body, port, slug]);
  function dismiss() {
    imprint.current();
    close();
  }
  useLayoutEffect(() => {
    const active =
      paper.current?.querySelector<HTMLElement>("nav [aria-current]");
    const nav = active?.parentElement;
    if (!live || !active || !nav || !nav.clientHeight) return;
    const row = active.getBoundingClientRect(),
      bounds = nav.getBoundingClientRect();
    if (row.top < bounds.top || row.bottom > bounds.bottom)
      nav.scrollTop += row.top - bounds.top - 24;
  }, [live, current, outline]);
  function move(target: number) {
    toggle(false);
    sound.play("pick");
    const el = scroll.current!;
    el.focus({ preventScroll: true });
    el.scrollTo({
      top: target,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  function chapter(n: number) {
    const el = scroll.current!;
    const h = headings.current[n - 1];
    move(
      h
        ? el.scrollTop +
            h.getBoundingClientRect().top -
            el.getBoundingClientRect().top
        : 0,
    );
  }
  function jump() {
    if (!place) return;
    const el = scroll.current!;
    const blocks = readingBlocks(el.querySelector<HTMLElement>(".paper-copy")!);
    const i = locateBlock(blocks, place);
    move(
      i >= 0
        ? el.scrollTop +
            anchorOffset(blocks, i, place.fraction) -
            el.getBoundingClientRect().top
        : ((el.scrollHeight - el.clientHeight) * place.percent) / 100,
    );
  }
  const label = String(number).padStart(2, "0");
  const sheet = (
    <section className="paper-frame" ref={paper}>
      {live && port && (
        <input
          type="range"
          ref={track}
          min={0}
          max={1000}
          defaultValue={0}
          aria-label="Vị trí đọc"
          aria-valuetext={percent + "%"}
          className="paper-track"
          title="Kéo để cuộn bài"
          onInput={(e) => {
            const el = scroll.current!;
            el.scrollTo({
              top:
                ((el.scrollHeight - el.clientHeight) *
                  e.currentTarget.valueAsNumber) /
                1000,
              behavior: "instant",
            });
          }}
        />
      )}
      <div className="paper-inner">
        <header className="paper-tools">
          <button
            className="paper-close"
            onClick={dismiss}
            title="Đặt xuống (Esc)"
            aria-label="Đặt trang về sổ"
          >
            ← <span>Về sổ</span>
          </button>
          <button
            className="paper-index-key"
            aria-expanded={outline}
            onClick={() => toggle(!outline)}
          >
            {outline ? "Đóng" : "Mục lục"}
          </button>
          <span className="paper-brand">
            <i /> AI ENGINEER BLOG
          </span>
          <output aria-live="off">{percent}%</output>
          <Bookmark slug={slug} />
          <Link
            prefetch={false}
            className="paper-web"
            href={articlePath(entry)}
            title="Mở trang bài viết"
            aria-label="Mở trang bài viết"
          >
            <span>Bản web</span> ↗
          </Link>
        </header>
        <div className="paper-layout" data-index={outline}>
          <nav aria-label="Mục lục">
            <strong>Mục lục</strong>
            {["Mở đầu", ...chapters].map((text, i) => (
              <button
                key={i}
                onClick={() => chapter(i)}
                aria-current={i === current ? "location" : undefined}
              >
                {text}
              </button>
            ))}
          </nav>
          <div
            className="paper-scroll"
            tabIndex={0}
            ref={scroll}
            role="region"
            aria-label={title}
          >
            <header className="paper-head">
              <div>
                <small>
                  AIE / {label}　 ·　 {spines[slug]}
                </small>
                <h1>{title}</h1>
                <small>Nguyên　 /　 {entry.minutes} phút đọc</small>
              </div>
              {spines[slug] === "DOCKER" ? (
                <div className="paper-plate paper-docker" aria-hidden />
              ) : (
                <div className="paper-plate">
                  <ReaderPlate slug={slug} number={label} />
                </div>
              )}
            </header>
            {place && place.percent < 100 && (
              <button className="paper-resume" onClick={jump}>
                Đọc tiếp · {place.percent}% ↓
              </button>
            )}
            {!live ? (
              <div className="paper-copy">
                {body
                  ?.split(/\n\s*\n/)
                  .slice(0, 2)
                  .map((text, i) => (
                    <p key={i}>{text.replace(/[`*_]/g, "")}</p>
                  ))}
              </div>
            ) : body !== undefined ? (
              <>
                <Prose text={body} />
                <button className="paper-resume" onClick={() => chapter(0)}>
                  Về đầu bài ↑
                </button>
              </>
            ) : failed ? (
              <div role="alert">
                Chưa tải được bài.{" "}
                <button
                  onClick={() => {
                    fail(false);
                    retry((n) => n + 1);
                  }}
                >
                  Thử lại
                </button>{" "}
                ·{" "}
                <Link prefetch={false} href={articlePath(entry)}>
                  Đọc bản web ↗
                </Link>
              </div>
            ) : (
              <p role="status">Đang nạp trang…</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
  if (!live)
    return (
      <div className="paper-proof" aria-hidden inert>
        {sheet}
      </div>
    );
  return (
    <dialog
      ref={modal}
      className="paper-window"
      aria-label={title}
      data-mode={port ? "3d" : "paper"}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (outline) toggle(false);
        else dismiss();
      }}
      onKeyDown={(e) => {
        if (
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          e.nativeEvent.isComposing ||
          e.repeat ||
          (e.target instanceof Element && e.target.closest(".diagram-view"))
        )
          return;
        if (e.code === "BracketRight" || e.code === "BracketLeft") {
          e.preventDefault();
          chapter(
            Math.min(
              chapters.length,
              Math.max(0, current + (e.code === "BracketRight" ? 1 : -1)),
            ),
          );
        }
      }}
    >
      {sheet}
    </dialog>
  );
}
