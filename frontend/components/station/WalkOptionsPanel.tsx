import { useLayoutEffect, useRef, useState } from "react";
import { defaults, type AdjustSession, type WalkOptions } from "./walk-options";
import { scenicDelay } from "./tour";
import { CharacterPreview } from "./AvatarPicker";
import "./walk-options.css";

function Toggle({
  label,
  on,
  flip,
}: {
  label: string;
  on: boolean;
  flip: () => void;
}) {
  return (
    <button
      type="button"
      className="wo-switch"
      role="switch"
      aria-checked={on}
      onClick={flip}
    >
      {label}
      <span aria-hidden="true" />
    </button>
  );
}
const frameNames = { left: "Trái", center: "Giữa", right: "Phải" } as const;
const themes = { interstellar: "Interstellar", nocturne: "Dạ khúc" } as const;
const modes = { light: "Nhẹ", auto: "Tự động", sharp: "Sắc nét" } as const;
const hints = {
  light: "Giảm số khung hình và độ phân giải để máy đỡ nóng.",
  auto: "Giữ chuyển động mượt cả khi đứng yên, tự điều chỉnh độ nét theo tải máy.",
  sharp: "Tăng giới hạn độ phân giải và dùng nhịp quét của màn hình.",
};
export function WalkOptionsPanel({ session }: { session: AdjustSession }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [prefs, set] = useState(session.current);
  const { close, preview } = session;
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  function update(values: Partial<WalkOptions>) {
    const next = { ...prefs, ...values };
    set(next);
    preview(next);
  }
  return (
    <dialog
      ref={ref}
      className="st-tune"
      aria-labelledby="wo-name"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          e.nativeEvent.isComposing ||
          e.repeat
        )
          return;
        if (e.code === "KeyH") {
          e.preventDefault();
          close(prefs, true);
        }
        if (e.code === "KeyO") {
          e.preventDefault();
          close();
        }
      }}
    >
      <header>
        <div>
          <span>
            <i /> Quảng trường
          </span>
          <h2 id="wo-name">Điều khiển</h2>
        </div>
        <button
          type="button"
          aria-label="Thoát và bỏ thay đổi"
          title="Bỏ thay đổi (Esc)"
          onClick={() => close()}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m5 5 14 14M5 19 19 5" />
          </svg>
        </button>
      </header>
      <div className="wo-body">
        <CharacterPreview host={session.exhibit} />
        <p className="wo-dance">
          Khi đứng yên ngoài trời, bấm chuột trái để múa từng nhịp. Bấm tiếp để
          nối động tác.
        </p>
        <fieldset>
          <legend>Vị trí nhân vật</legend>
          <div className="wo-set">
            {(Object.keys(frameNames) as Array<keyof typeof frameNames>).map(
              (id, i) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={prefs.framing === id}
                  onClick={() => update({ framing: id })}
                >
                  <svg viewBox="0 0 32 24" aria-hidden="true">
                    <path d="M2 8V3h6m16 0h6v5M2 16v5h6m16 0h6v-5" />
                    <g
                      fill="currentColor"
                      stroke="none"
                      transform={"translate(" + (i * 7 - 7) + " 0)"}
                    >
                      <circle cx="16" cy="10" r="3.1" />
                      <path d="M10 18v-1a6 4 0 0 1 12 0v1z" />
                    </g>
                  </svg>
                  {frameNames[id]}
                </button>
              ),
            )}
          </div>
        </fieldset>
        <label className="wo-gain">
          <span>Độ nhạy xoay camera</span>
          <output>{prefs.sensitivity}%</output>
          <input
            type="range"
            min="40"
            max="180"
            step="5"
            value={prefs.sensitivity}
            aria-label="Độ nhạy xoay camera"
            aria-valuetext={prefs.sensitivity + "%"}
            onChange={(e) => update({ sensitivity: e.target.valueAsNumber })}
          />
        </label>
        <fieldset lang="en">
          <legend>Cinematic View</legend>
          <button
            type="button"
            className="wo-scenic"
            aria-keyshortcuts="H"
            onClick={() => close(prefs, true)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 18l7-10 5 7 3-4 5 7H2Z" />
              <circle cx="16" cy="6" r="2.5" />
            </svg>
            Apply and watch <kbd>H</kbd>
          </button>
          <Toggle
            label={"Start after " + scenicDelay + " seconds of inactivity"}
            on={prefs.autoScenic}
            flip={() => update({ autoScenic: !prefs.autoScenic })}
          />
          <p>
            Fly over the islands. Tap or press Esc to return. With reduced
            motion, open manually for a still view.
          </p>
        </fieldset>
        <fieldset>
          <legend>Nhạc nền</legend>
          <div className="wo-set wo-themes">
            {(Object.keys(themes) as Array<keyof typeof themes>).map((id) => (
              <button
                type="button"
                key={id}
                aria-pressed={prefs.musicTheme === id}
                onClick={() => update({ musicTheme: id })}
              >
                {themes[id]}
              </button>
            ))}
          </div>
          <p>
            {prefs.musicTheme === "interstellar"
              ? "Day One · Hans Zimmer · Bản phối organ và dây"
              : "Dạ khúc của trạm · Bản nhạc gốc"}
          </p>
        </fieldset>
        <label className="wo-gain">
          <span>Âm lượng nhạc nền</span>
          <output>{prefs.musicVolume}%</output>
          <input
            type="range"
            min="5"
            max="100"
            step="5"
            value={prefs.musicVolume}
            aria-label="Âm lượng nhạc nền"
            aria-valuetext={prefs.musicVolume + "%"}
            onChange={(e) => update({ musicVolume: e.target.valueAsNumber })}
          />
        </label>
        <label className="wo-gain">
          <span>Giọng nhân vật</span>
          <output>{prefs.voice ? prefs.voice + "%" : "Tắt"}</output>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={prefs.voice}
            aria-label="Giọng nhân vật"
            aria-valuetext={prefs.voice ? prefs.voice + "%" : "Tắt"}
            onChange={(e) => update({ voice: e.target.valueAsNumber })}
          />
        </label>
        <Toggle
          label="Đảo chiều dọc"
          on={prefs.inverted}
          flip={() => update({ inverted: !prefs.inverted })}
        />
        <Toggle
          label="Giữ camera ổn định khi nhảy và lướt"
          on={prefs.steady}
          flip={() => update({ steady: !prefs.steady })}
        />
        <Toggle
          label="Chạm sàn để tự chạy"
          on={prefs.tap}
          flip={() => update({ tap: !prefs.tap })}
        />
        <Toggle
          label="Hiện tên khu và dấu trò chuyện"
          on={prefs.labels}
          flip={() => update({ labels: !prefs.labels })}
        />
        <fieldset>
          <legend>Hình ảnh</legend>
          <div className="wo-set">
            {(Object.keys(modes) as Array<keyof typeof modes>).map((id) => (
              <button
                type="button"
                key={id}
                aria-pressed={prefs.quality === id}
                onClick={() => update({ quality: id })}
              >
                {modes[id]}
              </button>
            ))}
          </div>
          <p>{hints[prefs.quality]}</p>
          {[session.motion, session.stationary].map(
            (motion, index) =>
              motion && (
                <details key={index} className="wo-meter">
                  <summary>
                    {index ? "Đứng yên" : "Đi hoặc xoay camera"}{" "}
                    <strong>{motion.rate} khung/s</strong>
                  </summary>
                  <dl>
                    <div>
                      <dt>Chế độ đã đo</dt>
                      <dd>{modes[motion.quality]}</dd>
                    </div>
                    <div>
                      <dt>Độ phân giải cuối</dt>
                      <dd>
                        {motion.width} × {motion.height} px
                      </dd>
                    </div>
                    <div>
                      <dt>Khoảng ngắt dài nhất</dt>
                      <dd>{motion.longest} ms</dd>
                    </div>
                  </dl>
                  <p>
                    Tính theo số khung hình gửi tới trình duyệt trong{" "}
                    {motion.seconds.toFixed(1).replace(".", ",")} giây gần nhất
                    khi
                    {index
                      ? "đứng yên ngoài trời."
                      : "đi hoặc xoay camera ngoài trời."}
                  </p>
                </details>
              ),
          )}
        </fieldset>
      </div>
      <footer>
        <button
          onClick={() => update(defaults)}
          title="Khôi phục lựa chọn ban đầu"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7" />
          </svg>
          Mặc định
        </button>
        <button onClick={() => close(prefs)}>
          Áp dụng
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m4 13 5 5L20 6" />
          </svg>
        </button>
      </footer>
    </dialog>
  );
}
