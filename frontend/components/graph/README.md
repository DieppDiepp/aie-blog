# Đài quan sát

Đài quan sát tại `/#sky` và trang độc lập `/graph` dùng chung các hành tinh, vòng đồng, tọa độ và dữ liệu. Ở quảng trường, nhấn F để mở bản đồ hoặc chạm thẳng hành tinh muốn đọc. Vòm sao mở ra sau các hành tinh. Kéo vòng hoặc dùng phím mũi tên để đổi chủ đề. Liên kết `/#sky/he-thong` phục hồi vị trí trên vòng sau khi đọc bài. Khi vào từ quảng trường, Esc lần đầu thu mô hình về đầu kính, Esc lần nữa trở lại vị trí người đi bộ.

- station/astronomy chứa hình học, bề mặt hành tinh và chuyển động dùng chung. Camera chuyển dần từ phối cảnh sang phép chiếu song song. Khung ngắm trên canvas và nhãn trong hộp thoại có cùng kích thước CSS ở cả hai hướng màn hình.
- Station giữ nguyên WebGL và âm thanh khi mở bản đồ. Khi kích thước thay đổi, instrument-layer cập nhật lại nền vòm. Khi không thao tác, mô hình ngừng vẽ. Khi mất WebGL, nhãn và liên kết vẫn dùng được.
- Trang /graph dựng từ danh sách MDX đã xuất bản. Mỗi chủ đề là một hành tinh. Chọn hành tinh để xem các bài nối với nó. Các số trên vòng trong khớp tối đa tám bài đầu trong danh sách. Trên màn hình nhỏ chỉ hiện danh sách bài để nhường chỗ cho các thao tác chạm.

- topicsForPost dùng chung giữa trang chủ đề và đồ thị. Một bài nhiều nhãn cùng chủ đề chỉ có một liên kết tới chủ đề đó. Nếu không nhãn nào khớp, bài thuộc nhóm Khác.
- KnowledgeGraph quản lý thao tác kéo, chọn chủ đề, phím tắt, âm thanh và fragment theo slug. Kéo ngang để quay, nhả tay để chọn hành tinh gần nhất. Vuốt dọc vẫn cuộn trang. Phím trái và phải đổi chủ đề, N bật tắt âm thanh, Esc về phòng quan sát. Thay đổi chủ đề cập nhật URL tại chỗ.
- orbits tính tọa độ dùng chung cho các nút HTML, mô hình Three.js và dự phòng CSS. Chiều ngang là 15 đơn vị, chiều cao 10, góc nhìn xuống 30 độ. Camera trực giao giữ mục tiêu bấm trùng tâm hành tinh.
- orrery nạp sau khi gắn giao diện. globes tạo các bề mặt từ hạt giống cố định. Không tải ảnh hành tinh từ bên ngoài. starfield vẽ nền một lần. Cảnh 3D giới hạn chiều ngang 1536 pixel, dừng vẽ khi ổn định và giữ nguyên liên kết khi mất WebGL. Khi đổi số chủ đề, kiểm tra độ chồng lấn của nhãn và kích thước vùng chạm.
- Các liên kết bài và trang chủ đề vẫn dùng đường dẫn gốc. Không cần dịch vụ mô phỏng, cơ sở dữ liệu hoặc GPU trên máy chủ.

Chạy npm run test:browser theo docs/runbook.md sau khi sửa. Kiểm thử bao gồm thao tác kéo, mở lại URL, chạm sau khi mất WebGL và chiếu vị trí nhãn ở nhiều độ rộng.
