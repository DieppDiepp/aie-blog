import type { Entry } from "./zones";
import type { Position } from "./movement";
import type { Waypoint } from "./atlas";

// The three stops belong to people, not buildings. Put a landing in front
// of each host rather than walking the visitor through the host's feet.
export const hosts = [
  {
    id: "sach",
    name: "Mai",
    role: "Thủ thư",
    color: "#83ead9",
    x: -4.35,
    z: 8.72,
    yaw: 1.02,
    line: "Mới dựng web à? Thử chạy một container trên máy trước, rồi gắn tên miền nhé.",
    note: "Mai giữ những cuốn sổ nhập môn về Docker và cách tên miền hoạt động.",
    room: "plaza",
    action: "Đến quảng trường",
    topics: ["hoc-docker-qua-du-an-web-that", "domain-dns-tls-cho-nguoi-moi"],
    icon: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  },
  {
    id: "may",
    name: "Khoa",
    role: "Kỹ sư",
    color: "#ffca76",
    x: 5.15,
    z: 8.44,
    yaw: -0.82,
    line: "Code chạy rồi chứ? Đây là cách mình đưa web lên VPS rồi nối tên miền qua Tunnel.",
    note: "Khoa trực phòng máy. Hỏi anh về quy trình triển khai website và Cloudflare Tunnel.",
    room: "lab",
    action: "Đến phòng thí nghiệm",
    topics: [
      "deploy-website-len-vps-github-actions",
      "cloudflare-tunnel-gan-domain-cho-vps",
    ],
    icon: "m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16",
  },
  {
    id: "sao",
    name: "An",
    role: "Nhà thiên văn",
    color: "#dbbdff",
    x: 4.16,
    z: -8.91,
    yaw: 1.46,
    line: "Mỗi đêm mình chụp cả ngàn tấm ảnh. Bạn đoán xem mình cất chúng ở đâu?",
    note: "An tìm cách lưu trữ ảnh từ kính thiên văn và sưu tầm các bài mới của cộng tác viên.",
    room: "sky",
    action: "Đến đài quan sát",
    topics: ["object-storage-minio-vs-cloudflare-r2"],
    icon: "M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5zM5 2v6M2 5h6",
  },
] as const;
export type Host = (typeof hosts)[number];

export function meeting(host: Host): Waypoint {
  return {
    id: "pin",
    host,
    x: host.x + Math.sin(host.yaw) * 1.65,
    z: host.z + Math.cos(host.yaw) * 1.65,
  };
}

export function hostInReach(p: Position, previous?: Host) {
  return hosts.find(
    (h) =>
      (p.x - h.x) ** 2 + (p.z - h.z) ** 2 < (h === previous ? 2.92 : 2.48) ** 2,
  );
}

// Bind the spoken introduction to the article, even if Studio reuses a slug.
const notes = new Map([
  [
    "hoc-docker-qua-du-an-web-that",
    "Mình hay bắt đầu từ file Compose. Bạn thử tìm xem FastAPI nói chuyện với PostgreSQL qua mạng nào nhé.",
  ],
  [
    "domain-dns-tls-cho-nguoi-moi",
    "Bạn vừa gõ tên miền vào trình duyệt. Điều gì xảy ra trước khi kết nối HTTPS được thiết lập?",
  ],
  [
    "deploy-website-len-vps-github-actions",
    "Sau khi push code, làm sao bạn biết VPS đang chạy đúng bản vừa build?",
  ],
  [
    "cloudflare-tunnel-gan-domain-cho-vps",
    "Nếu không mở cổng trên VPS thì yêu cầu từ trình duyệt đi vào bằng đường nào?",
  ],
  [
    "object-storage-minio-vs-cloudflare-r2",
    "Đài quan sát có hàng ngàn tấm ảnh. Bạn muốn tự giữ chúng trên MinIO hay gửi lên R2?",
  ],
]);
export function guideNote(guide: Pick<Host, "line">, article?: Entry) {
  if (!article) return guide.line;
  if (article.storyId !== undefined) {
    return article.author
      ? "Mình tìm được một bài của @" +
          article.author +
          " trong thư viện cộng tác viên. Bạn đọc thử nhé."
      : "Bạn xem thử bài này trong thư viện cộng tác viên nhé.";
  }
  return notes.get(article.slug) ?? guide.line;
}

// Never use list offsets for a recommendation. Studio may deliver a new
// feed after the panel opens. Bind the snapshot to stable, public slugs.
export function suggestions(host: Host, articles: Entry[]) {
  const picks: Entry[] = [];
  for (const slug of host.topics) {
    const item = articles.find(
      (a) => a.slug === slug && a.storyId === undefined,
    );
    if (item) picks.push(item);
  }
  if (host.id === "sao") {
    picks.push(
      ...articles
        .filter((a) => a.storyId !== undefined)
        .sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0))
        .slice(0, 2),
    );
  }
  return picks.length ? picks : articles.slice(0, 2);
}
