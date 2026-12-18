export const rooms = {
  home: { name: "Trạm tri thức", art: 1 },
  plaza: { name: "Quảng trường", art: 2 },
  core: { name: "Lõi tri thức", art: 3 },
  lab: { name: "Phòng thí nghiệm", art: 7 },
  desk: { name: "Phòng tác giả", art: 5 },
  sky: { name: "Đài quan sát", art: 6 },
} as const;

export type Room = keyof typeof rooms;
// Keep the legacy page titles and hashes. On foot, the library is on
// its own island and the archive machine sits underneath the central well.
export function siteName(id: Room) {
  if (id === "plaza") return "Thư viện";
  if (id === "core") return "Giếng tri thức";
  return rooms[id].name;
}
export const destinations: Exclude<Room, "home">[] = [
  "plaza",
  "core",
  "lab",
  "desk",
  "sky",
];
export type Entry = {
  slug: string;
  title: string;
  minutes: number | null;
  updated?: number;
  storyId?: number;
  author?: string;
};
export const interactionDistance = 2.55;
export const zones = [
  { id: "core", x: 0, z: 0, radius: 5.2 },
  { id: "sky", x: 15, z: -7, radius: 3.8 },
  { id: "lab", x: 15, z: 8, radius: 3.8 },
  { id: "desk", x: -14, z: 7, radius: 3.8 },
  { id: "plaza", x: -12, z: -11, radius: 3.8 },
] as const;

export const spines: Record<string, string> = {
  "hoc-docker-qua-du-an-web-that": "DOCKER",
  "deploy-website-len-vps-github-actions": "CI / CD",
  "domain-dns-tls-cho-nguoi-moi": "DNS + TLS",
  "cloudflare-tunnel-gan-domain-cho-vps": "TUNNEL",
  "object-storage-minio-vs-cloudflare-r2": "STORAGE",
};
