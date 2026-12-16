# ADR 0008. Trạm tri thức và bài cộng tác

Trạng thái thử nghiệm trên nhánh feat/knowledge-station.

## Bối cảnh

Độc giả cần mở thẳng bài cũ ngay cả khi API hoặc WebGL gặp sự cố. Trạm cũng cần hỗ trợ thao tác đi bộ, khám phá từng khu và xuất bản từ tài khoản.

## Quyết định

Giữ Next.js, FastAPI, PostgreSQL và các slug có sẵn. Phần đọc MDX tin cậy tiếp tục theo ADR 0004. Trang chủ là bản đồ ảnh WebP tĩnh có điều hướng bằng fragment. Tải động Three.js khi vào chế độ đi bộ, mở kho cơ khí, xem mô hình ở đài quan sát hoặc mở bàn thí nghiệm. Thư viện vẫn là đường đi ngắn đến bài cũ. Giao diện trạm và đọc thay thế một phần ADR 0006.

Vòng lặp chạy hoàn toàn trên thiết bị người đọc. Mô phỏng di chuyển thuần TypeScript tách khỏi hình học, renderer và giao diện. Chọn Three.js trực tiếp để có thể hủy scene và điều khiển lịch render. Không cần server vật lý, đồng bộ multiplayer hay xử lý GPU trên VPS. Tải một cảnh tại một thời điểm.

Bài do người đọc gửi được lưu ở các bảng riêng, xác thực bằng phiên phía máy chủ. Dùng react-markdown để render văn bản cộng tác với HTML thô bị tắt. Không biên dịch MDX từ nội dung bên ngoài. Thay đổi quyền qua lệnh vận hành. Bất kỳ đăng ký nào cũng bắt đầu bằng vai trò cộng tác viên.

## Hệ quả

Trang chủ và bài cũ không phụ thuộc DB. Chỉ mục cộng tác tải riêng sau khi mở trạm. Kho 3D giữ vị trí bài MDX và nối thêm tối đa 100 bản ghi công khai, không khởi tạo lại WebGL khi API phản hồi. Trình đọc chỉ lấy nội dung lúc mở bài, kiểm tra trạng thái công khai và không lưu vào bộ nhớ đệm dùng chung. Hệ thống chưa có đồng bộ thế giới nhiều người, phòng tùy biến hay mô hình GLB chi tiết. Khi thay hình học cần giữ mốc tọa độ và kiểm thử lối đi.

Studio tải danh sách riêng trước, xác minh quyền đọc và lấy nội dung khi chọn bài. Cách này tránh tải tới 130 bản thảo mỗi lần mở bàn viết. Khi tải lại một thẻ, chỉ gắn nội dung tạm vào đúng bản nháp của người viết nếu máy chủ xác nhận cả chủ bài, trạng thái lẫn phiên bản. Mọi trường hợp còn lại đều mở thành bản sao chưa lưu. Chỉ giữ nội dung đang sửa trong sessionStorage theo tài khoản. Không lưu hàng chờ và quyết định duyệt.

Các phương án đã cân nhắc gồm dựng toàn bộ website trong canvas và chuyển ngay tất cả bài sang DB. Cả hai làm tăng phụ thuộc lúc mở bài trực tiếp và rủi ro cho nội dung cũ.
