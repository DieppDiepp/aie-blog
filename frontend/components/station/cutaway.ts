import type { Entry } from "./zones";
export type Topic = "docker" | "storage" | "dns" | "pipeline" | "tunnel";
export type ComponentNote = {
  label: string;
  title: string;
  body: string;
  anchor: string;
};
export type ExampleStep = {
  part: 0 | 1 | 2;
  title: string;
  body: string;
};
export type Exhibit = {
  steps: ExampleStep[];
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
    steps: [
      {
        part: 0,
        title: "Mở trang blog",
        body: "Bạn mở trang chủ. Dịch vụ web trả về giao diện, rồi trình duyệt cần danh sách bài viết.",
      },
      {
        part: 1,
        title: "Gọi API",
        body: "Trình duyệt gửi yêu cầu qua cổng đã công bố. FastAPI nhận yêu cầu và chuẩn bị truy vấn.",
      },
      {
        part: 2,
        title: "Đọc dữ liệu",
        body: "API kết nối tới db trong mạng Compose. PostgreSQL tìm các bài đã xuất bản và trả về những dòng phù hợp.",
      },
      {
        part: 1,
        title: "Trả kết quả",
        body: "FastAPI chuyển các dòng dữ liệu thành JSON rồi gửi về trình duyệt.",
      },
      {
        part: 0,
        title: "Hiện bài viết",
        body: "Giao diện nhận JSON và hiển thị tiêu đề. Từ trình duyệt, bạn chỉ cần biết địa chỉ công khai của API.",
      },
    ],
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
    steps: [
      {
        part: 0,
        title: "Đặt tên ảnh",
        body: "Bạn chọn một ảnh bìa. Ứng dụng chọn bucket và tạo key covers/tram.webp cho tệp này.",
      },
      {
        part: 1,
        title: "Gửi ảnh vào kho",
        body: "Ứng dụng dùng S3 API để đưa ảnh vào kho. Bài viết lưu đường dẫn tới ảnh.",
      },
      {
        part: 2,
        title: "Lượt xem đầu",
        body: "Trình duyệt yêu cầu ảnh. Máy chủ CDN gần bạn chưa có bản sao nên phải hỏi kho gốc.",
      },
      {
        part: 1,
        title: "Lấy ảnh gốc",
        body: "Kho tìm đúng key, trả tệp cùng thông tin bộ nhớ đệm. CDN có thể lưu một bản sao nếu cấu hình cho phép.",
      },
      {
        part: 2,
        title: "Lượt xem sau",
        body: "Khi bản sao còn hạn, CDN trả ảnh ngay tại điểm gần người đọc và tránh một lượt gọi về kho.",
      },
    ],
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
    steps: [
      {
        part: 0,
        title: "Gõ tên miền",
        body: "Bạn nhập địa chỉ HTTPS của blog. Trình duyệt cần tìm máy chủ tương ứng với tên miền.",
      },
      {
        part: 1,
        title: "Tra cứu DNS",
        body: "Nếu chưa có bản ghi trong bộ nhớ đệm, trình phân giải tìm địa chỉ IP của tên miền.",
      },
      {
        part: 2,
        title: "Xác thực máy chủ",
        body: "Trình duyệt kết nối đến địa chỉ vừa tìm được và kiểm tra chứng chỉ TLS có hợp lệ cho tên miền này hay không.",
      },
      {
        part: 0,
        title: "Nhận trang web",
        body: "Khi kết nối bảo mật đã sẵn sàng, trình duyệt yêu cầu bài viết và nhận nội dung qua HTTPS.",
      },
    ],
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
    steps: [
      {
        part: 0,
        title: "Đóng gói bản mới",
        body: "Bạn đẩy thay đổi lên nhánh phát hành. Trong ví dụ này, GitHub Actions dùng Dockerfile để tạo image.",
      },
      {
        part: 1,
        title: "Gắn mã phiên bản",
        body: "Máy build đẩy image lên GHCR với thẻ mang mã commit. Máy chủ sẽ dùng chính mã đó để nhận diện bản cần chạy.",
      },
      {
        part: 2,
        title: "Lấy đúng image",
        body: "Bước triển khai yêu cầu máy chủ tải image mang thẻ vừa tạo.",
      },
      {
        part: 2,
        title: "Thay container",
        body: "Compose tạo lại dịch vụ đã thay đổi với image mới. Mã commit trên thẻ giúp đối chiếu phiên bản đang chạy.",
      },
    ],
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
    steps: [
      {
        part: 0,
        title: "Mở địa chỉ blog",
        body: "Trình duyệt gửi yêu cầu đến tên miền công khai đã cấu hình cho blog.",
      },
      {
        part: 1,
        title: "Chọn tuyến",
        body: "Cloudflare tiếp nhận HTTPS ở mạng biên và chuyển yêu cầu vào đường hầm tương ứng với tên miền.",
      },
      {
        part: 2,
        title: "Gọi dịch vụ",
        body: "Trên VPS, cloudflared nhận yêu cầu qua kết nối đã mở ra ngoài và chuyển tiếp tới dịch vụ web nội bộ.",
      },
      {
        part: 1,
        title: "Nhận phản hồi",
        body: "Trang web trả nội dung qua đường hầm về mạng biên. Cloudflare gửi phản hồi tới trình duyệt.",
      },
      {
        part: 0,
        title: "Hiển thị trang",
        body: "Trình duyệt hiển thị bài viết. Địa chỉ người đọc nhìn thấy vẫn là tên miền công khai ban đầu.",
      },
    ],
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
