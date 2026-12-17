// Copy visible typesetting to the spare sheet exactly once at pickup.
// Browser line breaks, scroll position and font metrics survive the fold.
// The texture never contains external images or HTML.
export function imprintPage(canvas: HTMLCanvasElement, page: HTMLElement) {
  const c = canvas.getContext("2d")!;
  const bounds = page.getBoundingClientRect();
  const scroll = page.querySelector(".book-scroll,.paper-scroll");
  if (!bounds.width || !bounds.height || !scroll) return;
  const area = scroll.getBoundingClientRect();
  c.save();
  c.scale(canvas.width / bounds.width, canvas.height / bounds.height);
  c.translate(-bounds.left, -bounds.top);
  c.textBaseline = "middle";
  function copy(el: Element) {
    const box = el.getBoundingClientRect();
    if (box.bottom < bounds.top || box.top > bounds.bottom || !box.width)
      return;
    const style = getComputedStyle(el);
    c.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
    c.letterSpacing =
      style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
    c.fillStyle = style.color;
    const range = document.createRange();
    for (const text of el.childNodes) {
      if (text.nodeType !== Node.TEXT_NODE || !text.textContent) continue;
      const input = text.textContent;
      for (const match of input.matchAll(/\S+/gu)) {
        range.setStart(text, match.index);
        range.setEnd(text, match.index + match[0].length);
        const rect = range.getBoundingClientRect();
        if (rect.bottom < bounds.top || rect.top > bounds.bottom) continue;
        const word =
          style.textTransform === "uppercase"
            ? match[0].toUpperCase()
            : match[0];
        c.fillText(word, rect.x, rect.y + rect.height * 0.5);
      }
    }
  }
  page
    .querySelectorAll(
      ".book-imprint span,footer a,footer span,.paper-tools span,.paper-tools output,.paper-tools button",
    )
    .forEach(copy);
  const nav = page.querySelector(".paper-layout nav");
  if (nav?.clientWidth) {
    const r = nav.getBoundingClientRect();
    c.save();
    c.beginPath();
    c.rect(r.x, r.y, r.width, r.height);
    c.clip();
    nav.querySelectorAll("strong,button").forEach(copy);
    c.restore();
  }
  c.beginPath();
  c.rect(area.x, area.y, area.width, area.height);
  c.clip();
  const portrait = scroll.querySelector<HTMLImageElement>(
    ".book-scroll header img",
  );
  if (
    portrait?.complete &&
    portrait.naturalWidth &&
    new URL(portrait.src).origin === location.origin
  ) {
    const rect = portrait.getBoundingClientRect();
    c.save();
    c.beginPath();
    c.arc(
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
      rect.width / 2,
      0,
      Math.PI * 2,
    );
    c.clip();
    c.drawImage(portrait, rect.x, rect.y, rect.width, rect.height);
    c.restore();
  }
  scroll
    .querySelectorAll("h1,p,h2,h3,small,li,strong,em,p code,p a")
    .forEach(copy);
  c.restore();
}
