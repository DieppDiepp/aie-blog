# Trạm tri thức

- Station quản lý bản đồ, điều hướng theo hash và fallback. World gắn và gỡ renderer, tài nguyên GPU và sự kiện theo tuổi thọ cảnh.
- zones khai báo tâm và bán kính va chạm theo mét. movement quản lý vị trí, vận tốc, hướng theo camera và vùng bấm F. path dùng đồ thị tầm nhìn và Dijkstra khi có đích mới. input gắn phím, cảm ứng và tia chọn sàn.
- plaza dựng sàn và bám camera. visitor nhận trạng thái từ Walker để điều khiển khớp. core đồng bộ giá xoay, khay trượt, tay máy và hiệu ứng âm thanh. mechanism dựng các cụm cơ khí, vault dựng phòng máy và các dải sáng, engraving vẽ sơ đồ lên thẻ khi đổi bài. parts gom hình học tĩnh theo vật liệu.
- WASD hoặc phím mũi tên để chạy, Shift để tăng tốc, chuột phải để lướt theo hướng chạy hoặc hướng camera. Giữ chuột phải khi di chuyển để duy trì chạy nhanh. Lướt 3,96 m trong 220 ms trước khi giảm tốc, hồi sau 650 ms. Mỗi bước va chạm dài tối đa 1/120 giây, độc lập với tần số màn hình.
- Phím di chuyển đầu tiên hoặc click trái trên cảnh sẽ ẩn chuột và xoay camera. Giữ Alt để dùng con trỏ, thả để quay lại. C bật/tắt, Esc nhả chuột trước khi về bản đồ. Nếu chuyển tab, mở menu hoặc rời cảnh trong lúc giữ Alt, trang không tự khóa lại. Trình duyệt từ chối Pointer Lock chỉ xoay trong biên cửa sổ. Trên điện thoại có cần ảo, chạm để đi, vuốt để xoay và nút Lướt. R đặt lại vị trí.
- Đến gần một khu sẽ hiện hai lựa chọn. Q hoặc cuộn chuột đổi lựa chọn, F xác nhận. Khi con trỏ hiện hoặc dùng cảm ứng có thể nhấn trực tiếp từng lựa chọn. Chọn nhãn để đi đến gần, chọn lại để vào.
- StationSound dùng Web Audio sau thao tác đầu tiên. Bước chân bám theo nhịp chân, kho phát hiệu ứng theo đồng hồ animation. N hoặc biểu tượng loa đổi trạng thái âm thanh. Lưu tùy chọn tắt tiếng trong localStorage. Mất tiêu điểm sẽ ngắt các âm đang phát.
- M hoặc chạm bản đồ nhỏ mở Atlas. Kéo để di chuyển, dùng con lăn, hai ngón hoặc nút cộng trừ để thu phóng. Chọn khu bằng nhãn hoặc phím mũi tên. F để tự chạy theo đường trên bản đồ, Dịch chuyển để tới ngay vị trí tương tác. Esc hoặc M đóng bản đồ. Các khu đã ghim lưu cục bộ trong aie.atlas.saved.
- atlas.ts dùng chung zones và route với nhân vật, mỗi đơn vị thế giới ứng với 17 đơn vị trên bản vẽ 1000 × 1000. AtlasArt chỉ nạp khi mở bản đồ lớn. Vòng vẽ 3D tạm ngừng trong khi mở bản đồ. Khi dẫn đường, camera tự xoay theo lối đi, dừng tự xoay khi người dùng nhìn hướng khác.
- plaza-deck và plaza-garden dựng nền, bóng tĩnh và cây. visitorModel gom các phần cùng khớp của nhân vật và bạn đồng hành, visitor điều khiển tư thế theo vận tốc và nhịp chân.
- Hạn chế số pixel mỗi khung, giảm độ phân giải khi dựng chậm, tạm dừng khi ẩn trang và ngừng vẽ khi kho đã mở xong. Vị trí chỉ nằm trong sessionStorage.
- Ảnh trạm WebP lấy từ concept đã duyệt. Mỗi khu dùng một ảnh nền 900 hoặc 1672 px. Chỉ quảng trường và kho cơ khí có hình học 3D. Bàn vật lý là mô phỏng cục bộ.

Sau khi sửa điều khiển, chạy npm run test:walk và npm run test:browser từ frontend theo runbook. Khi test tay, kiểm tra mất focus, chạm, menu, quay lại sau khi đọc, màn hình dọc, WebGL bị tắt và thiết lập giảm chuyển động.

## Đọc và lưu bài

Trang /blog/[slug] giữ MDX tĩnh, ID đề mục và metadata gốc. Mã thẻ dùng cùng thứ tự với kho 3D. Docker dùng khung ảnh book.webp, bốn bài còn lại dùng ReaderPlate dựng SVG tại lúc build. Giữ ảnh bìa gốc trong metadata và sơ đồ trong nội dung. Bài mới ngoài danh sách spines sẽ dùng ảnh từ frontmatter. Phần đọc không cần tải Three.js.

Toc dùng chung một danh sách trên máy tính và điện thoại. Trên màn hình hẹp, nút Mục lục mở danh sách và Esc đóng. Thanh tiến độ đo khoảng cuộn của nội dung, cập nhật theo thay đổi chiều cao khi ảnh tải xong. Số đề mục lấy theo tiêu đề, kể cả mục 0 của bài DNS.

Dấu trang của các bài MDX công khai lưu danh sách slug tại aie.library.saved.v1 trong localStorage, độc lập với tài khoản Studio. Bộ lọc Đã lưu nằm trong /blog. Tab khác nhận thay đổi qua sự kiện storage. Khi lưu bị chặn, trình đọc báo lỗi và vẫn cho phép đọc.
