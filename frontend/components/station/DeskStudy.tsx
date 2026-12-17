import {
  attention,
  panelNames,
  surfaces,
  words,
  type Surface,
} from "./attention-desk";
import "./desk-study.css";

const hints: Record<Surface, string> = {
  board:
    "So sánh từ đang chọn với từng khóa K, rồi chuẩn hóa điểm thành trọng số.",
  code: "Chọn một từ để đổi dòng q và xem kết quả của đoạn mã PyTorch.",
  graph: "Đường càng dày, từ đang chọn càng chú ý đến từ ở đầu kia.",
  notes:
    "Nhân mỗi giá trị V với trọng số rồi cộng từng cột. Các số hiển thị đã làm tròn.",
};

export default function DeskStudy({
  tile,
  row,
  step,
  choose,
  hit,
  leave,
}: {
  tile: Surface;
  row: number;
  step: (delta: number) => void;
  choose: (i: number) => void;
  hit: (x: number, y: number) => number | undefined;
  leave: () => void;
}) {
  const { weights, result } = attention(row);
  function target(el: HTMLDivElement, x: number, y: number) {
    const r = el.getBoundingClientRect();
    return hit(
      (2 * (x - r.left)) / r.width - 1,
      1 - (2 * (y - r.top)) / r.height,
    );
  }
  return (
    <section
      className="desk-study"
      aria-label="Ví dụ Attention tại bàn tác giả"
    >
      <div
        className="study-surface"
        aria-hidden="true"
        onPointerMove={(e) => {
          if (e.pointerType === "mouse")
            e.currentTarget.style.cursor =
              target(e.currentTarget, e.clientX, e.clientY) === undefined
                ? ""
                : "pointer";
        }}
        onClick={(e) => {
          const i = target(e.currentTarget, e.clientX, e.clientY);
          if (i !== undefined) choose(i);
        }}
      />
      <div className="study-head">
        <button type="button" aria-keyshortcuts="F Escape" onClick={leave}>
          ← Về phòng <kbd>F</kbd>
        </button>
        <div className="study-tile">
          <button
            type="button"
            aria-label="Xem vật trước"
            aria-keyshortcuts="ArrowLeft"
            onClick={() => step(-1)}
          >
            ‹
          </button>
          <span aria-live="polite">
            <small>0{surfaces.indexOf(tile) + 1} / 04</small>
            {panelNames[tile]}
          </span>
          <button
            type="button"
            aria-label="Xem vật tiếp theo"
            aria-keyshortcuts="ArrowRight"
            onClick={() => step(1)}
          >
            ›
          </button>
        </div>
      </div>
      <div className="study-foot">
        <p>{hints[tile]}</p>
        <div className="study-words" role="group" aria-label="Chọn từ truy vấn">
          <span>
            Từ truy vấn <kbd>Q</kbd>
          </span>
          {words.map((w, i) => (
            <button
              key={w}
              type="button"
              aria-pressed={row === i}
              onClick={() => choose(i)}
            >
              {w}
            </button>
          ))}
        </div>
        <span className="study-readout" role="status">
          {words[row]} có trọng số chú ý{" "}
          {weights
            .map((p, i) => words[i] + " " + (p * 100).toFixed(1) + "%")
            .join(", ")}
          . Kết quả gần bằng {result.map((v) => v.toFixed(2)).join(", ")}.
        </span>
      </div>
    </section>
  );
}
