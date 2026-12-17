import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { flight, sample, type Flight } from "./physics";
import { PhysicsStage, metric } from "./PhysicsStage";
import { labExample as initial, type LabPort } from "./lab-scene";
import type { StationSound } from "./sound";
import "./physics.css";

type Props = {
  port: LabPort | null;
  failed: boolean;
  sound: StationSound;
  muted: boolean;
  toggleSound: () => void;
  close: () => void;
};

type Controls = { toggle: () => void; pause: () => void };
function Transport({
  port,
  failed,
  f,
  other,
  sound,
  control,
}: Pick<Props, "port" | "failed"> & {
  f: Flight;
  other?: Flight;
  sound: StationSound;
  control: React.RefObject<Controls | null>;
}) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [half, setHalf] = useState(false);
  const current = useRef(0);
  useLayoutEffect(() => {
    current.current = 0;
    setTime(0);
    setPlaying(false);
  }, [f]);
  const { x, y } = sample(f, time);
  function seek(t: number) {
    current.current = Math.min(f.duration, Math.max(0, t));
    setTime(current.current);
  }
  function toggle() {
    if (playing) {
      setPlaying(false);
      return;
    }
    sound.unlock();
    if (current.current >= f.duration) seek(0);
    sound.play(current.current === 0 ? "toss" : "pick");
    setPlaying(true);
  }
  useLayoutEffect(() => {
    control.current = { toggle, pause: () => setPlaying(false) };
    return () => {
      control.current = null;
    };
  });
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(),
      id = 0;
    function tick(now: number) {
      const dt = Math.max(0, now - last) / 1000;
      last = now;
      seek(current.current + dt * (half ? 0.5 : 1));
      if (current.current >= f.duration) {
        setPlaying(false);
        sound.play("bounce");
      } else id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, half, f, sound]);
  const state = playing
    ? "Tạm dừng"
    : time === 0
      ? "Ném bóng"
      : time >= f.duration
        ? "Ném lại"
        : "Tiếp tục";
  return (
    <div className="lab-board">
      <div className="lab-telemetry">
        <span>
          t <b>{metric(time)}</b> s
        </span>
        <span>
          x <b>{metric(x)}</b> m
        </span>
        <span>
          y <b>{metric(y)}</b> m
        </span>
      </div>
      <PhysicsStage
        port={port}
        failed={failed}
        f={f}
        other={other}
        time={time}
      />
      <div className="lab-player" data-playing={playing}>
        <input
          type="range"
          min="0"
          max="1000"
          value={Math.round((time / f.duration) * 1000)}
          aria-label="Thời điểm"
          aria-valuetext={metric(time) + " giây"}
          onChange={(e) => {
            setPlaying(false);
            seek(f.duration * (+e.target.value / 1000));
          }}
        />
        <div className="lab-buttons">
          <button className="lab-run" onClick={toggle} aria-keyshortcuts="F">
            {state} <kbd aria-hidden>F</kbd>
          </button>
          <button
            aria-label="Đến đỉnh quỹ đạo"
            onClick={() => {
              setPlaying(false);
              seek(f.duration / 2);
              sound.play("pick");
            }}
          >
            Tới đỉnh
          </button>
          <button
            aria-label="Phát chậm"
            aria-pressed={half}
            title="Phát chậm"
            onClick={() => setHalf(!half)}
          >
            {half ? "0,5×" : "1×"}
          </button>
          <span>
            {metric(time)} / {metric(f.duration)} s
          </span>
        </div>
      </div>
    </div>
  );
}
export default function PhysicsLab({
  port,
  failed,
  sound,
  muted,
  toggleSound,
  close,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const control = useRef<Controls | null>(null);
  const [f, adjust] = useState(initial);
  const [saved, pin] = useState<Flight | undefined>(port?.reference);
  const other =
    saved && (saved.angle !== f.angle || saved.speed !== f.speed)
      ? saved
      : undefined;
  const complementary =
    other?.speed === f.speed && other.angle + f.angle === 90;
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    dialog
      .querySelector<HTMLButtonElement>(".lab-run")
      ?.focus({ preventScroll: true });
    function pause() {
      control.current?.pause();
    }
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", pause);
    return () => {
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", pause);
      dialog.close();
      sound.silence();
    };
  }, [sound]);
  function change(angle: number, speed: number) {
    control.current?.pause();
    adjust(flight(angle, speed));
  }
  return (
    <dialog
      ref={modal}
      className="lab-window"
      aria-labelledby="lab-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        if (
          e.defaultPrevented ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          e.repeat
        )
          return;
        if (e.code === "KeyF") {
          e.preventDefault();
          control.current?.toggle();
        }
        if (e.code === "KeyN") {
          e.preventDefault();
          toggleSound();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="lab-shell">
        <header className="lab-head">
          <h2 id="lab-title">
            <i /> Physics QA <span> / </span> Ném xiên
          </h2>
          <div>
            <button
              onClick={toggleSound}
              aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
              title="Âm thanh (N)"
            >
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                stroke="currentColor"
                fill="none"
                strokeWidth="1.7"
                aria-hidden
              >
                <path d="M3 9h4l5-4v14l-5-4H3z" />
                <path
                  d={
                    muted ? "M16 9l6 6m0-6-6 6" : "M15 8q4 4 0 8M18 5q7 7 0 14"
                  }
                />
              </svg>
            </button>
            <button
              className="lab-close"
              aria-label="Đóng thí nghiệm"
              onClick={close}
            >
              ×
            </button>
          </div>
        </header>
        <div className="lab-layout">
          <Transport
            port={port}
            failed={failed}
            f={f}
            other={other}
            sound={sound}
            control={control}
          />
          <div className="lab-settings">
            <div className="lab-heading">
              <h3>Thông số</h3>
              <button
                onClick={() => {
                  pin(undefined);
                  change(initial.angle, initial.speed);
                }}
              >
                Đặt lại
              </button>
            </div>
            <label>
              Góc ném <strong>{f.angle}°</strong>
              <input
                type="range"
                aria-label="Góc ném"
                min="10"
                max="80"
                value={f.angle}
                aria-valuetext={f.angle + " độ"}
                onChange={(e) => change(+e.target.value, f.speed)}
              />
            </label>
            <label>
              Vận tốc ban đầu <strong>{f.speed} m/s</strong>
              <input
                type="range"
                aria-label="Vận tốc ban đầu"
                min="10"
                max="35"
                value={f.speed}
                aria-valuetext={f.speed + " mét trên giây"}
                onChange={(e) => change(f.angle, +e.target.value)}
              />
            </label>
            <div className="lab-results">
              <div>
                <span>Tầm xa</span>
                <b>{metric(f.distance)} m</b>
              </div>
              <div>
                <span>Độ cao tối đa</span>
                <b>{metric(f.height)} m</b>
              </div>
              <div>
                <span>Thời gian bay</span>
                <b>{metric(f.duration)} s</b>
              </div>
            </div>
            <button
              className="lab-pin"
              aria-pressed={!!saved}
              onClick={() => {
                pin(saved ? undefined : f);
                sound.play("pick");
              }}
            >
              {saved ? "Bỏ đường so sánh" : "Giữ quỹ đạo để so sánh"}
            </button>
            {saved && (
              <p className="lab-held" role="status">
                {saved.angle}° · {saved.speed} m/s · {metric(saved.distance)} m
                <br />
                {other
                  ? complementary
                    ? "Hai góc phụ nhau cho cùng tầm xa nhưng khác độ cao."
                    : "Đường màu xanh là quỹ đạo đã giữ."
                  : "Thay đổi góc hoặc vận tốc để so sánh."}
                {saved.angle !== 45 && !complementary && (
                  <button
                    className="lab-pair"
                    onClick={() => change(90 - saved.angle, saved.speed)}
                  >
                    Thử góc {90 - saved.angle}° với cùng vận tốc →
                  </button>
                )}
              </p>
            )}
            <details>
              <summary>Cách tính</summary>
              <p>
                Bóng rơi về độ cao ban đầu. Bỏ qua sức cản không khí, lấy g =
                9,81 m/s².
              </p>
              <p>
                Vận tốc ngang u = v cos θ = {metric(f.vx)} m/s và vận tốc đứng
                ban đầu w = v sin θ = {metric(f.vy)} m/s.
              </p>
              <p>
                Thời gian bay T = 2w/g. Tầm xa bằng uT. Độ cao tối đa bằng
                w²/(2g). Mô hình tự đổi tỉ lệ để vừa màn hình. Hai quỹ đạo dùng
                chung tỉ lệ khi so sánh.
              </p>
            </details>
          </div>
        </div>
        <footer className="lab-foot">
          <span>g = 9,81 m/s² · Không có sức cản không khí</span>
          <Link href="/projects">Các dự án ↗</Link>
        </footer>
      </div>
    </dialog>
  );
}
