"use client";

import Link from "next/link";
import { archiveSource } from "./archive-loader";
import { roomSource } from "./room-loader";
import { loadSheet } from "./sheet-data";
import type { GraphData } from "@/lib/graph";
import type { BookPort, SkyPort } from "./instrument-frame";
import type { LabPort } from "./lab-scene";
import type { Project } from "@/lib/project-types";
import type { Leaf } from "./journal";
import type { OpenInstrument } from "./passage";
import { articlePath } from "./catalog";
import { sceneryStart } from "./scenery-start";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import { rooms, destinations, type Room, type Entry } from "./zones";
import { StationSound } from "./sound";
import "./station.css";
import "./passage.css";
import SunDial, { CameraButton } from "./SunDial";
import {
  cyclePeriod,
  recallPeriod,
  rememberPeriod,
  type Period,
} from "./daylight";
import RackList from "./RackList";
import { usePublicShelf } from "./PublicShelf";
import Overview, { StationSky } from "./Overview";
import LibraryDrawer from "./LibraryDrawer";
import type { Trip, Site } from "./atlas";
import AtlasDialog from "./AtlasDialog";

const loadWorld = () => import("./World");
// A direct walk needn't wait for hydration and the hash listener to
// request the 3D bundle. Leave all other entries on the lazy path.
if (typeof window !== "undefined" && window.location.hash === "#walk")
  void loadWorld().catch(() => {
    // A failed speculative request can still retry at mount.
  });

const World = dynamic(loadWorld, {
  ssr: false,
  loading: () => <div className="st-loading">Đang dựng trạm…</div>,
});
type View = Room | "walk" | "machine";
function isPavilion(key: string) {
  return key === "desk" || key === "lab" || key === "sky" || key === "plaza";
}
function isView(key: string): key is View {
  return Object.hasOwn(rooms, key) || key === "walk" || key === "machine";
}

function Art({ id }: { id: number }) {
  return (
    <picture key={id} className="st-art">
      <source media="(max-width: 600px)" srcSet={`/station/${id}-900.webp`} />
      <img alt="" fetchPriority="high" src={`/station/${id}-1672.webp`} />
    </picture>
  );
}

// Keep the suspension boundary inside the room. Otherwise a slow decoration
// chunk leaves the previous canvas mounted and still consuming Esc and F.
const AuthorRoom = dynamic(() => import("./AuthorRoom"), {
  loading: () => <Art id={rooms.desk.art} />,
});

const ArticleSheet = dynamic(() => import("./ArticleSheet"), { ssr: false });
const AuthorBook = dynamic(() => import("./AuthorBook"), { ssr: false });
const SkyDialog = dynamic(
  () => import("../graph/KnowledgeGraph").then((m) => m.SkyDialog),
  {
    ssr: false,
    loading: () => <div className="st-loading">Đang mở bản đồ tri thức…</div>,
  },
);
const PhysicsLab = dynamic(() => import("./PhysicsLab"), {
  ssr: false,
  loading: () => <div className="st-loading">Đang mở bàn thí nghiệm…</div>,
});

export default function Station({
  articles: originals,
  graph,
  projectCount,
  portfolio,
}: {
  portfolio: Pick<Project, "slug" | "title" | "summary">[];
  articles: Entry[];
  graph: GraphData;
  projectCount: number;
}) {
  // Keep the original article numbers stable. The small public index
  // arrives independently of the static page and only appends to the rack.
  const { items } = usePublicShelf();
  const articles = useMemo(
    () =>
      items.length ? [...originals, ...items.slice().reverse()] : originals,
    [originals, items],
  );
  const [sound] = useState(() => new StationSound());
  const tuneKey = useRef<() => void>(() => {});
  const cameraKey = useRef<() => void>(() => {});
  const [period, setPeriod] = useState<Period>("day");
  useEffect(() => setPeriod(recallPeriod()), []);
  function cycleLight() {
    const next = cyclePeriod(period);
    setPeriod(next);
    rememberPeriod(next);
    sound.unlock();
    sound.play("pick");
  }
  const [music, setMusic] = useState(true);
  const toggleMusic = useCallback(() => {
    setMusic((value) => !value);
    sound.unlock();
  }, [sound]);
  const [muted, setMuted] = useState(false);
  const toggleSound = useCallback(() => {
    sound.muted = !sound.muted;
    setMuted(sound.muted);
    try {
      localStorage.setItem("aie.muted", String(sound.muted));
    } catch {}
    if (!sound.muted) {
      sound.unlock();
      sound.play("confirm");
    }
  }, [sound]);
  useEffect(() => {
    try {
      setMusic(localStorage.getItem("aie.music") !== "off");
      sound.muted = localStorage.getItem("aie.muted") === "true";
    } catch {}
    setMuted(sound.muted);
    function activate(e: Event) {
      if (
        e instanceof KeyboardEvent &&
        document.querySelector(
          ".st-tune[open],.map-journal[open],.paper-window",
        )
      )
        return;
      if (
        e instanceof KeyboardEvent &&
        e.code === "KeyB" &&
        !e.repeat &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.isComposing &&
        document.querySelector(".st-world") &&
        !document.querySelector(".st-overlay") &&
        !(e.target instanceof HTMLInputElement)
      ) {
        toggleMusic();
        return;
      }
      if (
        document.querySelector(".st-overlay") ||
        (e.target instanceof HTMLInputElement && e.target.type === "search")
      )
        return;
      if (
        e instanceof KeyboardEvent &&
        e.code === "KeyN" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.repeat &&
        document.querySelector(".st-world")
      ) {
        toggleSound();
        return;
      }
      if (
        (e instanceof KeyboardEvent &&
          (e.code === "KeyM" || e.code === "KeyF")) ||
        (e.target instanceof Element &&
          e.target.closest(".ov-chart,.st-atlas")) ||
        location.hash === "#walk" ||
        location.hash === "#machine" ||
        (e.target instanceof Element &&
          e.target.closest(".st-actions,.st-articles,.desk-hotspots"))
      )
        sound.unlock();
    }
    function resume() {
      sound.background(true);
    }
    function quiet(event: Event) {
      sound.background(
        event.type !== "blur" && !document.hidden && document.hasFocus(),
      );
    }
    window.addEventListener("pointerdown", activate, true);
    window.addEventListener("keydown", activate, true);
    window.addEventListener("click", activate, true);
    window.addEventListener("focus", resume);
    window.addEventListener("blur", quiet);
    document.addEventListener("visibilitychange", quiet);
    return () => {
      window.removeEventListener("pointerdown", activate, true);
      window.removeEventListener("keydown", activate, true);
      window.removeEventListener("click", activate, true);
      window.removeEventListener("focus", resume);
      window.removeEventListener("blur", quiet);
      document.removeEventListener("visibilitychange", quiet);
      sound.dispose();
    };
  }, [sound, toggleSound, toggleMusic]);
  const [view, setView] = useState<View>("home");
  const [below, setBelow] = useState(false);
  const vaultMenu = useCallback((active: boolean, list = false) => {
    setBelow(active);
    if (list) setMenu(true);
  }, []);
  const [menu, setMenu] = useState(false);
  const [returning, fromWalk] = useState(false);
  const [reading, setReading] = useState(false);
  const [readingBio, setReadingBio] = useState(false);
  const [bookPort, onBookReady] = useState<BookPort | null>(null);
  const [proof, preparePage] = useState<"author" | "article">();
  const [observing, setObserving] = useState(false);
  const [skyPort, onSkyReady] = useState<SkyPort | null>(null);
  const topics = useMemo(
    () => graph.nodes.filter((n) => n.kind === "topic"),
    [graph],
  );
  const [lab, setLab] = useState(false);
  const [labPort, onLabReady] = useState<LabPort | null>(null);
  const [selected, setSelected] = useState(0);
  const [rackSearch, rememberSearch] = useState<string | null>(null);
  useEffect(() => {
    if (view !== "machine" && view !== "core") rememberSearch(null);
  }, [view]);
  const [failure, setFailure] = useState<"context" | "lost" | "load" | null>(
    null,
  );
  const failed = failure !== null;
  const [chart, showChart] = useState<Site | null>(null);
  const [trip, startTrip] = useState<Trip | null>(null);
  const pavilion = isPavilion(view) && !failed ? view : undefined;
  const world = view === "walk" || (view === "machine" && articles.length > 0);
  useEffect(() => {
    sound.music(world && !failed && music);
  }, [world, failed, music, sound]);
  const initialized = useRef(false);
  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      return;
    }
    try {
      localStorage.setItem("aie.music", music ? "on" : "off");
    } catch {}
  }, [music]);
  const mapped = view === "home" || (view === "walk" && failed);
  const mapSite: Site =
    view === "walk" || view === "machine" || view === "home" ? "core" : view;
  const room =
    rooms[
      mapped
        ? "home"
        : view === "walk"
          ? "plaza"
          : view === "machine"
            ? "core"
            : view
    ];
  // An internal navigation sets the view synchronously. Its later hashchange
  // must not dismiss an Atlas or drawer opened immediately on arrival.
  const internalHash = useRef<string | null>(null);
  const open = useCallback((next: View) => {
    if (next === "home") fromWalk(false);
    setView(next);
    setReading(false);
    setReadingBio(false);
    setObserving(false);
    setMenu(false);
    setLab(false);
    showChart(null);
    if (next !== "walk" && !isPavilion(next)) startTrip(null);
    setFailure(null);
    if (location.hash !== "#" + next) {
      internalHash.current = next;
      // A bare fragment push discards the App Router's history state.
      // Keep it with this entry so Back from an article restores the exact
      // room and remembers which exits should lead to the walk.
      const previous = history.state;
      const walked =
        next !== "home" &&
        next !== "walk" &&
        (location.hash === "#walk" || previous?.stationWalk === location.hash);
      location.hash = next;
      try {
        history.replaceState(
          { ...previous, stationWalk: walked ? "#" + next : null },
          "",
        );
      } catch {}
    }
  }, []);
  const present = useRef<OpenInstrument | null>(null);
  // Public posts have their own author profiles. Only the original author's
  // entries belong in this journal.
  const [page, selectPage] = useState<{ index: number; direction: 1 | -1 }>({
    index: 0,
    direction: 1,
  });
  const leaf = useMemo<Leaf | undefined>(
    () =>
      originals[page.index]
        ? {
            entry: originals[page.index],
            number: page.index + 1,
            direction: page.direction,
          }
        : undefined,
    [originals, page],
  );
  const turnPage = useCallback(
    (direction: 1 | -1) => {
      if (originals.length < 2) return;
      sound.unlock();
      selectPage((old) => ({
        direction,
        index: (old.index + direction + originals.length) % originals.length,
      }));
    },
    [originals, sound],
  );
  useEffect(() => {
    if (!leaf || view !== "desk" || location.hash !== "#desk") return;
    if (history.state?.stationJournal === leaf.entry.slug) return;
    try {
      history.replaceState(
        { ...history.state, stationJournal: leaf.entry.slug },
        "",
      );
    } catch {}
  }, [view, leaf]);
  function readArticle(index: number) {
    return (event: { preventDefault: () => void }) => {
      const entry = originals[index];
      if (!pavilion || !entry) return;
      event.preventDefault();
      const show = () => {
        history.pushState(
          {
            stationWalk: history.state?.stationWalk,
            stationJournal: entry.slug,
            stationSheet: true,
          },
          "",
          "#desk/read/" + entry.slug,
        );
        if (page.index !== index)
          selectPage({ index, direction: index > page.index ? 1 : -1 });
        setReadingBio(false);
        setReading(true);
      };
      void loadSheet(entry.slug);
      const sheet = document.querySelector<HTMLElement>(
        ".paper-proof .paper-frame",
      );
      if (
        !readingBio &&
        sheet &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        bookPort?.imprint(sheet);
      if (readingBio || !present.current?.("desk", "article", show)) show();
    };
  }
  const closeArticle = useCallback(() => {
    if (history.state?.stationSheet) return history.back();
    history.replaceState(history.state, "", "#desk");
    setReading(false);
  }, []);
  const walkBack = useCallback(() => {
    const commit = () => open("walk");
    if (!pavilion || !present.current?.(pavilion, "return", commit)) commit();
  }, [open, pavilion]);
  // A real /graph link remains available for modified clicks. The local
  // route keeps the walking renderer and current walk history entry alive.
  const enterSky = useCallback(
    (index: number) => {
      if (!topics[index]) return;
      const show = () => {
        const first = topics[index].id.slice("topic:".length);
        history.pushState(
          { stationWalk: history.state?.stationWalk, stationOrbit: true },
          "",
          "#sky/" + first,
        );
        setObserving(true);
      };
      void import("../graph/KnowledgeGraph").catch(() => {});
      if (!present.current?.("sky", "main", show, index)) show();
    },
    [topics],
  );
  function observe(event: { preventDefault: () => void }) {
    if (!pavilion || !topics.length) return;
    event.preventDefault();
    enterSky(0);
  }
  const closeSky = useCallback(() => {
    if (history.state?.stationOrbit) {
      history.back();
      return;
    }
    history.replaceState(history.state, "", "#sky");
    setObserving(false);
  }, []);
  function meetAuthor(event: { preventDefault: () => void }) {
    if (!pavilion) return;
    event.preventDefault();
    const show = () => {
      history.pushState(
        {
          stationWalk: history.state?.stationWalk,
          stationJournal: leaf?.entry.slug,
          stationBio: true,
          stationSection: 0,
        },
        "",
        "#desk/nguyen",
      );
      setReadingBio(true);
    };
    const sheet = document.querySelector<HTMLElement>(
      ".book-proof .book-frame",
    );
    if (sheet && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      bookPort?.imprint(sheet);
    if (!present.current?.("desk", "main", show)) show();
  }
  const closeBio = useCallback(() => {
    if (history.state?.stationBio) return history.back();
    history.replaceState(history.state, "", "#desk");
    setReadingBio(false);
  }, []);
  function experiment() {
    const show = () => setLab(true);
    if (!pavilion || !present.current?.(pavilion, "main", show)) return show();
    // Fetch the controls while the table moves out on its rails.
    void import("./PhysicsLab").catch(() => {});
  }
  useEffect(() => {
    const sync = () => {
      if (history.state?.stationArchive && location.pathname !== "/") return;
      const orbit = location.hash.startsWith("#sky/");
      const bio = location.hash === "#desk/nguyen";
      const article = location.hash.startsWith("#desk/read/")
        ? originals.find((entry) => entry.slug === location.hash.slice(11))
        : undefined;
      const key =
        bio || article ? "desk" : orbit ? "sky" : location.hash.slice(1);
      const handled = internalHash.current === key;
      internalHash.current = null;
      if (handled) return;
      if (key === "desk") {
        const slug = article?.slug ?? history.state?.stationJournal;
        const index = Math.max(
          0,
          originals.findIndex((a) => a.slug === slug),
        );
        selectPage((old) =>
          old.index === index
            ? old
            : { index, direction: index > old.index ? 1 : -1 },
        );
      }
      setReading(!!article);
      setReadingBio(bio);
      setObserving(orbit);
      setView(isView(key) ? key : "home");
      setLab(false);
      setMenu(false);
      setFailure(null);
      showChart(null);
      if (key !== "walk" && !isPavilion(key)) startTrip(null);
      fromWalk(isView(key) && history.state?.stationWalk === "#" + key);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [originals]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      // This document listener can run before React delegates the key.
      if (
        document.querySelector(
          ".paper-window,.book-window,.obs-window,.st-cutaway[open],.st-tune[open],.st-photo[open],.ft-room[open]",
        )
      )
        return;
      if (e.target instanceof HTMLInputElement && e.target.type === "search")
        return;
      if (
        view === "desk" &&
        !failed &&
        !menu &&
        !lab &&
        !chart &&
        !e.defaultPrevented &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.isComposing &&
        (e.code === "BracketLeft" || e.code === "BracketRight")
      ) {
        e.preventDefault();
        turnPage(e.code === "BracketRight" ? 1 : -1);
        return;
      }
      if (
        (e.code === "KeyM" ||
          (e.key === "/" && view === "machine" && !failed)) &&
        view !== "walk" &&
        !mapped &&
        !chart &&
        !menu &&
        !lab &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.repeat &&
        !e.defaultPrevented &&
        !e.isComposing
      ) {
        e.preventDefault();
        if (e.key === "/") setMenu(true);
        else showChart(mapSite);
        return;
      }
      if (chart && e.key === "Escape" && !document.querySelector(".st-atlas")) {
        showChart(null);
        return;
      }
      if (
        (e.key !== "Escape" && e.code !== "KeyF") ||
        e.defaultPrevented ||
        e.repeat ||
        chart ||
        document.querySelector(".st-atlas") ||
        e.composedPath().some((item) => item instanceof HTMLDialogElement)
      )
        return;
      if (e.code === "KeyF") {
        // Walking has its own proximity action. In a room, use the same
        // primary link/button that pointer and touch users see.
        if (
          menu ||
          lab ||
          view === "walk" ||
          view === "home" ||
          e.ctrlKey ||
          e.altKey ||
          e.metaKey ||
          e.isComposing
        )
          return;
        const primary =
          document.querySelector<HTMLElement>(
            ".rack-list a:focus,.desk-hotspots > :focus,.st-actions > :focus,.st-journal-page:focus",
          ) ??
          document.querySelector<HTMLElement>(
            ".st-actions .st-main, .st-dock a.st-main",
          );
        if (primary) {
          e.preventDefault();
          primary.click();
        }
        return;
      }
      if (menu) setMenu(false);
      else if (lab) setLab(false);
      else if (returning && pavilion) walkBack();
      else
        open(
          view === "machine"
            ? "core"
            : returning && view !== "walk"
              ? "walk"
              : "home",
        );
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [
    menu,
    lab,
    open,
    view,
    returning,
    chart,
    failed,
    mapped,
    mapSite,
    pavilion,
    walkBack,
    turnPage,
  ]);

  const visit = useCallback(
    (next: Room | "machine") => {
      if (location.hash === "#walk") fromWalk(next !== "home");
      open(next);
    },
    [open],
  );
  // A recovered walk resumes at the saved pose, not the last Atlas destination.
  const interruptTrip = useCallback(() => startTrip(null), []);
  const unavailable = useCallback(
    (reason: "context" | "lost" | "load" = "load") => {
      setFailure(reason);
    },
    [],
  );
  const [painter] = useState(() =>
    sceneryStart(() => {
      if (
        typeof OffscreenCanvas !== "undefined" &&
        typeof Worker !== "undefined" &&
        typeof ImageBitmap !== "undefined"
      )
        return new Worker(new URL("./scenery.worker.ts", import.meta.url));
    }),
  );
  const needsPlaza = !failed && (view === "walk" || !!pavilion);
  useLayoutEffect(() => {
    if (!needsPlaza) return;
    painter.start();
    return painter.cancel;
  }, [needsPlaza, painter]);
  // Fetch the direct link's machinery in parallel with World. The normal
  // walk starts with neither the archive code nor a hidden second scene.
  const [direct, setDirect] = useState(() => archiveSource.current);
  const needsArchive = view === "machine" && !failed && articles.length > 0;
  useEffect(() => {
    if (!needsArchive || direct) return;
    let active = true;
    archiveSource.load().then(
      (kit) => {
        if (active) setDirect(kit);
      },
      () => {
        if (active) unavailable();
      },
    );
    return () => {
      active = false;
    };
  }, [needsArchive, direct, unavailable]);
  // A direct #desk / #sky / #lab / #plaza entry needs the same
  // builders. Walking in has already loaded them, so keep World mounted.
  const [directRoom, setDirectRoom] = useState<typeof pavilion>();
  const loadingRoom =
    !!pavilion && pavilion !== directRoom && !roomSource.current(pavilion);
  useEffect(() => {
    if (!pavilion || !loadingRoom) return;
    let active = true;
    roomSource.load(pavilion).then(
      () => {
        if (active) setDirectRoom(pavilion);
      },
      () => {
        if (active) unavailable();
      },
    );
    return () => {
      active = false;
    };
  }, [loadingRoom, pavilion, unavailable]);
  const core =
    view === "core" || (view === "machine" && (failed || !articles.length));
  const browsing =
    (view === "machine" || (view === "walk" && below)) &&
    !failed &&
    articles.length > 0;
  return (
    <main
      className="station"
      data-overview={mapped}
      data-archive={browsing}
      data-room-action={!mapped && view !== "walk"}
      data-arrival={pavilion}
      aria-label="AIE Knowledge Station"
    >
      {!mapped && !pavilion && view !== "walk" && (
        <>
          {view === "desk" ? (
            <AuthorRoom
              extract={() => open("machine")}
              cue={() => sound.play("confirm")}
            >
              <Art id={room.art} />
            </AuthorRoom>
          ) : (
            <Art id={room.art} />
          )}
          <div className="st-shade" />
        </>
      )}
      <header className="st-top">
        <a
          className="st-logo"
          href="#home"
          onClick={() => open("home")}
          aria-label="AI Engineer Blog"
        >
          <i />
          AI ENGINEER BLOG
        </a>
        <nav>
          <Link href="/blog">Bài viết</Link>
          <Link href="/projects">Dự án</Link>
          <Link href="/authors" prefetch={false}>
            Tác giả
          </Link>
          <Link href="/studio">Viết bài</Link>
        </nav>
        <div className="st-tools">
          {(view === "walk" || browsing) && !failed && !below && (
            <CameraButton open={() => cameraKey.current()} />
          )}
          {view !== "walk" && !failed && (
            <button
              className="ov-chart"
              aria-label="Mở bản đồ trạm"
              aria-keyshortcuts="M"
              title="Bản đồ trạm (M)"
              onClick={() => showChart(mapSite)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3z M9 2v17 M15 5v17" />
              </svg>
              <span>Bản đồ</span>
              <kbd>M</kbd>
            </button>
          )}
          {view === "walk" && !failed && !below && (
            <SunDial period={period} change={cycleLight} />
          )}
          {world && !failed && (
            <button
              className="st-score"
              type="button"
              onClick={toggleMusic}
              aria-pressed={music}
              aria-keyshortcuts="B"
              aria-label={music ? "Tắt nhạc nền" : "Bật nhạc nền"}
              title={(music ? "Tắt nhạc nền" : "Bật nhạc nền") + " (B)"}
            >
              <svg
                viewBox="0 0 24 24"
                width="19"
                height="19"
                stroke="currentColor"
                strokeWidth="1.8"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M8 18V6l12-3v13M8 10l12-3" />
                <ellipse cx="5" cy="18" rx="3" ry="2.45" fill="currentColor" />
                <ellipse cx="17" cy="16" rx="3" ry="2.45" fill="currentColor" />
                {(!music || muted) && <path d="M3 3l18 18" strokeWidth="2.4" />}
              </svg>
            </button>
          )}
          {world && !failed && (
            <button
              className="st-sound"
              type="button"
              onClick={toggleSound}
              aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
              title={muted ? "Bật âm thanh (N)" : "Tắt âm thanh (N)"}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor" />
                {muted ? (
                  <path d="m16 10 5 5m0-5-5 5" />
                ) : (
                  <path d="M16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14" />
                )}
              </svg>
            </button>
          )}
          {view === "walk" && !failed && !below && (
            <button
              type="button"
              aria-label="Tùy chỉnh điều khiển"
              title="Điều khiển (O)"
              aria-keyshortcuts="O"
              aria-haspopup="dialog"
              className="st-tune-key"
              onClick={() => tuneKey.current()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 5h4m5 0h9M3 12h10m5 0h3M3 19h3m5 0h10" />
                <circle cx="9.5" cy="5" r="2.5" />
                <circle cx="15.5" cy="12" r="2.5" />
                <circle cx="8.5" cy="19" r="2.5" />
              </svg>
            </button>
          )}
          <button
            className="st-menu"
            aria-expanded={menu}
            aria-keyshortcuts={browsing ? "/" : undefined}
            title={browsing ? "Chọn bài ngay trong kho (/)" : undefined}
            onClick={() => setMenu(!menu)}
          >
            {menu ? "Đóng" : browsing ? "Chọn bài" : "Danh mục"}{" "}
            <span>{menu ? "×" : "☰"}</span>
          </button>
        </div>
      </header>
      {(world || pavilion) && !failed && (
        <World
          key={view === "machine" ? "machine" : "walk"}
          mode={view === "machine" ? "machine" : "walk"}
          launchScenery={painter.take}
          direct={needsArchive ? direct : undefined}
          loadingRoom={loadingRoom}
          pavilion={pavilion}
          present={present}
          onLabReady={onLabReady}
          onBookReady={onBookReady}
          preparePage={preparePage}
          onSkyReady={onSkyReady}
          topicCount={topics.length}
          onPlanet={enterSky}
          leaf={leaf}
          period={period}
          tuneKey={tuneKey}
          cameraKey={cameraKey}
          cycleLight={cycleLight}
          toggleSound={toggleSound}
          sound={sound}
          articles={articles}
          initial={selected}
          trip={trip}
          onSelect={setSelected}
          onVisit={visit}
          vaultMenu={vaultMenu}
          onFailure={unavailable}
          interruptTrip={interruptTrip}
        />
      )}
      {view === "walk" && !failed && <StationSky entering />}
      {mapped && (
        <Overview
          articles={articles}
          projectCount={projectCount}
          failure={failure}
          open={open}
          chart={!!chart}
          showChart={showChart}
        />
      )}
      {!mapped && (!world || failed) && (
        <div className="st-bottom">
          {failed && (
            <p role="status">
              Không tải được 3D. Bạn vẫn có thể mở từng khu và đọc bài trực
              tiếp.{" "}
              {(failure === "lost" || failure === "context") && (
                <button
                  type="button"
                  className="ov-retry"
                  onClick={() => open(view)}
                >
                  Thử lại 3D
                </button>
              )}
            </p>
          )}
          {pavilion && (
            <div className="st-exhibit-tools">
              {pavilion === "desk" && leaf && (
                <div
                  className="st-leaves"
                  role="group"
                  aria-label="Sổ bài viết"
                >
                  <button
                    type="button"
                    disabled={originals.length < 2}
                    aria-label="Trang trước"
                    aria-keyshortcuts="["
                    title="Trang trước ( [ )"
                    onClick={() => turnPage(-1)}
                  >
                    ‹
                  </button>
                  <Link
                    className="st-journal-page"
                    href={articlePath(leaf.entry)}
                    onNavigate={readArticle(page.index)}
                    prefetch={false}
                    title={leaf.entry.title}
                    aria-label={"Đọc bài trong sổ · " + leaf.entry.title}
                  >
                    Đọc <b>{String(leaf.number).padStart(2, "0")}</b> /{" "}
                    {String(originals.length).padStart(2, "0")}
                  </Link>
                  <button
                    type="button"
                    disabled={originals.length < 2}
                    aria-label="Trang sau"
                    aria-keyshortcuts="]"
                    title="Trang sau ( ] )"
                    onClick={() => turnPage(1)}
                  >
                    ›
                  </button>
                  <span className="sr-only" aria-live="polite">
                    {leaf.entry.title}
                  </span>
                </div>
              )}
              <span>Kéo để xoay</span>
              {pavilion === "desk" && (
                <nav
                  className="desk-hotspots"
                  aria-label="Thiết bị trong phòng"
                  onClick={() => sound.play("confirm")}
                >
                  <button
                    type="button"
                    className="desk-rack"
                    onClick={() => open("machine")}
                  >
                    Kho 3D
                  </button>
                  <Link
                    className="desk-source"
                    href="/projects"
                    prefetch={false}
                  >
                    Dự án
                  </Link>
                  <Link className="desk-graph" href="/graph" prefetch={false}>
                    Đồ thị
                  </Link>
                </nav>
              )}
            </div>
          )}
          <button
            className="st-back"
            onClick={() => (returning ? walkBack() : open("home"))}
          >
            ← {returning ? "Tiếp tục đi bộ" : "Toàn cảnh"}
          </button>
          <div className="st-title">
            <div>
              <h1>{room.name}</h1>
              <div className="st-actions">
                {view === "plaza" && (
                  <>
                    <button className="st-main" onClick={walkBack}>
                      Khám phá 3D <span>↗</span>
                    </button>
                    <button onClick={() => open("core")}>
                      Chọn bài viết →
                    </button>
                  </>
                )}
                {core && !failed && articles.length > 0 && (
                  <button
                    className="st-main"
                    onClick={() => {
                      rememberSearch(null);
                      open("machine");
                    }}
                  >
                    Mở kho 3D ↗
                  </button>
                )}
                {core && <Link href="/blog">Đến thư viện →</Link>}
                {view === "desk" && (
                  <>
                    <Link
                      className="st-main"
                      href="/authors/nguyen"
                      onNavigate={meetAuthor}
                    >
                      Gặp Nguyên ↗
                    </Link>
                    <Link href="/authors" prefetch={false}>
                      Tất cả tác giả
                    </Link>
                    <Link href="/studio">Viết bài →</Link>
                  </>
                )}
                {view === "sky" && (
                  <>
                    <Link
                      className="st-main"
                      href="/graph"
                      onNavigate={observe}
                    >
                      Mở bản đồ tri thức ↗
                    </Link>
                    <Link href="/topics">Chủ đề →</Link>
                  </>
                )}
                {view === "lab" && (
                  <>
                    <button className="st-main" onClick={experiment}>
                      Thử Physics QA ↗
                    </button>
                    <Link href="/projects">Các dự án →</Link>
                  </>
                )}
              </div>
            </div>
            {core && (
              <RackList
                articles={articles}
                failed={failed}
                previousQuery={rackSearch}
                selected={selected}
                extract={(i, query) => {
                  rememberSearch(query);
                  setSelected(i);
                  open("machine");
                }}
              />
            )}
          </div>
          <nav className="st-strip" aria-label="Chuyển khu vực">
            {destinations.map((id, i) => (
              <button
                key={id}
                aria-pressed={id === view}
                onClick={() => open(id)}
              >
                <span>0{i + 1}</span>
                {rooms[id].name}
              </button>
            ))}
          </nav>
        </div>
      )}
      {chart && (
        <AtlasDialog
          start={chart}
          tick={() => sound.play("pick")}
          close={(mode, zone) => {
            showChart(null);
            if (mode && zone) {
              sound.play("confirm");
              startTrip({ mode, zone });
              open("walk");
            }
          }}
        />
      )}
      {(view === "desk" || (view === "walk" && proof === "article")) &&
        leaf &&
        (reading || !failed) && (
          <ArticleSheet
            key={leaf.entry.slug}
            leaf={leaf}
            port={failed ? null : bookPort}
            live={reading}
            sound={sound}
            close={closeArticle}
          />
        )}
      {(view === "desk" || (view === "walk" && proof === "author")) &&
        !reading &&
        (readingBio || !failed) && (
          <AuthorBook
            key={readingBio ? "live" : "proof"}
            preview={!readingBio}
            readArticle={readArticle}
            entries={originals}
            projects={portfolio}
            port={failed ? null : bookPort}
            close={closeBio}
            sound={sound}
          />
        )}
      {observing && view === "sky" && (
        <SkyDialog
          data={graph}
          host={{
            port: failed ? null : skyPort,
            failed,
            sound,
            muted,
            toggleSound,
            close: closeSky,
          }}
        />
      )}
      {lab && (
        <PhysicsLab
          port={failed ? null : labPort}
          failed={failed}
          sound={sound}
          muted={muted}
          toggleSound={toggleSound}
          close={() => setLab(false)}
        />
      )}
      {menu && (
        <LibraryDrawer
          articles={articles}
          machine={
            browsing
              ? {
                  selected,
                  extract: (index, query) => {
                    if (below && view === "walk")
                      window.dispatchEvent(
                        new CustomEvent("station-extract", { detail: index }),
                      );
                    rememberSearch(query);
                    setSelected(index);
                    setMenu(false);
                  },
                }
              : undefined
          }
          close={() => setMenu(false)}
          open={open}
        />
      )}
    </main>
  );
}
