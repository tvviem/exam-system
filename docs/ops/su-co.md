# Sổ sự cố vận hành

Ghi các lần hệ thống thật không phục vụ được hoặc suýt mất dữ liệu: diễn biến, nguyên nhân, cách xử lý, điều đã đổi. **Repo công khai** nên không ghi số người thi, tên người dùng, địa chỉ mạng, khóa hay đường dẫn riêng của máy. Giờ ghi theo giờ Việt Nam. Sự cố mới thêm lên đầu.

## 02/12/2026: máy tự ngủ (Modern Standby) nên trang ngừng 08:42–10:01

**Tóm tắt.** Nhật ký Windows ghi máy **vào Modern Standby lúc 08:42:11, lý do "Idle Timeout", và thoát lúc 10:00:58** (khoảng 78 phút). Trong lúc ngủ, trang công khai không vào được. Ứng dụng, PostgreSQL và Redis không lỗi; chúng chạy lại bình thường khi máy thức. Chủ dự án cho biết buổi sáng hôm đó chỉ có Phiên thi thử, không có Phiên thi thật.

> **Đính chính (2/12/2026, buổi chiều).** Bản ghi đầu trong ngày (PR #218) nêu nguyên nhân là lỗi tra tên miền của WSL và đoán rằng việc bộ canh khởi động lại `cloudflared` làm mất một tunnel đang khỏe. **Cả hai đều sai chiều**: lỗi tra tên miền và việc khởi động lại không lên được là *hệ quả* của việc máy đang ngủ (mạng tạm ngắt). Bản ghi đó đã được viết trước khi đọc sự kiện nguồn của Windows.

### Diễn biến (nhật ký Windows và nhật ký bộ canh)

| Giờ | Sự kiện |
|---|---|
| 06:54 | Windows tắt máy (khởi phát từ menu Start) |
| 08:15 | Windows khởi động; Ubuntu lên lúc 08:18 |
| 08:41 | Bộ canh ghi lượt hỏng đầu tiên; tunnel còn 2 rồi 4 kết nối |
| **08:42:11** | **Máy vào Modern Standby (Idle Timeout)** |
| 08:43–09:11 | Bộ canh chạy lẻ tẻ, 29 lượt hỏng vì tra tên miền quá 8 giây; khởi động lại `cloudflared` ba lần (08:43, 08:54, 09:04), không lần nào lên; dịch vụ của bộ canh bị `systemd` ngắt hai lần vì quá thời gian chờ |
| 09:12–10:00 | **Không có dòng nhật ký nào** (máy ngủ sâu) |
| **10:00:58** | **Máy thoát Modern Standby** |
| 10:01 | Lượt hỏng thứ 30, khởi động lại lần thứ tư; `cloudflared` đủ kết nối, bộ canh báo đạt lại 10:02 |

### Nguyên nhân

- **Đã chắc chắn:** máy tự vào Modern Standby do hết giờ chờ không thao tác, và không có gì giữ máy thức.
- **Có cơ sở:** cấu hình nguồn của máy là *cắm điện thì không bao giờ ngủ, chạy pin thì ngủ sau 30 phút*, và 08:42 cách lúc mở máy khoảng 27 phút. Vậy nhiều khả năng máy đang chạy pin. Windows ghi một sự kiện đổi nguồn lúc 08:15:15 nhưng không rõ chiều, nên chưa chắc.
- **Đã loại:** lỗi ứng dụng, cơ sở dữ liệu, Redis; lỗi tra tên miền và khởi động lại `cloudflared` là hệ quả.
- **Không liên quan:** sự cố 30/11 và 01/12 (Windows không ghi sự kiện ngủ trong khoảng 30/11 09:00–09:20).

### Đã đổi sau sự cố (chủ dự án duyệt thiết kế 2/12/2026)

Thiết kế ở [bo-canh-may-chu-thiet-ke.md](../plan/bo-canh-may-chu-thiet-ke.md), làm từng bước:

| Việc | Ở đâu | Trạng thái |
|---|---|---|
| **W1** Khởi động lại `cloudflared` chỉ khi lỗi nằm ở tunnel (tunnel còn kết nối mà máy không tra được tên miền thì không khởi động lại); lệnh khởi động lại không chờ kết quả | #220, [trien-khai.md mục 2](./trien-khai.md) | Đã merge |
| **W2** Lịch sử máy ngừng: điểm sống, đọc nhật ký Windows để phân loại (tắt máy, ngủ, mất điện), `history.jsonl`, 3 phút ân hạn sau khi thức dậy | #221, [trien-khai.md mục 2](./trien-khai.md) | Đã merge |
| Cài lại bộ canh trên máy chủ để W1 và W2 có hiệu lực | `sudo bash infra/scripts/exam-tunnel-watch.sh install` | Đã cài 3/12/2026 05:28 (bản trên máy giống hệt `main`) |
| **Bài thử sống** (cho bộ canh gọi địa chỉ giả, [trien-khai.md mục 2](./trien-khai.md)) | 3/12/2026 05:39–05:43 | **Đạt**: 3 lượt hỏng, khởi động lại với tunnel 4 kết nối và tên miền tốt (`quyet_dinh: 530-keo-dai`), thông lại sau 4 lượt; `history.jsonl` có dòng `khoi-dong-lai` và `hong`. Không chứng minh khởi động lại chữa được một lần đứt thật |
| **W3** `make prod-history`, dòng trong `prod-preflight`, chép lịch sử mỗi đêm vào thư mục sao lưu | | Chưa làm |
| **W4** Báo thư sau khi máy thức dậy | | Chưa làm |
| ~~Chống ngủ khi chạy pin~~ (`powercfg /change standby-timeout-dc 0`) | Bỏ (chủ dự án 3/12/2026): chủ dự án chủ động cắm điện và để máy luôn mở; [checklist-phien-thi.md](./checklist-phien-thi.md) vẫn dặn cắm điện, không tắt máy, không để ngủ | Bỏ |
| ~~Thử đóng hết cửa sổ Ubuntu 3 phút~~ | Bỏ (chủ dự án 3/12/2026, vì máy luôn mở). Lời dặn "giữ một cửa sổ Ubuntu mở" vẫn ghi là *chưa kiểm chứng* | Bỏ |

Bộ canh trên máy vẫn là bản cũ cho tới khi cài lại. Bản cũ cũng là bản đã khởi động lại `cloudflared` trong lúc máy ngủ sáng 2/12.

### Bài học

1. **Đọc nhật ký nguồn của Windows trước khi kết luận** một lần đường vào hỏng: `Get-WinEvent` các mã 506/507 (Modern Standby), 42/107 (ngủ), 1074/13/12 (tắt, mở), 41 (mất điện).
2. Bộ canh chỉ chạy khi máy thức, nên **không tự ghi được** những lúc máy ngừng; lịch sử phải dựng lại sau khi máy chạy lại.

## 30/11/2026: trang thi không vào được giữa giờ thi (đường hầm Cloudflare đứt)

**Tóm tắt.** Trang công khai không truy cập được từ **09:08:28 đến 09:18:20** (khoảng 10 phút), trong một Phiên thi 09:00–10:00. Ứng dụng, PostgreSQL và Redis vẫn khỏe. Nguyên nhân trực tiếp: cả 4 kết nối của Cloudflare Tunnel (giao thức QUIC, đi bằng UDP) đứt cùng lúc và không nối lại được. Xử lý: đặt `protocol: http2` (TCP) rồi khởi động lại `cloudflared`.

### Diễn biến

| Giờ | Sự kiện |
|---|---|
| 08:34 | Mở máy và Ubuntu; đường hầm đăng ký đủ 4 kết nối QUIC |
| 08:34:32 | Tự kiểm lúc khởi động của cloudflared: **UDP không thông**, TCP đạt, đề nghị dùng http2. Không ai thấy |
| 09:00 | Phiên thi bắt đầu |
| 09:08:28 | 4 kết nối đứt: `timeout: no recent network activity` |
| 09:08–09:18 | Mọi lần thử nối lại bằng QUIC đều lỗi, không tự chuyển sang TCP; địa chỉ công khai trả mã 530; địa chỉ trong máy vẫn trả ok; kết nối TCP ra ngoài vẫn thông |
| khoảng 09:16 | Phát hiện, khi đang kiểm một việc khác |
| 09:18:18 | Thêm `protocol: http2`, khởi động lại `cloudflared` |
| 09:18:20 | Đủ 4 kết nối http2; trang vào được |
| 09:20 | Các máy dự thi đã liên lạc lại |
| 09:24 | Thử UDP ra Cloudflare lại thông |

**Ảnh hưởng.** Người dự thi vẫn làm bài được trên máy của mình trong lúc mất kết nối, câu trả lời tự gửi khi trang thông lại; kiểm sau giờ thi không mất câu trả lời nào. Người ra đề không theo dõi được phòng thi trong khoảng đó và quyết định không Cộng giờ.

### Nguyên nhân

- **Đã chắc chắn:** mất truy cập là do đường hầm. Đường UDP từ máy chủ ra Cloudflare đứt trong khi TCP cùng lúc vẫn thông.
- **Có cơ sở:** đường UDP đã không ổn định từ lúc mở máy (tự kiểm 08:34:32). Tài liệu khắc phục sự cố của Cloudflare nói cloudflared chuyển sang TCP sau khi hết lượt thử; trong 10 phút quan sát, nó không chuyển (lý do chưa xác minh).
- **Chưa xác định:** vì sao UDP đứt đúng lúc 09:08. Máy chủ đang dùng Wi-Fi; Windows không ghi sự kiện Wi-Fi hay cấp địa chỉ (DHCP) nào quanh giờ đó và nhật ký router chưa được xem.
- **Đã loại:** ứng dụng, cơ sở dữ liệu, Redis, bản deploy sáng cùng ngày; máy ngủ (Windows không ghi sự kiện ngủ hay Modern Standby từ 07:10 đến 10:05 ngày đó).

### Đã đổi sau sự cố

| Việc | Ở đâu |
|---|---|
| Đường hầm dùng `protocol: http2` | [trien-khai.md mục 2](./trien-khai.md) |
| Bộ canh mỗi phút: báo thư khi trang hỏng, tự khởi động lại đường hầm (#205), ghi lý do từng lượt hỏng (#206) | [trien-khai.md mục 2](./trien-khai.md) |
| `prod-preflight` kiểm giao thức, số kết nối, tự kiểm của cloudflared và bộ canh | [khoi-phuc.md mục 3.6](./khoi-phuc.md) |
| Checklist có mục "Mất kết nối giữa giờ thi" | [checklist-phien-thi.md](./checklist-phien-thi.md) |
| Việc theo dõi `exam-site` trên healthchecks.io | [khoi-phuc.md mục 3.3](./khoi-phuc.md) |

Thử bộ canh cùng ngày bằng một địa chỉ giả: phát hiện, gửi thư và khởi động lại đúng. Lần thử này **không** chứng minh khởi động lại chữa được một lần đứt thật.

**Chưa làm:** máy chủ dùng dây mạng và có đường dự phòng đã thử; xem nhật ký router; chuyển sang máy chạy 24/7 ([chuyen-len-vps.md](./chuyen-len-vps.md)).

### Phát hiện cùng ngày

- **Lịch sao lưu sau Công bố có thể bị bỏ lượt** vì tranh khóa với lịch đẩy file: tối 29/11 trễ 25 phút khi máy đang chạy; chiều 30/11 thêm một lượt bị bỏ sau khi mở lại Ubuntu (bản của lần Công bố 10:00 được tạo tay lúc 15:24; trước đó chủ yếu là máy đang tắt). Đã sửa (#205), chi tiết ở [khoi-phuc.md](./khoi-phuc.md).
- **Trang ngừng ngoài giờ thi:** khoảng 10:01–15:17 và 16:28–21:14. Nhật ký Windows (đọc lại 2/12/2026) cho thấy: máy được tắt từ menu Start lúc 10:05 và 13:27 rồi bật lại 13:23 và 13:42 (trang vào lại được khi Ubuntu mở, khoảng 15:17), và **tắt máy từ menu Start lúc 16:27, bật lại 21:11**. Bản ghi cũ viết "sau khi thoát hết phiên Ubuntu" cho khoảng 16:28–21:14; điều đó **không đúng**, đó là tắt máy. Không có Phiên thi nào trong hai khoảng này.

### Bài học

1. Kết quả tự kiểm lúc khởi động của đường hầm phải được xem trước giờ thi (nay `prod-preflight` làm).
2. Khi kiểm hệ thống đang thi, luôn gọi **địa chỉ công khai**, đừng chỉ kiểm bên trong máy.
3. Không có cảnh báo thì sự cố chỉ được phát hiện khi tình cờ nhìn thấy.
