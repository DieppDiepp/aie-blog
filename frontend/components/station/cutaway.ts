import type { Entry } from "./zones";
export type Topic = "docker" | "storage" | "dns" | "pipeline" | "tunnel";
export type ComponentNote = {
  label: string;
  title: string;
  body: string;
  anchor: string;
};
export type Exhibit = {
  topic: Topic;
  slug: string;
  name: string;
  parts: [ComponentNote, ComponentNote, ComponentNote];
};

// Match the permanent article identity. The rack can also hold live posts
// and may change order while the mechanical arm is running.
export const exhibits: Exhibit[] = [
  {
    topic: "docker",
    slug: "hoc-docker-qua-du-an-web-that",
    name: "Docker Compose",
    parts: [
      {
        label: "Web",
        title: "Next.js",
        body: "Trình duyệt tải giao diện từ dịch vụ web. Khi cần dữ liệu, giao diện gửi yêu cầu đến API.",
        anchor: "2-nhin-toan-canh-du-an-truoc",
      },
      {
        label: "API",
        title: "FastAPI",
        body: "Trong mạng Compose, API tìm cơ sở dữ liệu bằng tên dịch vụ db. Địa chỉ IP của container có thể thay đổi sau mỗi lần tạo lại.",
        anchor: "4-cong-va-mang-cac-service-tim-nhau-bang-cach-nao",
      },
      {
        label: "Dữ liệu",
        title: "PostgreSQL",
        body: "PostgreSQL ghi dữ liệu vào volume db_data. Khi thay container, bạn có thể gắn lại volume này để đọc tiếp dữ liệu cũ.",
        anchor: "3-docker-compose-yml-doc-file-that-roi-moi-giai-thich",
      },
    ],
  },
  {
    topic: "storage",
    slug: "object-storage-minio-vs-cloudflare-r2",
    name: "Object storage",
    parts: [
      {
        label: "Tệp",
        title: "Bucket & key",
        body: "Mỗi ảnh là một object. Tên bucket và key xác định đúng tấm ảnh cần lấy, kể cả khi hai bucket chứa các tệp trùng tên.",
        anchor: "1-object-storage-la-gi",
      },
      {
        label: "Kho",
        title: "S3 API",
        body: "Ứng dụng dùng cùng giao thức S3 để lưu và đọc ảnh trên cả MinIO và R2. Khi đổi kho, bạn cần đổi địa chỉ và thông tin truy cập.",
        anchor: "2-s3-api-va-vi-sao-s3-compatible-la-tu-khoa-vang",
      },
      {
        label: "CDN",
        title: "Bộ nhớ đệm",
        body: "Khi một bản sao còn hạn ở máy chủ gần người đọc, CDN trả ảnh ngay từ đó. Lượt xem này không cần quay lại kho gốc.",
        anchor: "6-qua-ong-kinh-cdn-cache-moi-la-thu-lam-anh-nhanh",
      },
    ],
  },
  {
    topic: "dns",
    slug: "domain-dns-tls-cho-nguoi-moi",
    name: "Từ tên miền đến HTTPS",
    parts: [
      {
        label: "Tên miền",
        title: "Domain",
        body: "Bạn nhập tên miền để mở trang. Tên miền có thể giữ nguyên khi chủ trang chuyển blog sang một máy chủ khác.",
        anchor: "1-domain-la-gi-thue-o-dau",
      },
      {
        label: "DNS",
        title: "Phân giải tên",
        body: "Trình phân giải tra cứu bản ghi DNS để tìm địa chỉ IP mà trình duyệt sẽ kết nối. Kết quả có thể được lưu tạm.",
        anchor: "2-dns-va-nameserver-tam-ban-do-ten-toi-dia-chi",
      },
      {
        label: "TLS",
        title: "Kết nối HTTPS",
        body: "Trình duyệt kiểm tra chứng chỉ của máy chủ cho tên miền vừa nhập. Hai bên thiết lập khóa để mã hóa dữ liệu trao đổi.",
        anchor: "3-tls-la-gi-https-chung-chi",
      },
    ],
  },
  {
    topic: "pipeline",
    slug: "deploy-website-len-vps-github-actions",
    name: "GitHub Actions",
    parts: [
      {
        label: "Build",
        title: "Đóng gói",
        body: "GitHub Actions đọc Dockerfile, dựng image và gắn thẻ theo mã commit. Từ thẻ này bạn có thể tìm lại bản mã nguồn đã chạy.",
        anchor: "4-doc-cd-yml-phan-build-dung-image-va-day-len-ghcr",
      },
      {
        label: "Registry",
        title: "Kho image",
        body: "Máy build đẩy image lên GitHub Container Registry. Máy chủ có thể tải đúng bản đã đóng gói dù hai máy không dùng chung ổ đĩa.",
        anchor: "2-registry-cho-ban-giao-giua-hai-may",
      },
      {
        label: "Deploy",
        title: "Triển khai",
        body: "Workflow yêu cầu VPS tải image theo thẻ vừa tạo. Docker Compose thay các container cần cập nhật bằng phiên bản mới.",
        anchor: "6-doc-cd-yml-phan-deploy-ssh-sai-server-chay-image-moi",
      },
    ],
  },
  {
    topic: "tunnel",
    slug: "cloudflare-tunnel-gan-domain-cho-vps",
    name: "Cloudflare Tunnel",
    parts: [
      {
        label: "Khách",
        title: "Public hostname",
        body: "Người đọc mở tên miền công khai. Cấu hình route cho biết yêu cầu đến tên miền này sẽ đi tới dịch vụ nào.",
        anchor: "4-public-hostname-va-ba-kieu-route",
      },
      {
        label: "Edge",
        title: "Trạm biên",
        body: "Cloudflare tiếp nhận kết nối HTTPS từ trình duyệt. Chặng từ cloudflared tới ứng dụng có thể dùng HTTP trên cùng máy.",
        anchor: "3-tls-o-edge-http-ben-trong",
      },
      {
        label: "VPS",
        title: "Named tunnel",
        body: "Trên VPS, cloudflared chủ động kết nối ra Cloudflare. Yêu cầu từ trạm biên đi qua đường hầm này để tới ứng dụng.",
        anchor: "1-named-tunnel-duong-ong-co-ten-co-danh-tinh",
      },
    ],
  },
];
export function exhibitFor(entry: Entry | undefined) {
  return entry && entry.storyId === undefined
    ? exhibits.find((x) => x.slug === entry.slug)
    : undefined;
}
