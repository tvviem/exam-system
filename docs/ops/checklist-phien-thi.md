# Checklist đưa lên chạy thật: trước, trong và sau mỗi Phiên thi

Một trang, **in ra và tick**. Dành cho người vận hành (chủ dự án). Lý do từng mục và cách xử lý khi một mục không đạt nằm ở [khoi-phuc.md](./khoi-phuc.md) và [trien-khai.md](./trien-khai.md). Thiết kế: [docs/plan/slice-6.md](../plan/slice-6.md) (Q369).

**Cách dùng nhanh:** các mục có chữ **(máy)** do lệnh `make -C infra prod-preflight` tự kiểm; chạy lệnh đó rồi chỉ tick tay các mục còn lại. Dòng cuối của lệnh nói "máy kiểm đạt hết" mới được coi là đạt phần máy.

```bash
make -C infra prod-preflight
```

Mỗi dòng ✓ là đạt, ⚠ là nên xem, ✗ là không đạt (lệnh thoát khác 0). Có ✗ thì **chưa mở Phiên thi thật** cho tới khi xử lý xong. Hướng dẫn đọc kết quả, bảng đầy đủ các mục máy kiểm, cách chỉnh ngưỡng và điều lệnh không đảm bảo: [khoi-phuc.md mục 3.6](./khoi-phuc.md).

## Trước 1 tuần

- [ ] **(máy)** Bản nền sao lưu mới nhất dưới 8 ngày (timer làm mỗi Chủ nhật 03:00 khi laptop bật).
- [ ] **(máy)** Lần thử khôi phục gần nhất **ĐẠT** và không quá 35 ngày.
- [ ] **(máy)** Có ít nhất **2 Quản trị viên** đang hoạt động.
- [ ] Quản trị viên thứ hai **đăng nhập thử được** (không chỉ có tài khoản).
- [ ] **Kích hoạt đủ trước ngày thi:** ở trang Yêu cầu, bảng **"Theo dõi kích hoạt"** không còn ai ở nhóm **Chờ kích hoạt** (hoặc đã xử lý từng người: Gửi lại, Sửa email, Liên kết hỗ trợ). Ưu tiên **Thư lỗi** và **Cần kiểm tra**; kiểm khung hạn mức để biết thư có kịp gửi không ([tai-khoan-va-mat-khau.md](./tai-khoan-va-mat-khau.md) mục 1c).
- [ ] **(máy)** Mục "Thư" của `prod-preflight` không có ✗: nếu đã dùng kích hoạt hoặc quên mật khẩu bằng email thì phải đã cấu hình gửi thư, và không có thư chờ gửi quá 48 giờ ([gui-thu.md](./gui-thu.md) mục 6). Đã chạy `make -C infra prod-mail-test ADDRESS=<email của bạn>` và thư vào hộp thư đến.
- [ ] Ba tờ giấy (A khóa gpg, B mật khẩu khóa, C mã khôi phục 2FA Bitwarden) **còn đủ**, cất ở các nơi khác nhau ([khoi-phuc.md](./khoi-phuc.md) mục 4.1.1).
- [ ] Đã đọc email của healthchecks.io gần đây: không có thư LỖI hoặc IM LẶNG chưa xử lý.
- [ ] Đã diễn tập khôi phục sang máy khác từ R2 trong vòng 3 tháng qua (`make -C infra dr-drill`, [khoi-phuc.md](./khoi-phuc.md) mục 5.6), hoặc chấp nhận rủi ro ghi rõ.
- [ ] **Sau mỗi lần đưa bản mới lên, trước kỳ thi đầu tiên:** chạy thử trọn một Phiên thi thử bằng điện thoại thật: đăng nhập, nhập Mã vào thi, làm bài có **công thức (kể cả chữ tiếng Việt trong công thức) và hình**, tắt mạng rồi bật lại, nộp bài; Người ra đề mở **Theo dõi** (số liệu tự đổi không cần tải lại), **xuất Word** một Bộ đề, chấm và Công bố.
- [ ] Đề có **mã lệnh**: mở **Xem thử** trên điện thoại, kiểm thụt lề và số dòng; nếu in giấy thì xuất Word và đối chiếu ([hướng dẫn](../huong-dan/ma-lenh-trong-cau-hoi.md)).

## Trước 1 ngày

- [ ] **(Người ra đề)** Đã dặn người dự thi **đăng nhập một lần trên đúng điện thoại sẽ dùng** (Thiết bị quen, [tai-khoan-va-mat-khau.md](./tai-khoan-va-mat-khau.md) mục 2.1).
- [ ] Ca đông cùng một mạng (trên 100 người): xem lại ngưỡng luật giới hạn `/api/auth/login` ở Cloudflare.
- [ ] **(máy)** Dòng **bộ nhớ Redis** của `make -C infra prod-preflight` là ✓ (dưới 50 % trần; bình thường chỉ vài chục MB).
- [ ] **Không deploy nữa** từ giờ tới khi thi xong (không bấm workflow Deploy, không `prod-up`, không `prod-scale`).
- [ ] **(máy)** `make -C infra prod-backup-status` không có dòng **CHƯA** hoặc **LỖI**; bản đêm mới hơn 26 giờ.
- [ ] **(máy)** Ổ WSL và ổ D: còn ít nhất 5 GB trống.
- [ ] **(máy)** Lưu liên tục WAL bật, dãy WAL liền nhau, hàng chờ đẩy không quá 5 file, đủ 6 timer.
- [ ] **Cắm sạc** laptop; **tắt chế độ ngủ** khi cắm sạc (Windows: Cài đặt → Nguồn).
- [ ] Đặt **giờ hoạt động** cho Windows Update ngoài giờ thi, hoặc tạm dừng cập nhật tới sau kỳ thi.
- [ ] Biết ai ngồi cạnh máy trong lúc thi và có số điện thoại của người đó.
- [ ] **(Người ra đề)** Phiên thi nhiều **Mã đề**: tab **Danh sách** của Phiên thi cho thấy số người từng Mã đề đều nhau (hoặc lệch có chủ ý) và không còn người nào chưa có Mã đề; tab **Đề** đúng bộ câu từng Mã đề. Đề giấy: đã **Xuất Word** từng Mã đề hoặc zip kèm Excel phân Mã đề. Từ Lượt làm bài đầu tiên không **Rút lại** hay **Chia lại** được nữa ([huong-dan/ma-de-phien-thi.md](../huong-dan/ma-de-phien-thi.md)).
- [ ] **(Người ra đề)** Mã vào thi (đầu tab **Tổng quan** của Phiên thi) đã gửi cho Người dự thi; Danh sách dự thi đã có đủ người.
- [ ] Nếu phòng thi **từ khoảng 300 người trở lên**: đã quyết dùng hai bản api (`make -C infra prod-scale N=2`) và đã kiểm `make -C infra scale-drill-test` hoặc bài đo 500 người với hai api ([hieu-nang.md](../hieu-nang.md)). Dưới 100 người: một bản api là đủ.

## Trước 1 giờ

- [ ] **Bật máy ít nhất 60 phút trước giờ thi và mở Ubuntu** (đừng trông vào việc tự mở). Mất điện hay Windows khởi động lại thì mở Ubuntu lại.
- [ ] **Cắm điện, không tắt máy, không để máy ngủ** từ lúc này tới hết giờ thi (chạy pin thì Windows ngủ sau 30 phút không thao tác, sự cố 2/12/2026). Giữ một cửa sổ Ubuntu mở cho chắc ([trien-khai.md mục 4](./trien-khai.md)).
- [ ] Điện thoại của người vận hành nhận được thư của healthchecks.io (việc `exam-site`, [khoi-phuc.md mục 3.3](./khoi-phuc.md)).
- [ ] **(máy)** Các dòng **tunnel** của `prod-preflight` là ✓ (giao thức `http2`, đủ 4 kết nối, bộ canh đang bật).
- [ ] Có sẵn đường mạng dự phòng (điện thoại phát 4G) và biết cách chuyển máy sang đó.
- [ ] `make -C infra prod-preflight` chạy lại: **máy kiểm đạt hết**.
- [ ] **(máy)** `make -C infra prod-active-sessions` hiện đúng Phiên thi dự kiến (không thừa, không thiếu).
- [ ] **(máy)** Địa chỉ công khai (https://exam.plotrackerbluni.site) trả ok và đúng bản đang chạy.
- [ ] **(máy)** Người giám sát (conmon) của api, worker, web còn sống.
- [ ] Chạy tay một bản dump mới nhất: `make -C infra prod-backup-dump`.
- [ ] Mở trang bằng điện thoại thật (4G, không phải Wi-Fi nhà) đăng nhập bằng một tài khoản Người dự thi thử.
- [ ] Đóng các chương trình nặng khác trên laptop (trình duyệt nhiều thẻ, cập nhật, tải file).

## Trong thi

- [ ] **Không** deploy, `prod-stop`, `prod-down`, `prod-scale`, `enable-archiving`, và **không** `wsl --shutdown`, đóng hết cửa sổ Ubuntu hay đóng nắp laptop.
- [ ] Có người ngồi cạnh máy; laptop cắm sạc.
- [ ] Màn hình **Theo dõi** của Người ra đề mở; nếu thấy "Mất kết nối" hàng loạt, làm theo mục **Mất kết nối giữa giờ thi** dưới đây, đừng khởi động lại máy.
- [ ] Máy nặng bất thường: **đừng** chạy việc nặng (thử khôi phục, bản nền). Các việc đó tự hoãn khi có Phiên thi đang diễn ra.

## Mất kết nối giữa giờ thi

**1. Báo ngay cho phòng thi:** "Giữ nguyên trang, **không tải lại, không đóng trình duyệt**, cứ làm bài tiếp. Câu trả lời còn giữ trên máy và tự gửi khi có mạng lại. Chưa bấm Nộp bài được thì đợi." (Màn làm bài hiện "Mất kết nối (N câu chưa lưu)".)

**2. Người vận hành tìm chỗ hỏng** (trên máy chủ):

| Lệnh | Kết quả | Nghĩa là | Làm gì |
|---|---|---|---|
| `curl -s http://127.0.0.1:8180/api/health` | không trả `ok` | ứng dụng hỏng | `make -C infra prod-status`, `prod-logs C=api` |
| `curl -s http://127.0.0.1:20241/ready` | `readyConnections` là 0 hoặc không trả lời | đường hầm đứt | `sudo systemctl restart cloudflared` (bộ canh tự làm sau 3 phút) |
| `curl -s https://exam.plotrackerbluni.site/api/health` | không trả `ok` dù hai lệnh trên đạt | mạng của máy, DNS hoặc Cloudflare | kiểm mạng; chuyển sang 4G dự phòng rồi khởi động lại `cloudflared` |
| (cả ba đạt) | máy chủ ổn | mạng của phòng thi | cho đổi sang Wi-Fi khác hoặc 4G |

Xem bộ canh đã thấy gì và đã làm gì: `journalctl -u exam-tunnel-watch --since '30 min ago' | grep -E 'lượt|Khởi động lại'`.

**Khởi động lại đường hầm mà 1–2 phút sau vẫn không đủ kết nối:**
1. `grep protocol /etc/cloudflared/config.yml` phải ra `protocol: http2`. Thiếu hoặc khác thì `sudo nano /etc/cloudflared/config.yml`, đặt đúng dòng đó ở cấp ngoài cùng, rồi `sudo systemctl restart cloudflared` (đây là cách đã chữa [sự cố 30/11](./su-co.md)).
2. `journalctl -u cloudflared -b | grep precheck | tail -8`: TCP không thông là mạng của máy chủ. Chuyển máy sang đường dự phòng (điện thoại phát 4G) rồi khởi động lại `cloudflared`.
3. Vẫn không được: xem trang trạng thái của Cloudflare; ghi giờ để Cộng giờ sau.

**3. Khi trang thông lại,** Người ra đề mở **Theo dõi**, đợi mọi người hết "Mất kết nối", rồi quyết **Cộng giờ cả phòng…** (ghi lý do) nếu thời gian làm bài bị ảnh hưởng. Cộng **trước khi hết hạn nộp**: chỉ cộng được cho Lượt còn đang làm. Câu làm lúc mất mạng chỉ được nhận nếu gửi lên trước hạn nộp (cộng 30 giây ân hạn).

**4. Sau giờ thi:** kiểm số bài đã nộp và số câu đã trả lời; ghi lại giờ bắt đầu, giờ thông lại, nhật ký `journalctl -u cloudflared -u exam-tunnel-watch`. Ghi một mục vào [su-co.md](./su-co.md).

## Sau thi

- [ ] Người ra đề **Công bố** kết quả: kiểm trong vòng 10 phút có bản **sau Công bố** mới (`prod-backup-status`, dòng "Bản sau Công bố").
- [ ] **(Người ra đề)** Lưu trữ bài làm sau khi **Chốt** (hết Thời hạn Phúc khảo, tệp không đổi nữa): **Xuất bài làm → Phiếu kết quả** cả phòng; cần bản có nội dung câu hỏi thì **Bản in bài làm** từng đợt 10 người ([hướng dẫn mục 7.5](../huong-dan/tai-lieu/nguoi-ra-de.md)). Tự giữ tệp ở nơi chỉ bạn truy cập.
- [ ] Mở màn hình **Sao lưu dữ liệu**: không có dải đỏ, bản đêm còn mới.
- [ ] Nếu đã bật hai bản api: `make -C infra prod-scale N=1` khi hết Phiên thi.
- [ ] Ghi nhanh số liệu thật (số người, sự cố, thời gian chậm nhất) vào sổ vận hành để lần sau so sánh ([hieu-nang.md](../hieu-nang.md)).
- [ ] Sau mỗi lần deploy qua GitHub (không phải lúc thi): người giám sát của api, worker, web còn sống (`prod-preflight` kiểm giúp).

## Khi có việc không đạt

| Dấu hiệu | Làm gì |
|---|---|
| ✗ bản đêm quá cũ | `make -C infra prod-backup-dump`; xem `prod-backup-status` và email healthchecks |
| ✗ bản nền quá cũ | `make -C infra prod-backup-basebackup ARGS=--force` (lúc không có Phiên thi) |
| ✗ thử khôi phục không đạt hoặc quá cũ | `make -C infra prod-backup-restore-test` rồi đọc kết quả ([khoi-phuc.md](./khoi-phuc.md) mục 5.7) |
| ✗ archive lỗi hoặc dãy WAL đứt | **xử lý ngay** (đĩa có thể đầy): [khoi-phuc.md](./khoi-phuc.md) mục 4.5 "Rủi ro cần nhớ" |
| ✗ chỉ 1 Quản trị viên | tạo người thứ hai trước khi mở Phiên thi |
| ✗ thư chờ gửi quá 48 giờ, hoặc chưa cấu hình gửi thư mà đã có thư bị bỏ qua | xem [gui-thu.md](./gui-thu.md) mục 6 và 8 |
| ✗ conmon CHẾT | khôi phục theo [trien-khai.md](./trien-khai.md) mục "Lỗi thường gặp" (dòng 502 và `Stopping`), lúc không có Phiên thi |
| ✗ tunnel còn 0/4 kết nối hoặc UDP không thông | `sudo systemctl restart cloudflared`; kiểm `protocol: http2` ([trien-khai.md](./trien-khai.md) mục 2) |
| ✗ địa chỉ công khai không trả ok | kiểm Cloudflare tunnel ([trien-khai.md](./trien-khai.md) mục 2); hệ thống trong máy vẫn chạy |
