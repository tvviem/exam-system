# Dữ liệu demo

Các file Excel để dựng nhanh một bộ dữ liệu thử sau khi reset database. Tất cả đi qua đúng chức năng nhập Excel của hệ thống, nên làm theo kịch bản dưới đây cũng là thử luôn các lát cắt 1 đến 3.

| File | Nội dung | Tải lên ở đâu |
|---|---|---|
| `cau-hoi-tin-hoc-can-ban.xlsx` | 20 Câu hỏi (5 Chọn một, 5 Chọn nhiều, 5 Chùm đúng sai, 5 Tự luận), tổng 22,5 điểm | Ngân hàng câu hỏi → **Nhập từ Excel**, vào Chủ đề *Tin học căn bản* |
| `cau-hoi-kien-truc-phan-mem.xlsx` | 20 Câu hỏi như trên, tổng 23 điểm | Như trên, vào Chủ đề *Thiết kế kiến trúc hệ thống phần mềm* |
| `danh-sach-nguoi-du-thi.xlsx` | 5 Người dự thi, lớp `CNTT-K26`, Mã định danh `SV26001` đến `SV26005` | Yêu cầu cấp tài khoản → **Gửi yêu cầu** |

Mỗi sheet câu hỏi dùng đủ các tính năng chấm: Quy tắc chấm Tỷ lệ, Đúng hết, Bậc thang; điểm từ 0,5 đến 2,5; Hướng dẫn chấm ở Tự luận; tag theo [quy tắc đặt tag](../docs/huong-dan/tai-lieu/nguoi-ra-de.md): một tag chương, một tag mức độ, một vài tag nội dung (số chương và mức độ chỉ để minh họa). Đáp án nằm trong file nên chỉ Người ra đề thấy; Người dự thi không bao giờ thấy.

> **Lưu ý (29/11/2026):** các bước tạo tài khoản dưới đây viết trước khi hệ thống chuyển sang email. Nay **không còn** sao chép liên kết Lời mời, **Phiếu tài khoản** hay mật khẩu tạm: hệ thống gửi thư (cần cấu hình gửi thư), hoặc Quản trị viên tạo **Liên kết hỗ trợ** cho từng người ([tai-khoan-va-mat-khau.md](../docs/ops/tai-khoan-va-mat-khau.md)). Email trong file mẫu thuộc tên miền ví dụ, không nhận thư thật.

## Kịch bản (khoảng 15 phút)

Làm sau `make -C infra dev-up`, `pnpm db:migrate`, `bootstrap-admin` và khi `pnpm dev` cùng worker (`pnpm -C apps/api dev:worker`) đang chạy. **Phải có worker**, nếu không việc đọc file Excel đứng ở "Đang đọc file".

**A. Quản trị viên (cửa sổ chính, tài khoản `quantri`)**
1. Mục **Đơn vị** → thêm `CNTT`, *Khoa Công nghệ thông tin*.
2. Mục **Lời mời** → **Mời Người ra đề**: họ tên tùy ý, email `giang.vien@example.edu.vn`, Đơn vị `CNTT`. Sao chép link.

**B. Người ra đề (cửa sổ ẩn danh)**
3. Dán link, đặt mật khẩu, vào hệ thống.
4. **Yêu cầu cấp tài khoản** → chọn `danh-sach-nguoi-du-thi.xlsx` → **Gửi yêu cầu**. Đợi trang chuyển sang "Chờ duyệt"; cả 5 dòng là **Người mới**.

**C. Quản trị viên: duyệt**
5. Chuông thông báo → mở yêu cầu → **Duyệt các dòng hợp lệ (5)**. Tải **Phiếu tài khoản** (có mật khẩu tạm của 5 người; phiếu sống 7 ngày). Mở phiếu trước khi qua bước G.

**D. Người ra đề: Ngân hàng câu hỏi**
6. Mục **Ngân hàng câu hỏi** → **Thêm Chủ đề** `Tin học căn bản`, rồi thêm `Thiết kế kiến trúc hệ thống phần mềm`.
7. **Nhập từ Excel** → chọn Chủ đề *Tin học căn bản*, chọn `cau-hoi-tin-hoc-can-ban.xlsx` → **Tải lên và xem trước**. Mong đợi 20 dòng hợp lệ, không dòng lỗi. Bấm **Chọn các dòng hợp lệ (20)** → **Tạo 20 câu hỏi**.
8. Lặp lại bước 7 cho Chủ đề thứ hai và file `cau-hoi-kien-truc-phan-mem.xlsx`.
9. Mở vài câu để xem: câu Chùm đúng sai có Quy tắc chấm Bậc thang; câu Tự luận có Hướng dẫn chấm.

**E. Người ra đề: Bộ đề**
10. Mục **Bộ đề** → **Tạo Bộ đề**: `Kiểm tra Tin học căn bản`. **Thêm Phần** bốn lần (một Phần cho mỗi Loại câu hỏi) rồi **Thêm câu hỏi** từ Chủ đề *Tin học căn bản* vào từng Phần. Cách nhanh hơn: một Phần duy nhất chứa cả 20 câu.
11. **Lưu**, rồi **Phát hành…** → **Phát hành**. Mong đợi "20 câu, 22,5 điểm".
12. Tạo thêm Bộ đề `Kiểm tra Kiến trúc phần mềm` từ Chủ đề thứ hai và Phát hành.

**F. Người ra đề: Phiên thi**
13. Mục **Phiên thi** → **Tạo Phiên thi**: Bộ đề `Kiểm tra Tin học căn bản`; Giờ mở là bây giờ; Giờ đóng là một ngày sau; Thời lượng **5** phút nếu muốn thử cảnh báo "còn 5 phút / 1 phút" (hoặc 30 để làm bài thong thả); Mã vào thi tự đặt, ví dụ `TIN101`; Số Lượt làm bài tối đa 1 hoặc 2.
14. Ở tab **Danh sách** của Phiên thi: dán danh sách Mã định danh `SV26001 SV26002 SV26003 SV26004 SV26005` → **Kiểm tra** → **Thêm 5 người**. Hoặc **Thêm cả lớp CNTT-K26 (5 người)**.

**G. Người dự thi (cửa sổ ẩn danh hoặc trình duyệt khác, giả lập điện thoại 360 px)**
15. Đăng nhập `SV26001` bằng mật khẩu tạm trên Phiếu tài khoản, đổi mật khẩu lần đầu, rồi vào `/take`.
16. Nhập Mã vào thi `TIN101` và làm bài. Phần kiểm thử 4c-1 nằm trong `docs/plan/slice-4.md`, mục **Hướng dẫn thử 4c-1**.

Làm lại từ bước 15 với `SV26002` để thấy hai người dự thi độc lập, hoặc dùng cùng tài khoản trên trình duyệt thứ hai để thấy thông báo "đã vào trên một thiết bị khác".

## Kịch bản 2: ba Người ra đề, 30 Người dự thi, ba lớp

Dùng ba file mới: `cau-hoi-cau-truc-du-lieu.xlsx` (10 câu Chọn một, Chủ đề *Cấu trúc dữ liệu*), `cau-hoi-giai-thuat.xlsx` (10 câu Chọn một, Chủ đề *Giải thuật*) và `danh-sach-nguoi-du-thi-30-nguoi.xlsx` (30 người, lớp `CNTT-K26A`, `CNTT-K26B`, `CNTT-K26C` mỗi lớp 10 người, Mã định danh `SV26101` đến `SV26130`). Mỗi câu 0,5 điểm, mỗi file 5 điểm; mỗi Người ra đề nhập cả hai file nên có 20 câu, 10 điểm. Làm sau `pnpm db:migrate`, khi `pnpm dev` và worker (`pnpm -C apps/api dev:worker`) đang chạy.

**A. Quản trị viên**
1. Tạo Quản trị viên đầu tiên: `BOOTSTRAP_ADMIN_USERNAME=quantri BOOTSTRAP_ADMIN_FULL_NAME="Quản trị hệ thống" BOOTSTRAP_ADMIN_PASSWORD='mot-cum-tu-de-nho' pnpm cli bootstrap-admin`, đăng nhập và đổi mật khẩu lần đầu.
2. **Đơn vị** → thêm `CNTT`.
3. **Lời mời** → **Mời Người ra đề** ba lần (email `gv1@example.edu.vn`, `gv2@example.edu.vn`, `gv3@example.edu.vn`, Đơn vị `CNTT`); sao chép từng link. Mỗi link dùng một lần, mở bằng một cửa sổ ẩn danh riêng (hoặc một trình duyệt riêng) cho từng người.

**B. Mỗi Người ra đề (ba lần, mỗi người một phiên đăng nhập riêng)**
4. Mở link Lời mời, đặt mật khẩu.
5. **Ngân hàng câu hỏi** → **Quản lý Chủ đề** → thêm `Cấu trúc dữ liệu` và `Giải thuật`.
6. **Nhập từ Excel** → chọn Chủ đề *Cấu trúc dữ liệu*, tải `cau-hoi-cau-truc-du-lieu.xlsx` → xem trước (mong đợi 10 dòng hợp lệ) → **Tạo 10 câu hỏi**. Lặp lại với Chủ đề *Giải thuật* và `cau-hoi-giai-thuat.xlsx`. Kết quả: 20 câu Chọn một, 4 phương án.

**C. Danh sách Người dự thi và Phiếu tài khoản (làm một lần)**
7. Một Người ra đề bất kỳ: **Yêu cầu cấp tài khoản** → chọn `danh-sach-nguoi-du-thi-30-nguoi.xlsx` → **Gửi yêu cầu**; chờ trang chuyển sang "Chờ duyệt" (cả 30 dòng là **Người mới**).
8. Quản trị viên: chuông thông báo → mở yêu cầu → **Duyệt các dòng hợp lệ (30)** → tải **Phiếu tài khoản** (mật khẩu tạm của 30 người; sống 7 ngày). Tên đăng nhập là Mã định danh (`SV26101`…).

**D. Bộ đề và Phiên thi (mỗi Người ra đề tự làm cho mình)**
9. **Bộ đề** → **Tạo Bộ đề** (ví dụ `Cấu trúc dữ liệu và giải thuật - GV1`) → một Phần, **Thêm câu hỏi** lấy cả hai Chủ đề (20 câu, chọn nhiều bằng ô chọn của bảng) → **Lưu** → **Phát hành…**. Mong đợi "20 câu, 10 điểm".
10. **Phiên thi** → **Tạo Phiên thi**: chọn Bộ đề vừa Phát hành, Giờ mở là bây giờ, Giờ đóng một ngày sau, Thời lượng 30 phút (hoặc 5 để thử cảnh báo), **Mã vào thi khác nhau** cho mỗi Người ra đề (ví dụ `GV1A`, `GV2A`, `GV3A`; hai Phiên thi có Khung giờ chồng nhau không được trùng mã).
11. Tab **Danh sách** của Phiên thi → thêm cả lớp: GV1 chọn `CNTT-K26A`, GV2 chọn `CNTT-K26B`, GV3 chọn `CNTT-K26C` (mỗi lớp 10 người). Thử thêm cả một lớp thứ hai vào một Phiên thi để thấy 20 người.

**E. Kiểm chứng chức năng**
12. Người dự thi: đăng nhập `SV26101` bằng mật khẩu tạm trên Phiếu, đổi mật khẩu lần đầu, vào `/take`, nhập `GV1A`, làm bài (Chrome giả lập 360 × 780, mở qua `localhost`). Người dự thi lớp B không nhập được mã `GV1A` (không có tên trong Danh sách).
13. Người ra đề: tab **Theo dõi** của Phiên thi, thử Cộng giờ, Cảnh cáo, Đình chỉ, Buộc nộp, Thu hồi thiết bị, Đóng cửa vào thi. Xem thêm bảng "Cách thử, mong đợi" trong `docs/plan/slice-4.md` (mục Hướng dẫn thử 4c-1, 4d-2, 4d-3).
14. Quản trị viên: mở trang một Người ra đề đang có Phiên thi đang diễn ra để thấy dải cảnh báo và nút Khóa, Xóa bị vô hiệu; sau khi Phiên thi hết (hoặc **Hủy Phiên thi**), thử **Xóa người dùng** để thấy hộp xác nhận chuyển Chủ đề, Bộ đề và Phiên thi cho người nhận.

## Kịch bản 3: chấm, Công bố, Phúc khảo, Đính chính (khoảng 10 phút)

Không cần file Excel: `demo:room` dựng sẵn Bộ đề 20 câu đủ bốn Loại (8 Chọn một, 5 Chọn nhiều, 5 Chùm đúng sai, 2 Tự luận; mỗi câu 1 điểm, Tự luận 2 điểm), cho người dự thi giả làm đủ mọi câu và nộp, rồi dừng đúng ở bước bạn muốn thử. Làm sau `pnpm db:migrate`, khi `pnpm dev` và worker (`pnpm -C apps/api dev:worker`) đang chạy, có `LOGIN_MAX_PER_IP=100000` trong `apps/api/.env`, và đã `pnpm -C apps/api build`.

| Muốn thử | Lệnh | Script làm sẵn |
|---|---|---|
| Chấm Tự luận, Mức xử lý, bảng Kết quả, Công bố | `pnpm -C apps/api demo:room --users 20 --through grade` | Nộp bài và chấm tự động |
| Kết quả của tôi, gửi Phúc khảo | `pnpm -C apps/api demo:room --users 20 --through release` | Thêm: chấm Tự luận, Công bố (hạn Phúc khảo 3 ngày) |
| Xử lý Phúc khảo, Đính chính đáp án, Chốt | `pnpm -C apps/api demo:room --users 20 --through appeal` | Thêm: 10 Phúc khảo gửi sẵn |

Chạy lại bước khác thì `pnpm -C apps/api demo:room --clean` trước. Người ra đề `demo-gv`, Người dự thi `demo-sv001`…, mật khẩu `Demo-Phong-Thi-123`; lệnh in sẵn địa chỉ màn Kết quả của Phiên thi.

**A. `--through grade` (Người ra đề `demo-gv`)**
1. Mở Phiên thi → tab **Kết quả**: thanh bước hiện "chờ chấm 40 bài Tự luận".
2. **Chấm câu Tự luận**: màn Chấm hiện từng bài ẩn tên; nhập điểm bằng bàn phím (0 đến 2), Enter sang bài kế; điểm tự lưu.
3. Tab **Thống kê câu**: xem tỷ lệ đúng từng câu. **Vi phạm** (nếu có): chọn Mức xử lý.
4. Chấm hết thì **Công bố kết quả**, chọn hạn Phúc khảo (ví dụ 3 ngày). Thử **Xuất Excel**.

**B. `--through release` (Người dự thi `demo-sv001`, cửa sổ ẩn danh, điện thoại 360 px)**
5. **Kết quả của tôi**: thẻ điểm, bản đồ câu ✓ ◐ ✗ –, nút lọc "Sai", mũi tên hoặc phím ← → sang câu kế.
6. Câu sai → **Phúc khảo Câu N** → gõ lý do (ít nhất 10 ký tự) → **Gửi**. Dòng "đã dùng 1/3 lượt" hiện; câu có chấm trên bản đồ.

**C. `--through appeal` (Người ra đề)**
7. Chuông thông báo hoặc tab **Phúc khảo**: danh sách Phúc khảo chờ; mở **Xử lý Phúc khảo**, xem câu, Đáp án đúng, Câu trả lời của Người dự thi; **Giữ nguyên** hoặc **Đặt điểm khác** kèm câu trả lời bắt buộc; phím J/K sang Phúc khảo kế. Thử **Gia hạn** Thời hạn phúc khảo.
8. Tab **Thống kê câu** → câu Chọn một nhiều người sai → **Đính chính câu này** → chọn Đáp án đúng mới → **Xem trước** (bao nhiêu người tăng, giảm) → xác nhận. Điểm cả phòng đổi sau vài giây; Người dự thi nhận thông báo và thấy điểm mới.
9. Xử lý hết Phúc khảo và để Thời hạn phúc khảo hết (hoặc sửa giờ trong cơ sở dữ liệu thử): trong vòng một phút Phiên thi tự **Đã Chốt**; Đính chính sau đó không đổi điểm Phiên thi đã Chốt.

Chi tiết từng thao tác nhìn từ phía người dùng ở [docs/huong-dan/cham-diem-va-phuc-khao.md](../docs/huong-dan/cham-diem-va-phuc-khao.md).

## Sinh lại file

Các file `.xlsx` được sinh từ mã, không sửa tay. Dữ liệu nằm trong `apps/api/scripts/demo-data/`. Sửa xong chạy:

```bash
pnpm -C apps/api build && pnpm -C apps/api demo:data
```

Lệnh này lấy khung file từ chính file mẫu của hệ thống (đúng tên sheet, tiêu đề cột, ô chọn Quy tắc chấm), điền dữ liệu, rồi đọc lại từng file bằng bộ đọc thật. Báo lỗi và thoát mã 1 nếu có dòng nào bị từ chối.
