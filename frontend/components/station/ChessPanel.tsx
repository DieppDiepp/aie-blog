import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Color, Square } from "chess.js";
import type { ChessState } from "./chess-match";
import type { Specimen } from "./chess-study";
import type { MatchControls } from "./chess-session";
import "./chess-table.css";

const roles: Record<string, [string, string, string]> = {
  k: [
    "Vua",
    "Người giữ ấn",
    "Đi một ô theo mọi hướng, tránh mọi ô đối thủ kiểm soát.",
  ],
  q: [
    "Hậu",
    "Nữ vương tinh tú",
    "Đi ngang, dọc hoặc chéo, qua bao nhiêu ô trống tùy ý.",
  ],
  r: ["Xe", "Tháp canh", "Đi dọc hàng hoặc cột cho đến khi gặp quân khác."],
  b: [
    "Tượng",
    "Người giữ trượng",
    "Đi theo đường chéo. Mỗi tượng luôn ở trên một màu ô.",
  ],
  n: [
    "Mã",
    "Chiến mã",
    "Đi hai ô theo một trục rồi một ô theo trục kia. Có thể nhảy qua quân khác.",
  ],
  p: [
    "Tốt",
    "Học đồ",
    "Tiến một ô và bắt chéo về phía trước. Từ ô xuất phát có thể tiến hai ô nếu đường trống.",
  ],
};
const stepAngle = Math.PI / 6;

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
  const [inspecting, setInspecting] = useState(false);
  const [piece, setPiece] = useState<Specimen>();
  const drag = useRef(0);
  const role = piece && roles[piece.code.toLowerCase()];
  const endStudy = useCallback(() => {
    controls.lower();
    setPiece(undefined);
    setInspecting(false);
    setKey("");
  }, [controls]);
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
  }, [moves.length, inspecting]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (confirm) setConfirm(false);
      else if (guide) setGuide(false);
      else if (state?.promotion) controls.promote();
      else if (inspecting) endStudy();
      else controls.leave();
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [confirm, guide, state?.promotion, controls, inspecting, endStudy]);
  const error = failed || state?.error;
  const modal = confirm || guide || !!state?.promotion;
  const popup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (modal)
      popup.current?.querySelector("button")?.focus({ preventScroll: true });
    else field.current?.focus({ preventScroll: true });
  }, [modal, inspecting, piece]);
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
        data-turn={piece ? "" : undefined}
        aria-label={
          piece
            ? "Kéo ngang hoặc dùng phím trái, phải để xoay quân."
            : inspecting
              ? "Chọn một quân để xem. Có thể gõ tên ô."
              : "Chọn quân rồi chọn ô đến. Có thể gõ tên từng ô, ví dụ e2 rồi e4."
        }
        onPointerDown={(e) => {
          if (!piece || e.button !== 0 || !e.isPrimary) return;
          drag.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (
            !piece ||
            !e.isPrimary ||
            !e.currentTarget.hasPointerCapture(e.pointerId)
          )
            return;
          controls.turn((e.clientX - drag.current) * 0.014);
          drag.current = e.clientX;
        }}
        onClick={(e) => {
          if (modal || piece) return;
          const r = e.currentTarget.parentElement!.getBoundingClientRect();
          const x = ((e.clientX - r.x) * 2) / r.width - 1,
            y = 1 - ((e.clientY - r.y) * 2) / r.height;
          if (inspecting) setPiece(controls.inspect({ x, y }));
          else controls.pick(x, y);
        }}
        onKeyDown={(e) => {
          if (e.altKey || e.metaKey || e.ctrlKey || modal) return;
          if (piece) {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              controls.turn(e.key === "ArrowRight" ? stepAngle : -stepAngle);
            }
            return;
          }
          if (e.repeat) return;
          const k = e.key.toLowerCase();
          if (/^[a-h]$/.test(k)) setKey(k);
          else if (key && /^[1-8]$/.test(k)) {
            const square = (key + k) as Square;
            if (inspecting) setPiece(controls.inspect(square));
            else controls.play(square);
            setKey("");
          }
        }}
      />
      <div className="duel-head" inert={modal}>
        <button onClick={controls.leave} aria-label="Rời bàn cờ">
          ← <span>Quảng trường</span>
        </button>
        <h2>{inspecting ? "Ngắm quân" : "Cờ phù thủy"}</h2>
        <button
          type="button"
          className="duel-loupe"
          aria-label="Ngắm quân"
          title="Ngắm quân"
          aria-pressed={inspecting}
          disabled={!inspecting && (!state || state.thinking || state.moving)}
          onClick={() => {
            if (inspecting) endStudy();
            else {
              setInspecting(true);
              setKey("");
              if (state?.selected)
                setPiece(controls.inspect(state.selected as Square));
            }
          }}
        >
          <svg
            viewBox="0 0 24 24"
            width="21"
            height="21"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="7" />
            <path d="M15 15l6 6M7 10h6M10 7v6" />
          </svg>
        </button>
        <button onClick={() => setGuide(true)} aria-label="Hướng dẫn chơi cờ">
          ?
        </button>
      </div>
      <div className="duel-moves" inert={modal}>
        {inspecting ? (
          <>
            <strong>✦ &nbsp; Bộ cờ của trạm</strong>
            <div className="duel-inscription">
              {role ? role[1] : "Ngắm từng quân cờ"}
            </div>
            <p>
              {piece
                ? "Kéo ngang để xoay. Bấm Esc để đặt quân về ô cũ."
                : "Chạm vào bất kỳ quân nào hoặc gõ tên ô để xem gần. Thế cờ được giữ nguyên."}
            </p>
          </>
        ) : (
          <>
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
            {!moves.length && (
              <p>Chọn quân rồi chọn ô sáng để đi. Bấm kính lúp để xem gần.</p>
            )}
            <a
              href="/stockfish/19.0.2/NOTICE.txt"
              target="_blank"
              rel="noreferrer"
            >
              Stockfish 19 · GPLv3 ↗
            </a>
          </>
        )}
      </div>
      {inspecting ? (
        <div className="duel-console duel-study" inert={modal}>
          <div className="duel-turn">
            <span>
              {piece
                ? piece.code === piece.code.toLowerCase()
                  ? "♚ Đen"
                  : "♔ Trắng"
                : "Trắng hoặc đen"}
            </span>
            <b role="status">{role ? role[0] : "Chọn một quân"}</b>
            <small>{piece?.square ?? (key ? key + "…" : "")}</small>
          </div>
          {role && <p>{role[2]}</p>}
          <div className="duel-actions">
            {piece && (
              <>
                <button
                  aria-label="Xoay trái"
                  onClick={() => controls.turn(-stepAngle)}
                >
                  ↶
                </button>
                <button
                  aria-label="Xoay phải"
                  onClick={() => controls.turn(stepAngle)}
                >
                  ↷
                </button>
              </>
            )}
            <button onClick={endStudy}>
              {piece ? "Đặt xuống" : "Về ván cờ"}
            </button>
          </div>
        </div>
      ) : (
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
      )}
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
                  Chọn biểu tượng kính lúp để xem và xoay từng quân ngay trên
                  bàn. Bấm Esc để trở về ván cờ.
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
