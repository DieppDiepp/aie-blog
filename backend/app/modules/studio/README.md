# Tài khoản viết bài

FastAPI đăng ký các bảng writers, writer_sessions và stories khi ứng dụng khởi động. Thời điểm cập nhật dùng mili giây và cột BIGINT. Không đổi bảng posts cũ.

- contributor lưu nháp, gửi duyệt và có thể rút bản đang chờ. Khi đã đăng, cộng tác viên không sửa trực tiếp.
- author tự đăng và gỡ về nháp bài của mình.
- editor có thêm hàng chờ duyệt, được trả về nháp hoặc xuất bản đúng phiên bản đã đọc.

Hàm băm mật khẩu dùng scrypt có salt riêng. Đăng nhập tạo phiên mới, hủy phiên cũ, hết hạn sau bảy ngày. Không lưu token rõ trong DB. Next.js chuyển tiếp danh sách endpoint giới hạn, cookie HttpOnly có phạm vi /api/studio, yêu cầu header riêng cho các thao tác ghi. Trong production đặt FRONTEND_ORIGIN là origin HTTPS thật để cookie có Secure và giữ API trong mạng riêng. Giới hạn tần suất trên một tiến trình web, cần giới hạn bổ sung ở biên nếu mở đăng ký công khai quy mô lớn.

Mỗi lần mở lấy tối đa 100 bài của mình, 30 bản chờ và 100 bài công khai. Bản đầu chưa có khôi phục mật khẩu hay lịch sử phiên bản. Kiểm tra danh tính ngoài hệ thống trước khi nâng quyền. Không sử dụng tài khoản production cho thử nghiệm local.

## Danh sách riêng

GET /api/studio/me chỉ trả thông tin tài khoản và hai danh sách stories, queue gồm id, title, author, status và updated. Nội dung lấy riêng qua GET /api/studio/me/stories/{id} với cookie và X-AIE-Account là tên tài khoản đã mở bàn viết. Nếu tài khoản trong cookie đã đổi, trả 403. Chỉ chủ bài hoặc biên tập viên đang đọc một bài pending mới nhận được nội dung. Trả 404 cho bài không có quyền đọc hoặc không tồn tại. Hai đường dẫn này đều dùng no-store. Cập nhật frontend và backend cùng đợt.

## Lưu đồng thời

Khi tạo mới, bỏ qua id và updated. Khi sửa, gửi duyệt, đăng hoặc rút bài có sẵn qua POST /studio/stories, gửi cả id và updated nhận từ máy chủ. Sau mỗi lần ghi, dùng updated trong phản hồi cho lần kế tiếp. Thiếu phiên bản hoặc phiên bản cũ trả về HTTP 409 nếu người dùng có quyền sửa. Giữ lại phần đang viết để đối chiếu trước khi tải bản mới.

Mọi thao tác ghi bài và duyệt bài đi qua _commit_story. Giá trị updated tăng ít nhất một đơn vị mỗi lần ghi, kể cả khi đồng hồ hệ thống lùi. SQLAlchemy kiểm tra phiên bản trong câu UPDATE để phát hiện thay đổi giữa lúc đọc và ghi. Không cập nhật hàng loạt qua SQL trực tiếp vì sẽ bỏ qua kiểm tra của ORM.

Giao diện gửi thêm account khi viết hoặc duyệt bài. Máy chủ đối chiếu với tài khoản của cookie để tránh gán nhầm bài nếu tab khác đổi tài khoản. Cookie vẫn là nguồn xác thực.

## Chỉ mục công khai

GET /api/studio/public trả tối đa 100 bài published theo updated rồi id giảm dần. Một truy vấn nối tác giả lấy ID, tiêu đề, tên tác giả, thời điểm và độ dài nội dung để ước lượng số phút đọc. Không trả nội dung trong danh sách. GET /api/studio/public/{id} kiểm tra lại trạng thái, trả 404 nếu bài chưa đăng hoặc đã gỡ. Cả hai dùng cùng cách làm tròn số phút, tối thiểu một phút cho mỗi bài.

## Danh mục tác giả

Next.js gọi trực tiếp các đường dẫn nội bộ dưới đây, không cần cookie. Cả hai chỉ tính bài published trên toàn bộ kho, mỗi trang tối đa 20 mục. Tham số page bắt đầu từ 1. Trang vượt giới hạn có items rỗng và giữ nguyên total.

- GET /studio/writers?page=1&q=abc liệt kê tài khoản có bài công khai, mới nhất trước, xếp theo tên khi trùng thời điểm. Bộ lọc khớp một phần tên, không phân biệt hoa thường, coi dấu gạch dưới là ký tự thông thường. Mỗi mục gồm author, count, updated.
- GET /studio/writers/{username}?page=1 trả author cùng các mục giống /studio/public, chỉ gồm bài của tài khoản đó. Tài khoản không có bài công khai và tài khoản không tồn tại cùng trả 404. Khi bài cuối bị gỡ, hồ sơ biến mất ở lần tải tiếp theo.
