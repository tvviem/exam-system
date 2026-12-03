# Bộ canh máy chủ: chẩn đoán đúng và ghi lịch sử khi máy ngừng

**Trạng thái: `accepted`** (2/12/2026, chủ dự án đồng ý Q568–Q574 ở mục 6; ngày 3/12 bỏ Q571 và Q574). Đã làm W1, W2 và bài thử sống đạt (3/12); còn W3, W4 (mục 7). Đây là nâng cấp của [bộ canh đường vào công khai](../ops/trien-khai.md) (sau sự cố 30/11) cho hệ thống chạy trên WSL Ubuntu của laptop ([ADR-0006](../adr/0006-podman-pod-tren-wsl-qua-cloudflare-tunnel.md)). Thuần vận hành: không đổi nghiệp vụ, API, cơ sở dữ liệu hay bất biến của hệ thống.

## 1. Vì sao cần

Bộ canh hiện tại chỉ biết "địa chỉ công khai có trả ok không" và khởi động lại tunnel khi hỏng. Ba điều nó chưa làm được, đều thấy ở sự cố 2/12/2026 ([su-co.md](../ops/su-co.md)):

1. **Không phân biệt nguyên nhân.** Điều kiện khởi động lại là "ứng dụng trong máy khỏe **hoặc** tunnel 0 kết nối" (`exam-tunnel-watch.sh`, hàm `cmd_run`). Ứng dụng luôn khỏe, nên tunnel còn đủ 4/4 kết nối mà địa chỉ công khai hỏng vì lý do khác (máy ngủ, tra tên miền lỗi) vẫn bị khởi động lại, và lần khởi động lại đó có thể không lên.
2. **Không ghi được lúc máy ngừng.** Bộ canh chạy trong máy nên khi máy tắt hay ngủ thì không có dòng nào. Muốn biết "máy ngừng lúc nào, vì sao" phải đọc tay nhật ký Windows. Nhật ký `journald` của Ubuntu chỉ còn vài lần chạy gần nhất.
3. **Không có ai biết ngay.** Việc theo dõi `exam-site` trên healthchecks.io đặt Period 365 ngày (laptop thường tắt), nên máy ngừng thì không có thư.

### Bằng chứng: máy ngừng vì những lý do nào (Windows, 29/11 đến 2/12/2026)

| Loại | Nhật ký Windows | Ví dụ |
|---|---|---|
| Tắt máy từ menu Start | 1074 rồi 13 | 30/11 10:05, 13:27, 16:27; 2/12 06:54, 11:03 |
| Khởi động | 12 | 30/11 07:10, 13:23, 13:42, 21:11; 2/12 08:15, 16:04 |
| Modern Standby (tự ngủ) | 506, 507 | 30/11 14:15–14:31, 16:04–16:24; **2/12 08:42–10:00** |
| Ngủ thường | 42, 107 | 29/11 08:38 |
| Mất điện, treo | 41, 6008 | chưa gặp trong giai đoạn này |
| Windows bật nhưng Ubuntu chưa mở | không có sự kiện | 30/11 13:42–15:17 (suy từ thời điểm khởi động và lúc hệ thống lên) |

Hai nguyên nhân hay gặp nhất là **tắt máy có chủ ý** và **tự ngủ**, không phải lỗi phần mềm. Cấu hình nguồn hiện tại: cắm điện không bao giờ ngủ; chạy pin ngủ sau 30 phút, tắt màn hình sau 15 phút.

## 2. Mục tiêu và ngoài phạm vi

**Mục tiêu**
- G1. Không khởi động lại tunnel khi lỗi không nằm ở tunnel; vẫn tự chữa khi tunnel thật sự kẹt (như 30/11).
- G2. Mọi lần máy ngừng (tắt, ngủ, mất điện) có một dòng lịch sử: từ lúc nào đến lúc nào, loại gì, Phiên thi nào nằm trong khoảng đó.
- G3. Giảm số lần máy tự ngủ trong giờ thi.
- G4. Chủ dự án nhận một thư sau mỗi lần máy ngừng lâu, không cần thao tác tay.

**Ngoài phạm vi (làm sau):** cảnh báo thời gian thực khi máy ngừng giữa giờ thi (cần khóa API và biết lịch thi từ ngoài máy); màn hình xem lịch sử trong ứng dụng; chuyển sang máy chạy 24/7 ([chuyen-len-vps.md](../ops/chuyen-len-vps.md)), khi đó nhiều mục dưới đây không còn cần.

## 3. Thiết kế

### 3.1 Quyết định khởi động lại (G1)

Bộ canh đọc thêm hai điều: số kết nối tunnel sẵn sàng (đã có) và **máy tra được tên miền của Cloudflare không** (`getent hosts` một tên cố định, giới hạn 3 giây). Bảng quyết định, áp dụng sau `RESTART_AFTER` lượt hỏng liền:

| Kết nối tunnel | Tra tên miền trong máy | Hành động |
|---|---|---|
| 0 | bất kỳ | Khởi động lại (như hiện nay; ca 30/11) |
| 1 đến 3 | tốt | Khởi động lại (mất một phần kết nối) |
| 4 | **lỗi** | **Không khởi động lại.** Ghi "dns-trong-máy", báo thư như thường |
| 4 | tốt, ứng dụng khỏe | Chỉ khởi động lại sau `RESTART_LONG` (mặc định 10) lượt hỏng liền, để chữa ca "530 dù đủ kết nối" như 1/12 mà không phản ứng thái quá |

Thêm hai điều chỉnh:
- **Ân hạn sau khi máy thức dậy** (xem 3.2): 3 phút đầu sau một khoảng ngừng không khởi động lại, vì mạng và tra tên miền cần thời gian.
- **Không chờ lệnh khởi động lại**: dùng `systemctl restart --no-block`, các lượt sau kiểm kết quả. Hiện lệnh có thể treo hơn 80 giây và `systemd` ngắt dịch vụ của bộ canh (`TimeoutStartSec=120`), làm mất các lượt canh kế.

### 3.2 Lịch sử máy ngừng (G2)

Nguyên tắc: bộ canh **không ghi được lúc máy ngừng**, nên nó ghi *điểm sống* mỗi phút và **dựng lại khoảng ngừng khi chạy lại**.

1. **Điểm sống.** Mỗi lượt ghi vào `heartbeat` hai thứ: giờ hiện tại và `boot_id` của Linux (`/proc/sys/kernel/random/boot_id`).
2. **Phát hiện khoảng ngừng.** Đầu mỗi lượt, nếu giờ hiện tại cách điểm sống cũ hơn `GAP_SECONDS` (mặc định 180) thì có một khoảng ngừng `[điểm sống cũ, bây giờ]`.
   - `boot_id` khác: Ubuntu đã khởi động lại (Windows tắt, hoặc WSL tắt rồi mở).
   - `boot_id` giống: máy bị treo giữa chừng (ngủ).
3. **Đối chiếu nhật ký Windows** (nỗ lực tốt nhất, chỉ đọc): khi có khoảng ngừng, gọi một lần `powershell.exe` (có sẵn trong WSL) lấy sự kiện 1074/13/12/41/6008/506/507/42/107 quanh khoảng đó, giới hạn 20 giây. Có sự kiện thì phân loại `tat-may`, `ngu`, `mat-dien`, `khoi-dong-lai`; không gọi được hoặc không có sự kiện thì ghi `khong-ro` (kèm "Ubuntu khởi động lại" hay "treo").
4. **Ghi lịch sử.** Thêm một dòng JSON vào `/var/lib/exam-tunnel-watch/history.jsonl`:

   ```json
   {"loai":"ngung","tu":"2026-12-02T08:42:11+07:00","den":"2026-12-02T10:00:58+07:00","phut":78,"nguyen_nhan":"ngu","nguon":"windows"}
   {"loai":"hong","tu":"...","den":"...","ly_do":"tra-ten-mien","tunnel":4}
   {"loai":"khoi-dong-lai","luc":"...","quyet_dinh":"tunnel-0-ket-noi"}
   {"loai":"bo-qua-khoi-dong-lai","luc":"...","ly_do":"dns-trong-may"}
   ```

   Giữ theo vòng: quá 1 MB thì đổi tên và giữ 12 tệp (vài KB mỗi ngày, đủ nhiều tháng).
5. **Bản chép.** Mỗi đêm chép `history.jsonl*` vào thư mục sao lưu hiện có (cùng cách `exam-backup` chép), để mất máy không mất lịch sử.
6. **Riêng tư.** Lịch sử nằm trên máy và trong sao lưu, **không đưa vào repo**. Chỉ khi viết [su-co.md](../ops/su-co.md) mới chép tay, không kèm tên người, địa chỉ nội bộ.

### 3.3 Xem lại và đối chiếu với Phiên thi

Bộ canh chạy bằng root và không cần mật khẩu cơ sở dữ liệu; việc nối với Phiên thi làm ở lệnh của người vận hành:

- `make -C infra prod-history [DAYS=7]`: in dòng thời gian (ngừng, hỏng, khởi động lại) và, bằng một truy vấn chỉ đọc vào cơ sở dữ liệu, **Phiên thi nào nằm trọn hoặc một phần trong khoảng ngừng** (chỉ mã Phiên thi và giờ, không tên người).
- `prod-preflight` thêm một dòng: số lần ngừng và tổng phút trong 7 ngày qua; mục ✗ khi có khoảng ngừng chồng lên một Phiên thi chưa được ghi vào su-co.md.

### 3.4 Chống ngủ (G3)

| Cách | Làm gì | Ưu / nhược |
|---|---|---|
| **A. Đổi cài đặt nguồn một lần** (khuyên dùng) | `powercfg /change standby-timeout-dc 0` (không ngủ khi chạy pin) và dặn cắm sạc trong giờ thi; đưa vào checklist | Đơn giản, chủ dự án tự làm một lần. Chạy pin lâu sẽ hết pin |
| B. Tiến trình giữ máy thức | Bộ canh bật một tiến trình PowerShell gọi `SetThreadExecutionState` khi gần giờ thi | Không đổi cài đặt, nhưng thêm một tiến trình Windows phải theo dõi; làm sau nếu A chưa đủ |

### 3.5 Báo thư sau khi máy thức dậy (G4)

Khi phát hiện một khoảng ngừng từ `GAP_NOTIFY_MINUTES` (mặc định 5) trở lên, bộ canh gọi `/fail` của healthchecks kèm một dòng ("máy ngừng 78 phút, nguyên nhân ngủ, 08:42–10:01"); lượt sau tự trở lại ok. Dùng đúng đường báo đã có (`HC_SITE_URL`), không cần khóa mới. Đây là báo *sau khi xảy ra*, không thay được cảnh báo tức thời (mục 2, ngoài phạm vi).

## 4. Hình dạng mô-đun

Giữ **một mô-đun sâu**, `exam-tunnel-watch.sh`, cùng bộ test sẵn có; không thêm dịch vụ mới.

- **Giao diện** (phần người dùng và test phải biết): lệnh `run | install | uninstall` (như cũ); tệp cấu hình thêm `RESTART_LONG`, `GAP_SECONDS`, `GAP_NOTIFY_MINUTES`; tệp kết quả `history.jsonl` có lược đồ ở 3.2; `prod-history` và dòng trong `prod-preflight` chỉ đọc tệp đó.
- **Phần giấu bên trong**: phân loại lỗi, so `boot_id`, gọi `powershell.exe`, vòng giữ tệp.
- **Điểm nối (seam) cho test**: các biến `TUNNEL_WATCH_*` (thư mục trạng thái, cấu hình, gốc cài giả) đã có; thêm hàm ngoài được thay thế khi thử (tra tên miền, đọc `boot_id`, gọi `powershell.exe`), cùng cách bộ test hiện tại giả `curl` và `systemctl`.

## 5. Kiểm thử

Mở rộng `infra/scripts/test-tunnel-watch.sh` (chạy trong bước "Operations scripts" của CI), mỗi ca một kết quả quan sát được:

| Ca | Kỳ vọng |
|---|---|
| Hỏng, tunnel 4/4, tra tên miền lỗi | Không khởi động lại; có dòng `bo-qua-khoi-dong-lai` |
| Hỏng, tunnel 0 kết nối | Khởi động lại; có dòng `khoi-dong-lai` |
| Hỏng, tunnel 4/4, tra tên miền tốt, đủ `RESTART_LONG` lượt | Khởi động lại; chưa đủ thì không |
| Điểm sống cũ 78 phút, `boot_id` giống, `powershell.exe` giả trả sự kiện 506/507 | Một dòng `ngung` loại `ngu`, 78 phút |
| Điểm sống cũ, `boot_id` khác, không có `powershell.exe` | `ngung` loại `khong-ro`, ghi "Ubuntu khởi động lại" |
| Khoảng ngừng dưới `GAP_SECONDS` | Không ghi |
| `history.jsonl` quá 1 MB | Đổi tên, không quá 12 tệp |
| Khoảng ngừng 3 phút trước đó, tunnel hỏng | Không khởi động lại trong ân hạn |
| Lệnh khởi động lại treo (giả) | Lượt canh vẫn kết thúc trong giây, không bị `systemd` ngắt |

Kiểm tay một lần (chủ dự án làm, không vào CI): cho máy ngủ 10 phút rồi thức, đọc `prod-history`. Thời gian mỗi lượt canh phải vẫn ở mức vài chục mili giây khi không có khoảng ngừng (ngân sách phản hồi của dự án).

## 6. Các quyết định cần chủ dự án duyệt

Chủ dự án đồng ý cả bảng (2/12/2026); cột cuối là phương án đã chốt.

| Câu | Quyết định | Đề xuất |
|---|---|---|
| Q568 | Bảng khởi động lại ở 3.1 (không khởi động lại khi tunnel 4/4 mà tra tên miền trong máy lỗi; `RESTART_LONG` = 10) | Đồng ý |
| Q569 | Lịch sử ghi ở `history.jsonl` trên máy, giữ 12 tệp 1 MB, chép mỗi đêm vào thư mục sao lưu, không đưa vào repo | Đồng ý |
| Q570 | Gọi `powershell.exe` đọc nhật ký Windows (chỉ đọc, giới hạn 20 giây, lỗi thì ghi `khong-ro`) để biết ngừng vì tắt, ngủ hay mất điện | Đồng ý |
| Q571 | Chống ngủ: làm cách A ngay (`standby-timeout-dc 0`, cắm sạc trong giờ thi); cách B để sau | Đồng ý A **Bỏ (3/12/2026):** chủ dự án chủ động cắm điện và để máy luôn mở; cài đặt nguồn không đổi, vẫn dặn trong checklist. |
| Q572 | Báo thư **sau** khi máy thức dậy (ngừng từ 5 phút); cảnh báo thời gian thực để sau | Đồng ý |
| Q573 | Thêm `make prod-history` và một dòng trong `prod-preflight`; màn hình trong ứng dụng để sau | Đồng ý |
| Q574 | Sửa lại lời dặn "đóng hết cửa sổ Ubuntu thì trang ngừng" thành "chưa kiểm chứng" (đã sửa trong PR kèm theo). Có làm thử một lần, ngoài giờ thi: đóng hết cửa sổ Ubuntu 3 phút rồi xem WSL còn chạy không? | Làm thử, để quyết định bỏ hẳn hay giữ lời dặn **Bỏ (3/12/2026):** vì máy luôn mở, không cần thử; lời dặn giữ nguyên ở mức "chưa kiểm chứng". |

## 7. Thứ tự làm sau khi duyệt

| Bước | Nội dung | Phụ thuộc |
|---|---|---|
| W1 | **Đã merge, PR #220 (2/12/2026):** bảng khởi động lại, khởi động lại không chờ; test 26 ca. Ân hạn sau khi thức dậy chuyển sang W2 (cần phát hiện khoảng ngừng) | Q568 |
| W2 | **Đã merge, PR #221 (2/12/2026):** điểm sống, phát hiện khoảng ngừng, đối chiếu nhật ký Windows, `history.jsonl` giữ vòng 12 tệp, ân hạn 3 phút sau khi thức dậy; 46 ca test. **Bản chép mỗi đêm chuyển sang W3** (cùng chỗ với `prod-history`, vì cần sửa `exam-backup.sh`) | Q569, Q570 |
| W3 | `prod-history`, dòng `prod-preflight`; cập nhật trien-khai.md, khoi-phuc.md, checklist | Q573 |
| W4 | Báo thư sau khi thức dậy | Q572 |

Mỗi bước là một PR nhỏ; cài lại bộ canh trên máy chủ (`sudo bash infra/scripts/exam-tunnel-watch.sh install`) sau W1, W2 và W4, ngoài giờ thi. Phát hành theo [phat-hanh.md](../ops/phat-hanh.md) (PATCH: chỉ đổi vận hành, không đổi hành vi người dùng).

## 8. Rủi ro

- **`powershell.exe` từ dịch vụ `systemd`:** đã thử 2/12/2026, **gọi được** nhưng chỉ khi dùng đường dẫn đầy đủ `/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe` (tiến trình `systemd` không có đường Windows trong `PATH`); mặc định của bộ canh dùng đường này, đổi được bằng biến `POWERSHELL`. Một lượt có khoảng ngừng mất khoảng 3 giây (chủ yếu là PowerShell); lượt thường vẫn như cũ. Không gọi được thì ghi `khong-ro`; `install` báo có đọc được nhật ký Windows hay không.
- **Đồng hồ nhảy khi máy ngủ** làm sai "phút ngừng": dùng giờ treo tường cho khoảng, `boot_id` cho loại; ghi cả hai.
- **Khởi động lại quá ít**: ca "tunnel 4/4 nhưng công khai 530 kéo dài" vẫn được chữa nhờ `RESTART_LONG`, đổi lại chậm hơn so với hiện nay; có thể hạ xuống 5 nếu thấy lâu.
- **Không thay cảnh báo tức thời**: máy ngủ giữa giờ thi vẫn chỉ được biết *sau*. Cách chắc là Q571 (không để ngủ) và, về lâu dài, máy 24/7.
