# Trạm tri thức

## Bàn cờ phù thủy

- Mở bản đồ bằng M, chọn biểu tượng xe phía tây nam và dịch chuyển. Nhấn Q đổi màu quân rồi F để ngồi vào bàn. Chạm quân và ô sáng hoặc gõ lần lượt hai ô, chẳng hạn `e2` rồi `e4`. Esc quay về vị trí cũ. Mỗi màu giữ một ván trong bộ nhớ đến khi rời cảnh đi bộ.
- Kính lúp **Ngắm quân** nâng quân đang chọn lên ngay trên ô của nó. Nếu chưa chọn, chạm vào quân trắng hoặc đen bất kỳ hoặc gõ tên ô. Kéo ngang, nhấn ← / → hoặc dùng hai nút xoay. Esc hoặc **Đặt xuống** trả quân về đúng hướng và giữ nguyên nước đi đang chọn. Khi bật giảm chuyển động, góc nhìn đổi ngay. Không thể nâng quân trong lúc máy tính nước đi, quân đang di chuyển hoặc đang chọn phong cấp.
- Các quân cờ do trạm dựng từ hình học Three.js, tham khảo dáng khiên và trang phục của [bộ cờ Lewis tại National Museums Scotland](https://www.nms.ac.uk/discover-catalogue/the-story-of-the-lewis-chess-pieces). `chess-study` nâng chính mô hình trên bàn, dùng chung một đĩa chia độ cho mọi quân. `chess-inlay` vẽ bóng tiếp xúc bằng một bản đồ 128 × 128 cập nhật khi quân đổi vị trí.
- `chess-place` cung cấp vị trí cho bản đồ, chọn bằng chạm, tránh vật cản và dẫn đường. `chess-camera` chiếu bàn vào vùng trống bên cạnh bảng điều khiển. `wizard-chess` dùng chung hình học của từng loại quân và gom bóng dáng quân ở xa vào một lượt vẽ.
- `chess-parade` giữ sáu dáng quân riêng ở xa. Các dáng dùng chung thứ tự đỉnh, khác nhau về chiều cao và pháp tuyến. Trong lúc đến gần, trạm dựng tối đa một mẫu điêu khắc mới mỗi khung. Chụp ảnh gần và chuyển thẳng vào ván cờ sẽ hoàn tất những mẫu còn thiếu trước khi chọn quân. Chữ nổi nằm ở cuối bộ đệm chỉ mục và chỉ vẽ khi nhìn gần.
- `chess-session` dùng lại canvas và chỉ nạp `chess-match` khi ngồi vào bàn. `chess.js` xác thực từng nước. `chess-engine` tạo Worker Stockfish khi tới lượt máy. Đổi độ khó trong khi máy tính, đi lại hoặc rời bàn sẽ hủy lượt tính cũ. Xem hướng dẫn đóng gói trong [runbook](../../../docs/runbook.md).

## Điều khiển và kiến trúc

- Station quản lý bản đồ, điều hướng theo hash và fallback. World gắn và gỡ renderer, tài nguyên GPU và sự kiện theo tuổi thọ cảnh.
- zones khai báo tâm và bán kính va chạm theo mét. movement quản lý vị trí, vận tốc, hướng theo camera và vùng bấm F. `path.ts` dùng A* và chỉ tính các đoạn đi thẳng từ những điểm mà quá trình tìm đường cần xét. input gắn phím, cảm ứng và tia chọn sàn.
- plaza dựng sàn và bám camera. visitor nhận trạng thái từ Walker để điều khiển khớp. core đồng bộ giá xoay, khay trượt, tay máy và hiệu ứng âm thanh. mechanism dựng các cụm cơ khí, vault dựng phòng máy và các dải sáng, engraving vẽ sơ đồ lên thẻ khi đổi bài. parts gom hình học tĩnh theo vật liệu.
- WASD hoặc phím mũi tên để chạy, chuột phải để lướt theo hướng chạy hoặc hướng camera. Giữ chuột phải khi di chuyển để duy trì chạy nhanh. Mỗi lượt lướt dài 3,96 m trong 220 ms. Có thể lướt hai lần, sau đó chờ 650 ms tính từ đầu lần cuối. Nếu nhấn lần hai khi đang lướt, Walker lưu hướng mới và thực hiện ngay khi hết lần đầu. Mỗi bước va chạm dài tối đa 1/120 giây, độc lập với tần số màn hình.
- DriveKeys giữ lần bấm nhả phím hướng giữa hai khung hình khi mô phỏng chưa đọc được phím. Thời gian giữ lại nằm trong khoảng 1/60 đến 1/20 giây. Dừng, mở bản đồ hoặc chọn đường mới sẽ xóa lần nhấn đang chờ.
- Space hoặc nút Nhảy đưa nhân vật lên cao tối đa 1,08 m trong quỹ đạo kéo dài 640 ms. Có thể đổi hướng và lướt trên không. Va chạm vẫn theo mặt sàn. Walker tách độ cao khỏi vị trí đã lưu, báo tiếp đất một lần và dừng đếm bước trên không. Trong kho máy, Space vẫn điều khiển phát và tạm dừng.
- Nhảy và Lướt nhận pointerdown cho cảm ứng ngay khi tay kia còn giữ cần điều khiển. Bỏ qua click phát sinh từ cùng lần chạm. Trên máy tính khi con trỏ tự do và tiêu điểm nằm ở một nút, Space vẫn kích hoạt nút. Chế độ giảm chuyển động giữ nguyên độ cao camera, nhãn phòng vẫn tránh đầu nhân vật.
- Phím di chuyển đầu tiên hoặc click trái trên cảnh sẽ ẩn chuột và xoay camera. Giữ Alt để dùng con trỏ, thả để quay lại. C bật/tắt, Esc nhả chuột trước khi về bản đồ. Nếu chuyển tab, mở menu hoặc rời cảnh trong lúc giữ Alt, trang không tự khóa lại. Trình duyệt từ chối Pointer Lock chỉ xoay trong biên cửa sổ. Trên điện thoại có cần ảo, chạm để đi, vuốt để xoay và nút Lướt. R đặt lại vị trí.
- Đến gần một khu sẽ hiện hai lựa chọn. Q hoặc cuộn chuột đổi lựa chọn, F xác nhận. Khi con trỏ hiện hoặc dùng cảm ứng có thể nhấn trực tiếp từng lựa chọn. Chọn nhãn để đi đến gần, chọn lại để vào.
- Đứng trên đảo và nhấn chuột trái để múa từng nhịp. Thu tay, mở tay, xoay trọn vòng, vươn tay rồi cúi chào. Nhấn tiếp trong lúc múa để nối liền các nhịp. Nếu dừng bấm, nhân vật về dáng nghỉ và lần bấm sau tiếp tục nhịp kế tiếp. Đi bộ, nhảy, lướt hoặc mở bảng sẽ ngắt động tác và bỏ các nhịp chờ. Giữ Alt hoặc chạm để di chuyển không kích hoạt múa. Khi bật giảm chuyển động, nhân vật vẫn có thể múa theo yêu cầu nhưng không xoay vòng.
- Ở đài quan sát, vòm, kính thiên văn và phòng bên trong luôn nằm cùng vị trí. Hai chốt rút rồi xoay trước khi bánh răng đẩy hai cánh kính theo cung tròn. `path.aperture` điều khiển cả lúc vào, quay về, hủy giữa chừng và bỏ qua. Ngoài phòng chỉ cần hai lượt vẽ cho mô hình hành tinh, giữ đúng góc xoay đã chọn khi ra cửa.
- Khi chọn vào phòng bằng F, `room-walk.ts` tính đường vòng đến cửa theo vị trí nhân vật, tầm với camera và các vật cản. Camera theo cùng phía với nhân vật, nâng qua vai rồi hạ dưới khung cửa. Esc quay về đúng chỗ, kể cả khi đang đi vào. Space bỏ qua chuyển động. Khi bật giảm chuyển động, cả hai chiều đều đến thẳng vị trí cuối.
- Khi mở mô hình trong phòng, World giữ nguyên cảnh, nhân vật và canvas. Cụm máy chạy trên ray, mở cửa che và đưa mô hình ra. Space bỏ qua chuyển động, Esc hủy. Khi bật giảm chuyển động, mô hình xuất hiện ở tư thế cuối và chỉ vẽ lại khi có thao tác.
- Kéo hoặc dùng các phím mũi tên khi mô hình có tiêu điểm để xoay. Chạm vào trang trái để gặp tác giả, trang phải để đọc bài đang in trên sổ. Mô hình thiên văn mở bản đồ tri thức, bàn ném xiên mở Physics QA và sa bàn đưa bạn về quảng trường. F chọn thao tác chính. Esc trở lại chỗ đang đứng.
- Chọn **Trang trước**, **Trang sau** hoặc nhấn `[` và `]` để lật sổ qua các bài gốc của Nguyên. Dùng nút **Đọc** hoặc chạm trang bên phải để đưa tờ bài viết tới gần. Trục đồng cuốn tờ bìa để lộ toàn văn. Nút quay lại của trình duyệt giữ bài vừa chọn.
- Khi tiến vào nội dung, camera đi theo trang sổ, bàn ném xiên hoặc tâm hệ hành tinh. Ở phòng thí nghiệm, các nút hiện quanh bàn vừa trượt ra. Kéo bàn để xoay, nhấn **F** để ném bóng hoặc tạm dừng. Nhấn **Esc** giữa chuyển động để hủy, **Space** để bỏ qua. Nếu đi bộ tới cửa, **Tiếp tục đi bộ** thu mô hình và trả camera về chỗ cũ.
- Ở Đài quan sát, chạm một hành tinh ngay trên bàn hoặc trên mô hình ở đầu kính để mở đúng chủ đề. Khi đã nhìn cận cảnh, **F** mở chủ đề đầu tiên. Kéo hoặc dùng hai phím mũi tên để xoay. Nút quay lại của trình duyệt đóng bản đồ, **Esc** thu vòm sao. Đường dẫn `/#sky/toan` mở thẳng chủ đề Toán trong Đài quan sát.
- entry-lens và instrument dùng chung trục đẩy ở cửa hoặc đầu kính thiên văn. Khi thoát, chỉ cụm mô hình tạm được thu hồi. Hình nền minh họa là phương án dự phòng khi WebGL không khả dụng. Chạy thêm `node tests/entrance-browser.cjs` để kiểm tra tính liên tục của canvas, thao tác chạm, phím tắt và nút Back của trình duyệt.
- StationSound dùng Web Audio sau thao tác đầu tiên. Bước chân bám theo nhịp chân, kho phát hiệu ứng theo đồng hồ animation. N hoặc biểu tượng loa đổi trạng thái âm thanh. Lưu tùy chọn tắt tiếng trong localStorage. Mất tiêu điểm sẽ ngắt các âm đang phát.
- M hoặc chạm bản đồ nhỏ mở Atlas. Kéo để di chuyển, dùng con lăn, hai ngón hoặc nút cộng trừ để thu phóng. Chọn khu bằng nhãn hoặc phím mũi tên. F để tự chạy theo đường trên bản đồ, Dịch chuyển để tới ngay vị trí tương tác. Esc hoặc M đóng bản đồ. Các khu đã ghim lưu cục bộ trong aie.atlas.saved.
- atlas.ts dùng chung zones và route với nhân vật, mỗi đơn vị thế giới ứng với 17 đơn vị trên bản vẽ 1000 × 1000. AtlasArt chỉ nạp khi mở bản đồ lớn. Vòng vẽ 3D tạm ngừng trong khi mở bản đồ. Khi dẫn đường, camera tự xoay theo lối đi, dừng tự xoay khi người dùng nhìn hướng khác.
- Khi tự chạy, đường trên bản đồ nhỏ và mũi tên trên sàn dùng chung các điểm đang chờ của Walker. Bấm X, chạm tên đích, lướt hoặc tự di chuyển để hủy. wayfinding dùng một InstancedMesh neo mũi tên từ đích về phía nhân vật. boom giới hạn tầm camera và nhìn trước 1,9 m khi vào cua.
- plaza-sky dựng bầu trời một lần khi tạo cảnh. dash-fx lấy mẫu theo đường lướt sau va chạm, xóa vệt khi dịch chuyển hoặc giảm chuyển động. cadence kiểm tra thao tác theo nhịp màn hình và giữ nhịp chuyển động khi đứng yên ngoài trời. Khi bật giảm chuyển động, cảnh dừng vẽ sau khi đứng yên.
- plaza-deck và plaza-garden dựng nền, bóng tĩnh và cây. visitorModel gom các phần cùng khớp của nhân vật và bạn đồng hành, visitor điều khiển tư thế theo vận tốc và nhịp chân.
- Hạn chế số pixel mỗi khung, giảm độ phân giải khi dựng chậm, tạm dừng khi ẩn trang và ngừng vẽ khi kho đã mở xong. Vị trí chỉ nằm trong sessionStorage.
- Ảnh trạm WebP lấy từ concept đã duyệt. Mỗi khu dùng một ảnh nền 900 hoặc 1672 px. Quảng trường, kho cơ khí, đài quan sát và bàn vật lý có hình học 3D. Các mô phỏng chạy cục bộ.

Sau khi sửa điều khiển, chạy `npm run test:walk` trong frontend. Chạy `npm run test:browser` trên Linux cô lập theo runbook vì khóa chuột trong Chrome ẩn có thể di chuyển con trỏ Windows. Khi test tay, kiểm tra mất focus, chạm, menu, quay lại sau khi đọc, màn hình dọc, WebGL bị tắt và thiết lập giảm chuyển động.

## Đặt mốc và đến cửa

- Nhấn M rồi chạm vào lối đi để đặt một mốc tạm. Có thể giữ Shift và bấm mũi tên để đặt mốc từ vị trí hiện tại rồi dịch từng mét trên phần sàn đi được. Các phím mũi tên khi không giữ Shift vẫn chọn khu. F dẫn đường, Dịch chuyển đưa nhân vật tới ngay, X hoặc chạm chỉ dẫn để hủy khi đang chạy.
- Khi chạm vào một công trình, Atlas chọn cửa của khu đó. Kéo, chụm hai ngón hoặc chạm ngoài trạm không đặt mốc. pickDestination đổi vị trí chạm trên tờ bản đồ sau khi thu phóng về tọa độ của trạm. La bàn chỉ hướng thẳng đến mốc. Đường nét đứt, khoảng cách và mũi tên dưới chân tính theo đường đi tránh vật cản. Mốc tạm chỉ theo chuyến đi đang chọn, trừ khi bấm Lưu mốc. Sổ mốc hiển thị riêng các khu đã ghim.
- Khi đang dẫn đường tới mốc tự đặt, mở lại M để xem mốc và phần đường còn lại. Đóng bằng Esc để chạy tiếp. Cột sáng đánh dấu đích trên sàn và mờ dần khi tới gần. Khi tự chạy tới mốc, trạm phát một hợp âm ngắn nếu đã bật tiếng.
- entranceYaw và landing dùng chung giữa mô hình cửa, huy hiệu trên sàn, nhãn khu, bản đồ và dịch chuyển. RouteCamera nhìn qua góc cua rồi xoay dần về phía cửa ở đoạn cuối. Khi chủ động xoay camera hoặc điều khiển nhân vật, người chơi lấy lại quyền định hướng. Chế độ giảm chuyển động giữ nguyên hướng camera khi dẫn đường.
- Giữ Lướt cùng lúc với cần ảo để tiếp tục chạy nhanh sau cú lướt. Vòng hồi của nút bám theo mô phỏng. Ngón giữ được bắt ở vùng chứa nút, nên có thể trượt ra khỏi nút trong lúc hồi. Thả tay, ngắt cử chỉ, mất tiêu điểm hoặc mở bản đồ đều nhả tăng tốc.

## Sổ mốc cá nhân

- Mở bản đồ bằng M, nhấn J hoặc chọn **Sổ mốc**. Lưu chỗ đang đứng cùng hướng nhìn hiện tại, hoặc chạm mặt sàn trên bản đồ rồi bấm **Lưu mốc**. Đặt tên, chọn một trong bốn biểu tượng và chỉnh hướng nhìn từ 0° đến 359° theo chiều kim đồng hồ, bắt đầu từ phía bắc. Mốc chỉ lưu tọa độ và góc ngang, không chụp hay lưu ảnh.
- Chọn mốc trên bản đồ hoặc trong sổ để xem đường đi. F tự chạy tới mốc và quay về hướng đã chọn, trừ khi người dùng tự xoay camera hoặc bật giảm chuyển động. Dịch chuyển áp dụng hướng ngay. Việc mở, lưu, sửa và chọn mốc không tự bắt đầu một chuyến đi.
- Esc trong sổ quay lại màn hình trước. Nếu đã tự chạy trước khi mở bản đồ, Esc hoặc M tiếp tục chặng đó. Nhấn X hoặc **Dừng dẫn đường** trên bản đồ để hủy hẳn, kể cả phần xoay camera còn lại của chế độ dẫn đường.
- Tối đa 12 mốc trong `aie.atlas.marks.v1` của trình duyệt. `map-marks.ts` loại dữ liệu ngoài sàn hoặc trong công trình. Trước khi ghi, đọc lại danh sách, giữ mốc khác vừa thêm ở thẻ khác và báo lỗi nếu chính mốc đang sửa đã thay đổi. Ghim công trình vẫn ở `aie.atlas.saved`. Bản đồ nhỏ đọc mốc khi vào cảnh, khi đóng bản đồ và khi có sự kiện thay đổi bộ nhớ từ thẻ khác.

## Dừng và thoát va chạm

- Khi tự chạy, mũi tên trên bảng chỉ hướng của chặng kế tiếp so với camera. Thanh cam cho biết phần đường đã đi. Chạm tên đích hoặc nhấn X để dừng.
- Bấm **X** để dừng ngay cả khi một phím hướng vẫn đang được giữ, kể cả lúc lướt. Nhả rồi nhấn lại phím để chạy tiếp. Bốn phím trên thanh hướng dẫn sáng theo phím đang giữ, kể cả khi dùng mũi tên. Cần ảo chỉ báo hướng khi ra khỏi vùng chết.
- Khi va vào tường hoặc vành sàn, lướt trả quyền điều khiển ngay, giữ thành phần vận tốc dọc tường và thời gian hồi. Ở sát công trình, rung chuột nhẹ khi chạy thẳng vào tường không đẩy nhân vật sang bên. Nghiêng hướng để rẽ.
- Thả hướng trên sàn phẳng, từ tốc độ chạy tối đa 7,4 m/s đến khi dừng đi thêm khoảng 15 cm. Từ 10,6 m/s đi thêm khoảng 18 cm. Tính quãng đường theo lực cản tuyến tính và bậc hai theo tốc độ. Trên không giữ quán tính cũ.
- Vuốt trên tên khu hoặc biểu tượng người hướng dẫn cũng xoay camera. Chỉ một lần chạm ngắn trong phạm vi dưới 4 px và tối đa 320 ms mới ra lệnh đi. Chạm sàn có thể tắt riêng trong phần điều khiển.

- Khi đảo hướng trên sàn, `pivot` bỏ phần vận tốc ngược hướng yêu cầu ngay ở bước mô phỏng tiếp theo. Nếu đang trượt sát công trình hoặc vành trạm thì xét hướng theo tiếp tuyến được phép đi. Nhảy và lướt giữ quy tắc quán tính riêng.
- Khi bộ gõ bắt đầu soạn chữ, hệ điều hành nhận tổ hợp Ctrl hoặc Meta, hoặc sự kiện nhả phím mất cả mã và tên, bỏ các hướng bàn phím còn giữ. Cần ảo và tăng tốc bằng chuột vẫn độc lập. Nhấn lại hướng để tiếp tục.
- `gait.ts` tính chu kỳ bước theo quãng đường đã đi sau va chạm. Lúc chống chân, cổ chân lùi cùng tốc độ tiến của người. Lúc nhấc chân, đường cong Hermite đưa chân về trước. Khi dừng, thu chân đang nhấc trước rồi mới thu chân trụ. Âm thanh bước chân dùng chung pha với hình ảnh. `companion.ts` điều chỉnh vị trí robot khi vai trái sát tường. Cả hai chỉ thay đổi tư thế, không điều khiển nhân vật.

## Camera và hiển thị quảng trường

- Cuộn chuột ở khoảng trống hoặc bấm + / − để đổi độ gần của camera. Ở vùng tương tác, cuộn chuột đổi lựa chọn, Q và F vẫn hoạt động. R trả nhân vật và camera về điểm đầu. Atlas dùng bộ thu phóng riêng.
- Trên điện thoại, chạm để đi, kéo để xoay và chụm hoặc tách hai ngón trên cảnh để thu phóng. OrbitGesture theo dõi từng ngón. Ngón đang giữ cần chạy hoạt động độc lập với ngón xoay camera. Sau khi chụm, thả cả hai ngón trước khi chạm để đi.
- Lens giữ độ phóng đại mong muốn riêng với khoảng cách thực sau va chạm. Khi bật giảm chuyển động, thu phóng có hiệu lực ngay. WalkControls hiện phím theo ngữ cảnh, RadarPlate dùng cùng biểu tượng với Atlas. World cập nhật vị trí trực tiếp trên bản đồ nhỏ.
- Ngoài trời, nhịp dựng thế giới được giữ khi đi bộ, xoay camera, múa và đứng ngắm cảnh. Tự động gộp hai lần làm tươi trên màn hình 120 hoặc 144 Hz. Nhẹ vẫn giới hạn số khung hình để tiết kiệm pin. Khi cửa sổ mất tiêu điểm hoặc người xem bật giảm chuyển động, cảnh yên ngừng vẽ. Bảng O hiển thị số khung gửi tới trình duyệt khi đi hoặc xoay và khi đứng yên, lấy mẫu riêng cho từng trạng thái.
- Sau 0,6 giây dừng thao tác, trạm có thể chuẩn bị kho ở gần giếng. Đồng hồ chuyển động vẫn chạy cho tóc, vạt áo, động vật và các hoạt động tự động.
- Khi camera đi xuống giếng, cả quảng trường và kho có thể cùng xuất hiện trong một khung hình. `MotionClock` gộp các lần làm tươi theo cùng quy tắc với lúc đi bộ, kể cả khi gắp bài, mở trang đọc, xoay kệ sách hoặc vào bàn cờ. Chọn bài, đổi kích thước và tải xong tài nguyên được vẽ ngay. Khoảng thời gian khi đứng yên không cộng vào thao tác kế tiếp. Chế độ Sắc nét vẫn vẽ theo tần số màn hình khi chuyển động.
- `FrameQueue` dùng khoảng cách giữa hai lần làm tươi liên tiếp để chọn lúc đánh thức cảnh trước khung nghỉ tiếp theo. Trên màn hình tần số cao, cách này giảm số lần gọi lại chỉ để kiểm tra đồng hồ. Thao tác mới hủy hẹn giờ và yêu cầu vẽ ngay ở lần làm tươi kế tiếp.
- Khi xoay khỏi vách hoặc Giếng Tri Thức, camera có thể lùi thêm vài mét để lấy lại khoảng cách cũ. Trạm giữ nhịp di chuyển trong lúc camera còn lùi nhanh mà không gia hạn thời gian chờ lấy nét. Khi góc và khoảng cách chỉ còn sai lệch rất nhỏ, camera dừng hẳn để tránh cập nhật lại bản đồ và vùng nhìn.
- Khi kiểm tra va chạm, trạm tìm mép đảo trong phạm vi 25 cm trước. Một bước vật lý khi lướt dài tối đa 22,5 cm. Nếu vị trí cũ nằm sâu trong khoảng trống, trạm vẫn tìm trên toàn đường biên. Khi nhân vật đã đứng yên trên đảo, chỉ xoay góc nhìn hoặc múa sẽ không tính lại va chạm. Đổi hướng áp vào tường vẫn có hiệu lực ngay.
- Khi giữ hai hướng đối nhau, giữ tăng tốc sau cú lướt hoặc chạy thẳng vào tường mà nhân vật đã dừng hẳn, cảnh có thể nghỉ. Nhả một phím đối hướng, xoay camera hoặc đổi hướng cần sẽ đánh thức cảnh. Nhân vật đang trượt dọc lan can, phanh, múa hay chờ hồi lướt vẫn được cập nhật.
- Ở chế độ Tự động, `Cadence.motionInterval` cộng cả các lần làm tươi đã bỏ qua giữa hai khung chuyển động. Sau khi nghỉ, bỏ qua mẫu đầu để thời gian chờ không làm giảm độ nét. Chế độ Nhẹ loại thời gian chờ chủ động khỏi phép đo tải.
- `RenderBudget` điều chỉnh độ phân giải ngoài trời theo thời gian dựng hình, tăng độ nét khi máy còn dư tải và khi đọc bảng. Trên bàn cờ, kệ sách, trong kho và khi ngắm cổ vật, khung cuối lấy lại độ nét trước khi dừng vẽ ở chế độ Tự động và Sắc nét. Hai lớp cảnh trên đường xuống kho luôn dùng cùng độ phân giải để giữ chiều sâu. Tự động cho phép 1920 × 1200 trên máy tính, mật độ 1,5 lần và tối đa 1,536 triệu điểm ảnh trên thiết bị cảm ứng. Sắc nét hỗ trợ đến 2560 × 1440 trên máy tính và ưu tiên nhịp quét gốc. Nhẹ giảm cả số điểm ảnh lẫn số khung hình khi chạy.
- Trình duyệt của người đọc dựng cảnh WebGL. Máy chủ phục vụ ứng dụng, bài viết và tài nguyên. Kiểm tra tải máy chủ riêng với nhịp vẽ phía người đọc. Khi đo hiệu năng, phân biệt tốc độ mô phỏng, lượt gửi hình và khung hình thực tế trên từng GPU.
- `parts.ts` ghép các thuộc tính của cùng vật liệu trước khi biến đổi từng dải đỉnh trong bộ đệm đích. Mỗi tán lá dùng chung mẫu UV và danh sách tam giác cho cả ba lớp. Khi đổi cách ghép, đối chiếu vị trí, pháp tuyến, màu và chỉ mục, kể cả khi tái sử dụng một hình gốc hoặc lật trục.
- `pavilion-light.ts` giữ nguyên số đèn của quảng trường khi vào phòng để tránh biên dịch lại shader của cả cảnh. Lõi chiếu trong bán kính 7,8 m, mỗi phòng chiếu trong bán kính 5,5 m. Vì hai vùng không giao nhau nên shader chỉ cần tính một đèn điểm tại mỗi điểm ảnh. Khi di chuyển tòa nhà, kiểm tra lại khoảng cách tâm và vị trí đèn trong hệ tọa độ camera.
- parts ghép hình học tĩnh theo vật liệu, giữ chỉ mục đỉnh và chuyển sang 32 bit khi cần. deck-light vẽ các vệt sáng và lá rụng gần lối vào. plaza-deck ước lượng phản chiếu của mặt tiền gần nhất trên đá. well chiếu hình lan can tròn xuống mặt hồ theo độ nghiêng của sóng.
- sun-pass chiếu các công trình, thân cây và tán lá từ hướng nắng lên bản đồ độ sâu 16 bit. Dùng lại bộ đệm hình học của quảng trường, kể cả nhóm đang khuất. Chỉ dựng khi có khung hình đầu tiên hoặc khi khôi phục WebGL. Kích thước 2048 × 2048 trên máy tính và 1024 × 1024 khi con trỏ chính là cảm ứng. Hướng nắng cố định, độ đậm thay đổi theo buổi. Bóng tán cây lấy tư thế ban đầu.
- visitor-shadow và crew-shadow chiếu khớp theo hướng nắng. Mỗi người qua đường dùng một mặt phẳng, cập nhật vai, khuỷu tay, gối, gót và độ chạm đất theo bước. Các bóng này vẫn dùng chung một lệnh vẽ.
- `visitor-shadow.ts` giới hạn phép tính bóng nhân vật theo ba vùng trên mặt sàn ứng với thân và tay, chân, bàn chân. Mỗi vùng cần chứa mọi khớp của nhóm cộng với bán kính mờ lớn nhất và 2 mm dự phòng. Khi đổi độ mờ, cập nhật cả biên nhóm và biên toàn bóng. Bóng bàn chân và bóng tiếp xúc dùng chung khoảng cách từ điểm ảnh đến đoạn nối gót với mũi chân.

- Khi camera bị ép vào tường, boomHeight nâng camera theo khoảng trống còn lại. Vành cây nghiêng ra ngoài để tán lá không che nhân vật khi nhìn từ trên xuống. Màu của nhân vật và robot dùng ba thành phần 16 bit chuẩn hóa. Mũi tên chỉ cập nhật vùng ma trận được dùng trong khung hình hiện tại.

## Ánh sáng và máy ảnh

- Trong /#walk, T hoặc nút mặt trời chuyển giữa Ban ngày, Hoàng hôn và Đêm sao. Lựa chọn lưu ở aie.plaza.light.v1 trong localStorage. Hoạt động cả khi trình duyệt chặn lưu trữ. Nút đổi ánh sáng trong máy ảnh dùng cùng tùy chọn.
- Daylight nhận thời gian từ vòng vẽ của World. Nếu đổi nhiều lần liên tiếp, lần tiếp theo bắt đầu từ màu đang hiển thị. Chế độ giảm chuyển động áp dụng ánh sáng ngay. Ba dải trời dùng chung một texture, chỉ thay trọng số khi chuyển cảnh. Bản đồ sáng dưới sàn dùng lại UV nền. Đèn và đom đóm dùng một lệnh vẽ instanced, ẩn cả cụm ban ngày. Mặt nước và nhân vật nhận cùng pha sáng.
- P hoặc biểu tượng máy ảnh dừng tại khung hình hiện tại, nhả chuột và ẩn giao diện đi bộ. Kéo hoặc bấm mũi tên để xoay, chụm hai ngón, cuộn hoặc bấm + và − để phóng. Nút mắt ẩn nhân vật cùng bạn đồng hành. Bật lưới để căn khung. Chạm cảnh hoặc nhấn H để ẩn và hiện các nút.
- Bấm F hoặc nút chụp để xem trước. Lưu ảnh PNG tạo tệp trên máy. Esc trở lại khung ngắm từ màn hình xem trước. P thoát máy ảnh. Nếu trước đó đang khóa chuột và cửa sổ không mất tiêu điểm, chế độ xoay camera được khôi phục.
- Viewfinder dùng camera riêng trong cùng WebGL context, áp dụng giới hạn tường và mép sàn của boom.ts. Không thay đổi vị trí, hướng đi, lộ trình hoặc mức thu phóng khi đi bộ. Vòng vẽ dừng khi ảnh đứng yên, chỉ chạy lại khi điều chỉnh máy, thay đổi ánh sáng, đổi kích thước hoặc chụp. Độ phân giải giới hạn ở 2,2 triệu pixel, không cần preserveDrawingBuffer. Lấy PNG trực tiếp sau khi render, thu hồi URL blob khi bỏ ảnh hoặc đóng máy ảnh. Không dùng webcam, không tải ảnh lên máy chủ.

## Quảng trường nổi

- Cảnh tĩnh sau khi ghép có tùy chọn compact. UV của vật liệu có texture và thuộc tính shader riêng luôn được giữ. Với các lô cố định đã chọn, bỏ UV không dùng, nén pháp tuyến chiếu sáng về số nguyên 16 bit chuẩn hóa. Chỉ bật sau khi chốt toàn bộ texture và phép biến đổi hình học.
- `cloud-sea.ts` dùng một lệnh vẽ cho ba lớp mây và hơi nước khi cá voi ngoi lên. Bốn mẫu trong `public/station/nimbus.webp` lưu độ sáng và độ trong của mây được tính trước bằng cách lấy mẫu trường mật độ ba chiều theo hướng nhìn và hướng nắng. Khi ảnh chưa tải xong, bầu trời vẫn có dải mây nền.
- `whale-path.ts` tính đường bơi, độ cong của lưng và vị trí hai lỗ thở trên cùng một cung. Lượt đầu bắt đầu sau 5 giây tại quảng trường. Mỗi lượt dài 15 giây, cách nhau 87 giây tính từ lúc bắt đầu và thay đổi hướng. Đồng hồ chạy theo cảnh khi đi bộ hoặc đi tàu. Chụp ảnh giữ nguyên khoảnh khắc. Bật giảm chuyển động thì mây đứng yên, cá voi và tiếng thở đều tắt.
- `clearEaves` dịch ngang ống kính khi đường nhìn từ trên cao tới đầu nhân vật vướng giàn hoa. Giữ nguyên góc điều khiển và điểm xoay của máy ảnh. Kiểm tra ở mặt sau nhà kính bằng cách đứng sát mép phía bắc rồi quay lưng về phía tòa nhà.
- skyway đặt một tàu trên ray vòng ngoài, tính góc nghiêng theo tiếp tuyến. well mô phỏng phản xạ của cột sáng trên mặt nước mà không dựng cảnh lần thứ hai. petals dùng một lưới, tính chuyển động trong vertex shader. Cả ba dùng thời gian mô phỏng do plaza truyền xuống và dừng khi giảm chuyển động.
- Ở quảng trường, đứng sát lan can Lõi tri thức và nhìn xuống hồ. Khi nhân vật nhảy rồi chạm sàn gần mép hồ, một gợn sóng lan ra từ điểm gần chân nhất. Lá súng nhấp nhô và cá koi lặn khi sóng tới. `pool-waves.ts` giữ tối đa hai đợt sóng, mỗi đợt kéo dài 1,2 giây. Chế độ giảm chuyển động giữ nguyên mặt hồ, lá và đàn cá.
- `pond-fish.ts` dùng chung một lưới cho sáu con cá, chia thành hai luồng bơi ngược chiều. Cá và đáy hồ được vẽ trước mặt nước, kính lan can được vẽ sau cùng. `water-garden.ts` tạo bóng tiếp xúc từ vị trí lá một lần khi dựng cảnh. Hồ dùng ba lưới cho đáy và hoa, đàn cá và mặt nước. `plaza-sky.ts` giữ nguyên dải mây từ −30° đến 30° và giảm số tam giác ở phần trời đồng màu.
- portals dùng một texture canvas chung cho ba tranh nội thất do alcoves vẽ, biển hiệu và cánh cửa. Bốn cánh mỗi phòng chạy trên hai ray. Chúng mở theo vùng tương tác của Walker rồi đóng khi rời vùng. Chỉ cập nhật ma trận instance trong lúc cửa chuyển động. Không thay đổi vùng va chạm. Dùng F hoặc chạm lựa chọn để vào phòng.

## Tổng quan và thư viện

- Overview đặt năm nút theo tọa độ của ảnh trạm. Trên màn hình dọc, vùng trời và mây mở rộng theo chiều cao màn hình. SkyTraffic chỉ dùng SVG và CSS, dừng chuyển động khi người dùng yêu cầu.
- Chạm tên khu để vào thẳng phòng. Dùng ← và → chọn khu rồi F để vào. Khi chưa chọn khu, F mở quảng trường 3D. M mở Atlas ở khu đang chọn hoặc trong phòng đang xem. Bản đồ và trang tổng quan chưa khởi tạo WebGL.
- Station chuyển lựa chọn dẫn đường hoặc dịch chuyển sang World khi vào #walk. Cả Atlas và World dùng restorePose để đọc aie.pose, kiểm tra dữ liệu và đưa vị trí về mặt sàn hợp lệ.
- Danh mục mở hộp thoại tìm bài, bỏ qua chữ hoa và dấu tiếng Việt. Số thứ tự bài giữ nguyên khi lọc. Esc trả tiêu điểm về nút mở. Bài mới nhất liên kết trực tiếp đến trình đọc.

## Bài cộng tác trong kho

Station nạp chỉ mục công khai một lần sau khi trang mở. Giữ nguyên số ô MDX rồi nối tối đa 100 bài đã đăng theo thứ tự từ cũ đến mới trong nhóm này. Số ô cộng tác chỉ có ý nghĩa trong phiên. Lưu khóa community:<id> trên thiết bị và dùng /community/[id] để mở lại. Khi chỉ mục tới chậm, World chuyển danh sách qua ref để cảnh đang chạy nhận dữ liệu mà vẫn giữ camera, khóa chuột và tiến độ trích xuất. Nếu API lỗi, các bài MDX vẫn dùng được. Có thể thử lại từ /blog.

RackList và LibraryDrawer dùng chung catalog để tìm theo tiêu đề không dấu hoặc @tên_tác_giả. Kết quả giữ số ô gốc. Trong ô tìm ở Lõi tri thức, Enter chọn kết quả đầu tiên, ↓ chuyển tiêu điểm xuống danh sách, Esc xóa từ khóa rồi rời ô. Khi trở về từ máy, kho đặt tiêu điểm vào bài vừa chọn và giữ bộ lọc nếu bài đó vẫn khớp. Khi trình duyệt yêu cầu giảm chuyển động hoặc thiếu WebGL, liên kết mở thẳng bài.

## Kệ xoay trong thư viện

Từ quảng trường, đến nhà kính cạnh vườn và chọn **Vào thư viện**. Nhấn **F** ở bàn để xem kệ hoặc giữ **Alt** rồi chọn ngay một bìa sách. Trên điện thoại, chạm bìa trực tiếp. Khi đã đến gần, vuốt ngang, cuộn, nhấn ← hoặc → hay chạm một bìa bên cạnh để xoay kệ. Chạm bìa giữa hoặc nhấn **F** để đọc. **Esc** trả sách về kệ. Nhấn lần nữa để về đúng chỗ đứng trong phòng.

- `library-carousel.ts` dùng tám gá trượt. Kẹp nhả trước khi trượt vào. Mỗi bước mâm xoay 45° và hai bánh dẫn xoay ngược nửa vòng. Bìa khuất phía sau được in lại khi cần. Khi danh sách cộng tác viên đến muộn, kệ vẫn giữ bài đang xem.
- `library-session.ts` nhận lựa chọn và đợi gá trượt đến cuối hành trình trước khi mở trang. Đổi bài hay thoát giữa lúc camera di chuyển sẽ hủy yêu cầu đọc cũ. Chế độ giảm chuyển động đến thẳng vị trí cuối.
- Kệ và Lõi tri thức dùng chung `archive-reading.ts` và `archive-page.ts`. Cơ cấu cuốn lấy đúng bìa đang thấy và khớp tờ giấy với khung văn bản. Mở liên kết ở tab khác vẫn đến bản web. Camera và kệ đứng yên khi người đọc ngừng thao tác.
- `tests/library-carousel.cjs` kiểm tra vật chắn, tỉ số truyền, đổi hướng giữa chừng, 105 bài với tám gá, đóng khi chưa tải xong, đổi kích thước và vị trí bốn góc trang trên cả màn hình đứng và ngang.

## Đọc và lưu bài

Tại /#desk/read/<slug>, giấy đọc và sổ tác giả dùng cùng mô hình và canvas với quảng trường. Thanh đỏ bên trái di chuyển theo dòng đang đọc. Kéo thanh, dùng mục lục hoặc nhấn `[` và `]` để chuyển mục. Dấu trang và tiến độ dùng chung với bản web. Esc đóng mục lục trước khi gấp giấy về sổ. Khi đi từ danh sách trong hồ sơ, Back trở về đúng thẻ của hồ sơ.

Bản in dùng /api/journal/<slug> tạo tĩnh từ danh sách đã công bố, chỉ nạp nội dung của tờ được chọn. Năm bài gốc dùng cú pháp Markdown và GFM. Trình đọc trong phòng không thực thi JSX. Liên kết **Bản web** giữ trải nghiệm MDX đầy đủ với tô màu mã và mô hình tháo lắp. Khi thêm cú pháp MDX riêng cần tính đến bản in.

Trang /blog/[slug] giữ MDX tĩnh, ID đề mục và metadata gốc. Mã thẻ dùng cùng thứ tự với kho 3D. Docker dùng khung ảnh book.webp, bốn bài còn lại dùng ReaderPlate dựng SVG tại lúc build. Giữ ảnh bìa gốc trong metadata và sơ đồ trong nội dung. Bài mới ngoài danh sách spines sẽ dùng ảnh từ frontmatter. Phần đọc không cần tải Three.js.

Toc dùng chung một danh sách trên máy tính và điện thoại. Trên màn hình hẹp, nút Mục lục mở danh sách và Esc đóng. Thanh tiến độ đo khoảng cuộn của nội dung, cập nhật theo thay đổi chiều cao khi ảnh tải xong. Số đề mục lấy theo tiêu đề, kể cả mục 0 của bài DNS.

Trang /community/[id] đọc từng bài qua API, chỉ hiển thị trạng thái published. PressPlate là hình minh họa SVG riêng cho bài cộng tác. PressOutline lấy đề mục từ Markdown đã hiển thị. Mục lục, tiến độ và thao tác sao chép mã dùng chung với bài MDX.

Dấu trang lưu slug MDX và khóa bài cộng tác tại aie.library.saved.v1 trong localStorage, độc lập với tài khoản Studio. Bộ lọc Đã lưu nằm trong /blog. Tab khác nhận thay đổi qua sự kiện storage. Khi lưu bị chặn, trình đọc báo lỗi và vẫn cho phép đọc.

## Danh mục tác giả và dự án

- /authors mở hồ sơ chính của trạm và tìm người đã có bài đăng. Nhập tên tài khoản, có thể kèm @ hoặc dấu tiếng Việt. Kết quả tìm kiếm và số trang lưu trong URL. Khối cộng tác viên tải độc lập để vẫn xem được tác giả chính khi API tạm ngừng.
- /authors/<slug> dùng danh sách tác giả trong lib/authors.ts, bài MDX và dự án đã công bố. /authors/studio/<username> luôn thuộc Studio, kể cả khi tên tài khoản trùng slug tác giả chính. Bấm tên trên bài cộng tác hoặc trong bàn viết để đến hồ sơ. Từ bàn viết liên kết mở thẻ mới để giữ bản thảo đang soạn.
- lib/writer-data.ts lấy dữ liệu công khai trên máy chủ, không chuyển cookie hoặc lưu giữa các yêu cầu. components/station/writers.ts kiểm tra trạng thái, tên tài khoản, thời điểm, ID và trùng lặp. Imprint dùng SVG tĩnh theo tên tài khoản. Hình này chỉ để phân biệt người viết.
- Folio dùng ảnh phòng 05 cho tác giả và 07 cho /projects. Mỗi lĩnh vực có neo riêng. Từ trang tác giả, đường dẫn /projects#project-<slug> mở đúng dự án. Chỉ tiêu, nhãn và tóm tắt đến từ frontmatter. Thân bài mẫu chưa xuất bản. Ảnh dự án chỉ tải khi mở mục Ảnh dự án.

## Phòng tác giả

- `lectern.ts` gắn sổ mở trên tấm lót bên phải laptop. Nhấn **F** để nâng sổ, kéo để xoay và dùng `[` hoặc `]` để lật trang. Từ trong phòng cũng có thể giữ **Alt** và bấm trang trái để gặp Nguyên hoặc trang phải để đọc ngay bài đang mở. Điện thoại chạm trực tiếp vào trang. Trong lúc giá nâng, trạm chuẩn bị bản in của trang được chọn. Khi rời sổ, giá gập lại, giữ nguyên bài vừa chọn và trả camera về chỗ đứng.
- `tests/lectern.cjs` kiểm tra hai vùng chạm, vật chắn trước sổ, chốt gập, khoảng hở với bàn, đổi bài giữa lúc lật, góc máy và độ khớp của bốn góc giấy với văn bản trên ba cỡ màn hình.
- Khi ở trong phòng, chọn **Xem bàn làm việc** bằng Q rồi F hoặc chạm vào laptop, màn hình, bảng hay sổ tay. Các phím ← và → chuyển góc nhìn trực tiếp giữa bốn vật. F hoặc Esc trả về chỗ đang đứng. Nút **Ra ngoài** và Esc trong phòng vẫn dùng được.
- `attention-desk.ts` dùng ba từ “Mây qua cầu” và các vectơ minh họa. Chạm một từ trên bảng, sơ đồ hoặc sổ, chạm dòng q trên laptop hoặc bấm Q để đổi truy vấn. Bảng tính điểm, laptop hiển thị mã PyTorch tương ứng, màn hình vẽ trọng số và sổ tay ghi tổng có trọng số. Trình duyệt tính trực tiếp bằng TypeScript. Mã Python trên màn hình chỉ để đọc.
- `room-detail.ts` giữ cùng camera trong lúc chuyển giữa hai vật, nới góc nhìn khi lướt qua bàn và dừng vẽ sau khi ổn định. Bật giảm chuyển động sẽ đến thẳng góc cuối. Chỉ có một ảnh cận cảnh tại một thời điểm. Khi chọn từ, `room-art-sheets.ts` vẽ lại vùng tương ứng trên ảnh đó và ảnh ghép của căn phòng.

Ở /#desk, nhấn **F** hoặc chạm trang trái để mở /#desk/nguyen. Giá đưa cuốn sổ tới gần, trang bài viết cong qua gáy và để lộ hồ sơ. Bấm mặt số bên trái hoặc dùng các thẻ, phím mũi tên trái/phải hay `[` và `]` để chuyển giữa giới thiệu, bài gốc và dự án của Nguyên. Màn hình hẹp ưu tiên trang có nội dung. Esc hoặc nút **Đặt sổ xuống** trả lại trang bài viết và góc nhìn cũ. Liên kết **Hồ sơ đầy đủ** vẫn mở /authors/nguyen.

`book-ink.ts` in các dòng đang thấy lên texture của trang đang nhấc. Đến khi trang nằm phẳng, văn bản HTML khớp với bốn góc giấy, có thể chọn, cuộn và mở liên kết. Sổ dùng chung canvas với quảng trường. Khi giấy đứng yên, không có vòng vẽ riêng. Bật giảm chuyển động sẽ bỏ qua thao tác gập và xoay. Thiết bị thiếu WebGL vẫn mở được liên kết trực tiếp tới sổ. Trong phòng dự phòng, AuthorRoom ghép các nút vào ảnh 05 để đến dự án, đồ thị và kho.

Trang /studio dùng ảnh 05 của trạm, tải bản nhỏ từ 850 px trở xuống. Trang quản lý đăng ký và đăng nhập, Desk quản lý danh sách bài và các thao tác gửi máy chủ. Manuscript chỉ xử lý văn bản và vùng chọn. Xem trước dùng cùng Markdown với /community/[id]. Dùng nút ↓ .md để tải một bản về máy, kể cả khi mất kết nối.

- Từ 1024 px, **Song song** ghép bàn phím soạn Markdown với bản đọc. Nội dung cập nhật sau 300 ms ngừng gõ. Dưới 1024 px, dùng **Xem trước**. Bút cạnh đề mục H2/H3 đưa con trỏ tới đúng dòng nguồn. Mục lục lấy từ Markdown đã dựng nên nhận cả đề mục gạch chân và bỏ qua mã. Liên kết mở ở thẻ mới.
- Bôi đen đoạn văn rồi chọn công cụ định dạng. Ctrl hoặc Cmd kết hợp B hoặc I để in đậm hoặc nghiêng. Nhấn lại để gỡ định dạng. Danh sách và trích dẫn áp dụng từng dòng. Enter ở tiêu đề chuyển đến nội dung.
- DeskList chỉ nhận tiêu đề và thông tin bài. Khi có từ năm mục, tìm không dấu theo tiêu đề hoặc @tác giả rồi lọc theo trạng thái. Chọn bài để lấy nội dung hiện tại. Nếu không còn quyền đọc hoặc mất mạng, phần đang viết vẫn ở trên bàn.
- Sau 350 ms ngừng gõ hoặc khi ẩn trang, useBackup giữ tối đa một bản sửa chưa lưu theo tài khoản trong sessionStorage của thẻ. Khi tải lại, có thể khôi phục, tải tệp hoặc xóa bản tạm. Lưu thành công, bỏ sửa hoặc đăng xuất tại thẻ này sẽ xóa bản tạm. Trình duyệt có thể chặn hoặc xóa bộ nhớ này. Muốn giữ bài lâu dài, hãy lưu nháp hoặc tải tệp.
- Ctrl hoặc Cmd kết hợp S lưu bài mới hoặc nháp. Phím này không rút bài chờ duyệt hay gỡ bài đã đăng. Đổi bài hoặc đăng xuất khi có sửa đổi sẽ hỏi lại. Khi rời trang, cảnh báo phụ thuộc vào trình duyệt.
- Khi hai tab sửa cùng bài, API kiểm tra updated và trả 409 cho bản cũ. Giữ thành bản sao tách nội dung đang sửa thành bài mới chưa lưu. Làm mới cập nhật danh sách, không thay nội dung trên bàn viết. Trên màn hình nhỏ, Bài của tôi mở danh sách, Esc đóng.
- Chạy cả test trình duyệt và pytest backend nếu sửa luồng ghi hoặc duyệt. API và giao diện cần cập nhật cùng nhau để gửi đúng phiên bản bài.

## Nhân vật và ánh sáng ngoài trời

- **Khám phá 3D** và `/#walk` đều đưa bạn vào vai nữ vũ công tóc bạc ánh xanh. Tùy chọn nhân vật cũ không còn ảnh hưởng đến mô hình, các thiết lập di chuyển và đồ họa vẫn giữ nguyên.
- **Xem 3D** (hình khối trên điện thoại) mở phòng thử ở toàn cảnh hoặc trong bảng O. Kéo ngang hoặc nhấn ← và → để xoay. Thử đứng, chạy, nhảy hoặc lướt, đổi biểu cảm và chuyển giữa cận cảnh với toàn thân. Khi bật giảm chuyển động, từng tư thế dừng ở một khung hình mẫu cho đến khi nhấn phát.
- **Vũ khúc** trong phòng thử dùng nhịp nhón chân, xoay một vòng và cúi chào. Ngoài trời, sau 22 giây đứng yên liên tục, nhân vật có thể múa sau khi cất sách. Động tác này nghỉ khi có thú cưng tới gần, ở điểm ngắm cảnh, trong phòng và khi bật giảm chuyển động.
- **Cận cảnh** khi đứng cho thấy mắt chuyển hướng trước khi đầu quay, sau đó tóc mới đuổi theo. Kéo ngang để đổi góc hoặc bấm tạm dừng để giữ tư thế. Trong quảng trường, xoay camera ra trước mặt khi nhân vật đứng yên để cô ấy nhìn về ống kính. Từ phía sau, thỉnh thoảng cô ấy sẽ liếc sang robot và robot gật đầu đáp lại. Giảm chuyển động tắt các cử chỉ tự động này.
- `portrait-face.ts` vẽ mống mắt và bốn tư thế mí mắt trên cùng một ảnh 512 × 768. `portrait-eyes.ts` dùng độ trong của lòng trắng làm mặt nạ. Khi chớp mắt hay đổi hướng nhìn, chỉ ba giá trị được gửi sang shader. Biểu cảm do người dùng chọn luôn được ưu tiên. Ảnh chân dung dùng hướng ống kính trong hệ tọa độ của đầu và bỏ qua nhịp chớp mắt.
- Esc trong phòng xem nhân vật đưa bạn về màn hình trước.
- `model-stand.ts` dùng riêng một Walker và cùng mô hình, nhịp bước, mô phỏng tóc và vạt áo với quảng trường. Màn hình chính chỉ khởi tạo WebGL khi mở xem thử. Từ O, `World` tạm dừng bước đi và dùng lại renderer đang mở. Tư thế đứng toàn thân và khung hình đã tạm dừng chỉ vẽ lại khi có thay đổi. Cận cảnh lúc đứng vẽ tối đa 24 lần mỗi giây khi không có thao tác.
- Trong máy ảnh P ở quảng trường, nhấn V để chuyển sang **Chân dung**, E đổi biểu cảm, T đổi ánh sáng và F chụp. Chế độ này quay bản sao tư thế, dùng chung hình học và vật liệu. Thoát máy ảnh sẽ khôi phục biểu cảm và vị trí ban đầu.
- `drape.ts` tính độ trễ của lọn tóc, phần đuôi tóc và vạt áo từ góc rẽ, độ cao và nhịp chạy sau va chạm. Chỉ truyền bốn giá trị uốn cho shader mỗi khung hình. Dịch chuyển hoặc bật giảm chuyển động xóa quán tính này.
- Shift không thay đổi vận tốc. Giữ chuột phải hoặc nút Lướt trên cảm ứng để tăng tốc.
- plazaProbe tạo ảnh ánh sáng HDR 256 × 128 cho bầu trời và mặt sàn ngay trên thiết bị. Trạm chỉ lọc ảnh một lần khi vào cảnh. Khi đổi giờ, thay cường độ phản xạ. Không cần tải ảnh HDR hay dựng lại các mặt của khối phản xạ.

## Điều khiển trong phòng

Sau khi rời chế độ đi bộ để vào một phòng, F kích hoạt thao tác chính hiện trên màn hình. Trong kho máy, F mở bài đang chọn. Khi đang tìm kiếm hoặc thử mô phỏng, F không kích hoạt đường dẫn nền. Esc đóng bảng đang mở, từ kho máy về danh sách và từ phòng vừa vào bằng nhân vật về vị trí đi bộ.

### Đài quan sát

- Từ `/#walk`, vào Đài quan sát rồi giữ **Alt** và chọn một hành tinh trên bàn. Trên điện thoại, chạm trực tiếp vào hành tinh. Camera tiến lại gần rồi mở bản đồ ở chủ đề đã chọn. Bấm **F** trong phòng hoặc chọn kính thiên văn để ngắm mô hình trước khi chọn chủ đề.
- Bánh răng lớn có 48 răng, hai bánh nhỏ có 16 răng. Khi trục nâng đưa đĩa lên, các càng đồng giữ đúng vị trí dưới từng hành tinh. Lúc mở bản đồ, các càng hạ về bệ, vòm sao mở phía sau đĩa. Khi trở về phòng, mô hình giữ góc xoay tại thời điểm hạ xuống.
- `astronomy/observatory.ts` gắn mô hình vào phòng một lần. `astronomy/dome.ts` dùng chung chuyển động quỹ đạo với lối vào trực tiếp `/#sky`. Chỉ khi rời phòng mới giải phóng hình học và ảnh bề mặt. `tests/orrery.cjs` kiểm tra đường đi của camera, điểm chạm, tỉ số truyền và vị trí hành tinh so với nhãn trên ba kích thước màn hình.

## Kho trích xuất

Mở /#machine hoặc vào Lõi tri thức rồi chọn một bài. Bấm ← hoặc → để đổi bài, kéo ngang và dọc để đổi góc nhìn, F để đọc ngay. Khi tay máy mở xong, có thể nhấn trực tiếp lên mặt thẻ để đọc. Kho nhớ bài đang chọn khi quay về danh sách trong cùng phiên mở trạm. Từ chế độ đi bộ có thể quay về đúng vị trí qua Danh sách bài rồi Esc.

- Nhấn F hoặc chạm thẻ để đưa chính mặt kính lên gần camera. Trục cuốn lớp tiêu đề sang trái và mở trang đọc trên cùng cảnh 3D. Kéo dấu đồng bên trái để cuộn. Bấm Space trong lúc mở hoặc thu thẻ để bỏ qua chuyển động. Esc, nút Về máy hoặc Back trả thẻ về đúng khay, giữ cả góc nhìn và độ phóng đại. Forward mở lại nếu vẫn chọn cùng một thẻ. Khi bật giảm chuyển động, trang vào và ra ngay.
- Địa chỉ trên thanh trình duyệt là đường dẫn công khai của bài. Chọn Bản web, tải lại hoặc mở liên kết trong tab mới để đọc trang riêng. Mỗi lần mở bài cộng tác, máy kiểm tra lại mã bài và trạng thái xuất bản trước khi hiển thị nội dung.
- Chọn bài hoặc phím / mở tìm kiếm ngay trong kho. Gõ tiêu đề không dấu hoặc @tác giả. Enter chọn kết quả đầu tiên, ↓ và ↑ chuyển tiêu điểm, F chọn thẻ đang trỏ tới. Danh sách giữ nguyên số thứ tự. Khi đổi bài, cảnh tiếp tục dùng canvas, camera và tay máy hiện tại. M mở bản đồ từ Lõi tri thức và tạm dừng quá trình trích xuất.
- Cuộn chuột, chụm hai ngón hoặc dùng + và − để thu phóng. Bấm 0 hoặc phần trăm để đặt lại cả góc và độ phóng đại. ArchiveView điều khiển camera độc lập với đồng hồ, giữ giới hạn quang học của Lens. OrbitGesture tách nhấn khỏi kéo và chụm. Chỉ thẻ của bài đang chọn và hai lá kính phía sau nhận thao tác khi bìa đã mở.
- Space tạm dừng hoặc tiếp tục khi đang xem cảnh. Khi đã mở xong, bấm Xem lại hoặc R để chạy lại. Kéo thanh thời gian hoặc đưa tiêu điểm vào thanh rồi dùng các phím mũi tên, Home và End để xem từng mốc. Trong chế độ giảm chuyển động, bài mở ngay và chỉ chạy hoạt cảnh khi người đọc chủ động yêu cầu.
- extraction.ts quản lý một đồng hồ theo mili giây cho giá, cửa, khay, thẻ, camera và các mốc âm thanh. Đổi bài sẽ thu thẻ cũ rồi mới khắc thẻ mới. Nếu đổi liên tục khi đang thu, chỉ bài cuối được đưa ra. arm.ts tính khớp khuỷu từ hai đầu cố định trên giá và khay, giữ nguyên chiều dài hai thanh.
- Đặt tiêu điểm vào thanh tiến trình rồi nhấn Page Up để tới mốc kế tiếp, Page Down để lùi. Năm vạch đồng đánh dấu lúc ngăn vào vị trí, hai má kẹp kéo thẻ, bàn xoay đổi hướng, chốt chạy trong rãnh và hai lá kính xòe ra. Phím mũi tên tua từng 10 mili giây.
- Khi giá dừng, hai dải cửa cuốn theo con lăn vào thành ngăn. Từ 1,17 đến 1,41 giây, hai má đồng ôm khớp bản lề phía trước và kéo thẻ đi 93,5 cm trên khay. Hai cặp thanh truyền gập lại, ray lùi ra sau để nhường chỗ cho bìa xoay. `feed-grip.ts` dùng chung đồng hồ với `tambour.ts` nên tua ngược cũng giữ nguyên điểm tiếp xúc.
- Từ 1,08 giây, hai tấm che mặt khay nhấc khỏi chốt rồi tách ngang trên ray. Khi thẻ vào hết, cặp bánh răng trước quay ngược chiều nhau. Bánh 12 răng truyền lực tới vành 40 răng kê dưới gáy thẻ. `index-drive.ts` đặt bàn xoay và thẻ theo cùng một góc tuyệt đối để tua ngược, chụp ảnh hay đổi tỷ lệ màn hình đều giữ khớp. Hai tấm che khép lại sau khi thẻ xoay xong. Âm thanh chốt chỉ phát khi chạy tới.
- Từ 1,41 giây, camera hạ xuống theo khay để lộ hai bộ ray ba tầng bên dưới. Trên mỗi ray, hai puly gắn vào tầng giữa. Một nhánh dây đai được kẹp vào khung cửa, nhánh kia kéo tầng trên đi 2,3 m khi tầng giữa đi 1,15 m. Hai cặp thanh đỡ duỗi ra, cùng xoay quanh một trục ngang. `telescopes.ts` và `folding-stays.ts` tính mọi vị trí từ độ mở của khay nên khi tua ngược, dây đai vẫn bám puly. Dừng ở khoảng 1,9 giây để xem toàn bộ cơ cấu.
- Khi tua từ 1,63 đến 2,06 giây, hai bánh răng 16 răng trong book-locks.ts đẩy các thanh răng ngược chiều nhau. Sau hành trình năm bước răng, chốt đã rời ống lót. Hai bản lề mới bắt đầu xoay ở 2,07 giây. Tiếng khấc bám theo vị trí răng khi máy chạy. Chế độ chụp hình và tua bằng tay đều im tiếng.
- Từ 2,07 giây, trục nâng hai lá kính lên khỏi thẻ chính. Chốt trên lá sau chạy hết rãnh đồng hình cung rồi kéo lá trước cùng xoay ở 2,44 giây. Trục hạ xuống trong khi hai lá xòe ra. Khi máy dừng, chạm mũi tên trên lá trái để xem bài trước hoặc lá phải để xem bài sau. Chạm mặt thẻ chính để đọc. Khi đổi góc nhìn, cánh kim loại che phần nào thì phần ấy không nhận thao tác.
- Bóng trên khay được tính theo góc xoay và khoảng cách tới đế thẻ. Bóng dưới vỏ trượt dùng cùng tọa độ với bánh răng. Ô cửa phòng máy dùng ảnh mây dựng sẵn từ trường mật độ 3D, lấy mẫu ánh sáng qua từng lớp mây. Ảnh cloud-deck.webp chỉ tải khi vào kho. Nếu tải lỗi, dải màu trời vẫn hiện. Ảnh đến muộn sau khi rời kho được giải phóng ngay.
- ArchiveControls chỉ cập nhật React khi đổi giai đoạn, thao tác hoặc bài. Khi tua hay đổi góc nhìn trong lúc dừng, World vẽ lại theo yêu cầu. Mở danh mục hoặc ẩn tab sẽ ngắt âm thanh và tạm dừng đồng hồ. Khi trở lại, đồng hồ tiếp tục từ khung đã xem.
- Mỗi tầng có 32 vị trí. Cả ba tầng có 80 ngăn kính, 12 đoạn ống sáng và bốn cửa xuất thẻ ở tầng giữa. Bốn phần có cấu trúc giống nhau, mỗi lần đổi quay một phần tư vòng. Đổi lựa chọn trong lúc quay chỉ thay mục đích của lượt lấy bài. Các số trên ngăn kính chỉ vị trí cơ khí trong từng phần. Số bài lấy theo danh sách của phiên hiện tại.
- bays.ts và rig.ts dùng InstancedMesh cho hình học giống nhau. Tám mươi mặt ngăn dùng chung một lần vẽ. Khi cửa cuốn chạy, chỉ cập nhật ma trận ở cửa xuất thẻ. Khi camera đến gần, suspension.ts giới hạn phần ống cần vẽ theo góc nhìn thực tế, kể cả khi đang đi xuống giếng hoặc đọc bài. Chỉ tải lại ma trận tay máy khi khay di chuyển. spines.ts dùng chung một ảnh 1024 × 960 cho bốn phần. gallery.ts tạo một ảnh 512 × 512 cho giá sách và thang máy. foundry-light.ts tạo ảnh HDR 512 × 256 để tính phản xạ kim loại khi khởi tạo rồi giải phóng ảnh nguồn. engraving.ts dùng lại texture khi đổi bài. Mọi vật liệu đều được dựng cục bộ.

## Bàn thí nghiệm Physics QA

Mở /#lab rồi bấm F hoặc Thử Physics QA. Trong hộp thoại, F ném bóng, tạm dừng hoặc tiếp tục. Bấm N để bật tắt tiếng và Esc để đóng. Khi đổi cửa sổ, thí nghiệm tạm dừng. Kéo ngang trên bàn để xoay, dùng thanh thời gian để xem từng thời điểm và Tới đỉnh để kiểm tra độ cao cực đại. Thay đổi góc hoặc vận tốc đưa đồng hồ về 0.

- Từ quảng trường đi vào phòng thí nghiệm. Nhấn F trước bàn hoặc chạm vào mô hình. Màn hình trượt lên trước, vít me kéo hai con trượt vào giữa, hai cặp thanh chéo nâng mặt kính, rồi ray đưa bàn về phía người xem. Kéo để đổi góc nhìn. Bấm F lần nữa để mở điều khiển. Khi quay về phòng, bàn hạ xuống đúng đế ban đầu. Chế độ giảm chuyển động đặt thiết bị ngay ở vị trí cuối.
- Chạm màn hình trên bàn để xem đoạn mã ném xiên hoặc chạm bảng bên phải để so sánh hai góc 38° và 52° ở cùng vận tốc 25 m/s. Từ cận cảnh, nhấn F để đưa mẫu xuống bàn. Nếu bắt đầu ở bảng so sánh, đường 52° màu xanh đã được giữ sẵn. Thước đồng chỉ góc ném hiện tại. Quay lại sẽ nhìn đúng bảng vừa chọn. Nhấn Esc để rời bảng.
- physics.ts là mô hình chất điểm theo giây và mét, giả định độ cao ban đầu và cuối bằng nhau, bỏ qua lực cản, g = 9,81 m/s². Mẫu lấy từ thời gian mô phỏng nên không tích lũy sai số theo số khung hình. Trên bàn, hai chấm liên tiếp trên một đường cách nhau 1/16 thời gian bay của chính đường đó.
- PhysicsLab quản lý điều khiển, âm thanh, thời gian và quỹ đạo dùng để so sánh. Chọn Giữ quỹ đạo để so sánh rồi thay tham số hoặc thử góc phụ. Chỉ lưu một quỹ đạo trong bộ nhớ đến khi đóng bàn.
- Khi mở thí nghiệm, World giữ nguyên canvas ở quảng trường, camera và mô hình trong instrument. Cùng một khung CSS xác định điểm camera dừng trước khi bảng điều khiển hiện ra và vùng kéo sau đó. PhysicsStage gửi mẫu chuyển động tới bàn qua LabPort. Khi đóng, bàn thu về và hiện lại thông số ban đầu.
- instrument-layer chỉ lưu phần cảnh ở sau bàn trên GPU khi góc nhìn đã dừng. Lúc đổi kích thước, bộ đệm được tạo lại đúng kích thước canvas. Khi đóng bảng điều khiển, bộ đệm được giải phóng. lab-bench thay đổi trực tiếp các đỉnh của đường cong khi chỉnh thông số.
- PhysicsStage dùng đồ thị SVG khi WebGL không khả dụng. Có thể chuyển sang đồ thị kể cả khi 3D hoạt động. Hai chế độ dùng cùng thời điểm, cùng thông số và cùng tỉ lệ trên cả hai trục trước khi chiếu. Bàn tự thu phóng để cả hai đường vừa khung. Mất WebGL chuyển về đồ thị.
- Hình học bàn được gộp theo vật liệu. Chỉ dựng lại đường và chấm khi đổi thông số hoặc đường so sánh. Dừng gửi lệnh vẽ khi bàn đứng yên. Máy chủ không chạy mô phỏng hay mô hình AI cho thí nghiệm minh họa này.

## Gặp gỡ trên quảng trường

- Trong quảng trường, tiến lại gần người có biểu tượng hội thoại. Bấm F để trò chuyện, hoặc dùng Q hay con lăn rồi F để được dẫn tới phòng liên quan. Khi đang trỏ hoặc dùng cảm ứng, chạm biểu tượng trên đầu để tự đi đến trước mặt người đó.
- Trên bản đồ M, nút Gặp gỡ hoặc G chuyển giữa địa điểm và ba người hướng dẫn. Dùng mũi tên để chọn người, F để dẫn đường hoặc chạm Dịch chuyển. Chạm vào phần khác của bản đồ vẫn đặt mốc tự do. Người đang gặp hoặc đang được dẫn đến sẽ hiện lại khi mở M.
- Mai giới thiệu Docker và tên miền. Khoa nói về triển khai và Tunnel. An giới thiệu lưu trữ cùng hai bài công khai mới nhất của cộng tác viên, nếu có. Đây là nhân vật hư cấu với lời thoại viết sẵn. Không gửi câu hỏi hay thông tin người đọc tới máy chủ.
- Trong hội thoại, dùng Q, ↑ hoặc ↓ để đổi bài và lời giới thiệu. Chọn **Đọc ngay** để tới trang bài viết hoặc bấm F để đưa bài đã chọn vào máy trích xuất. `articlePath` phân biệt bài gốc theo slug và bài cộng tác viên theo ID. Esc đóng hội thoại. Nếu trước đó đang xoay camera và trang vẫn giữ tiêu điểm, chuột sẽ khóa lại. Từ máy, Esc trở về Lõi tri thức rồi Esc lần nữa để tiếp tục ở vị trí vừa gặp.
- crew.ts khai báo ba vị trí, hướng đứng và chủ đề theo slug. meeting đặt điểm hẹn cách người hướng dẫn 1,65 m. Camera nhìn lệch sang bên để thấy cả hai người. Cửa phòng được ưu tiên khi hai vùng tương tác giao nhau. Đi ngang qua trong lúc dẫn đường không tự mở hội thoại.
- World giữ nguyên danh sách gợi ý trong suốt hội thoại. Khi chọn, World tìm lại vị trí bài theo slug trong danh sách hiện tại. Camera chân dung dùng cùng renderer, chỉ vẽ khi mở hoặc đổi kích thước. Khi đóng, nhân vật tiếp tục từ khung hình trước.
- `crew-head` và `crew-cloth` dùng hai bảng ảnh 1024 × 512 tạo tại máy. Khi nhân vật ra khỏi khung hình, `crew-sheet` cập nhật chỉ số ô ảnh cho những người còn lại trong bộ đệm.
- promenade điều khiển bốn khách đi quanh trạm, tính bước chân theo quãng đường. Cả bảy người dùng chung năm lô InstancedMesh gồm cả bóng tiếp xúc. Chỉ cập nhật khớp cho người có thể nhìn thấy. Khi số người hoặc thứ tự trong khung hình thay đổi, crew-model ghép lại màu và ma trận theo cùng thứ tự. Mỗi khung hình chỉ gửi phần ma trận đang dùng. Chế độ giảm chuyển động dừng khách đi dạo.

## Đọc tiếp và tùy chỉnh bài

- Từ trang tổng quan hoặc Thư viện, bấm Đọc tiếp để về đoạn đang đọc. Bộ lọc Đang đọc hiển thị các bài chưa đọc hết. Chỉ liên kết có `#aie-read` mới tự khôi phục vị trí. Mở bài theo cách thông thường vẫn xem được phần đầu, còn liên kết mục lục giữ nguyên đích.
- Nút Aa đổi màu giấy, kiểu chữ, cỡ chữ và giãn dòng. Vị trí lưu theo đoạn và tỉ lệ trong đoạn để đổi cỡ chữ hoặc đổi chiều màn hình. Chạm vào sơ đồ để mở lớn, bấm Phóng to rồi cuộn để xem chi tiết. Khi mất mạng vẫn còn chú thích và nút Thử lại.
- Lịch sử đọc nằm cạnh các bộ lọc trong Thư viện. Có thể tắt lưu tiến độ, xóa một bài hoặc xóa hết mà vẫn giữ dấu trang. Trình duyệt lưu tối đa 48 mốc cục bộ gồm mã bài công khai, số thứ tự đoạn, mã kiểm tra, tỉ lệ, phần trăm và thời điểm. Không gửi lịch sử lên máy chủ, không ghi tiến độ xem trước bản nháp.
- `tests/reading-data.cjs` kiểm tra dữ liệu hỏng, mốc cũ và vị trí đoạn. `tests/reading-place-check.cjs` kiểm tra thay cỡ chữ, đổi khung nhìn, đồng bộ giữa hai tab, chặn lưu và thao tác cảm ứng.

## Qua lớp kính của các phòng

- `windows.ts` dựng sàn, vách, trần và đèn treo phía sau cửa kính. Mỗi tiệm dùng chung một ảnh ghép do `atelier-atlas.ts` vẽ lúc khởi tạo. Các chi tiết nhỏ trên bàn nằm trên một mặt phẳng tách khỏi giá sách để tạo chiều sâu khi người xem đi ngang. Hai khoang sát cửa chỉ rộng một nửa để chừa chỗ cho ray trượt.
- `glazing.ts` lấy màu của bầu trời đang hiển thị theo hướng phản xạ của mái vòm, kính chắn và thấu kính. Phần phản chiếu không bao gồm nhân vật hoặc tòa nhà đối diện. Chỉ `plaza-sky.ts` quản lý vòng đời của ảnh bầu trời.
- Sau khi chia vùng hiển thị và tính bóng, `plaza-batches.ts` tìm lại đỉnh trùng nhau trên đáy trụ, đường nối và các chi tiết tĩnh. Trạm chỉ dùng chung đỉnh khi tọa độ, pháp tuyến và màu đã đóng gói đều khớp, bỏ qua lưới có UV hoặc thuộc tính riêng. Tam giác giữ nguyên thứ tự để mở đúng cửa và loại các vùng ngoài khung hình. Bài kiểm tra so từng thuộc tính trước và sau khi gộp.

## Ngắm cảnh AFK

- Khi ở ngoài trời, nhấn H hoặc mở Điều khiển (O) và chọn **Apply and watch**. Camera bay một vòng trong ba phút, bắt đầu ở đảo gần nhất. Kéo để xoay ngang liên tục, cuộn hoặc chụm hai ngón để thu phóng, nhấn R để lấy lại góc máy tự động. Nhấn T đổi ánh sáng, B bật tắt nhạc, N bật tắt âm thanh. Chạm, nhấn Esc, H hoặc phím hướng để quay lại. Phím thoát chỉ đóng chế độ ngắm cảnh.
- Có thể bật **Start after 90 seconds of inactivity** trong Điều khiển. Mặc định tắt. Khi bật giảm chuyển động, chỉ mở thủ công với góc nhìn tĩnh.
- Camera dùng chung cảnh, vòng lặp và giới hạn độ phân giải với quảng trường. Tốc độ mục tiêu là 24 khung/giây, hoặc 12 trên màn hình cảm ứng chính, chế độ Nhẹ hay thiết bị đã chạm ngưỡng tải. Khi cửa sổ mất tiêu điểm, camera dừng và không tua bù thời gian.
- Rừng có 12 mẫu tán cây cho góc nhìn từ trên cao. Tải lần lượt trong thời gian rảnh rồi đổi cùng lúc trên các nhóm cây có sẵn. Khi thoát, hủy công việc đang chờ và giải phóng hình học riêng của chuyến bay. Lớp sương trong lúc bay theo cùng sắc trời với mặt đất nhưng giảm mật độ để nhìn rõ đảo xa.

## Dưới tán cây và trên tàu

- `wood.ts` dùng chung một bản đồ màu và độ nổi của vỏ cây. Vân chạy dọc thân, rễ và các nhánh. `foliage.ts` ghép lá và hoa thành ba lớp trên từng cành. Gió dùng chung đồng hồ của cảnh, dừng khi bật giảm chuyển động. Khi thay dáng cây cần chừa khoảng trống cho camera và cả biên độ gió.
- Bóng dưới mỗi chiếc giày thay đổi theo độ cao của gót và mũi chân. Bóng chân đèn và bồn cây được vẽ sẵn trên nền. Chạy `npm run test:walk` để kiểm tra vị trí bóng, đường nối vân gỗ và khoảng trống quanh vành đài.

- Từ quảng trường, nhấn M, chọn Cây cổ thụ và chọn dẫn đường hoặc dịch chuyển. Đến huy hiệu chiếc lá, nhấn F để hái lá. Kéo ngang để xoay, nhấn Q hoặc ← và → để đổi bài. F lần nữa chuyển bài đã chọn sang máy trích xuất. Đọc ngay mở bài trực tiếp. Đọc tiếp dùng cùng mốc `#aie-read` với thư viện. Esc trả lại nhân vật, vị trí và chế độ chuột.
- `grove.ts` dùng ngày trên thiết bị để luân phiên bài chưa đọc, kế đến là bài đọc dở rồi bài đã đọc. Nếu tắt lịch sử, mọi bài có cùng độ ưu tiên. Danh sách chỉ gồm bài công khai tại thời điểm mở. Khi trích xuất, tìm lại bài theo slug trong danh sách mới nhất. Không gửi tiến độ đọc ra ngoài trình duyệt.
- `relic.ts` dựng lá men và mặt đồng hồ khi mở lần đầu. Hai phần nằm trong cảnh quảng trường, dùng chung renderer. Camera riêng lấy tỉ lệ và tâm từ vùng thao tác trong hộp thoại. Đứng yên thì ngừng vẽ. Chế độ giảm chuyển động bỏ hiệu ứng lật lá.
- Nhấn V để lên tàu hoặc chọn Tàu trên mây từ bản đồ. Mũi tên chuyển ga, kéo để nhìn quanh, F xuống ga, Esc về chỗ cũ. B bật hoặc tắt nhạc nền, N điều khiển toàn bộ âm thanh. Nhạc bắt đầu sau tương tác, dừng khi tab mất tiêu điểm.

## Kiểm tra điều khiển khi sửa cảnh

- `touch.ts` bỏ qua chuyển động trong bán kính 5 px quanh tâm cần ảo. Nhấn vào cần kể cả ở tâm sẽ hủy dẫn đường. Chỉ ngón chính chạm nhanh được đặt đích. Chạm giữ quá 320 ms, kéo từ 4 px hoặc dùng thêm ngón trên một nút khác đều loại thao tác đó khỏi nhóm chạm để đi.
- Khi chạm cảnh, kiểm tra tia chọn với mặt sàn và từng khối nhà. Chạm vào nhà sẽ đưa người chơi đến phía gần mình. Chạm trời không đặt đích. Chạm nút chỉ dẫn hoặc nhấn X sẽ dừng ngay. Nếu đang tự đi, chỉ hiện lựa chọn tương tác khi tới nơi. Điều khiển thủ công vẫn hiện lựa chọn ngay khi vào vùng gần.
- Khi mở bản đồ hoặc hộp thoại, bỏ lệnh chạy và lướt thủ công, giữ đường tự đi. Khi mất tiêu điểm, xóa cả đường đi. Lắng nghe nhả phím ở pha capture phòng trường hợp một phần tử con chặn sự kiện.
- `tests/movement.cjs` kiểm tra đổi hướng tại tường, cử chỉ, thời gian hãm và góc camera. `tests/grove-check.cjs` kiểm tra hai thứ tự chạm cần và màn hình, giữ ngón lâu và nhả phím. `tests/leaf.cjs` xoay mô hình trọn vòng để kiểm tra khoảng cách giữa lá và mặt đồng hồ. `tests/leaf-check.cjs` kiểm tra đường đến cây, mở và đóng, xoay, giảm chuyển động, liên kết đọc tiếp và trích xuất đúng bài trên máy tính lẫn cảm ứng.

## Tùy chỉnh cách đi trong quảng trường

- Nhấn **O** hoặc chọn nút có ba thanh trượt. Khi đang khóa chuột, giữ Alt để hiện lại thanh công cụ. Đổi vị trí nhân vật hoặc chất lượng hình ảnh để xem trước. **Áp dụng** lưu lựa chọn trên thiết bị. **Esc** hoặc **O** bỏ thay đổi. **Mặc định** đưa các tùy chọn về trạng thái ban đầu để xem trước khi lưu.
- Nếu hay chạm nhầm trên điện thoại, tắt **Chạm sàn để tự chạy**. Cần ảo, nhãn khu, bản đồ và các nút tương tác vẫn dùng được. Tắt nhãn khu chỉ ẩn các tên và dấu trò chuyện từ xa. Đến gần vẫn thấy hai lựa chọn dùng phím F.
- Độ nhạy xoay áp dụng cho chuột và thao tác kéo khi đi bộ. **Giữ camera ổn định** bỏ hiệu ứng nâng máy khi nhảy và mở rộng góc nhìn khi lướt. Nhân vật vẫn thực hiện đủ quỹ đạo nhảy và lướt.
- Chế độ **Nhẹ** giới hạn bộ đệm đi bộ ở một triệu điểm ảnh, **Tự động** ở hai triệu và **Sắc nét** ở 2,45 triệu. Mỗi chế độ vẫn tự giảm độ phân giải nếu máy xử lý chậm. Máy ảnh dùng giới hạn xuất ảnh riêng.
- `walk-options.ts` kiểm tra dữ liệu đọc từ `aie.walk.options.v1`. Thay góc bố cục bằng phép chiếu lệch tâm để giữ nguyên tia chọn mặt sàn, hướng chạy và va chạm. `WalkOptionsPanel` dùng bản nháp. World chỉ ghi sau khi xác nhận, tạm ngưng mô phỏng khi chỉnh và giữ nguyên WebGL context.
- Khi nhấn Esc để nhả chuột hoặc hệ thống thu hồi quyền điều khiển, bỏ các phím di chuyển và lệnh lướt đang giữ. Alt cũng ngắt thao tác thủ công, giữ lộ trình đã chọn và trả lại chế độ xoay khi nhả. Khi nhấn phím hướng, hủy dẫn đường ngay trước khung hình kế tiếp. Lưu mã phím vật lý lúc nhấn và dùng tên phím khi bàn phím ảo bỏ qua mã lúc nhả.

## Quần đảo và cầu nối

Giếng nằm trên đảo giữa. Thư viện, phòng tác giả, phòng thí nghiệm và đài quan sát nằm ở bốn đảo bên. Bốn cây cầu rộng 2,72 m trong phạm vi nhân vật có thể chạy. Bàn cờ ở sân phía tây nam và cây cổ thụ ở đầu bắc. Vành vườn bên ngoài là cảnh nền.

- Bên dưới mỗi đảo có sáu dãy cửa sổ, dùng chung ảnh với các phòng phía trên. Dãy cửa thay hẳn các mặt tường cũ. Mặt sàn, trần và đèn ở diềm mái đã bỏ các mặt khuất bên trong bệ. `tests/archipelago.cjs` kiểm tra độ kín của vỏ đảo và hướng mặt sàn, trần, đèn bằng tia nhìn.
- `bridge-plates.ts` vẽ nửa tấm lát sứ, phản chiếu qua trục cầu rồi lặp dọc cả bốn cầu. Mặt cầu, vạch chỉ đường và huy hiệu sàn dùng chung một ảnh và một lượt vẽ. `tests/world-budget.cjs` kiểm tra từng tấm lát và phần huy hiệu chồng lên tấm cuối.
- `archipelago.ts` xác định đường biên đi lại và phần lề phía ngoài. Mặt sàn, dải đồng, radar và bản đồ dùng chung đường biên. `dryLeg` kiểm tra đoạn thẳng đi qua mép vực trước khi thêm cạnh vào đồ thị tìm đường. Các đầu cầu có điểm đệm để nhân vật có thể chạy qua góc cua.
- Chạm vào biển mây không đặt đích. Vị trí lưu từ bản quảng trường cũ nằm ngoài sàn được đưa về mép gần nhất. `tests/archipelago.cjs` chiếu tia vào mặt sàn Three.js và kiểm tra đường tìm được, vị trí hạ cánh, lướt sát lan can cùng tuyến đi của khách.
- Cửa, huy hiệu sàn, hướng dịch chuyển và camera vào phòng cùng nằm trên trục cầu. `tests/world-budget.cjs` kiểm tra cả lúc lướt hai lần, chuyển sang chụp ảnh và nhấn F từ trên cầu ở khung ngang và dọc.
- Các dải hình học gần cầu được xét riêng với tường cao ở xa. Vệt mây thấp tái sử dụng cùng tập ảnh và lượt vẽ với mây ở đường chân trời.

## Tải nội thất theo vị trí

Quảng trường giữ mặt ngoài của bốn tòa nhà và mô hình hành tinh nhỏ nhìn qua vòm kính. `pavilion-stream.ts` theo vị trí nhân vật. Trạm chuẩn bị một phòng khi đến gần đầu cầu trong phạm vi 9 m từ tâm đảo, bước lên cầu hoặc tới thẳng đảo. Đi ngang sân cờ và xoay camera tại chỗ không kích hoạt tải phòng tác giả. Trạm giữ phòng đến khi cách tâm đảo 11,5 m hoặc đi vào vùng khác.

- Khi đi theo chỉ đường, trạm xét điểm cuối của cả hành trình. Ví dụ, từ thư viện sang bàn cờ có thể đi sát cầu dẫn đến phòng tác giả. Trạm không khởi động worker vẽ phòng đó. Nếu hủy chỉ đường ngay trên cầu, việc chuẩn bị phòng theo vị trí tiếp tục ngay. Nếu phòng đã được tải trước khi quay đầu, mốc giải phóng vẫn giữ nguyên.
- Lúc xuất phát, trình duyệt chưa cần tải mã dựng nội thất. Đến đầu cầu, `room-loader.ts` tải song song phần chung `room-kit.ts` và thiết bị của riêng đảo đó. Phòng tác giả có sổ và giá đỡ, phòng thí nghiệm có bàn nâng, thư viện có kệ xoay, đài quan sát có máy chiếu thiên văn. Worker vẽ phòng cùng lúc. Liên kết trực tiếp cũng chọn đúng thiết bị theo tên phòng.
- Quay lại đảo đã ghé dùng lại mã đã tải. Khi rời vùng, trạm hủy worker và giải phóng hình học, bản đồ ảnh cùng bộ đệm của phòng. Nếu mã về trễ sau khi chuyển đảo, chỉ lần vào đúng đảo đó mới dùng lại. Lỗi tải một thiết bị cho phép thử lại riêng thiết bị đó bằng F.
- Nếu mạng chậm khi nhấn F, camera vẫn tiến về phía cửa. Trước lúc mở cửa, trạm có thể tạm giữ khung hình cho đến khi tải xong, chừa 0,16 giây chuyển động để tiếp tục lắp ráp. Esc cho phép đi ngược ra ngay. Khi bỏ qua bằng Space hoặc bật giảm chuyển động, trạm giữ góc cũ đến khi có thể vào thẳng. Nếu tải mã bị lỗi, trạm trả nhân vật về đúng vị trí và cho phép thử lại bằng F.
- Worker vẽ nội thất. Luồng chính chia việc dựng đồ đạc và cơ cấu thành nhiều lượt rảnh, kiểm tra thời gian sau từng nhóm chi tiết. Khi nhấn F sớm, camera bắt đầu di chuyển ngay và worker vẫn tiếp tục vẽ. Từ khung hình tiếp theo, trạm dùng khoảng 24% thời gian giữa hai khung hình để làm tiếp các nhóm đang chờ, với mốc kiểm tra từ 3 đến 8 ms. Không có worker thì trạm vẽ bản đồ hành tinh theo từng dải tám hàng. Các nhóm có thể vượt mốc thời gian. Khi cửa bắt đầu mở, nhấn Space hoặc bật giảm chuyển động, trạm hoàn tất phần còn thiếu ngay để không lộ cảnh dở dang.
- Trên cầu đến thư viện, trạm in trước tối đa một bìa mỗi lượt, bắt đầu từ cuốn giữa. Tám gá sách dùng chung hình học nhưng giữ bản in và khớp riêng. Trên cầu đến phòng tác giả, trạm chuẩn bị trang sổ đang chọn. Ở phòng thí nghiệm, trạm chia nhỏ việc lắp mặt kính, trục vít, hai thanh nâng, thước đo góc và bộ mô phỏng quỹ đạo. Các chi tiết nằm trong cùng một phòng tách khỏi cảnh cho tới lúc vào cửa. Khi bước vào, trạm đối chiếu lại danh sách bài và chỉ in lại phần thay đổi.
- `room-sectors.ts` xếp các mặt của đồ đạc theo góc quanh phòng. Mỗi vật liệu giữ một dải chỉ mục để vẽ. Khi trỏ vào đồ vật, trạm chỉ kiểm tra các dải mà tia chọn đi qua, kể cả khi camera chưa kịp vẽ lại. Màn hình phòng thí nghiệm có hộp bao phủ cả hành trình nâng. Các trang in giữ nguyên số thứ tự mặt để chọn đúng dòng trên laptop.
- `room-shell.ts` đánh dấu các tam giác sau cửa ngay lúc gom lưới. Khi sắp xếp theo vùng nhìn, mỗi phòng có một dải liên tiếp cho từng vật liệu. Trạm vẫn tính hộp bao theo các góc thật của tam giác. Với mỗi lần vào hoặc ra, ba phòng có mặt dựng thay thế chỉ cần cập nhật tối đa 4 KiB chỉ mục mỗi phòng. Khi đóng cửa, nội thất tách khỏi cảnh và có thể dùng lại ngay. Đài quan sát có vòm kính nên vẫn hiện nội thất. Khi rời vùng, trạm hủy công việc đang chờ và giải phóng phòng. Mô hình hành tinh đơn giản giữ góc xoay cũ.
- `tests/pavilion-stream.cjs` kiểm tra quay đầu, chuyển vùng, nhảy tới điểm đến, bấm F sớm, cập nhật bài và khôi phục vị trí hành tinh. `tests/room-walk.cjs` kiểm tra cả trường hợp rời một phòng và mở phòng khác trước khi vẽ lại.

## Hạ camera vào kho

Khi có bài viết và trình duyệt không bật tiết kiệm dữ liệu, `archive-loader.ts` có thể tải trước mã phòng máy trong bán kính 9,5 m quanh giếng. Nếu dùng chỉ đường đến một đảo khác, bàn cờ hoặc cây cổ thụ, trạm bỏ qua lượt tải này dù có đi sát giếng. Khi tự chạy ở ngoài tầm tương tác, trạm xét hướng di chuyển và ưu tiên đảo đang đến. Nhấn F để vào giếng luôn yêu cầu tải ngay nếu chưa có mã. Khi nhân vật đứng yên gần giếng trong bán kính 6,9 m và đã rời vùng tải của các đảo, `archive-standby.ts` dựng trước từng cụm chi tiết. Mỗi lượt `requestIdleCallback` cần còn ít nhất 12 ms để bắt đầu một cụm. Di chuyển sẽ tạm ngừng công việc. Khi ra xa 7,6 m hoặc tới vùng tải của một đảo, trạm giải phóng phòng. Nếu dựng trước gặp lỗi, lần nhấn F vẫn có thể dựng mới.

Nhấn F bắt đầu đường bay ngay trên quảng trường. Trạm tiếp tục từ cụm đã dựng và lúc này mới tải ảnh toàn cảnh, tạo bản đồ ánh sáng và chọn bài. Trong đoạn tiếp cận miệng giếng, mốc 3 ms mỗi khung hình chỉ dùng để quyết định có bắt đầu cụm tiếp theo hay không. Khi nhấn Space, bật giảm chuyển động hoặc đến miệng giếng sớm, trạm hoàn tất phòng trước lần vẽ kho đầu tiên. Esc giữa chừng sẽ ngừng dựng và thu hồi cả bản đồ ánh sáng. Đường dẫn `#machine` dựng đồng bộ từ cùng một chuỗi thao tác. Bộ kiểm thử `tests/basement.cjs` so sánh dữ liệu hình học của hai đường vào.

## Chi phí hiển thị quảng trường

Khi vào quảng trường, một Web Worker vẽ bầu trời, ba lớp lá, dây leo và mặt sàn bằng OffscreenCanvas trong lúc luồng chính dựng hình 3D. Worker gửi từng ảnh ngay khi vẽ xong, kèm các gói dữ liệu riêng cho vỏ cây, đá và độ che khuất. Bên nhận chuyển ImageBitmap sang canvas để WebGL giữ đúng chiều UV. Kể từ khi luồng chính sẵn sàng vẽ khung đầu tiên, trạm đợi tối đa 200 ms rồi tự hoàn thành những phần còn thiếu. Rời cảnh sẽ hủy tác vụ đang chờ.

- `noise-rows.ts` nội suy từng hàng của lưới tuần hoàn, dùng chung hai hàng kề cho các điểm ảnh đá và vỏ cây. Các đường vân uốn cong vẫn lấy mẫu riêng theo tọa độ thực. `plazaProbe` tính hướng mặt trời một lần cho mỗi cột. Kiểm thử trong `tests/scenery.cjs` đối chiếu toàn bộ dữ liệu của cả ba ảnh với kết quả trước khi tối ưu.
- Sau khi gom hình theo vật liệu, `plaza-shade.ts` dùng lưới tạm có ô 25 cm để đo độ che khuất gần bề mặt. Mỗi ô dùng một bit, tổng cộng 512 KiB. Trạm bỏ qua các mặt nằm hẳn ngoài lưới và vẫn tính bóng cho dầm cắt qua lưới dù cả ba đỉnh đều ở ngoài. Bóng râm được ghi vào màu đỉnh của cấu trúc cố định. Cây rủ dùng một bản đồ màu chung. Mặt sàn và vùng sáng đèn lấy cùng kích thước sàn từ `deck-bounds.ts`.
- `closed-cylinder.ts` tạo mỗi tâm nắp trụ một lần cho khung máy, đồ đạc, trang phục người hướng dẫn và quân cờ. Mặt bên vẫn có hai mép UV và pháp tuyến tách riêng với nắp. Kiểm thử so từng góc tam giác với hình trụ của Three.js.
- `rigidTools` trong `parts.ts` cho phép các chi tiết giống nhau dùng chung hình học trước khi gom lưới. Mỗi vùng tự quản lý các mẫu của mình để có thể giải phóng riêng. Các chi tiết mà `weld` ghi màu trực tiếp lên đỉnh cần hình học riêng. Khi gom lưới, trạm ghi pháp tuyến trực tiếp vào bộ đệm 16 bit.
- `plaza-batches.ts` dành cho các lưới đã gom về tọa độ thế giới, với phép biến đổi ban đầu là đơn vị. Không áp dụng cho tay máy hoặc khớp nhân vật. Tọa độ đỉnh tĩnh được lưu dưới dạng số nguyên có dấu 16 bit chuẩn hóa. Ma trận của lưới khôi phục tỉ lệ và tâm. Tọa độ UV giữ nguyên.
- Khi nén tọa độ, `packPosition` tính luôn hộp bao và bán kính từ các điểm đã làm tròn. Nhờ đó khung đầu tiên không phải đọc lại toàn bộ đỉnh để tính vùng nhìn.
- Trạm vẽ nhân vật, máy và màn hình trong phòng trước các tấm ốp, rồi mới đến mặt ngoài tòa nhà, sàn và bầu trời. GPU có thể bỏ qua phần bị che khi kiểm tra độ sâu. Cửa kính và mặt nước vẫn giữ thứ tự vẽ riêng.
- Trạm giữ nguyên ma trận gốc của cảnh, các đảo, mặt bàn cờ và các nhóm người dùng chung lưới. Khi nhìn từ xa, bộ quân cờ chi tiết vẫn có thể được chuẩn bị và giải phóng mà không cập nhật từng khớp mỗi khung hình. Các quân vừa hiện lại cập nhật ngay trước khi vẽ.
- Các lưới đục lớn dùng một bộ chỉ mục cố định theo vành và góc. Mỗi vùng lưu hộp bao của cả các tam giác vượt biên. Khi đổi camera, trạm kiểm tra hộp bao chung của từng nhóm mười ô trước. Với nhóm nằm vắt qua biên khung hình, trạm chỉ kiểm từng ô theo các mặt phẳng cắt nhóm đó. Sau đó bỏ phần ngoài khung nhìn và tối đa hai khoảng trống lớn nhất trong dãy. Mỗi vật liệu cần nhiều nhất ba lượt vẽ cho lưới đó. Giữ nguyên thứ tự các lớp kính trong suốt.
- Trong lúc đi bộ, `outfit.ts` gom các mảng vải, tóc và thân bạn đồng hành vào một lượt vẽ. Tọa độ cục bộ dùng số nguyên có dấu 16 bit chuẩn hóa, sai số tối đa 0,016 mm mỗi trục. Khi lắp trang phục, trạm ghi trực tiếp tọa độ, chỉ mục mặt và số khớp vào các bộ đệm cuối cùng. Nếu phụ kiện vượt phạm vi một mét tính từ khớp, trạm giữ các lưới gốc. Khi đổi camera, ma trận vị trí và pháp tuyến của từng khớp được cập nhật trước khi vẽ. Gương mặt vẫn được vẽ riêng.
- `crew-model.ts` ghi trực tiếp ma trận của từng phụ kiện vào bộ đệm hiển thị. Khi người hướng dẫn đứng tại chỗ, trạm chỉ tính lại thân trên để nhân vật thở và nhìn quanh. Khi họ quay người hoặc bước tránh, cả hai chân và bóng cập nhật theo tư thế mới. Khi chỉ đổi góc chụp hoặc xoay camera trong chế độ giảm chuyển động, trạm dùng lại tư thế và bóng của những người đứng yên. Mức che khuất nhân vật chính được cập nhật độc lập. Khi người trở lại khung hình, các khớp và màu áo được ghép đúng với từng người.
- Khi xoay camera, `crew-view.ts` kiểm tra riêng hình người và bóng đổ trên sàn. Người đã đi qua mép ảnh vẫn có thể đổ bóng vào trong. Bóng này không làm tăng độ chi tiết của những người còn lại. Mỗi khi danh sách người hoặc bóng thay đổi, `crew-model.ts` chỉ xếp lại nhóm tương ứng. Giữa các lần đổi nhóm, từng khớp ghi thẳng vào vị trí cũ.
- `tests/crew.cjs` mô phỏng bốn vòng quay trong 1.440 khung hình ở mỗi tỉ lệ màn hình. Chỉ đếm tam giác của bảy người và bóng được gửi đi vẽ, không suy ra FPS từ số này.
- `crew-profiles.ts` dùng hai dải chỉ mục cho người qua đường. Khi tất cả đều nhỏ trong khung hình, ít tam giác hơn sẽ được vẽ. Khi tới gần một người, phóng to, chụp ảnh hoặc trò chuyện, các nếp áo và lọn tóc trở lại đầy đủ. Không cần nạp lại bộ đệm khi đổi dải.
- Khi trình duyệt cấp khử răng cưa đa mẫu, mép lá sử dụng các mẫu sẵn có để bớt nhấp nháy khi lia máy. Độ phủ được tính quanh ngưỡng cắt của từng tán lá. Cảnh không có đa mẫu và bản đồ bóng tĩnh giữ phép cắt cũ.
- Bốn vành bao quanh giếng, cầu, các phòng và vườn. Trong mỗi góc của vành giếng, phòng và vườn, trạm tách tiếp ba khoảng cách để bụi cây gần camera không kéo theo cả đảo phía sau. Các ô có vật thể chỉ giữ hai góc hộp bao, dải chỉ mục và độ cao giới hạn. Với camera thấp trên quảng trường, tia từ mắt đến mép xa nhất của từng tầng hầm quyết định tầng nào bị sàn che kín. Khi xuống giếng hoặc bay ra ngoài, camera vẫn thấy đủ các tầng trong tầm nhìn.
- `tests/world-budget.cjs` đếm số tam giác và lượt vẽ của các lưới tĩnh đã chia ô ở 120 góc máy trên bốn cầu. Phép đo bao gồm quay đầu và hai tỉ lệ màn hình, chưa tính bước loại vật thể ngoài khung của Three.js.
- `tests/plaza-batches.cjs` kiểm tra đường nối giữa các vành, đổi camera, sai số tọa độ và vùng chiếu sáng. `tests/walk-options-check.cjs` đo số tam giác và lượt vẽ ở điểm đầu trên Chrome, kiểm tra góc nhìn, nhả chuột, điều khiển khi tắt chạm sàn và bố cục ngang dọc. Số tam giác là chỉ số tải hình học. Đo thời gian khung hình riêng khi đánh giá độ mượt trên thiết bị thực.

## Mô hình bài viết trong kho

- Trên năm bài gốc, chọn **Mô hình 3D** hoặc nhấn **I**. Kéo để xoay, chọn chi tiết hoặc dùng mũi tên trái và phải. Phím cách ghép hoặc tách lớp khi vùng mô hình có tiêu điểm. R đặt lại góc nhìn. F mở đúng đề mục của bài. Esc hoặc I trở về vị trí đang xem trên tay máy.
- `cutaway.ts` ánh xạ slug cố định tới ba mục nội dung. Bài cộng tác không dùng mô hình của bài gốc. Hình học chỉ tải khi mở, dùng lại bộ dựng và ánh sáng môi trường của kho, ngừng vẽ sau khi chuyển động kết thúc. `tests/cutaway.cjs` kiểm tra liên kết tới các đề mục thật và giới hạn mô hình.

## Chụp ảnh máy trích xuất

- Vào /#machine, bấm **P** hoặc chọn biểu tượng máy ảnh. Các phím **1**, **2**, **3**, **4** lần lượt chuyển tới toàn cảnh, kéo khay, mở cánh và thẻ bài. Kéo thanh thời gian hoặc dùng phím mũi tên khi thanh đang có tiêu điểm để chỉnh từng 0,01 giây.
- Kéo cảnh để đổi góc, cuộn hoặc chụm hai ngón để chỉnh độ phóng đại. Chạm nền hoặc nhấn **H** để ẩn nút. **F** chụp ảnh. Chọn **Lưu ảnh PNG** để tải về. **Esc** khi xem ảnh đưa bạn về khung ngắm. **P** thoát máy ảnh và trả về đúng vị trí, góc nhìn và trạng thái phát ban đầu.
- ArchiveShot giữ bản sao góc nhìn và thời điểm riêng. Cùng một hàm poseAt điều khiển cửa ngăn, tay máy, hai ray lồng ba đoạn, cánh thẻ và camera. Khi chụp, đồng hồ trích xuất dừng và bộ dựng dùng lại cảnh hiện có. Ảnh được tạo trên thiết bị.
- Các ngăn tường cố định và lan can dùng hộp bao chung cho từng cụm vật liệu. galleryVisibility chỉ cập nhật ma trận khi cụm đi vào hoặc ra khỏi khung hình. Các bài kiểm tra trong tests/extraction.cjs kiểm tra khớp nối, góc chụp, thời điểm chuyển bài và khôi phục các cụm khi xoay lại. tests/archive-photo-check.cjs kiểm tra việc chụp khi đứng yên, khi máy đang chạy và khi xoay màn hình điện thoại.

## Mô hình ngay trong bài đọc

- Trên năm bài gốc, bấm ảnh bìa hoặc nhấn **I**. Nút **3D** cạnh một đề mục mở thẳng bộ phận có liên quan. Nhấn **Esc** để về chỗ đang đọc, **F** để tới đề mục của bộ phận đang sáng. Các mục giữ nguyên mã liên kết, nội dung văn bản và thứ tự khối dùng cho đánh dấu vị trí.
- Chọn **Chạy thử** để theo dõi một ví dụ trong bài, từ bước đầu cho tới kết quả. Mỗi ví dụ có bốn hoặc năm bước. Dùng phím mũi tên hoặc bấm số bước trên màn hình để xem từng bước. Khi vùng mô hình có tiêu điểm, phím cách tạm dừng hoặc tiếp tục. Nút **Bộ phận** quay lại chế độ tự khám phá. Đây là các ví dụ minh họa cục bộ, không gửi yêu cầu tới hệ thống được mô tả.
- Ví dụ dừng khi chuyển tab. Với tùy chọn giảm chuyển động, bước đầu tiên chờ người đọc và mũi tên đứng yên. Có thể chủ động phát lần lượt. Khi WebGL không khả dụng, nút chọn, chỉ dẫn các bước và liên kết đề mục vẫn dùng được trên sơ đồ 2D.
- ReaderModels chỉ gắn canvas khi người đọc mở mô hình. ReaderStage giới hạn bộ đệm ở 1,55 triệu điểm ảnh, ngừng vẽ khi mô hình đứng yên và giải phóng WebGL khi đóng. Trong kho, Cutaway dùng lại canvas và ánh sáng sẵn có. Cả hai dùng chung hình học, dữ liệu và điều khiển. Mỗi bước chỉ đánh thức cảnh khi cần cập nhật hình học hoặc góc nhìn.
- tests/cutaway.cjs kiểm tra vị trí hai đầu đường nối và giới hạn tài nguyên. tests/reader-model-check.cjs kiểm tra 15 nút trong bài, tương tác trên điện thoại, phát và dừng, mất WebGL, giữ chỗ đọc và nhảy tới đúng đề mục. tests/cutaway-check.cjs kiểm tra ví dụ trong kho vẫn giữ nguyên thời điểm trích xuất.

## Truyền động tại cửa

- Cụm máy ở bốn cửa chỉ được dựng khi vào phòng. Hai lớp giáp trượt trên các ray riêng. Độ lệch giữa hai lớp kéo thanh răng, bánh đồng 20 răng truyền sang bánh thép 12 răng. Chốt lệch tâm chạy trong rãnh ngang và kéo hai cần pít-tông. Có thể xoay mô hình hoặc lật trang để quan sát thêm một hành trình.
- `transmission.ts` dùng chung bước răng cho cả ba chi tiết. `loader.ts` tính vị trí khuỷu từ hai đầu mút, giữ chiều dài khâu khi trả máy và bỏ qua hoạt cảnh. `metalwork.ts` gộp các bề mặt cùng chuyển động vào một lệnh vẽ, giữ màu, độ nhám và độ kim loại trên từng đỉnh. Mô hình đi ra từ trong khoang theo kích thước thật. Khi vòm sao che kín khoang, bộ truyền được loại khỏi lượt vẽ.
- Hai bài kiểm tra trong `tests/scene.cjs` đo hành trình khứ hồi của thanh răng, vị trí chốt trong rãnh và điểm tiếp xúc của hai tay nâng với bệ tại cả bốn cửa. Chạy `npm run test:walk` và `node tests/entrance-browser.cjs` sau khi chỉnh thông số.
