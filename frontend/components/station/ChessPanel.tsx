import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Color, Square } from "chess.js";
import type { ChessState } from "./chess-match";
import type { MatchControls } from "./chess-session";
import "./chess-table.css";

export function ChessPanel({
  side,
  state,
  controls,
  failed,
}: {
  side: Color;
  state: ChessState | null;
  controls: MatchControls;
  failed: boolean;
}) {
  const field = useRef<HTMLDivElement>(null);
  const [confirm, setConfirm] = useState(false);
  const [key, setKey] = useState("");
  const [guide, setGuide] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const moves = state?.moves ?? [];
  useLayoutEffect(() => {
    const el = field.current!;
    const resize = () => {
      const a = el.getBoundingClientRect(),
        b = el.parentElement!.getBoundingClientRect();
      controls.resize({
        x: a.x - b.x,
        y: a.y - b.y,
        width: a.width,
        height: a.height,
      });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    return () => observer.disconnect();
  }, [controls]);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [moves.length]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (confirm) setConfirm(false);
      else if (guide) setGuide(false);
      else if (state?.promotion) controls.promote();
      else controls.leave();
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [confirm, guide, state?.promotion, controls]);
  const error = failed || state?.error;
  const modal = confirm || guide || !!state?.promotion;
  const popup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (modal)
      popup.current?.querySelector("button")?.focus({ preventScroll: true });
    else field.current?.focus({ preventScroll: true });
  }, [modal]);
  return (
    <section
      className="duel"
      aria-label="Bàn cờ phù thủy"
      role="dialog"
      aria-modal="true"
    >
      <div
        inert={modal}
        ref={field}
        className="duel-field"
        tabIndex={0}
        role="group"
        aria-label="Chọn quân rồi chọn ô đến. Có thể gõ tên từng ô, ví dụ e2 rồi e4."
        onClick={(e) => {
          if (modal) return;
          const r = e.currentTarget.parentElement!.getBoundingClientRect();
          controls.pick(
            ((e.clientX - r.x) * 2) / r.width - 1,
            1 - ((e.clientY - r.y) * 2) / r.height,
          );
        }}
        onKeyDown={(e) => {
          if (e.altKey || e.metaKey || e.ctrlKey || e.repeat || modal) return;
          const k = e.key.toLowerCase();
          if (/^[a-h]$/.test(k)) setKey(k);
          else if (key && /^[1-8]$/.test(k)) {
            controls.play((key + k) as Square);
            setKey("");
          }
        }}
      />
      <div className="duel-head" inert={modal}>
        <button onClick={controls.leave} aria-label="Rời bàn cờ">
          ← <span>Quảng trường</span>
        </button>
        <h2>Cờ phù thủy</h2>
        <button onClick={() => setGuide(true)} aria-label="Hướng dẫn chơi cờ">
          ?
        </button>
      </div>
      <div className="duel-moves" inert={modal}>
        <strong>Biên bản</strong>
        <ol ref={list}>
          {moves
            .filter((_, i) => i % 2 === 0)
            .map((move, i) => (
              <li key={i}>
                <small>{i + 1}.</small>
                <span>{move}</span>
                <span>{moves[2 * i + 1]}</span>
              </li>
            ))}
        </ol>
        {!moves.length && <p>Chọn một quân, rồi chọn ô sáng để đi.</p>}
        <a href="/stockfish/19.0.2/NOTICE.txt" target="_blank" rel="noreferrer">
          Stockfish 19 · GPLv3 ↗
        </a>
      </div>
      <div className="duel-console" inert={modal}>
        <div className="duel-turn">
          <span>{side === "w" ? "♔ Trắng" : "♚ Đen"}</span>
          <b role="status">
            {failed
              ? "Chưa tải được bàn cờ"
              : (state?.status ?? "Đang xếp quân…")}
          </b>
          <small>
            {key ? key + "…" : (state?.selected ?? moves.at(-1) ?? "")}
          </small>
        </div>
        <div className="duel-actions">
          <select
            aria-label="Độ khó Stockfish"
            disabled={!state}
            value={state?.level ?? 1}
            onChange={(e) => controls.level(Number(e.target.value))}
          >
            <option value={1}>Tập sự</option>
            <option value={2}>Trung bình</option>
            <option value={3}>Cao thủ</option>
          </select>
          {error ? (
            <button onClick={controls.retry}>Thử lại</button>
          ) : (
            <button disabled={!state?.canUndo} onClick={controls.undo}>
              ↶ Đi lại
            </button>
          )}
          <button
            disabled={!state}
            onClick={() =>
              !moves.length || state?.finished
                ? controls.restart()
                : setConfirm(true)
            }
          >
            Ván mới
          </button>
        </div>
      </div>
      {modal && (
        <div className="duel-shield">
          <div className="duel-pop" ref={popup}>
            {guide ? (
              <>
                <h3>Đấu với Stockfish</h3>
                <p>
                  Chạm vào quân của bạn, rồi chạm ô viền xanh. Trên bàn phím, gõ
                  từng ô khi bàn cờ đang được chọn, chẳng hạn e2 rồi e4. Ô đỏ
                  báo vua bị chiếu.
                </p>
                <p>
                  Rời bàn giữ lại ván của từng màu trong lượt khám phá này. Đi
                  lại sẽ quay về trước nước gần nhất của bạn.
                </p>
                <a
                  target="_blank"
                  rel="noreferrer"
                  href="/stockfish/19.0.2/NOTICE.txt"
                >
                  Stockfish 19 · GPLv3 ↗
                </a>
                <button onClick={() => setGuide(false)}>Tiếp tục</button>
              </>
            ) : confirm ? (
              <>
                <h3>Bắt đầu ván mới?</h3>
                <p>
                  Ván hiện tại của quân {side === "w" ? "trắng" : "đen"} sẽ kết
                  thúc.
                </p>
                <button onClick={() => setConfirm(false)}>Giữ ván</button>
                <button
                  onClick={() => {
                    controls.restart();
                    setConfirm(false);
                  }}
                >
                  Ván mới
                </button>
              </>
            ) : (
              <>
                <h3>Phong cấp</h3>
                {Object.entries({ q: "Hậu", r: "Xe", b: "Tượng", n: "Mã" }).map(
                  ([p, label]) => (
                    <button key={p} onClick={() => controls.promote(p)}>
                      {label}
                    </button>
                  ),
                )}
                <button onClick={() => controls.promote()}>Hủy</button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
