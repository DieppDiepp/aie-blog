"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import * as T from "three";
import { createStationRenderer, StationContextError } from "./station-renderer";
import {
  loadOptions,
  saveOptions,
  displayLimit,
  portraitRatio,
  composeWalk,
  WalkMeter,
  type WalkOptions,
  type AdjustSession,
} from "./walk-options";
import { WalkOptionsPanel } from "./WalkOptionsPanel";
import { Cutaway, ModelButton, type BenchSession } from "./Cutaway";
import { exhibitFor } from "./cutaway";
import type { CutawayModel } from "./cutaway-model";
import { articlePath } from "./catalog";
import { LeafBook } from "./LeafBook";
import { piano, pianoSeat, byPiano } from "./piano-place";
import { ConcertPanel } from "./ConcertPanel";
import type { concert, prepareConcert, Program } from "./concert";
import { Thoughts, type Line } from "./aside";
import { byTable, chessSeat } from "./chess-place";
import { chessSession, type MatchControls } from "./chess-session";
import type { ChessState } from "./chess-match";
import DeskStudy from "./DeskStudy";
import { panelNames, words, type Surface } from "./attention-desk";
import type { Panel } from "./room-detail";
import { roomChoices, type RoomFocus } from "./room-actions";
import { ChessPanel } from "./ChessPanel";
import { grove, inGrove, leafOrder, type LeafSession } from "./grove";
import { readingSnapshot } from "./reading-log";
import Proximity, { actions, routeLabel, type Target } from "./Proximity";
import CrewTalk from "./CrewTalk";
import SkyTour from "./SkyTour";
import {
  scenicRate,
  scenicStart,
  ScenicIdle,
  stops,
  Tour,
  type TourSession,
} from "./tour";
import { hosts, meeting, suggestions, hostInReach, type Host } from "./crew";
import "./encounters.css";
import RadarPlate from "./RadarPlate";
import WalkControls from "./WalkControls";
import { symbols } from "./landmarks";
import Atlas from "./AtlasDialog";
import { restorePose } from "./position";
import {
  landing,
  type Site,
  type Destination,
  type Waypoint,
  type Journey,
  type Trip,
} from "./atlas";
import type { Pose } from "./movement";

import { stationLight } from "./station-light";
import { plazaProbe } from "./gloaming";
import { disposeScene } from "./parts";
import type { StationSound } from "./sound";
import type { Look } from "./look";
import type { Pavilion } from "./entry-lens";
import {
  measureInstrument,
  type InstrumentFrame,
  type InstrumentSample,
  type SkyPort,
  type BookPort,
} from "./instrument-frame";
import { type LabPort } from "./lab-scene";
import type { Leaf } from "./journal";
import type { PocketReading } from "./pocket-reading";
import { passage, contentShot, type OpenInstrument } from "./passage";
import { bindInput } from "./input";
import { radarTrail, routeBearing } from "./wayfinding";
import { projectedLabels } from "./projected-labels";
import { onLand } from "./archipelago";
import {
  Cadence,
  FrameQueue,
  MotionClock,
  PreviewClock,
  TourClock,
  previewRate,
  RenderBudget,
  WalkSubmissions,
} from "./cadence";
import ArchiveControls, { type ArchiveDisplay } from "./ArchiveControls";
import { foundryProbe } from "./foundry-light";
import { archiveReading, type ArchiveSession } from "./archive-reading";
import { archiveSource, type ArchiveKit } from "./archive-loader";
import { basement } from "./basement";
import { archiveStandby } from "./archive-standby";
import "./explore.css";
import LibraryWheel from "./LibraryWheel";
import { librarySession, type WheelControls } from "./library-session";
import type { PhotoSession } from "./viewfinder";
import { PhotoControls } from "./PhotoControls";
import type { Period } from "./daylight";
import { plaza } from "./plaza";
import { revealWalk, type LaunchScenery } from "./scenery-start";
import { prepareScenery } from "./scenery";
import { primeFirstView, primeHorizon } from "./plaza-shade";
import { rooms, siteName, zones, type Room, type Entry } from "./zones";

function panelTitle(room: Pavilion | null, tile: Surface) {
  if (room === "plaza")
    return {
      board: "Cơ cấu kệ xoay",
      notes: "Mục lục",
      code: "Bảng thư viện",
      graph: "Sơ đồ",
    }[tile];
  if (room === "lab")
    return tile === "board" ? "Mẫu ném xiên" : "Góc ném và tầm xa";
  return panelNames[tile];
}

const roomIcons = {
  exit: "M20 12H4m7-7-7 7 7 7",
  study: "M3 4h18v13H3zM1 20h22M9 8l-3 3 3 3m6-6 3 3-3 3",
  panel: "M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M12 8v8m-4-4h8",
};
type Conversation = {
  host: Host;
  picks: Entry[];
  close: () => void;
  extract: (article: Entry) => void;
};
type Props = {
  launchScenery: LaunchScenery;
  sound: StationSound;
  toggleSound: () => void;
  period: Period;
  tuneKey: React.RefObject<() => void>;
  cameraKey: React.RefObject<() => void>;
  cycleLight: () => void;
  mode: "walk" | "machine";
  direct?: ArchiveKit;
  loadingRoom: boolean;
  pavilion?: Pavilion;
  present: React.RefObject<OpenInstrument | null>;
  topicCount: number;
  onPlanet: (topic: number) => void;
  onBookReady: (port: BookPort | null) => void;
  preparePage: (side?: "author" | "article") => void;
  onSkyReady: (port: SkyPort | null) => void;
  onLabReady: (port: LabPort | null) => void;
  leaf?: Leaf;
  articles: Entry[];
  initial: number;
  trip: Trip | null;
  interruptTrip: () => void;
  onFailure: (reason: "context" | "lost" | "load") => void;
  onSelect: (index: number) => void;
  vaultMenu: (active: boolean, list?: boolean) => void;
  onVisit: (room: Room | "machine") => void;
};
export default function World(props: Props) {
  if (props.loadingRoom)
    return (
      <div role="status" className="st-loading">
        Đang tải nội thất…
      </div>
    );
  if (props.mode === "machine" && !props.direct)
    return (
      <div role="status" className="st-loading">
        Đang dựng kho…
      </div>
    );
  return <WorldSession {...props} />;
}

// Remount on a fresh canvas: a lost renderer also invalidates GPU-only
// lighting, shadow maps, and the instrument surfaces. Leave the current
// URL and article selection intact while the old scene is disposed.
function WorldSession(props: Props) {
  const { onFailure, interruptTrip } = props;
  const lastLoss = useRef(-Infinity);
  const [retry, setRetry] = useState<"context" | "lost" | null>(null);
  const [delay, setDelay] = useState(0);
  const recover = useCallback<Props["onFailure"]>(
    (reason) => {
      if (reason === "lost") {
        interruptTrip();
        const now = performance.now();
        if (now - lastLoss.current < 30000) return onFailure("lost");
        lastLoss.current = now;
        setRetry("lost");
        setDelay(700);
      } else if (reason === "context" && retry !== "context") {
        // A GPU restart may outlive the first attempt on the new canvas.
        setRetry("context");
        setDelay(retry === "lost" ? 1600 : 900);
      } else {
        onFailure(reason);
      }
    },
    [interruptTrip, onFailure, retry],
  );
  useEffect(() => {
    if (!delay) return;
    let timer: number | undefined;
    function schedule() {
      window.clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(() => setDelay(0), delay);
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [delay]);
  if (delay)
    return (
      <div className="st-loading" role="status">
        Đang kết nối lại đồ họa 3D…
      </div>
    );
  return (
    <MountedWorld {...props} basicOnly={retry !== null} onFailure={recover} />
  );
}
function MountedWorld({
  basicOnly,
  launchScenery,
  sound,
  toggleSound,
  period,
  tuneKey,
  cameraKey,
  cycleLight,
  mode,
  direct,
  pavilion,
  present,
  topicCount,
  onPlanet,
  onBookReady,
  preparePage,
  onSkyReady,
  onLabReady,
  leaf: page,
  articles,
  initial,
  trip,
  onSelect,
  onFailure,
  onVisit,
  vaultMenu,
}: Props & { basicOnly: boolean }) {
  const [depth, setDepth] = useState<"deck" | "flight" | "slots" | "book">(
    "deck",
  );
  const [slot, setSlot] = useState(0);
  const shaft = useRef({
    enter: (_list: boolean) => {},
    leave: () => {},
    browse: () => {},
    step: (_delta: number) => {},
    take: () => {},
  });
  const [tourSession, setTourSession] = useState<TourSession | null>(null);
  const scenicKey = useRef<() => void>(() => {});
  const lightKey = useRef(cycleLight);
  useLayoutEffect(() => {
    lightKey.current = cycleLight;
  }, [cycleLight]);
  const [framing, setFraming] = useState<PhotoSession | null>(null);
  const [map, setMap] = useState<{
    pose: Pose;
    start: Site | Waypoint;
    stop?: () => void;
  } | null>(null);
  const showMap = useRef(() => {});
  const closeMap = useRef<(mode?: Journey, site?: Destination) => void>(
    () => {},
  );
  const lastPeriod = useRef(period);
  const illuminate = useRef<(value: Period) => void>(() => {});
  useLayoutEffect(() => {
    lastPeriod.current = period;
    illuminate.current(period);
  }, [period]);
  const [index, setIndex] = useState(initial);
  const [indoor, setIndoor] = useState<Pavilion | null>(null);
  const [inRoom, setInRoom] = useState(false);
  const [roomFocus, setRoomFocus] = useState<RoomFocus>();
  const [detailTile, setDetailTile] = useState<Surface | null>(null);
  const detailLabel = detailTile ? panelTitle(indoor, detailTile) : "";
  const [studyRow, setStudyRow] = useState(0);
  const entryway = useRef({
    go: (_id: Pavilion) => {},
    leave: () => {},
    use: (_i: number) => {},
    step: (_delta: number) => {},
    query: (_index: number) => {},
    hit: (_x: number, _y: number): number | undefined => undefined,
  });
  const [program, setProgram] = useState<Program | null>(null);
  const chair = useRef(() => {});
  const subtitle = useRef<HTMLDivElement>(null);
  const [chess, setChess] = useState<{
    side: "w" | "b";
    controls: MatchControls;
  } | null>(null);
  const [match, setMatch] = useState<ChessState | null>(null);
  const [chessFailed, setChessFailed] = useState(false);
  const sitDown = useRef<(_side: "w" | "b") => void>(() => {});
  const [near, setNear] = useState<Target | null>(null);
  const [adjust, setAdjust] = useState<AdjustSession | null>(null);
  const [noticeText, setNoticeText] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [waitingRoom, setWaitingRoom] = useState(false);
  const [bench, setBench] = useState<BenchSession | null>(null);
  const openBench = useRef(() => {});
  const [leaf, setLeaf] = useState<LeafSession | null>(null);
  const wheel = useRef<WheelControls | null>(null);
  const [volume, setVolume] = useState<number | null>(null);
  const pickLeaf = useRef(() => {});
  const [talk, setTalk] = useState<Conversation | null>(null);
  const meet = useRef<(host: Host, option: number) => void>(() => {});
  const [look, setLook] = useState<Look>("free");
  const [choice, setChoice] = useState(0);
  const selectedAction = useRef(0);
  const jump = useRef(() => {});
  const jumpKey = useRef<HTMLButtonElement>(null);
  const dash = useRef(() => {});
  const archiveZoom = useRef<(factor: number) => void>(() => {});
  const percentage = useRef<HTMLSpanElement>(null);
  const zoomReadout = useRef<HTMLOutputElement>(null);
  const dashKey = useRef<HTMLButtonElement>(null);
  const joystick = useRef<HTMLDivElement>(null);
  const approach = useRef<(room: Room) => void>(() => {});
  const [destination, setDestination] = useState<Destination | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const guidance = useRef<HTMLButtonElement>(null);
  const distanceReadout = useRef<HTMLSpanElement>(null);
  const radarPath = useRef<SVGPolylineElement>(null);
  const stopRoute = useRef(() => {});
  const reset = useRef(() => {});
  const pins = useRef<HTMLDivElement>(null);
  const selection = useRef(initial);
  const replay = useRef<(userReplay?: boolean) => void>(() => {});
  const seek = useRef<(ms: number) => void>(() => {});
  const toggle = useRef(() => {});
  const display = useRef<ArchiveDisplay>(null);
  const pocketKey = useRef(() => {});
  const [issue, setIssue] = useState<
    (Omit<ArchiveSession, "port"> & { shot: PocketReading }) | null
  >(null);
  const [copy, setCopy] = useState<ArchiveSession | null>(null);
  const readKey = useRef<() => boolean>(() => false);
  const redraw = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    // Reduced motion can finish extraction before the new HUD mounts.
    if (depth === "book") redraw.current();
  }, [depth]);
  // The public feed appends to the static list. Resolve selections against
  // its latest value without releasing pointer lock or rebuilding WebGL.
  const rack = useRef(articles);
  useLayoutEffect(() => {
    rack.current = articles;
    wheel.current?.sync();
  }, [articles]);
  // The drawer can request a different slot while the existing scene is
  // suspended. Keep the WebGL context, view and arm pose for the handoff.
  useLayoutEffect(() => {
    if (initial === selection.current) return;
    selection.current = initial;
    setIndex(initial);
    replay.current();
  }, [initial]);
  const entry = articles[index];
  const walking = mode === "walk";
  const displayRoom = useRef(pavilion);
  const journalPage = useRef(page);
  const instrument = useRef<{
    show: (room?: Pavilion) => void;
    page: (next: Leaf) => void;
    rotate: (dx: number, dy: number) => void;
    hit: (x: number, y: number) => void;
  } | null>(null);
  useLayoutEffect(() => {
    displayRoom.current = pavilion;
    instrument.current?.show(pavilion);
  }, [pavilion]);
  useLayoutEffect(() => {
    journalPage.current = page;
    if (page) instrument.current?.page(page);
  }, [page]);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    distance: number;
  } | null>(null);
  type RoomChoice = number | "article" | "author";
  const cross = useRef<(id: Pavilion, choice?: RoomChoice) => void>(() => {});
  function interact(room: Target, option: number) {
    if (room === "piano") return option ? cameraKey.current() : chair.current();
    if (room === "chess") return sitDown.current(option ? "b" : "w");
    if (room === "grove")
      return option ? cameraKey.current() : pickLeaf.current();
    if (typeof room !== "string") return meet.current(room, option);
    sound.play("confirm");
    if (room === "home") return onVisit(room);
    if (room === "core")
      return rack.current.length
        ? shaft.current.enter(option === 1)
        : onVisit(room);
    if (option === 0) return entryway.current.go(room);
    window.location.assign(actions[room][2]);
  }
  function choose(i: number) {
    const count = rack.current.length;
    selection.current = (i + count) % count;
    setIndex(selection.current);
    onSelect(selection.current);
    replay.current();
  }
  useEffect(() => {
    const el = canvas.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = createStationRenderer(el, walking, basicOnly);
    } catch (error) {
      if (error instanceof StationContextError) {
        console.warn("Station WebGL 2 context unavailable", error);
        onFailure("context");
      } else {
        console.error("Station renderer initialization failed", error);
        onFailure("load");
      }
      return;
    }
    if (walking) {
      renderer.toneMapping = T.NeutralToneMapping;
      renderer.toneMappingExposure = 1.03;
    } else {
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
    }
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(
        walking ? 53 : 39,
        1,
        0.1,
        walking ? 300 : 200,
      );
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const low = matchMedia("(pointer:coarse)").matches;
    const saveData = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection?.saveData;
    const prefs = loadOptions();
    sound.musicTheme = prefs.musicTheme;
    sound.musicVolume = prefs.musicVolume;
    sound.pianoVolume = prefs.pianoVolume;
    let limits = displayLimit(prefs.quality, low);
    let fitting: import("./model-stand").StageFrame | null = null;
    let tuning = false,
      tapRoute = false,
      notice = 0;
    function showLabels() {
      el.parentElement!.dataset.framing = prefs.framing;
      el.parentElement!.dataset.avatar = "female";
      el.parentElement!.dataset.tap = prefs.tap ? "on" : "off";
      el.parentElement!.dataset.labels = prefs.labels ? "on" : "off";
    }
    if (walking) showLabels();
    let width = 1,
      height = 1,
      lastCooldown = 0,
      lastReserve = 2,
      lastBurst = 0,
      lastDance = 0,
      boosted = false;
    const budget = new RenderBudget();
    const cadence = new Cadence();
    const actionClock = new MotionClock();
    const meter = walking ? new WalkMeter() : null;
    const stationary = walking ? new WalkMeter() : null;
    let stillFrame: number | undefined;
    let movingFrame: number | undefined;
    const gl = renderer.getContext();
    const primeWalk = walking && !basicOnly && !pavilion;
    const outdoors = walking ? new WalkSubmissions(gl, primeWalk) : null;
    if (walking) revealWalk(scene, el.parentElement!);
    const frames = new FrameQueue((now) => {
      // A driver reset makes shader creation return null immediately, but
      // webglcontextlost is queued and can arrive after the next frame.
      if (gl.isContextLost()) return;
      try {
        draw(now);
      } catch (error) {
        // Let the loss listener handle a reset during a draw. Real shader
        // and application errors must still reach the caller.
        if (!gl.isContextLost()) throw error;
      }
    }, window);
    let last = 0;
    let dirty = true,
      current: Target | null = null;
    let talking: Host | null = null;
    const labels = Array.from(
      pins.current?.children || [],
    ) as HTMLButtonElement[];
    const speech = Array.from(
      el.parentElement!.querySelectorAll<HTMLButtonElement>(".st-speech"),
    );
    const markers = projectedLabels(camera, labels, speech, marker.current);
    const previousView = new T.Matrix4();
    let labelsDirty = true,
      lastLift = 0,
      lastFov = 0;
    // Paint the high resolution sky and foliage in parallel with the
    // reflection probe and mesh bake. No worker is started on the home
    // page or for the separate machine view.
    const scenery = walking ? prepareScenery(launchScenery, wake) : undefined;
    const light = stationLight(renderer, walking ? plazaProbe() : foundryProbe());
    scene.environment = light.texture;
    scene.environmentIntensity = walking ? 0.52 : 1.05;
    if (!walking) scene.add(new T.HemisphereLight(0xfff7ef, 0x8597ac, 0.55));
    const thoughts = new Thoughts();
    const say = (key: Line) => sound.speak(key, prefs.voice);
    if (walking)
      sound.captionChange = (text) => {
        if (subtitle.current) subtitle.current.textContent = text;
        // A clip can finish decoding after an instant entry has parked.
        if (!reduce && room && frames.sleeping && !exhibit) wake();
      };
    const city = walking
      ? plaza(
          scene,
          camera,
          restorePose(),
          lastPeriod.current,
          prefs,
          renderer,
          low,
          wake,
          () => {
            if (!stage?.active) sound.play("whale");
          },
          topicCount,
          scenery,
          scenery
            ? () => new Worker(new URL("./pavilion.worker.ts", import.meta.url))
            : undefined,
          {
            entries: () => rack.current,
            journal: () => journalPage.current,
          },
        )
      : null;
    if (primeWalk) primeFirstView(scene, camera);
    let pocket: PocketReading | null = null;
    let opening: AbortController | null = null;
    let stage: ReturnType<typeof concert> | undefined;
    let pianoBuild: ReturnType<typeof prepareConcert> | undefined;
    let pending = false,
      ended = false,
      retryAt = 0;
    function approachPiano(now: number, lensOnly = false) {
      if (!city || stage) return;
      if (pianoBuild && !lensOnly) {
        const { x, z } = city.walker.pose;
        if ((x - piano.x) ** 2 + (z - piano.z) ** 2 < 8 ** 2)
          pianoBuild.advance(performance.now() + 1.5);
      }
      if (
        pending ||
        now < retryAt ||
        !city.instrument.nearby(lensOnly ? undefined : city.walker)
      )
        return;
      pending = true;
      void import("./concert")
        .then((mod) => {
          if (ended) return;
          return new Promise<void>((resolve, reject) => {
            pianoBuild = mod.prepareConcert(
              [
                scene,
                city,
                camera,
                sound,
                wake,
                typeof Worker !== "undefined"
                  ? () =>
                      new Worker(new URL("./piano.worker.ts", import.meta.url))
                  : undefined,
              ],
              (result) => {
                if (result) {
                  stage = result;
                  // Queue all three links together once the off-scene
                  // build finishes. The walking loop drains them before
                  // switching the case, inlay and keybed into the view.
                  const read =
                    primeWalk &&
                    !reduce &&
                    !lensOnly &&
                    outdoors?.hasFrame &&
                    !byPiano(city.walker.pose, true)
                      ? primeHorizon(
                          renderer,
                          scene,
                          camera,
                          stage.instrument.children,
                        )
                      : undefined;
                  city.instrument.bind(stage.instrument, read);
                  wake();
                }
                resolve();
              },
              reject,
            );
          });
        })
        .catch(() => {
          retryAt = performance.now() + 15000;
          if (!ended && byPiano(city.walker.pose))
            showNotice("Chưa tải được đàn. Hãy thử lại sau ít phút.");
        })
        .finally(() => {
          pianoBuild = undefined;
          pending = false;
        });
    }
    const chessboard = city
      ? chessSession(scene, camera, sound, wake, setMatch, setChessFailed)
      : null;
    if (city && chessboard) city.sunlight.castStatic(chessboard.caster);
    illuminate.current = (value) => {
      if (!city) return;
      city.daylight.choose(value);
      wake();
    };
    let room: ReturnType<NonNullable<typeof city>["visitRoom"]> | null = null;
    let entered = false;
    let suggested: RoomFocus;
    // The slider is live. Persist it once on exit, never while dragging.
    function rememberPiano() {
      if (!stage || prefs.pianoVolume === sound.pianoVolume) return;
      prefs.pianoVolume = sound.pianoVolume;
      saveOptions(prefs);
    }
    function preserve() {
      if (stage?.active) rememberPiano();
      if (city)
        try {
          sessionStorage.setItem(
            "aie.pose",
            JSON.stringify(room?.path.outside ?? city.walker.pose),
          );
        } catch {}
    }
    window.addEventListener("pagehide", preserve);
    let requested: Destination | null = null;
    stopRoute.current = () => {
      city?.releaseRoute();
      city?.walker.cancelRoute();
      requested = null;
      setDestination(null);
      wake();
    };
    reset.current = () => {
      if (room) return entryway.current.leave();
      if (machine) {
        machine.view.reset();
        if (percentage.current) percentage.current.textContent = "100%";
        wake();
        return;
      }
      city?.reset();
      if (zoomReadout.current) zoomReadout.current.hidden = true;
      stopRoute.current();
    };
    jump.current = () => {
      if (!city || room || paused || pocket || atlasOpen || !city.walker.jump())
        return;
      sound.play("jump");
      wake();
    };
    function canAct() {
      return !(
        pocket ||
        stage?.active ||
        chessboard?.active ||
        paused ||
        atlasOpen ||
        photo ||
        talking ||
        tuning ||
        excursion ||
        specimen ||
        blocked() ||
        document.hidden
      );
    }
    function dance() {
      if (city && !room && canAct() && city.walker.danceStep()) wake();
    }
    dash.current = () => {
      if (city && !room && canAct() && city.walker.dash()) {
        wake();
        requested = null;
        setDestination(null);
      }
    };
    const drawTrail = radarTrail();
    const radarPanel = marker.current?.closest<HTMLElement>(".st-radar");
    function measureRadar() {
      if (!radarPanel) return;
      markers.radarLeft = radarPanel.offsetLeft;
      markers.radarBottom = radarPanel.offsetTop + radarPanel.offsetHeight;
      labelsDirty = true;
      wake();
    }
    approach.current = (id) => {
      if (!city) return;
      if (current === id) {
        interact(id, 0);
        return;
      }
      const next = zones.find((zone) => zone.id === id);
      if (next) travel({ mode: "walk", zone: next });
    };
    let lower: ReturnType<typeof basement> | null = null;
    const standby =
      city &&
      !saveData &&
      typeof requestIdleCallback === "function" &&
      typeof cancelIdleCallback === "function"
        ? archiveStandby(
            sound,
            () => rack.current,
            wake,
            () =>
              canAct() &&
              !room &&
              !lower &&
              !exhibit &&
              document.hasFocus() &&
              !city.moving() &&
              !!rack.current.length,
            archiveSource,
            undefined,
            renderer,
          )
        : undefined;
    let listRequested = false;
    let modeBelow: "deck" | "flight" | "slots" | "book" = "deck";
    function changeDepth(next: typeof modeBelow) {
      modeBelow = next;
      setDepth(next);
    }
    let machine = walking
      ? null
      : direct!.archive(
          scene,
          camera,
          sound,
          (i) => rack.current[i],
          wake,
          () => rack.current.length,
        );
    let lastStep = 0;
    let held = "";
    let photo: PhotoSession | null = null;
    let excursion: Tour | null = null;
    const tourClock = new TourClock();
    const inactivity = new ScenicIdle();
    const interruptions = [
      "keydown",
      "pointerdown",
      "pointermove",
      "wheel",
      "blur",
      "visibilitychange",
    ] as const;
    function watchIdle(enabled: boolean) {
      inactivity.reset();
      if (!city || reduce) return;
      for (const event of interruptions) {
        if (enabled)
          window.addEventListener(event, inactivity.reset, {
            capture: true,
            passive: true,
          });
        else window.removeEventListener(event, inactivity.reset, true);
      }
    }
    watchIdle(prefs.autoScenic);
    let onBench = false;
    let study: CutawayModel | null = null;
    let specimen: ReturnType<ReturnType<typeof plaza>["inspectLeaf"]> | null =
      null;
    let queuedPhoto = false;
    let shutter: ((blob: Blob | null) => void) | null = null;
    function resizeBuffer() {
      const portrait =
        fitting || (photo && "subject" in photo.view && photo.view.portrait);
      const ratio =
        portrait && prefs.quality !== "light"
          ? portraitRatio(width, height, devicePixelRatio)
          : photo
            ? Math.min(
                1.75,
                devicePixelRatio,
                Math.sqrt(2200000 / (width * height)),
              )
            : budget.ratio(
                width,
                height,
                devicePixelRatio,
                walking ? limits.cap : low ? 1 : 1.5,
                walking ? limits.pixels : 2400000,
              );
      // Resizing clears the drawing buffer, even when the size is unchanged.
      if (
        el.width !== Math.floor(width * ratio) ||
        el.height !== Math.floor(height * ratio) ||
        renderer.getPixelRatio() !== ratio
      )
        renderer.setDrawingBufferSize(width, height, ratio);
    }
    function resize() {
      labelsDirty = true;
      measureRadar();
      const w = (width = Math.max(1, el.clientWidth));
      const h = (height = Math.max(1, el.clientHeight));
      markers.width = w;
      markers.height = h;
      // Resizing clears the canvas. The new viewport needs an immediate paint.
      outdoors?.reset();
      resizeBuffer();
      if (shown === "lab" || shown === "sky" || shown === "desk")
        pane = measureInstrument(el);
      if (shown === "desk") paperPane = measureInstrument(el, true);
      if (walking) composeWalk(camera, prefs.framing, w, h);
      else {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      wake();
    }
    let atlasOpen = false,
      restoreMouse = false;
    let legLength = 0,
      lastBearing = -1,
      lastProgress = -1;
    let guiding = false;
    function trackRoute() {
      legLength = city?.walker.remaining ?? 0;
      lastBearing = lastProgress = -1;
    }
    let roomChoice: RoomChoice | undefined;
    let crossing: ReturnType<typeof passage> | null = null;
    let exhibit: ReturnType<ReturnType<typeof plaza>["enter"]> | null = null;
    let shown: Pavilion | undefined;
    let rackCue = false,
      latchStep = 0;
    const preview = new PreviewClock();
    let pane: InstrumentFrame | undefined;
    let paperPane: InstrumentFrame | undefined;
    function sampleFrame(sample: InstrumentSample) {
      return typeof sample === "object" && "read" in sample ? paperPane : pane;
    }
    let sample: InstrumentSample | undefined;
    let folding: { start: number; last: InstrumentSample } | undefined;
    // Back and Forward can swap two dialogs while the same canvas stays
    // paused. Return the first board, then lift the newly selected one.
    let exchange:
      | { from: InstrumentSample; start: number; printed: boolean }
      | undefined;
    function endExchange() {
      if (!exchange) return;
      exchange = undefined;
      if (el.parentElement) delete el.parentElement.dataset.binding;
    }
    const portfolio: BookPort = {
      imprint(page, turning) {
        exhibit?.imprint?.(page, turning);
      },
      draw(pose) {
        if (shown !== "desk" || !el.isConnected) return;
        if (
          typeof sample === "object" &&
          "turn" in sample &&
          "read" in pose !== "read" in sample
        ) {
          endExchange();
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
            exchange = {
              from: sample,
              start: performance.now(),
              printed: false,
            };
            el.parentElement!.dataset.binding = "true";
            sound.play("leaf");
          }
        }
        sample = pose;
        wake();
      },
    };
    const telescope: SkyPort = {
      draw(position) {
        if (shown !== "sky" || !el.isConnected) return;
        sample = position;
        // Graph paints the labels in a rAF already. Paint the same pose in
        // that frame, rather than advancing the globe one refresh later.
        if (paused && exhibit?.layer && !document.hidden && !scenery?.wait()) {
          beforePaint(0, false);
          const view = exhibit.render(1, 0, true, 1, false, pane, position);
          exhibit.layer.draw(renderer, view);
        } else wake();
      },
    };
    const bench: LabPort = {
      get reference() {
        return exhibit?.reference;
      },
      draw(next) {
        if (shown !== "lab" || !el.isConnected) return;
        sample = next;
        wake();
      },
    };
    let fromPlaza = false;
    let showing: ReturnType<typeof contentShot> | null = null;
    function clearShot() {
      showing?.dispose();
      showing = null;
      preview.reset();
    }
    function release() {
      clearShot();
      sound.silence();
      wake();
    }
    function retract() {
      clearShot();
      fromPlaza = false;
      endExchange();
      folding = sample = pane = undefined;
      crossing?.dispose();
      if (typeof roomChoice === "string") preparePage();
      roomChoice = undefined;
      crossing = null;
      exhibit?.dispose();
      exhibit = null;
      shown = undefined;
      last = 0;
      labelsDirty = true;
    }
    function undoRoom() {
      if (!room) return;
      wheel.current = null;
      setVolume(null);
      room.dispose();
      if (zoomReadout.current) zoomReadout.current.hidden = true;
      el.removeAttribute("data-detail");
      setDetailTile(null);
      room = null;
      setIndoor(null);
      setWaitingRoom(false);
      setInRoom(false);
      suggested = undefined;
      setRoomFocus(undefined);
      entered = false;
      labelsDirty = true;
      selectedAction.current = 0;
      setChoice(0);
      last = 0;
    }
    function inspectPanel(panel?: Panel) {
      if (!city || !room?.detail || room.detail.active) return;
      const target = panel ?? room.detail.laptop;
      if (!target) return;
      input.suspend();
      city.walker.stop();
      el.removeAttribute("data-detail");
      room.detail.open(target);
      setDetailTile(target.tile);
      setStudyRow(room.detail.row);
      sound.play("slide");
      wake();
    }
    const studyPoint = new T.Vector2();
    entryway.current = {
      hit(x, y) {
        return room?.detail?.word(studyPoint.set(x, y));
      },
      step(delta) {
        if (!room?.detail || exhibit || !canAct()) return;
        const next = room.detail.step(delta);
        if (!next) return;
        setDetailTile(next.tile);
        sound.play("slide");
        wake();
      },
      query(index) {
        if (!room?.detail || exhibit || !canAct() || room.detail.row === index)
          return;
        if (room.detail.query(index)) {
          setStudyRow(room.detail.row);
          sound.play("pick");
          wake();
        }
      },
      go(id) {
        if (!city || room || exhibit || lower || !canAct()) return;
        input.suspend();
        city.walker.stop();
        preserve();
        standby?.dispose();
        city.notice(id);
        room = city.visitRoom(
          id,
          journalPage.current,
          () => rack.current,
          sound,
        );
        if (zoomReadout.current) zoomReadout.current.hidden = true;
        setIndoor(id);
        selectedAction.current = 0;
        setChoice(0);
        sound.play("slide");
        wake();
      },
      leave() {
        if (!room || exhibit) return;
        if (room.library?.active) return wheel.current?.close();
        if (room.detail?.active) {
          room.detail.close();
          wake();
          return;
        }
        input.suspend();
        room.path.exit();
        setInRoom(false);
        entered = false;
        sound.play("retract");
        wake();
      },
      use(i) {
        if (!room?.path.inside || exhibit || !canAct()) return;
        const id = room.path.site.id;
        if (room.detail?.active) {
          if (id !== "lab") return entryway.current.leave();
          if (room.detail.panelView) cross.current(id);
          return;
        }
        if (id === "core") return;
        const action = roomChoices(id, suggested)[i];
        if (action === "exit") return entryway.current.leave();
        if (action === "study") return inspectPanel();
        if (typeof action === "object") return inspectPanel(action);
        if (room.library && rack.current.length) return openLibrary();
        cross.current(id);
      },
    };
    function openLibrary(offset?: number) {
      if (!city || !wheel.current?.open(offset)) return;
      input.suspend();
      city.walker.stop();
      el.removeAttribute("data-detail");
      last = 0;
    }
    function choosePage(action: "primary" | "author" | "article") {
      root
        .querySelector<HTMLElement>(
          action === "article" ? ".st-journal-page" : ".st-actions .st-main",
        )
        ?.click();
    }
    function arrive(destination: Pavilion) {
      const chosen = roomChoice;
      roomChoice = undefined;
      flushSync(() => {
        if (typeof chosen === "string") preparePage();
        onVisit(destination);
      });
      if (destination === "sky" && typeof chosen === "number") onPlanet(chosen);
      if (destination === "desk" && typeof chosen === "string")
        choosePage(chosen);
    }
    cross.current = (id, choice) => {
      if (!city || exhibit || !canAct()) return;
      roomChoice = choice;
      const captured = input.suspend();
      city.walker.stop();
      preserve();
      exhibit = city.enter(id, journalPage.current, topicCount);
      shown = id;
      fromPlaza = true;
      rackCue = false;
      latchStep = 0;
      last = 0;
      if (reduce) {
        beforePaint(0, false);
        renderer.render(scene, exhibit.render(1, 0, true));
        arrive(id);
        return;
      }
      // Typeset the selected side while the stand rises, so the first
      // close-up can imprint the actual text before unfolding the sheet.
      if (typeof choice === "string") preparePage(choice);
      sound.play("slide");
      crossing = passage(el, id, () => {
        retract();
        sound.silence();
        if (captured && document.hasFocus()) input.restore();
        wake();
      });
      wake();
    };
    let targetTopic: number | undefined;
    present.current = (id, action, commit, topic) => {
      if (showing || crossing) return true;
      if (
        !exhibit ||
        shown !== id ||
        paused ||
        document.hidden ||
        (action === "return" && !fromPlaza) ||
        matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        return false;
      folding = undefined;
      sound.play(
        action === "return"
          ? "retract"
          : id === "desk"
            ? "leaf"
            : id === "lab"
              ? "toss"
              : "slide",
      );
      targetTopic = topic;
      last = 0;
      showing = contentShot(el, id, action, commit, release);
      wake();
      return true;
    };
    const controller = {
      page(next: Leaf) {
        if (!exhibit || shown !== "desk") return;
        if (
          exhibit.change(
            next,
            paused || matchMedia("(prefers-reduced-motion: reduce)").matches,
          )
        )
          sound.play("leaf");
        wake();
      },
      show(id?: Pavilion) {
        if (!city) return;
        if (id !== shown) {
          retract();
          if (room && id && (id !== room.path.site.id || room.library?.active))
            undoRoom();
          if (id) {
            input.suspend();
            city.walker.stop();
            exhibit = city.enter(id, journalPage.current, topicCount);
            shown = id;
          }
        }
        pane =
          id === "lab" || id === "sky" || id === "desk"
            ? measureInstrument(el)
            : undefined;
        paperPane = id === "desk" ? measureInstrument(el, true) : undefined;
        onLabReady(id === "lab" ? bench : null);
        onBookReady(id === "desk" ? portfolio : null);
        onSkyReady(id === "sky" ? telescope : null);
        wake();
      },
      rotate(dx: number, dy: number) {
        if (!exhibit || crossing || showing || paused) return;
        exhibit.rotate(dx, dy);
        preview.rotate();
        wake();
      },
      hit(x: number, y: number) {
        if (!exhibit || crossing || showing || paused) return;
        const bounds = el.getBoundingClientRect();
        const action = exhibit.hit(
          ((x - bounds.left) * 2) / bounds.width - 1,
          1 - ((y - bounds.top) * 2) / bounds.height,
        );
        if (typeof action === "number") {
          onPlanet(action);
          return;
        }
        if (action) choosePage(action);
      },
    };
    function project(now: number, elapsed: number) {
      if (!exhibit || !shown) return;
      // Keep the transition on the walking refresh budget. Position and
      // sound cues stay on the absolute flight clock across skipped frames.
      const flight = crossing || showing || folding;
      const dt = flight
        ? cadence.tick(now, elapsed, true, reduce, prefs.quality)
        : 0;
      if (dt < 0) return frames.request();
      if (crossing) {
        const t = crossing.step(now);
        // Collar release, crosshead engagement, then final detent.
        // Never replay missed clicks after a skipped or throttled frame.
        const step = t < 0.249 ? 0 : t < 0.57 ? 1 : t < 0.914 ? 2 : 3;
        if (t < 1 && step > latchStep) sound.play("pawl");
        latchStep = step;
        if (!rackCue && t > 0.35 && t < 1) {
          sound.play("rack");
          rackCue = true;
        }
        beforePaint(cadence.motionInterval, t < 1);
        renderer.render(scene, exhibit.render(t, dt, false));
        if (t === 1) {
          crossing.dispose();
          crossing = null;
          preview.reset();
          sound.play("ready");
          // Commit the controls in this animation frame. Otherwise Escape
          // immediately after the hash update can still reach the walk handler.
          const destination = shown;
          arrive(destination);
        } else frames.request();
        return;
      }
      if (showing) {
        const t = showing.step(now);
        beforePaint(cadence.motionInterval, t < 1);
        const returning = showing.action === "return";
        const focus = returning ? 0 : T.MathUtils.smoothstep(t, 0, 1);
        const view = exhibit.render(
          returning ? 1 - t : 1,
          0,
          true,
          focus,
          showing.action === "article",
          showing.action === "article" ? paperPane : pane,
          targetTopic,
        );
        renderer.render(scene, view);
        if (t === 1) showing.finish();
        else frames.request();
        return;
      }
      if (folding) {
        // This return is cosmetic. The usual room keys work immediately.
        const focus = 1 - T.MathUtils.smoothstep(now - folding.start, 0, 540);
        if (focus > 0) {
          beforePaint(cadence.motionInterval, true);
          renderer.render(
            scene,
            exhibit.render(
              1,
              0,
              true,
              focus,
              false,
              sampleFrame(folding.last),
              folding.last,
            ),
          );
          frames.request();
          return;
        }
        folding = undefined;
        preview.reset();
      }
      const turning = exhibit.turning;
      const rate = previewRate(
        shown,
        prefs.quality,
        budget.limited,
        reduce,
        document.hasFocus(),
      );
      const seconds = preview.tick(now, dirty, turning, rate);
      if (seconds >= 0) {
        dirty = false;
        // The interval between idle poses or pointer events is not GPU load.
        beforePaint(turning ? elapsed : 0, preview.moving);
        renderer.render(scene, exhibit.render(1, seconds, reduce && !turning));
      }
      frames.defer(now, preview.wait);
    }
    // Piano, chess and the well detach walking controls. The renderer
    // must still own the loss listener while those controls are absent.
    function contextLost() {
      frames.dispose();
      outdoors?.dispose();
      preserve();
      onFailure("lost");
    }
    el.addEventListener("webglcontextlost", contextLost, { once: true });
    function scheduleWalk() {
      frames.defer(last, dirty ? 0 : cadence.wait);
    }
    function beforePaint(elapsed: number, moving: boolean) {
      if (budget.present(elapsed, moving, prefs.quality)) resizeBuffer();
    }
    // Unlike the plaza, these views stop requesting frames once docked.
    // Keep input and loader wakeups immediate, even between two fast refreshes.
    function actionDelta(elapsed: number) {
      const ms = actionClock.tick(elapsed, prefs.quality, dirty);
      if (ms < 0) frames.request();
      else dirty = false;
      return ms;
    }
    function actionPaint(_ms: number, moving: boolean) {
      beforePaint(actionClock.interval, moving);
    }
    function finishAction(moving: boolean) {
      if (moving || dirty) frames.request();
      if (!frames.pending) actionClock.park();
    }
    function walkDelta(
      now: number,
      elapsed: number,
      active: boolean,
      focused = document.hasFocus(),
    ) {
      const live = focused && !reduce && !room;
      const dt = live
        ? cadence.tickWorld(now, elapsed, active, prefs.quality, dirty)
        : cadence.tick(
            now,
            elapsed,
            active,
            reduce,
            prefs.quality,
            focused,
            budget.limited,
            dirty,
            !room && city?.recovering,
            !room && city?.holdingDance,
            room?.expressive,
          );
      if (dt < 0) scheduleWalk();
      return dt;
    }
    function walkResolution(
      elapsed: number,
      active: boolean,
      live: boolean,
      interval: number,
    ) {
      // Keep adaptive resolution active while the open world is live.
      // A parked room can still redraw a label at reading resolution.
      const still = cadence.resting || (!!room?.detail?.active && !active);
      if (live || active || still)
        beforePaint(interval, live || active);
      else budget.sample(elapsed, false);
    }
    function draw(now: number) {
      // Only compare consecutive frames of the same kind. A skipped
      // refresh is part of the interval, a menu or another camera is not.
      const previousStill = last ? stillFrame : undefined;
      stillFrame = undefined;
      const previousMotion = last ? movingFrame : undefined;
      movingFrame = undefined;
      if (document.hidden || atlasOpen) return;
      if (scenery?.wait(basicOnly || room ? undefined : city?.prime)) return;
      city?.sunlight.prepare();
      if (
        !exhibit &&
        room?.library?.active &&
        city &&
        (!paused || reader.active)
      ) {
        const shelf = room.library;
        const ms = actionDelta(last ? now - last : 0);
        last = now;
        if (ms < 0) return;
        const dt = Math.min(0.075, ms * 0.001);
        const view = room.render(now, dt, reduce);
        actionPaint(ms, shelf.moving || city.daylight.moving);
        renderer.render(scene, view);
        wheel.current?.afterFrame();
        if (!shelf.active) {
          last = 0;
          wake();
        }
        finishAction(shelf.moving || city.daylight.moving);
        if (!frames.pending) last = 0;
        return;
      }
      if (reader.active && machine) {
        const elapsed = actionDelta(last ? now - last : 0);
        last = now;
        if (elapsed < 0) return;
        const stage = lower
          ? lower.render(now, elapsed, reduce, actionPaint)
          : machine.render(now, elapsed, reduce);
        if (!lower) {
          actionPaint(elapsed, machine.moving || machine.view.lens.moving);
          renderer.render(scene, camera);
        }
        display.current?.update(stage, machine.cycle);
        reader.afterFrame();
        finishAction(machine.moving || machine.view.lens.moving);
        return;
      }
      if (paused) {
        city?.walker.stop();
        // Only an explicit sample, resize or reappearance wakes the instrument.
        if (sample !== undefined && exhibit) {
          if (exchange) {
            const t = (now - exchange.start) / 1190;
            if (t < 1) {
              beforePaint(0, true);
              const incoming = t >= 0.36;
              if (incoming && !exchange.printed) {
                const page = root.querySelector<HTMLElement>(
                  ".paper-window .paper-frame,.book-window .book-frame",
                );
                if (page) exhibit.imprint?.(page);
                exchange.printed = true;
              }
              const pose = incoming ? sample : exchange.from;
              const progress = incoming
                ? T.MathUtils.smoothstep(t, 0.36, 1)
                : 1 - T.MathUtils.smoothstep(t, 0, 0.36);
              renderer.render(
                scene,
                exhibit.render(
                  1,
                  0,
                  true,
                  Math.min(progress, 0.99999),
                  false,
                  sampleFrame(pose),
                  pose,
                ),
              );
              frames.request();
              return;
            }
            endExchange();
          }
          beforePaint(0, false);
          const view = exhibit.render(
            1,
            0,
            true,
            1,
            false,
            sampleFrame(sample),
            sample,
          );
          if (exhibit.layer) exhibit.layer.draw(renderer, view);
          else renderer.render(scene, view);
        }
        return;
      }
      // Measure callback intervals before the walking clock combines them.
      const elapsed = last ? now - last : 0;
      last = now;
      if (pocket && city) {
        const refresh = dirty;
        const ms = actionDelta(elapsed);
        if (ms < 0) return;
        const dt = Math.min(0.075, ms * 0.001);
        const paint = pocket.advance(dt, reduce);
        if (paint || refresh) {
          city.render(paint ? dt : 0, now, reduce);
          const view = pocket.frame(camera);
          actionPaint(ms, pocket.moving);
          renderer.render(scene, view);
        }
        pocket.unfold();
        if (pocket.finished) {
          pocket = null;
          flushSync(() => setIssue(null));
          inactivity.reset();
          labelsDirty = true;
          last = 0;
          if (restoreMouse && document.hasFocus()) input.restore();
          wake();
        } else {
          finishAction(pocket.moving);
          if (!frames.pending) last = 0;
        }
        return;
      }
      if (stage?.active && city) {
        const moving = stage.moving;
        const seconds = walkDelta(now, elapsed, moving);
        if (seconds < 0) return;
        dirty = false;
        const view = stage.render(seconds, now, reduce);
        chessboard?.nearby(view);
        renderer.render(scene, view);
        if (!stage.active) {
          rememberPiano();
          setProgram(null);
          reconnect();
          labelsDirty = true;
          last = 0;
          wake();
        } else scheduleWalk();
        return;
      }
      if (chessboard?.active) {
        const ms = actionDelta(elapsed);
        if (ms < 0) return;
        const motion = chessboard.render(
          renderer,
          ms,
          width,
          height,
          reduce,
          actionPaint,
        );
        if (!chessboard.active) {
          setChess(null);
          reconnect();
          labelsDirty = true;
          last = 0;
          wake();
        } else finishAction(motion);
        return;
      }
      if (lower && !onBench) {
        const ms = actionDelta(elapsed);
        if (ms < 0) return;
        const heldForKit = lower.waiting;
        const stage = lower.render(now, ms, reduce, actionPaint);
        if (heldForKit !== lower.waiting) setWaiting(lower.waiting);
        if (lower.waiting) last = 0;
        if (lower.outside) {
          if (lower.failed)
            showNotice(
              "Chưa tải được kho. Đến gần giếng và nhấn F để thử lại.",
            );
          lower.dispose();
          lower = null;
          machine = null;
          changeDepth("deck");
          vaultMenu(false);
          reconnect();
          city?.compose(null);
          labelsDirty = true;
          last = 0;
          wake();
          return;
        }
        if (!lower.moving && modeBelow === "flight") {
          changeDepth("slots");
          reconnect();
          sound.play("ready");
          if (listRequested) vaultMenu(true, true);
        }
        machine = lower.machine;
        if (machine?.browsing) {
          if (lastFocus !== machine.focused) {
            lastFocus = machine.focused;
            setSlot(lastFocus);
          }
        } else if (machine) {
          display.current?.update(stage, machine.cycle);
        }
        finishAction(
          (lower.moving && !lower.waiting) ||
            !!machine?.moving ||
            !!machine?.view.lens.moving,
        );
        return;
      }
      if (exhibit) return project(now, elapsed);
      if (room && city) {
        const readingPanel = room.detail?.active;
        const dt = walkDelta(now, elapsed, room.moving);
        if (dt < 0) return;
        walkResolution(elapsed, room.moving, false, cadence.motionInterval);
        dirty = false;
        const held = room.path.waiting;
        const view = room.render(now, Math.min(dt, 0.075), reduce);
        if (held !== room.path.waiting) setWaitingRoom(room.path.waiting);
        if (room.library && !wheel.current)
          wheel.current = librarySession(
            room.library,
            el,
            reader,
            canAct,
            setVolume,
            (cue) => sound.play(cue),
          );
        // Resolve the last indoor frame at reading detail before sleep.
        const still = (room.detail?.active || room.path.inside) && !room.moving;
        if (still && prefs.quality !== "light" && budget.settle(true))
          resizeBuffer();
        // A direct visit can leave the full set behind the window at
        // island distance without ever ticking the outdoor camera.
        chessboard?.nearby(view, false, city.walker.pose);
        renderer.render(scene, view);
        if (readingPanel && !room.detail?.active) {
          setDetailTile(null);
          el.focus({ preventScroll: true });
        }
        // The loader, Esc and resize all wake a parked entrance. Don't
        // measure a network delay as GPU pressure or camera travel.
        if (
          !room.expressive &&
          (still || (room.path.waiting && !city.daylight.moving))
        )
          cadence.park();
        if (room.path.finished) {
          if (room.failed)
            showNotice("Chưa tải được nội thất. Nhấn F để thử lại.");
          undoRoom();
        } else if (room.path.inside) {
          if (!entered) {
            city.walker.stop();
            entered = true;
            setInRoom(true);
            showNotice(
              window.matchMedia("(pointer: coarse)").matches
                ? prefs.tap
                  ? "Chạm sàn để đi · Kéo để nhìn · Chụm hai ngón để thu phóng"
                  : "Dùng cần để đi · Kéo để nhìn · Chụm hai ngón để thu phóng"
                : "WASD để đi · F tương tác · Q đổi lựa chọn · + / − thu phóng",
            );
            sound.play("ready");
            // A quick F can beat the outdoor proximity remark. Both paths
            // use the same per-line cooldown, including repeat visits.
            say(room.path.site.id);
          }
          const next =
            room.path.nearDoor && !room.path.facingDesk
              ? "exit"
              : room.detail?.nearby(city.walker.pose, suggested);
          if (suggested !== next) {
            suggested = next;
            setRoomFocus(next);
            selectedAction.current = 0;
            setChoice(0);
          }
        }
        const step = Math.floor(city.walker.stride / Math.PI);
        if (step !== lastStep && city.walker.speed > 0.4 && room)
          sound.step(room.footing(step), step, city.walker.speed);
        lastStep = step;
        scheduleWalk();
        return;
      }
      if (tuning && city) {
        if (fitting) {
          frames.defer(now, fitting(renderer, now));
          return;
        }
        renderer.render(scene, camera);
        updateLabels(city.walker.pose);
        return;
      }
      if (onBench) {
        if (study) {
          const active = study.advance(elapsed * 0.001, reduce);
          renderer.render(study.scene, study.camera);
          if (active) frames.request();
        }
        return;
      }
      if (specimen) {
        const dt = Math.max(0, Math.min(0.1, elapsed * 0.001));
        const view = specimen.render(camera.aspect, dt, reduce);
        beforePaint(elapsed, specimen.moving);
        renderer.render(scene, view);
        if (specimen.moving) frames.request();
        return;
      }
      if (excursion && city) {
        const focused = document.hasFocus();
        const playing = excursion.snapshot().playing;
        const rate = excursion.scenic
          ? scenicRate(
              playing,
              focused,
              low || prefs.quality === "light" || budget.limited,
            )
          : 0;
        const continuous =
          focused &&
          ((!excursion.scenic && playing) ||
            excursion.lens.moving ||
            city.daylight.moving);
        const dt = tourClock.tick(
          now,
          elapsed,
          prefs.quality,
          dirty,
          continuous,
          rate,
        );
        if (dt >= 0) {
          dirty = false;
          if (excursion.advance(dt) && !excursion.scenic) sound.play("station");
          beforePaint(tourClock.interval, tourClock.moving);
          const view = city.ride(excursion, dt, reduce);
          // The traveller can still be beside the table during the flight.
          // Only the active lens controls detail. Keep the carvings warm.
          chessboard?.nearby(view);
          renderer.render(scene, view);
          approachPiano(now, true);
        }
        frames.defer(now, tourClock.wait);
        return;
      }
      if (talking && city) {
        beforePaint(0, false);
        renderer.render(scene, city.portrait(talking, height));
        return;
      }
      if (photo) {
        // Compose with the current scene and a separate lens. Capture the
        // buffer before the browser releases it to the compositor.
        if (city && "subject" in photo.view) {
          city.daylight.advance(Math.min(0.1, elapsed * 0.001), reduce);
          const view = city.compose(photo.view);
          chessboard?.nearby(view, true);
          renderer.render(scene, view);
          approachPiano(now, true);
        } else if (machine && "time" in photo.view) {
          machine.render(now, elapsed, reduce, photo.view);
          renderer.render(scene, camera);
        }
        if (shutter && !city?.daylight.moving) {
          const done = shutter;
          shutter = null;
          sound.play("confirm");
          try {
            el.toBlob(done, "image/png");
          } catch {
            done(null);
          }
        }
        if (city?.daylight.moving) frames.request();
        return;
      }
      const active = city ? city.moving() : !!machine?.cycle.playing;
      const focused = !!city && document.hasFocus();
      if (
        city &&
        prefs.autoScenic &&
        !reduce &&
        inactivity.ready(
          now,
          focused &&
            !active &&
            !city.walker.keys.size &&
            !city.walker.stick.x &&
            !city.walker.stick.z &&
            !city.walker.goal &&
            !queuedPhoto,
        ) &&
        startScenic()
      ) {
        return;
      }
      let dt = city ? walkDelta(now, elapsed, active, focused) : 0;
      if (dt < 0) {
        movingFrame = previousMotion;
        stillFrame = previousStill;
        return;
      }
      if (city && outdoors) {
        // An entry or return from a different camera starts a new run.
        if (!elapsed) outdoors.reset();
        const live = focused && !reduce;
        const ambient = live && !active && !dirty;
        const submit = outdoors.begin(now, cadence.motionInterval, ambient);
        dt = outdoors.step(dt, ambient);
        if (dt < 0) {
          movingFrame = previousMotion;
          stillFrame = previousStill;
          frames.request();
          return;
        }
        if (submit) {
          if (primeWalk) city.cacheOutdoor(outdoors, chessboard);
          walkResolution(elapsed, active, live, outdoors.interval);
        }
        dirty = false;
        city.reaction.voice = sound.phrase;
        const zone = city.render(dt, now, reduce);
        if (!saveData && rack.current.length)
          archiveSource.approach(
            city.walker.pose,
            city.walker.waypoints.at(-1),
            city.nearPavilion,
            city.walker.velocity,
          );
        standby?.approach(
          city.walker.pose,
          zone === "core" && focused && cadence.resting && !active,
          city.nearPavilion,
        );
        // Reduced motion can park immediately on arrival. Finish the last
        // few visible carvings before putting the canvas to sleep.
        if (
          chessboard?.nearby(camera, false, city.walker.pose) &&
          cadence.wait === Infinity &&
          focused
        )
          wake();
        const directions = city.walker.keys.directions;
        if (directions !== held) {
          held = directions;
          if (held) el.dataset.drive = held;
          else delete el.dataset.drive;
        }
        const foot = Math.floor(city.walker.stride / Math.PI);
        if (
          jumpKey.current &&
          jumpKey.current.disabled !== city.walker.airborne
        )
          jumpKey.current.disabled = city.walker.airborne;
        if (city.walker.landed) {
          if (city.wetStep) sound.step("water", foot, 8);
          else sound.play("land");
        } else if (
          !city.walker.airborne &&
          foot !== lastStep &&
          !city.walker.dashing &&
          city.walker.speed > 0.8
        )
          sound.step(city.wetStep ? "water" : "deck", foot, city.walker.speed);
        lastStep = foot;
        const { dance, bursts, dashCharges } = city.walker;
        if (lastBurst !== bursts) {
          lastBurst = bursts;
          sound.play("dash");
        }
        if (dance.move !== lastDance) {
          lastDance = dance.move;
          if (lastDance) {
            el.dataset.dance = String(lastDance);
            sound.play("dance", lastDance);
          } else delete el.dataset.dance;
        }
        if (dashKey.current && lastReserve !== dashCharges) {
          dashKey.current.dataset.charges = String(dashCharges);
          lastReserve = dashCharges;
        }
        const remaining = Math.ceil(city.walker.dashRemaining * 100);
        const fast =
          city.walker.sprinting &&
          !city.walker.dashing &&
          city.walker.speed > 0.1;
        if (dashKey.current && remaining !== lastCooldown) {
          if (!remaining || !lastCooldown)
            dashKey.current.disabled = remaining > 0;
          if (!reduce)
            dashKey.current.style.setProperty("--dash-left", String(remaining));
          lastCooldown = remaining;
        }
        if (dashKey.current && fast !== boosted) {
          dashKey.current.toggleAttribute("data-sprint", fast);
          boosted = fast;
        }
        // Never offer F for a building we only pass on the way elsewhere.
        // Manual movement cancels the route before this proximity check.
        const previousHost =
          current && typeof current !== "string" ? current : undefined;
        const target = city.walker.goal
          ? null
          : stage && byPiano(city.walker.pose, current === "piano")
            ? "piano"
            : byTable(city.walker.pose, current === "chess")
              ? "chess"
              : (zone ??
                hostInReach(city.walker.pose, previousHost) ??
                (rack.current.length &&
                inGrove(city.walker.pose, current === "grove")
                  ? "grove"
                  : null));
        if (target !== current) {
          current = target;
          city.notice(target);
          labelsDirty = true;
          selectedAction.current = 0;
          setChoice(0);
          if (current) sound.play("near");
          setNear(current);
        }
        if (focused && prefs.voice && !sound.muted)
          thoughts.step(
            city.walker,
            dt,
            typeof target === "string" ? target : null,
            say,
            city.moments.whale.cue,
            city.moments.quiet.hairCue,
          );
        if (guiding !== !!city.walker.goal) {
          guiding = !!city.walker.goal;
          labelsDirty = true;
        }
        if (requested && !city.walker.goal) {
          if (
            requested.id === "pin" &&
            Math.hypot(
              city.walker.pose.x - requested.x,
              city.walker.pose.z - requested.z,
            ) < 0.18
          )
            sound.play("arrive");
          requested = null;
          setDestination(null);
        }
        if (
          requested &&
          city.walker.goal &&
          guidance.current &&
          distanceReadout.current
        ) {
          const remaining = city.walker.remaining;
          const meters = Math.ceil(remaining) + " m";
          if (distanceReadout.current.textContent !== meters)
            distanceReadout.current.textContent = meters;
          const angle = routeBearing(city.walker.pose, city.walker.goal);
          const progress = Math.round(
            100 * Math.max(0, 1 - remaining / (legLength || 1)),
          );
          if (angle !== lastBearing) {
            guidance.current.style.setProperty("--course", angle + "deg");
            lastBearing = angle;
          }
          if (progress !== lastProgress) {
            guidance.current.style.setProperty(
              "--progress",
              String(progress / 100),
            );
            lastProgress = progress;
          }
        }
        if (!submit) {
          // Movement, proximity and key releases have already advanced.
          // Retry the latest pose, preserving both presentation clocks.
          // A reduced or unfocused scene may otherwise park before its
          // final sharp frame reaches the canvas.
          movingFrame = previousMotion;
          stillFrame = previousStill;
          // Atlas can open between draws. Its live position and route
          // follow the walker, but world pins belong to the visible view.
          updateLabels(city.walker.pose, false);
          if (!live) wake();
          else frames.request();
          return;
        }
        const moved =
          !previousView.equals(camera.matrixWorld) || lastFov !== camera.fov;
        if (active && moved && meter && focused) {
          if (previousMotion !== undefined)
            meter.record(
              now - previousMotion,
              el.width,
              el.height,
              prefs.quality,
            );
          movingFrame = now;
        } else if (!moved && !active && stationary && focused && !reduce) {
          if (previousStill !== undefined)
            stationary.record(
              now - previousStill,
              el.width,
              el.height,
              prefs.quality,
            );
          stillFrame = now;
        }
        if (labelsDirty || lastLift !== city.walker.altitude || moved) {
          lastLift = city.walker.altitude;
          lastFov = camera.fov;
          labelsDirty = false;
          previousView.copy(camera.matrixWorld);
          updateLabels(city.walker.pose);
        }
      }
      if (machine) {
        const ms = actionDelta(elapsed);
        if (ms < 0) return;
        const stage = machine.render(now, ms, reduce);
        actionPaint(ms, machine.moving || machine.view.lens.moving);
        if (stage !== "ready" && el.hasAttribute("data-card"))
          el.removeAttribute("data-card");
        display.current?.update(stage, machine.cycle);
      }
      renderer.render(scene, camera);
      outdoors?.submitted();
      // The scene has now classified the actual lens, including view offsets.
      if (city) approachPiano(now);
      if (queuedPhoto) {
        queuedPhoto = false;
        cameraKey.current();
      }
      if (city) scheduleWalk();
      else if (machine)
        finishAction(machine.moving || machine.view.lens.moving);
    }
    function updateLabels(pose: Pose, project = prefs.labels) {
      if (radarPath.current && city) drawTrail(radarPath.current, city.walker);
      markers.update(pose, lastLift, current, !!requested, project);
    }
    function wake() {
      // A pending ambient timer cannot delay input or charge its idle time.
      if (frames.sleeping && last)
        last = Math.max(last, performance.now() - 1000 / 60);
      dirty = true;
      frames.request();
    }
    redraw.current = wake;
    let hideZoom = 0;
    function zoom(factor: number) {
      if (atlasOpen || paused || excursion || specimen) return;
      if (
        room &&
        (!room.path.inside ||
          exhibit ||
          room.detail?.active ||
          room.library?.active ||
          !canAct())
      )
        return;
      if (machine) {
        machine.view.lens.change(factor);
        if (percentage.current)
          percentage.current.textContent =
            Math.round(machine.view.lens.zoom * 100) + "%";
        wake();
        return;
      }
      if (!city) return;
      const lens = room?.path.lens ?? city.lens;
      lens.change(factor);
      const readout = zoomReadout.current;
      if (readout) {
        readout.value = Math.round(lens.zoom * 100) + "%";
        readout.hidden = false;
        window.clearTimeout(hideZoom);
        hideZoom = window.setTimeout(() => {
          readout.hidden = true;
        }, 1000);
      }
      wake();
    }
    archiveZoom.current = zoom;
    function connect() {
      return bindInput(
        el,
        joystick.current,
        dashKey.current,
        lower ? null : city,
        lower?.camera ?? camera,
        {
          activity: () => {
            if (frames.sleeping || !frames.pending) wake();
          },
          study: () => openBench.current(),
          tune: () => !room && tuneKey.current(),
          zoom,
          atlas: () => !room && showMap.current(),
          ride: () => !room && board(nearbyStop()),
          scenic: () => startScenic(),
          journal: () => pocketKey.current(),
          photo: () => !room && !lower && cameraKey.current(),
          hasChoices: () => !lower && (room ? !room.detail?.active : !!current),
          visit: () => {
            if (room) return entryway.current.use(selectedAction.current);
            if (current) interact(current, selectedAction.current);
          },
          look: setLook,
          dance,
          dash: () => dash.current(),
          jump: () => jump.current(),
          cycle: () => {
            if (room?.detail?.active || (!room && !current)) return;
            sound.play("pick");
            selectedAction.current = 1 - selectedAction.current;
            setChoice(selectedAction.current);
          },
          flip: (delta) =>
            machine?.browsing
              ? shaft.current.step(delta)
              : choose(selection.current + delta),
          playback: (restart) =>
            machine?.browsing
              ? shaft.current.take()
              : restart
                ? replay.current(true)
                : toggle.current(),
          furniture: (point, intent) => {
            if (!room || !city || exhibit || !canAct()) return false;
            const hit = room.pick(point, intent === "tap");
            if (hit === undefined) return false;
            if (intent === "hover") return true;
            if (hit === "walk") {
              wake();
              return true;
            }
            el.removeAttribute("data-detail");
            if (typeof hit === "number") cross.current("sky", hit);
            else if (hit === "article" || hit === "author")
              cross.current("desk", hit);
            else if (typeof hit === "object" && "volume" in hit)
              openLibrary(hit.volume);
            else if (hit === "instrument") {
              if (room.library && rack.current.length) {
                openLibrary();
                return true;
              }
              const id = room.path.site.id;
              if (id !== "core") cross.current(id);
            } else inspectPanel(hit);
            return true;
          },
          inspect: (ray, read) => {
            if (machine?.browsing && !paused) {
              const i = machine.pick(ray);
              if (i === undefined) return false;
              if (read) choose(i);
              return true;
            }
            if (!machine || paused) return false;
            const target = machine.hit(ray, selection.current);
            if (!target) return false;
            if (read) {
              if (target === "read") {
                sound.play("confirm");
                display.current?.read();
              } else {
                el.removeAttribute("data-card");
                choose(selection.current + target);
              }
            }
            return true;
          },
          rotate: (dx, dy) => {
            if (machine?.browsing) machine.turn(dx);
            else machine?.view.rotate(dx, dy);
            wake();
          },
          reset: () => reset.current(),
          cancel: () => stopRoute.current(),
          steer: (point) => {
            if (room) return;
            if (
              !city ||
              paused ||
              atlasOpen ||
              photo ||
              talking ||
              excursion ||
              specimen
            )
              return;
            if (!onLand(point.x, point.z)) return;
            tapRoute = true;
            city.steer(point.x, point.z);
            requested = point;
            trackRoute();
            labelsDirty = true;
            setDestination(point);
            wake();
          },
        },
      );
    }
    let input = connect(),
      lastFocus = -1;
    function reconnect() {
      input.dispose();
      el.removeAttribute("data-card");
      input = connect();
      el.focus({ preventScroll: true });
    }
    chair.current = () => {
      if (
        !city ||
        !stage ||
        !canAct() ||
        room ||
        exhibit ||
        lower ||
        current !== "piano"
      )
        return;
      input.suspend();
      input.dispose();
      city.walker.stop();
      preserve();
      sound.silence();
      last = 0;
      stage.enter();
      setProgram(stage.controls);
    };
    sitDown.current = (side) => {
      if (
        !city ||
        !chessboard ||
        !canAct() ||
        room ||
        exhibit ||
        lower ||
        current !== "chess"
      )
        return;
      input.suspend();
      input.dispose();
      city.walker.stop();
      preserve();
      last = 0;
      setMatch(null);
      setChess({ side, controls: chessboard.controls });
      city.notice("chess");
      chessboard.enter(side);
    };
    function showNotice(text: string) {
      clearTimeout(notice);
      setNoticeText(text);
      if (text) notice = window.setTimeout(() => setNoticeText(""), 3600);
    }
    shaft.current = {
      enter(list) {
        if (!city || lower || !canAct() || exhibit) return;
        input.suspend();
        input.dispose();
        city.walker.stop();
        preserve();
        showNotice("");
        listRequested = list;
        vaultMenu(true);
        changeDepth("flight");
        city.notice("core");
        lower = basement(
          renderer,
          scene,
          camera,
          sound,
          () => rack.current,
          wake,
          selection.current,
          archiveSource,
          standby?.take(),
          city.shaft,
        );
        sound.silence();
        lastFocus = -1;
        last = 0;
        sound.play("slide");
        wake();
      },
      leave() {
        if (!lower) return;
        input.suspend();
        input.dispose();
        lower.ascend();
        changeDepth("flight");
        sound.play("retract");
        wake();
      },
      step(delta) {
        if (machine?.browsing) {
          machine.stepSlot(delta);
          sound.play("pick");
          wake();
        }
      },
      take() {
        if (machine?.browsing) choose(machine.focused);
      },
      browse() {
        if (!lower || !machine || lower.moving) return;
        sound.silence();
        machine.beginBrowse(selection.current);
        changeDepth("slots");
        wake();
      },
    };
    const reader = archiveReading(
      el,
      () =>
        !exhibit && room?.library?.active
          ? {
              machine: room.library,
              entry: room.library.entry,
              index: room.library.index,
            }
          : {
              machine,
              index: selection.current,
              entry: rack.current[selection.current],
            },
      sound,
      setCopy,
      () => {
        input.suspend();
        last = 0;
      },
    );
    readKey.current = () =>
      reader.active ||
      (!photo && !onBench && !paused && !blocked() && reader.open());
    function vaultKey(e: KeyboardEvent) {
      if (reader.active) return;
      if (
        room &&
        !exhibit &&
        !paused &&
        !blocked() &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey
      ) {
        if (room.library?.active) return wheel.current?.key(e);
        if (
          room.detail?.active &&
          !e.isComposing &&
          (e.key === "Escape" ||
            e.code === "KeyF" ||
            /^(Key[WASDCR]|Arrow(Left|Right|Up|Down)|Space|KeyQ)$/.test(e.code))
        ) {
          if (e.code === "Space" && e.target instanceof HTMLButtonElement)
            return;
          e.stopImmediatePropagation();
          e.preventDefault();
          if (e.repeat) return;
          if (e.code === "KeyF" && room.path.site.id === "lab")
            entryway.current.use(0);
          else if (e.key === "Escape" || e.code === "KeyF")
            entryway.current.leave();
          else if (e.code === "ArrowLeft" || e.code === "ArrowRight")
            entryway.current.step(e.code === "ArrowLeft" ? -1 : 1);
          else if (e.code === "KeyQ")
            entryway.current.query((room.detail.row + 1) % words.length);
          return;
        }
        if (e.key === "Escape" || !room.path.inside) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (e.key === "Escape") entryway.current.leave();
          if (e.code === "Space") room.path.skip();
          return;
        }
      }
      if (
        !lower ||
        paused ||
        onBench ||
        blocked() ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing
      )
        return;
      if (modeBelow === "flight") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.key === "Escape") shaft.current.leave();
        if (e.code === "Space") lower.skip();
        wake();
        return;
      }
      if (e.repeat) return;
      if (e.key === "Escape" || e.code === "KeyF" || e.key === "/") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.key === "/") vaultMenu(true, true);
        else if (e.key === "Escape") shaft.current.leave();
        else if (machine?.browsing) shaft.current.take();
        else display.current?.read();
      }
    }
    function extractHere(e: Event) {
      const i = (e as CustomEvent<number>).detail;
      if (lower && !lower.moving && Number.isInteger(i) && rack.current[i])
        choose(i);
    }
    window.addEventListener("keydown", vaultKey, true);
    window.addEventListener("station-extract", extractHere);
    function sendToArchive(article: Entry) {
      const index = rack.current.findIndex((a) => a.slug === article.slug);
      if (index < 0) return;
      sound.play("confirm");
      onSelect(index);
      onVisit("machine");
    }
    function canReadHere() {
      return (
        city &&
        !room &&
        !lower &&
        !machine &&
        !exhibit &&
        !onBench &&
        !city.walker.airborne &&
        !city.walker.dance.busy &&
        canAct() &&
        !root.querySelector("dialog[open]")
      );
    }
    pocketKey.current = async () => {
      if (!city || opening || !canReadHere()) return;
      // Don't interrupt another action if the reader chunk arrives late.
      const request = (opening = new AbortController());
      const { signal } = request;
      const start = city.walker.pose;
      const pendingNote = window.setTimeout(
        () => showNotice("Đang mở sổ…"),
        350,
      );
      const cancel = () => request.abort();
      signal.addEventListener("abort", () => {
        clearTimeout(pendingNote);
        if (opening === request) opening = null;
        if (!ended) setNoticeText((old) => (old === "Đang mở sổ…" ? "" : old));
      });
      for (const event of ["pointerdown", "blur", "wheel"]) {
        window.addEventListener(event, cancel, {
          capture: true,
          passive: true,
          signal,
        });
      }
      window.addEventListener(
        "keydown",
        (event) => {
          if (!event.repeat && event.code !== "KeyJ") cancel();
        },
        { capture: true, signal },
      );
      const modules = await Promise.all([
        import("./ArticleSheet"),
        import("./pocket-reading"),
      ]).catch(() => null);
      if (signal.aborted) return;
      cancel();
      if (ended || start !== city.walker.pose || !canReadHere()) return;
      if (!modules) return showNotice("Chưa tải được sổ. Nhấn J để thử lại.");
      const [{ default: Sheet }, { PocketReading, pocketLeaf }] = modules;
      const leaf = pocketLeaf(rack.current, readingSnapshot());
      if (!leaf) return showNotice("Chưa có bài để đọc.");
      queuedPhoto = false;
      stopRoute.current();
      restoreMouse = input.suspend();
      sound.silence();
      sound.play("leaf");
      city.reaction.voice = undefined;
      const shot = (pocket = new PocketReading(city.moments, leaf.entry));
      setIssue({
        leaf,
        Sheet,
        shot,
        close() {
          if (pocket !== shot || !shot.close()) return;
          sound.play("leaf");
          last = 0;
          wake();
        },
      });
      last = 0;
      wake();
    };
    pickLeaf.current = () => {
      if (
        !city ||
        paused ||
        atlasOpen ||
        photo ||
        talking ||
        excursion ||
        specimen ||
        current !== "grove"
      )
        return;
      const choices = leafOrder(rack.current, readingSnapshot(), new Date());
      if (!choices.length) return;
      queuedPhoto = false;
      restoreMouse = input.suspend();
      sound.silence();
      city.notice("grove");
      const model = (specimen = city.inspectLeaf());
      last = 0;
      const session: LeafSession = {
        choices,
        change(index, dir) {
          if (specimen !== model) return;
          model.choose(index, dir);
          sound.play("leaf");
          last = 0;
          wake();
        },
        place(x, y, r) {
          model.place(x, y, r);
          wake();
        },
        turn(angle) {
          model.turn(angle);
          wake();
        },
        send(entry) {
          if (specimen === model) sendToArchive(entry);
        },
        close() {
          if (specimen !== model) return;
          specimen = null;
          model.hide();
          setLeaf(null);
          city.compose(null);
          last = 0;
          labelsDirty = true;
          if (restoreMouse && document.hasFocus()) input.restore();
          wake();
        },
      };
      setLeaf(session);
      session.change(0, 1);
    };
    meet.current = (host, option) => {
      if (
        !city ||
        paused ||
        atlasOpen ||
        photo ||
        talking ||
        excursion ||
        specimen
      )
        return;
      if (current !== host || option === 1) {
        const zone =
          option === 1 ? zones.find((z) => z.id === host.room) : meeting(host);
        if (zone) {
          sound.play("confirm");
          travel({ mode: "walk", zone });
        }
        return;
      }
      queuedPhoto = false;
      restoreMouse = input.suspend();
      sound.silence();
      sound.play("greet");
      talking = host;
      setTalk({
        host,
        picks: suggestions(host, rack.current),
        close() {
          if (talking !== host) return;
          talking = null;
          setTalk(null);
          city.compose(null);
          city.notice(host);
          last = 0;
          labelsDirty = true;
          if (restoreMouse && document.hasFocus()) input.restore();
          wake();
        },
        extract(article) {
          if (talking !== host) return;
          sendToArchive(article);
        },
      });
      wake();
    };
    cameraKey.current = () => {
      if (
        room ||
        lower ||
        onBench ||
        tuning ||
        blocked() ||
        paused ||
        atlasOpen ||
        photo ||
        talking ||
        excursion ||
        specimen
      )
        return;
      // Closing Atlas resets the timestamp before the next frame. Keep a
      // fast P press, but wait for the landing pose and lens to be current.
      if (!last) {
        queuedPhoto = true;
        wake();
        return;
      }
      const view = city?.frame() ?? machine?.view.snapshot(machine.cycle.time);
      if (!view) return;
      machine?.cycle.suspend();
      restoreMouse = input.suspend();
      sound.silence();
      const session: PhotoSession = {
        view,
        refresh() {
          // V switches lenses without reopening the camera.
          resizeBuffer();
          wake();
        },
        capture(done) {
          if (photo !== session || shutter) return;
          shutter = done;
          wake();
        },
        close() {
          if (photo !== session) return;
          photo = shutter = null;
          setFraming(null);
          city?.compose(null);
          machine?.cycle.suspend();
          last = 0;
          labelsDirty = true;
          resizeBuffer();
          if (restoreMouse && document.hasFocus()) input.restore();
          wake();
        },
      };
      photo = session;
      setFraming(session);
      resizeBuffer();
      wake();
    };
    showMap.current = () => {
      if (
        !city ||
        atlasOpen ||
        paused ||
        photo ||
        talking ||
        excursion ||
        specimen
      )
        return;
      queuedPhoto = false;
      atlasOpen = true;
      sound.hush();
      restoreMouse = input.suspend();
      sound.play("confirm");
      const start =
        requested?.id === "pin"
          ? requested
          : current === "piano" && !requested
            ? pianoSeat
            : current === "chess" && !requested
              ? chessSeat
              : current === "grove" && !requested
                ? grove
                : current && typeof current !== "string" && !requested
                  ? meeting(current)
                  : (requested?.id ??
                    zones.find((z) => z.id === current)?.id ??
                    "core");
      setMap({
        pose: { ...city.walker.pose },
        start,
        stop: city.walker.goal
          ? () => {
              stopRoute.current();
              closeMap.current();
            }
          : undefined,
      });
    };
    function nearbyStop(): Site {
      return stops.find((stop) => stop.id === current)?.id ?? "core";
    }
    scenicKey.current = () => startScenic();
    function startScenic(fromSettings = false) {
      if (
        !city ||
        room ||
        lower ||
        exhibit ||
        machine ||
        !canAct() ||
        root.querySelector("dialog[open]:not(.st-tune)")
      )
        return false;
      board(
        scenicStart(city.walker.pose),
        fromSettings ? "settings" : "scenic",
      );
      return true;
    }
    function board(
      site: Site,
      mode: "train" | "scenic" | "settings" = "train",
    ) {
      const scenic = mode !== "train";
      if (!city || paused || photo || talking || excursion || specimen) return;
      // Atlas and settings already suspended input before opening.
      // Suspending twice would lose the user's requested pointer mode.
      if (!atlasOpen && mode !== "settings") restoreMouse = input.suspend();
      else if (atlasOpen) {
        atlasOpen = false;
        setMap(null);
      }
      queuedPhoto = false;
      sound.silence();
      if (!scenic) sound.play("boarding");
      inactivity.reset();
      tourClock.reset();
      const ride = new Tour(site, reduce, scenic);
      excursion = ride;
      last = 0;
      function finish(disembark: boolean) {
        if (!city || excursion !== ride) return;
        excursion = null;
        setTourSession(null);
        city.compose(null);
        if (disembark) {
          travel({ mode: "jump", zone: stops[ride.snapshot().index].zone });
          sound.play("station");
        }
        last = 0;
        labelsDirty = true;
        if (restoreMouse && document.hasFocus()) input.restore();
        wake();
      }
      function adjustCamera() {
        tourClock.adjust();
        frames.request();
      }
      setTourSession({
        scenic,
        subscribe: ride.subscribe,
        snapshot: ride.snapshot,
        close: () => finish(false),
        land: () => finish(true),
        light: () => lightKey.current(),
        pan: (x, y) => {
          ride.pan(x, y);
          adjustCamera();
        },
        zoom: (factor) => {
          ride.lens.change(factor);
          adjustCamera();
        },
        center: () => {
          ride.center();
          wake();
        },
        toggle: () => {
          if (excursion !== ride) return;
          ride.toggle();
          last = 0;
          sound.play("pick");
          wake();
        },
        select: (index) => {
          if (excursion !== ride) return;
          ride.select(index);
          last = 0;
          sound.play("pick");
          wake();
        },
      });
      wake();
    }
    // The overview and the in-world atlas enter via the same route.
    function travel({ mode, zone }: Trip) {
      tapRoute = false;
      if (!city) return;
      if (mode === "ride") return board(zone.id === "pin" ? "core" : zone.id);
      if (mode === "jump") {
        city.arrive(landing(zone), zone.id === "pin" && !!zone.vista);
        requested = null;
        preserve();
      } else {
        // Keep jump height and the current velocity when changing course.
        // The map and the floating labels use the same entrance.
        city.navigate(zone);
        requested = zone;
        trackRoute();
      }
      labelsDirty = true;
      setDestination(requested);
      wake();
    }

    closeMap.current = (mode, zone) => {
      if (!city || !atlasOpen) return;
      if (mode === "ride" && zone) return travel({ mode, zone });
      if (zone && mode) {
        travel({ mode, zone });
        sound.play("confirm");
      }
      setMap(null);
      atlasOpen = false;
      last = 0;
      labelsDirty = true;
      if (restoreMouse) input.restore();
      wake();
    };
    // The menu and atlas are available before the lazy WebGL chunk.
    // An observer alone misses a dialog that opened while it loaded.
    const root = el.closest("main")!;
    const blocked = () =>
      !!root.querySelector(
        machine || displayRoom.current
          ? ".st-overlay,.st-atlas,.st-atlas-pending,.lab-window,.obs-window,.book-window,.paper-window:not([data-vault]),.st-loading"
          : ".st-overlay",
      );
    let paused = blocked();
    tuneKey.current = () => {
      if (
        room ||
        lower ||
        !city ||
        paused ||
        blocked() ||
        atlasOpen ||
        tuning ||
        excursion ||
        photo ||
        talking ||
        specimen
      )
        return;
      tuning = true;
      queuedPhoto = false;
      restoreMouse = input.suspend();
      sound.silence();
      sound.play("open");
      const current = { ...prefs };
      function apply(value: WalkOptions) {
        const change =
          value.quality !== prefs.quality || value.framing !== prefs.framing;
        const reveal = value.labels && !prefs.labels;
        const flags =
          value.labels !== prefs.labels ||
          value.tap !== prefs.tap ||
          value.framing !== prefs.framing;
        if (value.quality !== prefs.quality) budget.reset();
        if (value.musicTheme !== prefs.musicTheme)
          sound.musicTheme = value.musicTheme;
        if (value.musicVolume !== prefs.musicVolume)
          sound.musicVolume = value.musicVolume;
        if (value.pianoVolume !== prefs.pianoVolume)
          sound.pianoVolume = value.pianoVolume;
        Object.assign(prefs, value);
        if (flags) {
          showLabels();
          if (reveal) wake();
        }
        if (change) {
          limits = displayLimit(value.quality, low);
          resize();
        }
      }
      setAdjust({
        current,
        motion: meter?.snapshot(),
        stationary: stationary?.snapshot(),
        preview: apply,
        exhibit(paint) {
          if (!tuning) return;
          const changed = !!paint !== !!fitting;
          if (!paint || !fitting) last = 0;
          fitting = paint;
          if (changed) resizeBuffer();
          wake();
        },
        close(value, scenic) {
          if (!tuning) return;
          apply(value ?? current);
          if (value) {
            const saved = saveOptions(value);
            showNotice(
              saved
                ? ""
                : "Trình duyệt không cho lưu. Cài đặt chỉ dùng trong lần đi này.",
            );
            if (!value.tap && tapRoute && city.walker.goal) stopRoute.current();
          }
          sound.play(value ? "confirm" : "retract");
          setAdjust(null);
          tuning = false;
          if (fitting) {
            fitting = null;
            resizeBuffer();
          }
          labelsDirty = true;
          last = 0;
          if (prefs.autoScenic !== current.autoScenic)
            watchIdle(prefs.autoScenic);
          if (scenic && startScenic(true)) return;
          if (restoreMouse && document.hasFocus()) input.restore();
          wake();
        },
      });
    };
    openBench.current = () => {
      const item = rack.current[selection.current];
      const exhibit = exhibitFor(item);
      if (!machine || !exhibit || photo || onBench || paused || blocked())
        return;
      queuedPhoto = false;
      input.pause();
      onBench = true;
      machine.cycle.suspend();
      sound.silence();
      sound.play("open");
      last = 0;
      setBench({
        exhibit,
        path: articlePath(item),
        environment: light.texture,
        canvas: el,
        play: (cue) => sound.play(cue),
        wake,
        attach(model) {
          study = model;
          last = 0;
          if (model) wake();
        },
        close() {
          if (!onBench) return;
          onBench = false;
          study = null;
          setBench(null);
          machine?.cycle.suspend();
          sound.play("retract");
          last = 0;
          wake();
        },
      });
    };
    if (trip && city && !displayRoom.current) travel(trip);
    instrument.current = controller;
    if (displayRoom.current) controller.show(displayRoom.current);
    const panels = new MutationObserver(() => {
      const next = blocked();
      if (next === paused) return;
      paused = next;
      machine?.cycle.suspend();
      if (paused) {
        clearShot();
        queuedPhoto = false;
        input.pause();
        sound.silence();
      } else if (sample !== undefined) {
        endExchange();
        exhibit?.layer?.clear();
        if (
          (shown === "lab" || shown === "sky" || shown === "desk") &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches
        )
          folding = { last: sample, start: performance.now() };
        sample = undefined;
      }
      last = 0;
      wake();
    });
    panels.observe(root, { childList: true });
    const observer = new ResizeObserver((entries) => {
      if (entries.some((entry) => entry.target === el)) resize();
      else measureRadar();
    });
    if (radarPanel) observer.observe(radarPanel);
    observer.observe(el);
    seek.current = (value) => {
      sound.silence();
      machine?.cycle.seek(value);
      wake();
    };
    toggle.current = () => {
      if (machine?.cycle.playing) sound.silence();
      machine?.cycle.toggle();
      wake();
    };
    replay.current = (userReplay = false) => {
      if (machine) {
        if (lower) changeDepth("book");
        machine.select(selection.current, reduce && !userReplay);
      }
      wake();
    };
    resize();
    replay.current();
    function cancelRestore() {
      stillFrame = undefined;
      movingFrame = undefined;
      queuedPhoto = false;
      restoreMouse = false;
    }
    function resumeWalk() {
      if (frames.sleeping) wake();
    }
    window.addEventListener("focus", resumeWalk);
    window.addEventListener("blur", cancelRestore);
    function visibility() {
      outdoors?.reset();
      machine?.cycle.suspend();
      preview.reset();
      tourClock.reset();
      if (document.hidden) {
        if (showing) release();
        cancelRestore();
        input.pause();
      }
      last = 0;
      wake();
    }
    document.addEventListener("visibilitychange", visibility);
    return () => {
      if (tuning) {
        const saved = loadOptions();
        sound.musicTheme = saved.musicTheme;
        sound.musicVolume = saved.musicVolume;
        sound.pianoVolume = saved.pianoVolume;
      }
      tuning = false;
      fitting = null;
      opening?.abort();
      pocketKey.current = () => {};
      if (pocket) setIssue(null);
      scenicKey.current = () => {};
      tuneKey.current = () => {};
      clearTimeout(notice);
      redraw.current = () => {};
      openBench.current = () => {};
      cameraKey.current = () => {};
      illuminate.current = () => {};
      preserve();
      window.removeEventListener("pagehide", preserve);
      window.removeEventListener("focus", resumeWalk);
      watchIdle(false);
      frames.dispose();
      outdoors?.dispose();
      window.removeEventListener("blur", cancelRestore);
      panels.disconnect();
      observer.disconnect();
      window.clearTimeout(hideZoom);
      scenery?.dispose();
      el.removeEventListener("webglcontextlost", contextLost);
      document.removeEventListener("visibilitychange", visibility);
      instrument.current = null;
      present.current = null;
      onLabReady(null);
      onBookReady(null);
      onSkyReady(null);
      retract();
      undoRoom();
      standby?.dispose();
      city?.disposeRooms();
      cross.current = () => {};
      reader.dispose();
      readKey.current = () => false;
      window.removeEventListener("keydown", vaultKey, true);
      window.removeEventListener("station-extract", extractHere);
      sitDown.current = () => {};
      ended = true;
      pianoBuild?.clear();
      chair.current = () => {};
      stage?.leave();
      if (walking) {
        sound.hush();
        sound.captionChange = undefined;
      }
      chessboard?.dispose();
      if (lower) {
        lower.dispose();
        vaultMenu(false);
        setDepth("deck");
      }
      input.dispose();
      if (machine || excursion || specimen) sound.silence();
      disposeScene(scene);
      light.dispose();
      // A strict-mode remount can reuse the same canvas and GL context.
      // Texture uploads may have left these flags on, which WebGL rejects
      // when the next renderer initializes its 3D placeholder textures.
      if (!gl.isContextLost()) {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      }
      renderer.dispose();
      // Release a detached surface immediately. A connected canvas can be
      // reused by Strict Mode or another effect on the same React node.
      if (!el.isConnected && !gl.isContextLost())
        gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [
    walking,
    basicOnly,
    launchScenery,
    direct,
    vaultMenu,
    onVisit,
    onSelect,
    onFailure,
    sound,
    trip,
    cameraKey,
    tuneKey,
    present,
    topicCount,
    onPlanet,
    onBookReady,
    preparePage,
    onSkyReady,
    onLabReady,
  ]);
  return (
    <div
      className={pavilion ? "st-exhibit" : "st-world"}
      data-instrument={pavilion}
      data-look={look}
      data-depth={depth}
      data-inside={indoor ?? undefined}
      data-entered={indoor ? inRoom : undefined}
      data-detail={
        !pavilion && volume !== null ? "Thư viện" : detailLabel || undefined
      }
      data-reading={issue ? "" : undefined}
      data-recital={program ? "active" : undefined}
      data-chess={chess?.side}
    >
      {pavilion === "desk" && (
        <>
          <div className="st-book-view book-frame" aria-hidden />
          <div className="st-paper-view paper-frame" aria-hidden />
        </>
      )}
      {pavilion === "sky" && (
        <div className="st-sky-view sky-frame" aria-hidden />
      )}
      {pavilion === "lab" && (
        <div aria-hidden className="st-lab-view lab-frame" />
      )}
      {pavilion && (
        <div
          className="st-spin"
          role="group"
          tabIndex={0}
          aria-label={
            rooms[pavilion].name +
            " · Kéo hoặc dùng phím mũi tên để xoay mô hình, nhấn F để mở"
          }
          onKeyDown={(e) => {
            if (e.key.startsWith("Arrow")) {
              e.preventDefault();
              instrument.current?.rotate(
                e.key === "ArrowLeft" ? -16 : e.key === "ArrowRight" ? 16 : 0,
                e.key === "ArrowUp" ? -12 : e.key === "ArrowDown" ? 12 : 0,
              );
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              distance: 0,
            };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            const dx = e.clientX - d.x,
              dy = e.clientY - d.y;
            d.distance += Math.hypot(dx, dy);
            d.x = e.clientX;
            d.y = e.clientY;
            if (d.distance > 5) instrument.current?.rotate(dx, dy);
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            drag.current = null;
            if (d.distance <= 5) instrument.current?.hit(e.clientX, e.clientY);
          }}
        />
      )}

      {issue && (
        <issue.Sheet
          leaf={issue.leaf}
          live
          port={null}
          sound={sound}
          close={issue.close}
          pocket={issue.shot}
        />
      )}
      {copy && (
        <copy.Sheet
          leaf={copy.leaf}
          port={copy.port}
          live
          sound={sound}
          close={copy.close}
        />
      )}
      {adjust && <WalkOptionsPanel session={adjust} />}
      {(noticeText || waitingRoom || (waiting && depth === "flight")) && (
        <div className="st-options-note" role="status">
          {noticeText ||
            (waitingRoom ? "Đang tải nội thất…" : "Đang tải kho tri thức…")}
        </div>
      )}
      {bench && <Cutaway session={bench} />}
      {!walking && exhibitFor(entry) && (
        <ModelButton open={() => openBench.current()} />
      )}
      {leaf && <LeafBook session={leaf} />}
      {tourSession && <SkyTour session={tourSession} />}
      {talk && (
        <CrewTalk
          guide={talk.host}
          articles={talk.picks}
          close={talk.close}
          extract={talk.extract}
          tick={() => sound.play("pick")}
        />
      )}
      {framing && (
        <PhotoControls session={framing} period={period} light={cycleLight} />
      )}
      {map && (
        <Atlas
          {...map}
          close={closeMap.current}
          tick={() => sound.play("pick")}
        />
      )}
      <canvas
        ref={canvas}
        tabIndex={-1}
        aria-hidden={pavilion ? true : undefined}
        aria-label={
          indoor
            ? volume !== null
              ? "Kệ sách · Dùng mũi tên để xoay, F để đọc"
              : detailLabel ||
                siteName(indoor) +
                  " · Di chuyển bằng WASD hoặc cần điều khiển. Đến gần và nhấn F để tương tác, Q để đổi lựa chọn. Chạm vật thể để xem gần, dùng phím cộng trừ hoặc hai ngón để thu phóng."
            : walking && depth === "deck"
              ? "Điều khiển nhân vật trong quảng trường. Đứng yên và bấm chuột trái để múa từng nhịp."
              : "Tay máy mở bài viết đã chọn"
        }
      />
      {(!walking || depth === "book") && (
        <div role="group" aria-label="Góc nhìn kho 3D" className="archive-view">
          <button
            aria-label="Thu nhỏ kho"
            aria-keyshortcuts="-"
            onClick={() => archiveZoom.current(1 / 1.15)}
          >
            −
          </button>
          <button
            aria-label="Đặt lại góc nhìn"
            aria-keyshortcuts="0"
            title="Đặt lại góc nhìn (0)"
            onClick={() => reset.current()}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M7 3H3v4m10-4h4v4M3 13v4h4m10-4v4h-4" />
              <circle cx="10" cy="10" r="3" />
            </svg>
            <span ref={percentage}>100%</span>
          </button>
          <button
            aria-label="Phóng to kho"
            aria-keyshortcuts="+"
            onClick={() => archiveZoom.current(1.15)}
          >
            +
          </button>
        </div>
      )}
      {walking && (
        <div ref={pins}>
          {zones.map((z) => (
            <button
              className="st-marker"
              key={z.id}
              onClick={() => approach.current(z.id)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={symbols[z.id]} />
              </svg>
              {siteName(z.id)}
            </button>
          ))}
        </div>
      )}
      {walking && (
        <div className="st-people">
          {hosts.map((host) => (
            <button
              key={host.id}
              hidden
              className="st-speech"
              aria-label={"Đến gặp " + host.name + " · " + host.role}
              title={host.name + " · " + host.role}
              onClick={() => meet.current(host, 0)}
            >
              <svg
                viewBox="0 0 32 32"
                width="32"
                height="32"
                aria-hidden="true"
              >
                <path
                  d="M6 4H26Q29 4 29 7V20Q29 23 26 23H19L13 28V23H6Q3 23 3 20V7Q3 4 6 4Z"
                  fill="var(--hud-panel)"
                  stroke="var(--hud-text)"
                  strokeWidth="1.25"
                />
                <path
                  d="M9 11h14M9 16h9"
                  stroke={host.color}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          ))}
        </div>
      )}
      {walking && (
        <div className="st-radar">
          <button
            className="st-atlas-key"
            aria-label="Mở bản đồ"
            aria-keyshortcuts="M"
            aria-haspopup="dialog"
            title="Bản đồ (M)"
            onClick={() => showMap.current()}
          >
            <span className="st-compass" aria-hidden="true">
              <RadarPlate
                destination={destination}
                path={radarPath}
                mapOpen={!!map}
              />
              <i className="st-sight">
                <span ref={marker}>
                  <i />
                </span>
              </i>
            </span>
            <span className="st-atlas-label" aria-hidden="true">
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15" />
              </svg>
              <span>Bản đồ</span>
              <kbd>M</kbd>
            </span>
          </button>
          <button className="st-reset" onClick={() => reset.current()}>
            Về điểm đầu
          </button>
        </div>
      )}
      {walking && (
        <div className="st-stick" ref={joystick} aria-hidden="true">
          <i />
        </div>
      )}
      {walking && destination && (
        <button
          ref={guidance}
          className="st-guidance"
          onClick={() => stopRoute.current()}
          aria-label="Dừng dẫn đường"
          aria-keyshortcuts="X"
        >
          <span>{routeLabel(destination)}</span>
          <span ref={distanceReadout} />
          <small>Đang tự chạy</small>
          <kbd>X</kbd>
        </button>
      )}
      {walking && (
        <div className="station-aside" ref={subtitle} aria-live="polite" />
      )}
      {program && (
        <ConcertPanel
          program={program}
          sound={sound}
          toggleSound={toggleSound}
        />
      )}
      {chess && (
        <ChessPanel
          side={chess.side}
          controls={chess.controls}
          state={match}
          failed={chessFailed}
        />
      )}
      {walking &&
        !program &&
        !chess &&
        near &&
        !destination &&
        !indoor &&
        depth === "deck" && (
          <Proximity target={near} choice={choice} activate={interact} />
        )}
      {indoor === "desk" && !pavilion && detailTile && (
        <DeskStudy
          tile={detailTile}
          row={studyRow}
          leave={() => entryway.current.leave()}
          step={(delta) => entryway.current.step(delta)}
          choose={(i) => entryway.current.query(i)}
          hit={(x, y) => entryway.current.hit(x, y)}
        />
      )}
      {indoor === "lab" && !pavilion && detailLabel && (
        <div className="room-lab-actions" role="group" aria-label={detailLabel}>
          <button
            type="button"
            aria-keyshortcuts="Escape"
            onClick={() => entryway.current.leave()}
          >
            ← Về phòng
          </button>
          <button
            type="button"
            aria-keyshortcuts="F"
            onClick={() => entryway.current.use(0)}
          >
            <kbd>F</kbd>{" "}
            {detailTile === "graph" ? "So sánh hai góc" : "Thử trên bàn"}
          </button>
        </div>
      )}
      {indoor &&
        indoor !== "desk" &&
        indoor !== "lab" &&
        !pavilion &&
        detailLabel && (
          <button
            className="room-detail-close"
            onClick={() => entryway.current.leave()}
            aria-keyshortcuts="F Escape"
          >
            <span>{detailLabel}</span>
            <b>← Về phòng</b> <kbd>F</kbd>
          </button>
        )}
      {!pavilion && volume !== null && articles[volume] && (
        <LibraryWheel index={volume} entries={articles} controls={wheel} />
      )}
      {indoor && !pavilion && !detailLabel && volume === null && (
        <>
          <button
            className="room-back"
            onClick={() => entryway.current.leave()}
          >
            ← Ra ngoài
          </button>
          <section
            className="st-interact room-actions"
            aria-label={siteName(indoor)}
          >
            {roomChoices(indoor, roomFocus).map((action, i) => (
              <button
                key={i}
                aria-pressed={i === choice}
                aria-keyshortcuts={i === choice ? "F" : undefined}
                onClick={() => entryway.current.use(i)}
              >
                {i === choice && <kbd>F</kbd>}
                <svg className="st-choice" viewBox="0 0 24 24">
                  <path
                    d={
                      action === "main"
                        ? symbols[indoor]
                        : roomIcons[
                            typeof action === "object" ? "panel" : action
                          ]
                    }
                  />
                </svg>
                {typeof action === "object"
                  ? "Xem " +
                    panelTitle(indoor, action.tile).toLocaleLowerCase("vi")
                  : action === "study"
                    ? "Xem bàn làm việc"
                    : action === "exit"
                      ? "Ra ngoài"
                      : {
                          desk: "Mở sổ tác giả",
                          plaza: "Xoay kệ sách",
                          lab: "Dùng bàn thí nghiệm",
                          sky: "Xem hệ sao",
                        }[indoor]}
              </button>
            ))}
          </section>
        </>
      )}
      {walking && (
        <WalkControls
          journal={() => pocketKey.current()}
          scenic={() => scenicKey.current()}
          look={look}
          near={!!near}
          guiding={!!destination}
          back={() => onVisit("home")}
          approach={() => approach.current("core")}
          dash={() => dash.current()}
          dashKey={dashKey}
          jump={() => jump.current()}
          jumpKey={jumpKey}
          lens={zoomReadout}
        />
      )}
      {depth === "flight" && (
        <button className="vault-cancel" onClick={() => shaft.current.leave()}>
          ↑ Trở lên
        </button>
      )}
      {depth === "slots" && (
        <div className="st-hud st-extraction vault-slots">
          <div>
            <button className="st-back" onClick={() => shaft.current.leave()}>
              ↑ Trở lên quảng trường
            </button>
            <h2 aria-live="polite">{articles[slot]?.title}</h2>
            <p>
              <b>
                {slot + 1} / {articles.length}
              </b>{" "}
              · Kéo để xoay · Chạm gáy sách để lấy bài
            </p>
          </div>
          <div className="st-dock">
            <button
              className="st-control"
              aria-label="Ngăn trước"
              onClick={() => shaft.current.step(-1)}
            >
              ←
            </button>
            <button
              className="st-control"
              aria-label="Ngăn sau"
              onClick={() => shaft.current.step(1)}
            >
              →
            </button>
            <button className="st-main" onClick={() => shaft.current.take()}>
              Lấy bài <kbd>F</kbd>
            </button>
          </div>
        </div>
      )}
      {(!walking || depth === "book") && (
        <div className="st-hud st-extraction">
          <div>
            {walking ? (
              <>
                <button
                  className="st-back"
                  onClick={() => shaft.current.leave()}
                >
                  ↑ Trở lên
                </button>
                <button
                  className="st-back"
                  onClick={() => shaft.current.browse()}
                >
                  ↻ Chọn ngăn
                </button>
              </>
            ) : (
              <button className="st-back" onClick={() => onVisit("core")}>
                ← Danh sách bài
              </button>
            )}
            <div aria-live="polite">
              <h2>{entry?.title}</h2>
              <p>
                <b>
                  {String(index + 1).padStart(2, "0")} /{" "}
                  {String(articles.length).padStart(2, "0")}
                </b>{" "}
                {entry?.author ? (
                  <span className="archive-author"> · @{entry.author}</span>
                ) : (
                  <>· {entry?.minutes} phút đọc</>
                )}{" "}
                · Kéo để xoay · Chạm thẻ để đọc
              </p>
            </div>
          </div>
          <div className="st-dock">
            <ArchiveControls
              ref={display}
              open={() => readKey.current()}
              entry={entry}
              flip={(delta) => choose(selection.current + delta)}
              toggle={() => toggle.current()}
              seek={(value) => seek.current(value)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
