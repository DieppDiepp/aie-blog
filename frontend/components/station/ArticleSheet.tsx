"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CodeBlock } from "../mdx/CodeBlock";
import { Diagram } from "../mdx/Diagram";
import { articlePath } from "./catalog";
import { Bookmark } from "./Bookmarks";
import { spines } from "./zones";
import { loadSheet } from "./sheet-data";
import ReaderPlate from "./ReaderPlate";
import PressPlate from "./PressPlate";
import type { ArchivePort } from "./archive-page";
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
import type { PocketReading } from "./pocket-reading";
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
const publicComponents: Components = {
  ...components,
  h1: ({ children }) => <h2>{children}</h2>,
  a: ({ href, children }) =>
    href ? (
      <a href={href} rel="ugc noreferrer nofollow">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
};
const Prose = memo(function Prose({
  text,
  community,
}: {
  text: string;
  community: boolean;
}) {
  return (
    <div className="paper-copy">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={community ? publicComponents : components}
        disallowedElements={community ? ["img", "input"] : undefined}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
function destination(el: HTMLElement, blocks: Element[], place: ReadingMark) {
  const i = locateBlock(blocks, place);
  return i >= 0
    ? el.scrollTop +
        anchorOffset(blocks, i, place.fraction) -
        el.getBoundingClientRect().top
    : ((el.scrollHeight - el.clientHeight) * place.percent) / 100;
}

export default function ArticleSheet({
  leaf,
  port,
  live,
  sound,
  close,
  pocket,
}: {
  leaf: Leaf;
  port: BookPort | ArchivePort | null;
  live: boolean;
  sound: StationSound;
  close: () => void;
  pocket?: PocketReading;
}) {
  const [settled, settle] = useState(!pocket);
  const archive = port && "attach" in port ? port : undefined;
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
  // Derive the outline from the displayed headings, including setext,
  // inline links, code spans and community titles promoted to h2.
  const [chapters, setChapters] = useState<string[]>([]);
  useLayoutEffect(() => {
    if (live && chapters.length) archive?.refresh();
  }, [archive, chapters, live]);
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
    const hold = pocket?.attach(page, () => {
      settle(true);
      scroll.current?.focus({ preventScroll: true });
    });
    if (archive) archive.attach(page);
    else if (!pocket) scroll.current?.focus({ preventScroll: true });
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
      hold?.();
      dialog.close();
    };
  }, [live, port, archive, pocket]);
  useLayoutEffect(() => {
    if (!live || !body || !settled) return;
    const area = scroll.current!;
    const prose = area.querySelector<HTMLElement>(".paper-copy")!;
    const blocks = readingBlocks(prose);
    const sections = Array.from(prose.querySelectorAll("h2"));
    headings.current = sections;
    setChapters(
      sections.map((h, i) => h.textContent?.trim() || "Mục " + (i + 1)),
    );
    if (!sections.length) archive?.refresh();
    const { mark, enabled } = snapshot(slug);
    // Measure only once the paper is flat. A transform during pickup
    // changes bounding boxes but not the scroller's CSS pixel units.
    let restored: number | undefined;
    if (pocket?.readable && enabled && mark && mark.percent < 100) {
      area.scrollTop = destination(area, blocks, mark);
      restored = area.scrollTop;
    } else if (!pocket) resume(mark);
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
      if (pocket && !pocket.readable) return;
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
      if (!save || area.scrollTop === restored) return;
      restored = undefined;
      if (!area.scrollTop) return;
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
    if (pocket) update(false);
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
  }, [live, body, port, slug, archive, pocket, settled]);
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
    move(destination(el, blocks, place));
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
            title={
              pocket
                ? "Gấp sổ (J hoặc Esc)"
                : archive?.library
                  ? "Về kệ sách (Esc)"
                  : archive
                    ? "Về máy trích xuất (Esc)"
                    : "Đặt xuống (Esc)"
            }
            aria-label={
              pocket
                ? "Gấp sổ và trở về chỗ đang đứng"
                : archive?.library
                  ? "Trả sách về kệ"
                  : archive
                    ? "Đặt thẻ về máy"
                    : "Đặt trang về sổ"
            }
          >
            ←{" "}
            <span>
              {pocket
                ? "Gấp sổ"
                : archive?.library
                  ? "Về kệ"
                  : archive
                    ? "Về máy"
                    : "Về sổ"}
            </span>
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
          <a
            className="paper-web"
            href={articlePath(entry)}
            title="Mở trang bài viết"
            aria-label="Mở trang bài viết"
          >
            <span>Bản web</span> ↗
          </a>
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
                  AIE / {label}　 ·　{" "}
                  {entry.storyId ? "BÀI CỘNG TÁC" : spines[slug]}
                </small>
                <h1>{title}</h1>
                <small>
                  {entry.author ? "@" + entry.author : "Nguyên"}
                  {entry.minutes ? `　 /　 ${entry.minutes} phút đọc` : ""}
                </small>
              </div>
              {entry.storyId ? (
                <div className="paper-plate">
                  <PressPlate id={entry.storyId} />
                </div>
              ) : spines[slug] === "DOCKER" ? (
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
                <Prose text={body} community={!!entry.storyId} />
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
                · <a href={articlePath(entry)}>Đọc bản web ↗</a>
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
      data-pocket={pocket ? "" : undefined}
      data-vault={archive ? "" : undefined}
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
        if (pocket && e.code === "KeyJ") {
          e.preventDefault();
          dismiss();
          return;
        }
        if (!settled) return;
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
