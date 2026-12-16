# Trạm tri thức

- Station quản lý bản đồ, điều hướng theo hash và fallback. World gắn và gỡ renderer, tài nguyên GPU và sự kiện theo tuổi thọ cảnh.
- zones khai báo tâm và bán kính va chạm theo mét. movement quản lý vị trí, vận tốc, hướng theo camera và vùng bấm E. path dùng đồ thị tầm nhìn và Dijkstra khi có đích mới. input gắn phím, cảm ứng và tia chọn sàn.
- plaza dựng sàn và bám camera. visitor nhận trạng thái từ Walker để điều khiển khớp. core xử lý giá xoay, trượt khay và bản lề. parts gom hình học tĩnh theo vật liệu.
- Trên desktop, WASD hoặc phím mũi tên để đi, Shift để chạy, kéo xoay, E để vào khu, R về điểm đầu, Esc về bản đồ. Trên màn hình cảm ứng dùng cần ảo hoặc chạm vào sàn. Chọn nhãn để đi đến gần, chọn lại để vào.
- Hạn chế số pixel mỗi khung, giảm độ phân giải khi dựng chậm, tạm dừng khi ẩn trang và ngừng vẽ khi kho đã mở xong. Vị trí chỉ nằm trong sessionStorage.
- Ảnh trạm WebP lấy từ concept đã duyệt. Mỗi khu dùng một ảnh nền 900 hoặc 1672 px. Chỉ quảng trường và kho cơ khí có hình học 3D. Bàn vật lý là mô phỏng cục bộ.

Chạy npm run test:walk từ frontend sau khi sửa điều khiển. Khi test tay, kiểm tra mất focus, chạm, menu, quay lại sau khi đọc, màn hình dọc, WebGL bị tắt và thiết lập giảm chuyển động.
