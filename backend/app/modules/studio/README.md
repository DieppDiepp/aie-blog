# Tài khoản viết bài

FastAPI đăng ký các bảng writers, writer_sessions và stories khi ứng dụng khởi động. Thời điểm cập nhật dùng mili giây và cột BIGINT. Không đổi bảng posts cũ.

- contributor lưu nháp, gửi duyệt và có thể rút bản đang chờ. Khi đã đăng, cộng tác viên không sửa trực tiếp.
- author tự đăng và gỡ về nháp bài của mình.
- editor có thêm hàng chờ duyệt, được trả về nháp hoặc xuất bản đúng phiên bản đã đọc.

Hàm băm mật khẩu dùng scrypt có salt riêng. Đăng nhập tạo phiên mới, hủy phiên cũ, hết hạn sau bảy ngày. Không lưu token rõ trong DB. Next.js chuyển tiếp danh sách endpoint giới hạn, cookie HttpOnly có phạm vi /api/studio, yêu cầu header riêng cho các thao tác ghi. Trong production đặt FRONTEND_ORIGIN là origin HTTPS thật để cookie có Secure và giữ API trong mạng riêng. Giới hạn tần suất trên một tiến trình web, cần giới hạn bổ sung ở biên nếu mở đăng ký công khai quy mô lớn.

Mỗi lần mở lấy tối đa 100 bài của mình, 30 bản chờ và 100 bài công khai. Bản đầu chưa có khôi phục mật khẩu hay lịch sử phiên bản. Kiểm tra danh tính ngoài hệ thống trước khi nâng quyền. Không sử dụng tài khoản production cho thử nghiệm local.
