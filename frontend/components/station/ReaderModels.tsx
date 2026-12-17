"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Cutaway, type ReaderBench } from "./Cutaway";
import type { Exhibit } from "./cutaway";
import "./reader-models.css";

const Launcher = createContext<(part: number) => void>(() => {});

export function ReaderModels({
  exhibit,
  children,
}: {
  exhibit?: Exhibit;
  children: ReactNode;
}) {
  const [bench, setBench] = useState<ReaderBench | null>(null);
  function open(part: number) {
    if (!exhibit || document.querySelector("dialog[open]")) return;
    setBench({
      reader: true,
      initial: part,
      exhibit,
      path: "",
      play: () => {},
      close: () => setBench(null),
    });
  }
  useEffect(() => {
    if (!exhibit || bench) return;
    function key(e: KeyboardEvent) {
      if (
        e.code !== "KeyI" ||
        e.repeat ||
        e.altKey ||
        e.shiftKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.defaultPrevented ||
        e.isComposing
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest("textarea,input,select,[contenteditable],dialog")
      )
        return;
      if (document.querySelector("dialog[open],.read-outline[data-open=true]"))
        return;
      const current = document.querySelector<HTMLElement>(
        ".read-outline [aria-current=location]",
      )?.dataset.id;
      const heading = document.activeElement?.closest(".read-prose h2");
      const rect = heading?.getBoundingClientRect();
      const focused =
        rect && rect.top < innerHeight && rect.bottom > 0
          ? heading?.id
          : undefined;
      e.preventDefault();
      open(
        Math.max(
          0,
          exhibit!.parts.findIndex((p) => p.anchor === (focused || current)),
        ),
      );
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [exhibit, bench]);
  return (
    <Launcher.Provider value={open}>
      {children}
      {bench && createPortal(<Cutaway session={bench} />, document.body)}
    </Launcher.Provider>
  );
}
function Cube() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m12 2 9 5-9 5-9-5zM3 11l9 5 9-5M3 15l9 5 9-5M12 12v8" />
    </svg>
  );
}
export function ModelCover({
  children,
  name,
}: {
  children: ReactNode;
  name: string;
}) {
  const open = useContext(Launcher);
  return (
    <button
      type="button"
      className="model-cover"
      onClick={() => open(0)}
      aria-keyshortcuts="I"
      aria-haspopup="dialog"
      aria-label={"Mở mô hình 3D " + name}
    >
      {children}
      <span className="model-invite">
        <Cube />
        Mô hình 3D <kbd>I</kbd>
      </span>
    </button>
  );
}
export function ModelPin({ index, title }: { index: number; title: string }) {
  const open = useContext(Launcher);
  return (
    <button
      type="button"
      className="model-pin"
      onClick={() => open(index)}
      aria-haspopup="dialog"
      title={"Xem mô hình " + title}
      aria-label={"Xem mô hình 3D " + title}
    >
      <Cube />
    </button>
  );
}
