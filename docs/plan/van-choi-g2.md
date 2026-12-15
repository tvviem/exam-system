# Ván chơi G2: Màn chiếu và Cảnh Bến đảo

> Trạng thái: **accepted** (15/12/2026): chủ dự án đồng ý toàn bộ kế hoạch, Q615–Q620 theo đề xuất. Lát G2 của [van-choi-tai-lop-thiet-ke.md](van-choi-tai-lop-thiet-ke.md) mục 11. Đã có: Q584–Q595, Q604–Q614, [ADR-0013](../adr/0013-van-choi-he-lo-dap-an.md), [ADR-0014](../adr/0014-van-choi-tin-day-mang-du-lieu.md). Quyết định mới: Q615–Q620 (mục 2).

## 1. Phạm vi

Có trong G2:

- **Màn chiếu** cho cả lớp: sảnh (QR, Mã ván, số người đã vào), Vòng (câu hỏi, đồng hồ, "26/29 đã chốt"), Hé lộ có hoạt họa, bảng xếp hạng theo thiết lập của ván, toàn màn hình (phím F), âm thanh bật/tắt.
- **Cảnh Bến đảo** bản đã duyệt ở G0: đảo sai nứt đôi, người chọn sai rơi xuống hồ cá sấu rồi nổi trên phao (không ai bị cắn hay bị loại), đảo đúng bay lên, pháo giấy.
- **Sương mù** (Q586) và **ẩn danh** (Q587).
- Cảnh trên **Bảng điều khiển ván** (tên thật, Lựa chọn tạm trực tiếp), chuyển được với dạng danh sách hiện có (mục 6.1 thiết kế).

Để sau: bốn Cảnh còn lại và chọn Cảnh (G5), tổng kết có hoạt họa và đường đi từng người (G3), chọn nhân vật, Tạm dừng, bỏ qua câu.

## 2. Quyết định (đã chốt theo đề xuất)

| Mã | Câu hỏi | Đã chốt |
|---|---|---|
| Q615 | Màn chiếu mở bằng cách nào? | Nút **Mở Màn chiếu** trên Bảng điều khiển, mở `/examiner/games/:id/stage` ở cửa sổ mới, không có thanh menu, dùng **phiên đăng nhập của Người ra đề**. Không tạo liên kết công khai không cần đăng nhập. |
| Q616 | Công tắc sương mù và ẩn danh đặt ở đâu? | Trên **Bảng điều khiển**, đổi được bất cứ lúc nào, Màn chiếu đổi ngay. Mặc định: sương mù bật, hiện tên gọi. |
| Q617 | Tên gọi trên Màn chiếu khi trùng? | Thêm chữ đầu của tên đệm ("V. An", "T. An"); vẫn trùng thì đánh số. Bảng điều khiển giữ họ tên đầy đủ. |
| Q618 | Nhân vật của Người chơi? | Hệ thống **gán sẵn** theo người, không đổi giữa các Vòng, không lưu thêm cột. Cho tự chọn để sau. |
| Q619 | Điện thoại có chờ Màn chiếu rồi mới báo đúng/sai không? | **Chỉ khi đang có Màn chiếu mở**: điện thoại chờ tới lúc Màn chiếu lộ đáp án (khoảng 2 giây khi bật sương mù) để không lộ trước; không có Màn chiếu thì hiện ngay như nay. |
| Q620 | Sảnh có mã QR không? | **Có**: QR dẫn tới `/play?code=…`, chưa đăng nhập thì đăng nhập xong quay lại, Mã ván điền sẵn, bấm "Vào ván". |

## 3. Màn chiếu được biết gì

Màn chiếu đăng nhập bằng tài khoản chủ ván nhưng **chỉ nhận dữ liệu dành cho Màn chiếu**; server lọc, trình duyệt không lọc (ADR-0013).

| Dữ liệu | Đang suy nghĩ, sương mù bật | Đang suy nghĩ, sương mù tắt | Đã Hé lộ |
|---|---|---|---|
| Câu hỏi, Phương án, hạn của Vòng | có | có | có |
| Ai đã Chốt | có | có | có |
| Ai đang ở Phương án nào, số người mỗi Phương án | **không** | có | có |
| Đáp án đúng | **không** | **không** | có |
| Tên | tên gọi, hoặc không có khi ẩn danh | như trái | như trái |

## 4. Giao tiếp và dữ liệu

- `GET /games/:id/stage` (chủ ván): trạng thái Màn chiếu theo bảng mục 3.
- Socket.IO: `game.join {gameId, as: 'stage'}` vào phòng `game:{id}:stage`, nhận `game.stage` (gộp 100 ms như Bảng điều khiển).
- `PATCH /games/:id/stage-settings {fog?, anonymous?}` (chủ ván).
- Migration `0034`: `live_games` thêm `fog` (mặc định `true`) và `anonymous` (mặc định `false`). Không đụng bảng nào khác. Cập nhật [data-model.md](../data-model.md).
- Người chơi: trạng thái sau Hé lộ thêm số mili giây nên chờ (Q619).

## 5. Web

- Bộ vẽ Cảnh là một mô-đun nhỏ về giao diện: `setInput`, `resize`, `destroy`, báo mốc âm thanh. Màn chiếu và Bảng điều khiển dùng chung; thành phần React chỉ nối nó với DOM. Lấy lại phần Bến đảo của bộ vẽ G0, bỏ bốn Cảnh kia.
- Canvas 2D (Q589), không thêm thư viện hoạt họa. Câu hỏi, Phương án, số người, "Đáp án đúng" viết bằng DOM phía trên Canvas để đọc rõ trên máy chiếu và trình đọc màn hình đọc được.
- `prefers-reduced-motion`: thay nhảy, rơi, pháo giấy bằng mờ dần và đổi màu.
- Chỉ tải ở route Màn chiếu và Bảng điều khiển; trang làm bài và trang Người chơi không nặng thêm.

## 6. Chia PR

| PR | Nội dung | Kiểm thử |
|---|---|---|
| G2a | API Màn chiếu, phòng socket, hai thiết lập, migration | Tích hợp qua HTTP và socket thật |
| G2b | Màn chiếu: Cảnh Bến đảo, sương mù, Hé lộ, âm thanh, toàn màn hình, QR; điện thoại chờ Hé lộ | E2E thêm cửa sổ thứ ba; đo khung hình |
| G2c | Cảnh trên Bảng điều khiển, chuyển Cảnh / Danh sách (điện thoại mặc định Danh sách) | E2E; đo khung hình |

## 7. Điểm kiểm thử (seam)

1. **HTTP và socket của Màn chiếu** (G2a). Bắt: không có Đáp án đúng trước Hé lộ; sương mù không lộ Lựa chọn tạm hay số đếm; ẩn danh không có tên; Người ra đề khác và Người dự thi không xem được.
2. **Hàm thuần của bộ vẽ** (xếp chỗ đứng, cỡ nhân vật theo số người, số phận của nhân vật khi Hé lộ; kiểm thử đơn vị). Bỏ sót: hình vẽ.
3. **E2E** (G2b, G2c): chữ trên Màn chiếu đúng theo pha; điện thoại không báo kết quả trước Màn chiếu. Bỏ sót: cảm giác hoạt họa, Thầy xem trực tiếp.

## 8. Ngân sách

Theo mục 8.5 thiết kế: Màn chiếu 300 nhân vật ≥ 50 khung hình mỗi giây; chạm → Bảng điều khiển đổi ≤ 300 ms; bật/tắt sương mù thấy đổi ≤ 300 ms. Đo bằng `pnpm -C apps/api load:game`. Còn phải đo trên laptop và máy chiếu thật trong lớp.

## 9. Ghi chú khi làm G2b (15/12/2026)

- Màn chiếu ở `/examiner/games/:id/stage` (route không thanh menu, mở bằng nút "Mở Màn chiếu" trên Bảng điều khiển). Cảnh vẽ bằng bộ vẽ Canvas chuyển từ bản thử G0 (`apps/web/src/lib/stage/`); bộ vẽ mang đủ năm Cảnh nhưng G2 chỉ dùng Bến đảo, việc chọn Cảnh là của G5.
- Sương mù và ẩn danh là hai ô đánh dấu trên Bảng điều khiển, đổi ngay trên máy (cập nhật lạc quan) rồi lưu lên server.
- Người chơi chưa Chốt khi hết giờ thì ngủ gật ở bến, tính theo cờ `committed` của server (sương mù che chỗ đứng nên không suy ra từ chỗ đứng).
- Điện thoại ghi mốc hiện kết quả một lần lúc thấy Hé lộ lần đầu (`receivedAt + stageWaitMs`); mở lại trang giữa chừng thì hiện ngay.
- QR dựng trong trình duyệt bằng gói `qrcode`, chỉ tải ở trang Màn chiếu. Địa chỉ `/play?code=…`: bộ định tuyến đọc `123456` thành số nên phần đọc tham số nhận cả số lẫn chuỗi.
- Chưa đo khung hình trên laptop và máy chiếu thật ở lớp (bản G0 đạt 60 khung/giây với 302 nhân vật).

## 10. Ghi chú khi làm G2c (15/12/2026)

- Bảng điều khiển thêm `round.choices` (chỗ và cờ Chốt của từng người theo thứ tự vào ván) để đặt nhân vật; chỉ chủ ván nhận, màn Người chơi không có.
- Hai nút **Cảnh** / **Danh sách**: màn từ 1024 px mặc định Cảnh, điện thoại mặc định Danh sách; chọn tay thì theo lựa chọn đó. Cảnh trên Bảng điều khiển hiện tên đầy đủ, không sương mù, Đáp án đúng chỉ đánh dấu sau Hé lộ.
- Chạm vào nhân vật để xem đường đi (A → C → B) làm ở G3, cùng với việc ghi đường đi lúc đóng vòng.
