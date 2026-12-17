# Runbook - Chạy và vận hành dự án

File này trả lời: cần chuẩn bị gì, chạy lệnh nào, và vì sao.
Cập nhật ngay khi thêm hoặc đổi bất kỳ script nào.

## Techstack tổng quan

- Frontend: Next.js (App Router), Tailwind, shadcn/ui, TypeScript.
- Backend: FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2. Quản lý môi trường bằng uv.
- Database: PostgreSQL.
- Hạ tầng: Docker Compose. Dev dùng file `docker-compose.yml`; prod dùng
  `compose.prod.yml`. Ra Internet qua Cloudflare Tunnel (không dùng Caddy). CI/CD bằng
  GitHub Actions.

## Môi trường phát triển: WSL2

- Repo sống trong WSL tại `~/projects/aie-blog` (Ubuntu), không phải ở ổ Windows.
- Lý do: giống VPS Linux nhất, I/O nhanh, tránh lỗi CRLF. Không dùng `/mnt/d`.
- Sửa code: VS Code với extension WSL, hoặc path `\\wsl.localhost\Ubuntu\home\nguyen\projects\aie-blog`.
- Mọi lệnh dưới đây chạy trong terminal WSL (gõ `wsl` để vào).

## Yêu cầu môi trường (cài trước một lần)

- Docker và Docker Compose (đã có sẵn qua Docker Desktop backend WSL2).
- Node.js (cho frontend khi chạy ngoài Docker).
- uv (quản lý Python env và dependency cho backend).
- gh CLI để xác thực và push GitHub: cài rồi chạy `gh auth login` một lần.

## Các lệnh chính

### Chạy toàn hệ thống ở môi trường dev

- Chuẩn bị: copy `.env.example` thành `.env` ở thư mục gốc.
- Lệnh: `docker compose up --build`
- Vì sao: dựng đồng thời db, api, web trong container để giống môi trường thật.
- Sau khi chạy: web ở http://localhost:3000, api docs ở http://localhost:8000/docs.

### Thêm một bài viết mới (theo ADR-0004)

- Tạo thư mục `frontend/content/posts/<slug>/` với file `index.mdx` bên trong.
- Đầu file cần frontmatter: `title`, `summary`, `date` (YYYY-MM-DD), `tags`
  (mảng `{label, variant}`, variant là `topic`/`easy`/`mid`/`hard`), và tuỳ
  chọn `draft: true` nếu chưa muốn xuất hiện ở danh sách bài.
- Thân bài viết bằng Markdown/MDX ngay dưới frontmatter. Trang chủ, `/blog`
  và `/blog/[slug]` đọc thẳng từ thư mục này, không qua DB.
- Xem thử: `docker compose up --build` (hoặc `npm run dev` nếu chạy FE
  ngoài Docker), rồi mở `/blog/<slug>`.
- Lưu ý: endpoint `POST /posts` trên backend vẫn còn nhưng FE không đọc DB
  cho nội dung bài nữa (xem ADR-0004); DB sẽ dùng lại khi làm bước đồng bộ
  metadata cho tìm kiếm và Knowledge Graph.

### Thêm một dự án mới (theo ADR-0007)

- Tạo thư mục `frontend/content/projects/<slug>/` với file `index.mdx` bên
  trong. Không cần đổi code: `/projects` và `/authors/<slug>` đọc thẳng từ đây.
- Frontmatter cần: `title`, `summary`, `date` (YYYY-MM-DD), `author` (slug
  trong `lib/authors.ts`), `field` (slug trong `PROJECT_FIELDS` ở
  `lib/project-types.ts`), `metrics` (đúng ba, tối đa một cái `accent: true`),
  và tuỳ chọn `tags`, `chapters`, `artifacts`, `cover`, `thumbnail`,
  `draft: true`.
- Ảnh làm theo mục ảnh dự án trong `docs/skills/README.md`; chưa có thì bỏ
  trống, UI hiện ô placeholder.
- Xem thử ở `/projects` và trang tác giả của `author` đó.

### Thêm ảnh vào bài (media trên Cloudflare R2)

Ảnh KHÔNG commit vào Git (xem ADR-0005). Ảnh nằm trên Cloudflare R2, đọc công
khai qua CDN tại `https://media.aiengineerblog.com`, tác giả upload bằng rclone.
Chi tiết khái niệm ở hai bài draft object-storage-minio-vs-r2 và
setup-cloudflare-r2-rclone.

Chuẩn bị một lần (đã làm 2026-08-30):

- Bucket R2 `aie-blog-media` (private).
- Custom domain `media.aiengineerblog.com` gắn vào bucket. KHÔNG dùng public
  r2.dev URL (bị bóp băng thông).
- R2 API token loại Account, quyền Object Read & Write, scope đúng bucket đó.
- Cấu hình rclone tại `~/.config/rclone/rclone.conf` (remote tên `r2`,
  `chmod 600`). Khóa chỉ nằm trên máy dev, không vào git, VPS, hay image.

Mỗi lần thêm ảnh:

- Tuỳ chọn nén về webp cho nhẹ: `cwebp input.png -q 82 -o ten.webp`.
- Upload theo quy ước path `posts/<slug>/<ten>.webp`:
  `rclone copyto ./ten.webp r2:aie-blog-media/posts/<slug>/ten.webp --header-upload "Cache-Control: public, max-age=31536000, immutable" --s3-no-check-bucket`
- Chèn vào MDX bằng URL public:
  `![alt](https://media.aiengineerblog.com/posts/<slug>/ten.webp)`. Ảnh bìa để ở
  frontmatter `thumbnail: <url>`.
- Kiểm chứng: `curl -I <url>` thấy `HTTP/2 200` và `cache-control` đúng; gọi lần
  hai thấy `cf-cache-status: HIT` là CDN đã cache.

Ghi chú: `rclone lsd r2:` báo 403 là BÌNH THƯỜNG (token scope hẹp không liệt kê
được toàn tài khoản); dùng `rclone ls r2:aie-blog-media` để xem bên trong bucket.

### Dừng hệ thống

- Lệnh: `docker compose down` (thêm `-v` nếu muốn xoá luôn dữ liệu Postgres).

## Ghi chú backend với uv

- Chạy backend ngoài Docker: trong `backend/` gõ `uv sync` rồi
  `uv run uvicorn app.main:app --reload`.
- Lý do: mỗi service quản lý phụ thuộc riêng; uv dựng môi trường từ `pyproject.toml`.

## Lưu ý giai đoạn skeleton

- Bảng DB được tạo tự động bằng `create_all` lúc app khởi động.
- Khi schema ổn định sẽ chuyển sang Alembic migration (chưa làm bây giờ).

## CI/CD

- CI (`.github/workflows/ci.yml`): chạy trên máy ảo của GitHub, KHÔNG đụng VPS.
  Mỗi push hoặc pull request: check backend (uv sync + import) và frontend (npm build).
  Mục đích: chặn code hỏng lọt vào `main`.
- CD (`.github/workflows/cd.yml`): đang dựng từng bước. Giai đoạn 1 ĐÃ CÓ: mỗi push
  lên `main` sẽ build hai Docker image (api, web) và đẩy lên GHCR
  (`ghcr.io/dieppdiepp/aie-blog-api|web`), gắn tag `latest` và tag git SHA. Dùng
  `GITHUB_TOKEN` tự cấp (quyền `packages: write`), không cần secret thủ công cho bước này.
- CD giai đoạn 2 (deploy lên VPS): ĐÃ CÓ (job `deploy` trong `cd.yml`, chạy sau khi
  build xong). Job SSH vào VPS, copy `compose.prod.yml` lên, rồi chạy
  `docker compose -f compose.prod.yml --env-file .env.prod pull && up -d` với
  `IMAGE_TAG=<git sha>` để VPS chạy đúng bản của commit.
  - `compose.prod.yml`: stack prod, dùng `image:` từ GHCR thay vì `build:`, không mở
    cổng ra host, có `restart: unless-stopped` và healthcheck.
  - Secrets đã đặt sẵn trên GitHub: `VPS_SSH_KEY` (deploy key riêng), `VPS_HOST`,
    `VPS_USER`, `VPS_SSH_PORT`.
  - GHCR để private: đã `docker login ghcr.io` một lần trên VPS bằng PAT
    `read:packages`, Docker nhớ credential nên pull sau không cần login lại.
  - `.env.prod` (mật khẩu DB, ...) nằm trên VPS tại `~/aie-blog/`, không vào git.
  - Ra Internet bằng Cloudflare quick tunnel (`cloudflared tunnel --url http://web:3000`),
    không token, không domain. URL ngẫu nhiên `*.trycloudflare.com`, đọc trong log
    cloudflared (job deploy tự in ra). Muốn URL ổn định thì đổi sang named tunnel + domain.

## Trạm tri thức và Studio

Xem ADR 0008, frontend/components/station/README.md và backend/app/modules/studio/README.md.

Chạy trong hai terminal tại gốc repo WSL. Cấu hình bên dưới chỉ dành cho preview cục bộ với SQLite riêng trong .venv. Khi xóa .venv, dữ liệu thử cũng mất.

```bash
cd backend
uv sync --frozen
DATABASE_URL=sqlite:///./.venv/station-preview.sqlite3 FRONTEND_ORIGIN=http://127.0.0.1:3420 uv run uvicorn app.main:app --host 127.0.0.1 --port 8418
```

```bash
cd frontend
npm ci
npm run test:walk
API_URL=http://127.0.0.1:8418 npm run dev -- --hostname 127.0.0.1 --port 3420
```

Dùng /#walk, /#core, /#machine, /studio và /blog. Tạo tài khoản qua /studio rồi cấp vai trò theo tên tài khoản đã xác minh. Ví dụ trong backend của bản thử, thay USERNAME bằng tên thật đã đăng ký.

```bash
DATABASE_URL=sqlite:///./.venv/station-preview.sqlite3 uv run python -m app.modules.studio.role USERNAME editor
uv run python -m pytest -q
```

Trước triển khai, sao lưu DB, kiểm thử với PostgreSQL, kiểm tra FRONTEND_ORIGIN HTTPS và API_URL nội bộ, chạy CI và kiểm tra trên thiết bị thật. Dùng npm ci trong môi trường sạch, không dùng lẫn với node_modules do pnpm quản lý. Ảnh Docker standalone cần cả content, public và .next/static. Không mở cổng API công khai. Không cấp quyền tự động cho tài khoản đầu tiên.

Trong container API, lệnh quản lý sau chỉ áp dụng cho tài khoản đã xác minh.

```bash
/app/.venv/bin/python -m app.modules.studio.role USERNAME author
```

## Kiểm thử tương tác 3D

Trong thư mục `frontend`, chạy `npm ci` rồi `npm run test:walk` để kiểm tra mô phỏng ở 20–165 Hz, lướt, va chạm và đường đi giữa năm khu. Kiểm tra cả nhấn và nhả phím hướng giữa hai khung hình, sau đó dừng hoặc đổi đường. Các bài kiểm thử này không cần WebGL. Kiểm tra thêm 360 vị trí ở rìa sàn đến từng khu, tốc độ qua khúc cua, camera, nhịp vẽ lúc nghỉ, mũi tên và vệt lướt.

Chrome ẩn trên Windows vẫn có thể di chuyển con trỏ thật khi kiểm thử khóa chuột. Ba bộ kiểm thử trình duyệt dùng chung `tests/station-chrome.cjs` và dừng trước khi nạp Playwright nếu Node chạy trên Windows. Trên laptop đang sử dụng, chạy `npm run test:walk`. Không sao chép các bài kiểm thử qua Windows để chạy Chrome của máy chủ.

Trong môi trường Linux cô lập với màn hình và thiết bị nhập của người dùng, cài Chrome cùng hệ điều hành với Node. Mở bản dev cổng 3420 như trên rồi chạy `STATION_PORT=3420 npm run test:browser` trong terminal khác. Cổng mặc định 3418 dành cho bản standalone local. Bộ test Playwright Core dùng hồ sơ tạm và chế độ headless. Đặt `STATION_SCREENSHOTS=1` nếu cần ảnh kiểm tra thủ công. Các bài kiểm thử xác minh Pointer Lock, giữ Alt, mất focus, Esc, lướt bằng chuột phải, tương tác F, bản đồ M, dẫn đường bằng F, đường trên bản đồ nhỏ, hủy bằng X hoặc chạm tên đích, dịch chuyển, popup trên màn hình dọc và ngang, tín hiệu Web Audio và lựa chọn tắt tiếng. Kiểm tra tín hiệu không đánh giá âm lượng loa hay chất lượng âm thanh trên thiết bị thực.

CI dựng bản standalone, khởi động trên loopback và chạy bộ test trình duyệt với Chrome của runner. Font Archivo, Newsreader và Geist Mono được đóng gói từ các phiên bản Fontsource trong lockfile. Bước build không cần truy cập Google Fonts.

### Đóng gói và kiểm tra bàn cờ

Chạy `npm ci` có cả phụ thuộc phát triển trong bước build frontend. Các lệnh `npm run dev`, `npm run test:walk` và `npm run build` tự chạy `prepare-chess.mjs` để trích bản Stockfish 19 Lite Single, giấy phép và thông tin nguồn vào `public/stockfish/19.0.2/`. Đưa thư mục public vào bản standalone như trong Dockerfile. Không đưa toàn bộ gói Stockfish vào ảnh chạy.

Kiểm tra `/stockfish/19.0.2/stockfish-19-lite-single.js` và tệp cùng tên đuôi `.wasm` trả HTTP 200 cùng nguồn với trang, WASM có kiểu `application/wasm`. Khi nâng phiên bản, đồng bộ tên tệp và đường dẫn trong script đóng gói, Worker, thông báo nguồn, giao diện và kiểm thử. `npm run test:walk` khởi chạy bản WASM thực trong Node và thử cả ba cấp độ.

### Kiểm thử camera và hiệu năng quảng trường

Trong `frontend`, `npm run test:walk` chạy cả `tests/scene.cjs` để kiểm tra hình học sau khi ghép, chỉ mục vượt 65 nghìn đỉnh, độ trễ thu phóng, hủy thao tác đa điểm và giảm rồi khôi phục độ phân giải. `npm run test:browser` chạy `tests/lens-check.cjs` trên Chrome, thử cuộn để thu phóng, cuộn để chọn khi đến gần, Alt, R, thu phóng hai ngón, chạy và xoay đồng thời. Kiểm tra thêm nhãn Lõi tri thức trên màn hình nhỏ, bản đồ nhỏ và lỗi biên dịch shader. Bật `STATION_SCREENSHOTS=1` để xem ảnh có tiền tố `orbit-`.

Khi đo chi phí bộ đệm WebGL trên trang mới mở, cộng số byte của các mảng truyền vào `bufferData` cho canvas trong `.st-world`. Đo riêng `/#walk` và `/#machine` với cùng kích thước, trình duyệt và thời điểm quan sát. Phép đo này không bao gồm texture và không biểu thị tổng VRAM. Đếm cả lệnh vẽ có và không có chỉ mục khi kiểm tra việc dừng vẽ.

### Kiểm thử mốc tự đặt và chạy đến cửa

Trong frontend, `npm run test:walk` kiểm tra điểm chạm trên bản đồ ở nhiều tỉ lệ, hướng cửa và hướng nhìn sau khi đi giữa các khu ở 24, 60 và 144 Hz. Bộ kiểm thử hình học kiểm tra tất cả các tấm lá ngoài rìa trạm và khoảng cách khi camera đổi góc gần tường.

`npm run test:browser` chạy `tests/waypoint-check.cjs` trên Chrome. Thử Shift cùng mũi tên, kéo và chụm để phóng bản đồ, đặt mốc, đi vòng qua lõi, mở lại bản đồ trong khi chạy, dịch chuyển và kiểm tra vị trí thật trên radar. Kiểm tra nút ở cả 320 × 480 và 480 × 320. Với `STATION_SCREENSHOTS=1`, xem ảnh `waypoint-desk-signal.png`, `waypoint-phone-arrival.png` và `jump-boost.png`. Ảnh cuối dùng để rà xem tán cây có che nhân vật khi giữ Lướt và kéo cần ảo tới sát mép sàn hay không.

### Kiểm thử kho trích xuất

Trong frontend, bộ `npm run test:walk` chạy cả `tests/extraction.cjs` để kiểm tra thời điểm mở cửa, thẻ nằm đúng khay, độ dài tay máy, đổi bài liên tiếp và tạm dừng đồng hồ. Bộ `npm run test:browser` chạy `tests/machine-check.cjs` trên Chrome với các phím Space, R, mũi tên, Esc và F. Kiểm tra cả vòng vẽ khi tạm dừng, tua bằng chuột, phát lại khi bật giảm chuyển động, bố cục cảm ứng từ 320 px đến 844 px và liên kết từng bài trước và sau khi mất WebGL. Đặt `STATION_SCREENSHOTS=1` để lưu ảnh toàn cảnh, lúc kéo khay, khi mở thẻ và sau khi xoay điện thoại.

Bộ `tests/inspection-check.cjs` kiểm tra mở danh sách trước khi tải xong cảnh 3D trên mạng chậm, M, /, tìm kiếm và F trong kho, phóng to bằng hai ngón, chạm đúng mặt thẻ và đổi bài mà vẫn giữ canvas. Kiểm tra thêm khi xoay màn hình 320 × 480 và 568 × 320. Kiểm thử camera và chuyển động giữa các cửa nằm trong `tests/extraction.cjs`. Khi sửa hình học, `tests/machine-check.cjs` đếm lệnh vẽ và tam giác của một khung hình thẻ đã mở ở 1366 × 820. Giới hạn hồi quy là 116 lệnh và 170.000 tam giác sau khởi tạo. Đo riêng tốc độ trên thiết bị thực khi cần đánh giá trải nghiệm chơi.

### Kiểm thử trang tổng quan

Bộ `npm run test:browser` chạy `tests/overview-check.cjs` để kiểm tra năm nút trên ảnh ở màn hình dọc và ngang, tìm bài tiếng Việt không dấu và trả tiêu điểm khi đóng danh mục. Kiểm tra thêm ←, →, F, mở bản đồ bằng M khi chưa tạo WebGL, dẫn đường từ phòng và dịch chuyển bằng cảm ứng từ trang chủ. Khi bật `STATION_SCREENSHOTS=1`, ảnh lưu có tiền tố `overview-`. Bộ `npm run test:walk` kiểm tra vị trí khôi phục khi dữ liệu lưu bị hỏng, bị chặn hoặc nằm trong vật cản.

### Kiểm thử di chuyển trên không

Trong frontend, `npm run test:walk` kiểm tra quỹ đạo, quán tính, va chạm, dẫn đường, vệt lướt, ngắt chuyển động và số lần tiếp đất ở các tần số từ 24 đến 144 Hz. `npm run test:browser` chạy `tests/jump-check.cjs` trên Chrome. Giữ Space chỉ nhảy một lần. Bấm R để về điểm đầu. Khi dùng màn hình cảm ứng, giữ cần ảo rồi chạm Nhảy và Lướt bằng các ngón khác. Kiểm tra ảnh jump-portrait.png nếu bật STATION_SCREENSHOTS=1.

### Kiểm thử quảng trường nổi

Trong frontend, `npm run test:walk` kiểm tra định dạng đỉnh, kích thước và số tam giác tương đối của vành máy, giới hạn hình học bổ sung, tốc độ tàu ở nhiều tần số màn hình, cửa đổi chiều và giảm chuyển động. `npm run test:browser` đưa người đi bộ đến Phòng tác giả rồi lùi ra, đo lượng dữ liệu gửi ban đầu qua bufferData và kiểm tra các cánh cửa đóng mở theo đúng lựa chọn F. Với STATION_SCREENSHOTS=1 xem ảnh plaza-desk.png.

Kiểm tra tay trên /#walk bằng cách ngẩng nhìn đường tàu và cúi nhìn hồ ở chân lõi. Tới gần ba phòng có cửa trượt, kiểm tra tranh phía trong, giữ Alt và thử chọn hành động bằng chuột. Thử lại với tùy chọn giảm chuyển động để xác nhận các cửa vẫn mở ngay và cảnh nền dừng.

### Kiểm thử bài cộng tác trong trạm

Trong frontend, `npm run test:walk` kiểm tra lọc chỉ mục và tìm bài không dấu. `npm run test:browser` chạy `tests/catalog-check.cjs` với phản hồi giả lập để thử API trả chậm trong lúc khóa chuột và trích xuất, lọc trong kho, lỗi mạng và thử lại từ thư viện. Bộ này không cần tạo tài khoản.

Để thử xuyên suốt với API thật trên máy, chọn ID của một bài đã đăng trong kết quả GET /api/studio/public. Ví dụ nếu có bài số 1 trên preview thì chạy `STATION_PORT=3418 STATION_PUBLIC_POST_ID=1 npm run test:browser` trong frontend với Chrome. Phép thử thêm ở `tests/public-reader.cjs` chọn bài trong kho, trích xuất, mở bằng F, kiểm tra đề mục và dấu trang trên nhiều kích thước. Thao tác lưu chỉ ghi vào trình duyệt thử nghiệm. Bỏ biến STATION_PUBLIC_POST_ID nếu chưa có bài.

Thư viện và bộ lọc Đã lưu chỉ liệt kê bài cộng tác trong 100 bài công khai cập nhật gần nhất. Bài cũ hơn vẫn đọc được qua đường dẫn trực tiếp nếu còn công khai. Sau khi duyệt hoặc gỡ bài, tải lại trang để làm mới chỉ mục.

### Kiểm thử ánh sáng và máy ảnh

Chạy `npm run test:walk` và `npm run test:browser` trong frontend. Các phép thử ở `tests/daylight.cjs` kiểm tra chuyển màu ở tần số khác nhau, bộ nhớ bị chặn, giải phóng texture và giới hạn camera quanh các cửa. `tests/sundial-check.cjs` theo dõi các lần tải texture và trọng số trên WebGL thật, kiểm tra chuyển sáng khi đang khóa chuột và dùng cảm ứng. `tests/camera-check.cjs` kiểm tra khung ngắm ngừng vẽ, khôi phục chuột, mất tiêu điểm, vùng chạm khi đổi hướng màn hình, kích thước PNG và giải phóng URL tạm.

Để thử tay, mở /#walk, chọn T hai lần rồi bấm P. Chụm, xoay, thử ẩn nhân vật và bật lưới. Nhấn F để xem trước rồi lưu PNG. Ảnh phải có cảnh 3D, không lẫn nút điều khiển hay đường dẫn trên sàn. Nhấn P để tiếp tục hành trình. Chọn `STATION_SCREENSHOTS=1` khi chạy bộ thử trình duyệt cục bộ để giữ ảnh đối chiếu cho cả ba điều kiện sáng.

### Kiểm thử trình đọc

Lệnh `npm run test:browser` cũng chạy `frontend/tests/reader-check.cjs`. Kiểm thử dùng Chrome với bộ nhớ cục bộ riêng, chặn mạng ngoài loopback khi đọc và kiểm tra tiêu đề, số mục, neo liên kết trên năm bài. Luồng tương tác kiểm tra lưu, lọc và bỏ lưu, dữ liệu hỏng, quyền lưu bị chặn, nhảy đến đề mục và bố cục ở chiều rộng 1280, 390 và 320 px. Ảnh nội dung trên CDN cần kiểm tra riêng nếu thay URL trong MDX.

### Kiểm thử danh mục tác giả và dự án

Chạy API và frontend cùng phiên bản. Từ frontend, `npm run test:walk` chạy cả `tests/writers.cjs`. `npm run test:browser` chạy thêm `tests/folio-check.cjs` trên màn hình lớn, điện thoại và máy tính bảng. Kiểm tra trang danh mục, tìm kiếm, xóa bộ lọc, hồ sơ Nguyên, liên kết dự án, ảnh bị chặn và điều hướng theo lĩnh vực. Không cần tạo tài khoản cho bước này. Khi có hơn 20 tác giả công khai, bộ test kiểm tra hai trang đầu. Với STATION_PUBLIC_POST_ID của bài nằm trong 100 bài mới nhất, bộ test còn mở hồ sơ Studio, tìm bài rồi đi từ tên tác giả về đúng hồ sơ.

Dùng `python -m pytest -q tests/test_studio.py` trong môi trường backend để kiểm tra phân trang qua mốc 100 bài, tác giả chỉ có nháp, tên tài khoản có gạch dưới và trạng thái sau khi gỡ bài. Các bài thử dùng SQLite trong bộ nhớ.

### Kiểm tra phòng tác giả

Lệnh `npm run test:browser` chạy cả `frontend/tests/studio-check.cjs` với phản hồi API giả lập trong Chrome. Kiểm tra đăng ký, soạn Markdown, hoàn tác, lưu bằng bàn phím, tải tệp, mất mạng, xung đột giữa tab, bài đã khóa và duyệt bài trên màn hình nhỏ. Không dùng tài khoản thật. Từ backend chạy `uv run --frozen python -m pytest -q tests/test_studio.py` để kiểm tra quyền, cập nhật đồng thời và phiên bản trong SQLite tạm.

Bộ kiểm thử trình duyệt còn chạy `room-check.cjs` ở 12 kích thước màn hình và `recovery-check.cjs` để kiểm tra tải lại khi đang viết, khôi phục cùng phiên bản, tách bản sao khi khác phiên bản, mất quyền đọc, tìm kiếm và xóa bản tạm. `npm run test:walk` chạy cả kiểm thử định dạng Markdown và bộ nhớ thẻ bị chặn. Sau khi cập nhật đồng thời web và API, kiểm tra GET /api/studio/me chỉ trả thông tin tóm tắt. Chọn một bài để kiểm tra yêu cầu có X-AIE-Account đến /api/studio/me/stories/{id}.

Để kiểm tra thủ công qua proxy thật, dùng tài khoản thử trên bản local. Lưu nháp, mở cùng bài trong tab thứ hai rồi lưu nội dung khác từ tab đầu. Khi lưu tab thứ hai, phải có cảnh báo xung đột. Thử Giữ thành bản sao rồi Lưu nháp và kiểm tra cả hai bài sau khi tải lại.

### Kiểm tra đài quan sát

Bộ npm run test:browser chạy frontend/tests/observatory-check.cjs trên Chrome. Từ /#sky dùng F để mở /graph. Kiểm tra chọn chủ đề bằng phím và kéo, khôi phục chủ đề sau khi tải lại, vùng bấm và nhãn ở 320, 390, 870 px, tắt tiếng, mất WebGL và Esc để quay về. Khi kiểm tra tay, thử thêm /graph#he-thong và /graph#machine-learning rồi mở bài từ quỹ đạo và danh sách.

### Kiểm tra thí nghiệm ném xiên

Lệnh npm run test:walk trong frontend chạy cả tests/physics.cjs để kiểm tra điểm đầu và cuối, đỉnh, bảo toàn cơ năng, hai góc phụ nhau, tỉ lệ và biên hiển thị. Bộ npm run test:browser chạy tests/lab-check.cjs để kiểm tra F, N, Esc, tua thời gian, xoay bàn, so sánh, GPU khi tạm dừng, đổi cửa sổ, mất WebGL và bố cục dọc ngang.

Để thử tay, mở /#lab, bấm F, giữ quỹ đạo 38° ở 25 m/s và thử 52°. Cả hai có cùng tầm xa 61,82 m. Độ cao cực đại lần lượt là 12,07 m và 19,78 m. So sánh kết quả khi đổi qua lại giữa bàn 3D và đồ thị.
