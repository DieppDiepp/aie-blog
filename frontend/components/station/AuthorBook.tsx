"use client";

import Link from "next/link";
import Image from "next/image";
import { useLayoutEffect, useRef, useState } from "react";
import { DEFAULT_AUTHOR, getAuthor } from "@/lib/authors";
import { projectHref, type Project } from "@/lib/project-types";
import type { StationSound } from "./sound";
import type { BookPort } from "./instrument-frame";
import type { Entry } from "./zones";
import { articlePath } from "./catalog";
import "./author-book.css";

const author = getAuthor(DEFAULT_AUTHOR)!;
const sections = ["Tác giả", "Bài viết", "Dự án"];
export default function AuthorBook({
  entries,
  preview,
  readArticle,
  projects,
  port,
  sound,
  close,
}: {
  preview: boolean;
  readArticle: (
    index: number,
  ) => (event: { preventDefault: () => void }) => void;
  entries: Entry[];
  projects: Pick<Project, "slug" | "title" | "summary">[];
  port: BookPort | null;
  sound: StationSound;
  close: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const animation = useRef(0);
  const [section, select] = useState(() => {
    const marker = preview ? 0 : history.state?.stationSection;
    return Number.isInteger(marker) && marker >= 0 && marker < sections.length
      ? Number(marker)
      : 0;
  });
  const angle = useRef((section * Math.PI * 2) / 3);
  // Capture the last page before dialog.close() removes its layout box.
  useLayoutEffect(() => {
    if (preview) return;
    port?.draw({ turn: 1, angle: angle.current });
    return () => {
      cancelAnimationFrame(animation.current);
      const last = sheet.current;
      last?.style.removeProperty("clip-path");
      if (last && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        port?.imprint(last);
    };
  }, [port, preview]);

  useLayoutEffect(() => {
    if (preview) return;
    const dialog = modal.current!;
    dialog.showModal();
    dialog
      .querySelector<HTMLButtonElement>("[aria-pressed=true]")
      ?.focus({ preventScroll: true });
    return () => dialog.close();
  }, [preview]);
  function choose(i: number) {
    if (i === section) return;
    cancelAnimationFrame(animation.current);
    const page = sheet.current!;
    try {
      history.replaceState({ ...history.state, stationSection: i }, "");
    } catch {}
    select(i);
    sound.unlock();
    sound.play("leaf");
    const initial = angle.current;
    const target = (i * Math.PI * 2) / 3;
    const delta = Math.atan2(
      Math.sin(target - initial),
      Math.cos(target - initial),
    );
    if (!port || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      page.style.removeProperty("clip-path");
      angle.current = target;
      port?.draw({ turn: 1, angle: target });
      return;
    }
    // Peel the old sheet from right to left. Reveal ink only where the
    // underlying page is clear of the curved mesh.
    port.imprint(page, true);
    const start = performance.now();
    function draw(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / 490));
      const turn = t * t * (3 - 2 * t);
      angle.current = initial + delta * turn;
      port!.draw({ turn, angle: angle.current });
      if (t < 1) {
        page.style.clipPath =
          "inset(0 0 0 " +
          Math.min(100, Math.max(0, (0.55 - turn) * 240)) +
          "%)";
        animation.current = requestAnimationFrame(draw);
      } else page.style.removeProperty("clip-path");
    }
    draw(start + 1);
  }
  const leaf = (
    <section ref={sheet} className="book-frame" aria-label={sections[section]}>
      <div className="book-ink">
        <div className="book-imprint">
          <span>
            0{section + 1}　 /　 {sections[section]}
          </span>
          <i aria-hidden />
        </div>
        <div
          className="book-scroll"
          key={section}
          role="region"
          aria-label={sections[section]}
          tabIndex={0}
        >
          {section === 0 ? (
            <>
              <header>
                {author.avatar && (
                  <Image src={author.avatar} alt="" width={88} height={88} />
                )}
                <div>
                  <h2>{author.fullName}</h2>
                  <small>Viết từ {author.writingSince}</small>
                </div>
              </header>
              <p>{author.bio[0]}</p>
              <h3>Vì sao mình viết</h3>
              <p>{author.bio[1]}</p>
            </>
          ) : section === 1 ? (
            entries.map((entry, i) => (
              <Link
                href={articlePath(entry)}
                prefetch={false}
                key={entry.slug}
                onNavigate={readArticle(i)}
              >
                <small>
                  {String(i + 1).padStart(2, "0")}　 ·　 {entry.minutes} phút
                  đọc
                </small>
                <h3>{entry.title}</h3>
              </Link>
            ))
          ) : (
            projects.map((project) => (
              <Link
                prefetch={false}
                key={project.slug}
                href={projectHref(project.slug)}
              >
                <h3>{project.title}</h3>
                <p>{project.summary}</p>
              </Link>
            ))
          )}
        </div>
        <footer>
          <Link href={"/authors/" + author.slug} prefetch={false}>
            Hồ sơ đầy đủ ↗
          </Link>
          <span>{author.name}</span>
        </footer>
      </div>
    </section>
  );
  if (preview)
    return (
      <div className="book-proof" inert aria-hidden>
        {leaf}
      </div>
    );
  return (
    <dialog
      ref={modal}
      className="book-window"
      data-mode={port ? "3d" : "paper"}
      aria-label={"Sổ của " + author.fullName}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.currentTarget === e.target) close();
      }}
      onKeyDown={(e) => {
        if (
          e.ctrlKey ||
          e.altKey ||
          e.metaKey ||
          e.repeat ||
          e.nativeEvent.isComposing
        )
          return;
        const direction =
          e.code === "BracketLeft" || e.code === "ArrowLeft"
            ? -1
            : e.code === "BracketRight" || e.code === "ArrowRight"
              ? 1
              : 0;
        if (direction) {
          e.preventDefault();
          const next =
            (section + direction + sections.length) % sections.length;
          choose(next);
          modal.current
            ?.querySelectorAll<HTMLButtonElement>("nav button")
            [next]?.focus({ preventScroll: true });
        }
      }}
    >
      <div className="book-tools">
        <button
          className="book-exit"
          type="button"
          onClick={close}
          title="Đặt sổ xuống (Esc)"
          aria-label="Đặt sổ xuống"
        >
          ←<span> Đặt sổ xuống</span>
        </button>
        <nav aria-label="Mục trong sổ">
          {sections.map((title, i) => (
            <button
              type="button"
              key={title}
              aria-pressed={section === i}
              onClick={() => choose(i)}
            >
              <small>0{i + 1}</small>
              {title}
            </button>
          ))}
        </nav>
      </div>
      {port && (
        <button
          type="button"
          className="book-dial"
          aria-label={
            "Xoay đĩa sang mục " + sections[(section + 1) % sections.length]
          }
          title={"Lật sang " + sections[(section + 1) % sections.length]}
          onClick={() => choose((section + 1) % sections.length)}
        />
      )}
      {leaf}
    </dialog>
  );
}
