# Sổ sự cố vận hành

Ghi các lần hệ thống thật không phục vụ được hoặc suýt mất dữ liệu: diễn biến, nguyên nhân, cách xử lý, điều đã đổi. **Repo công khai** nên không ghi số người thi, tên người dùng, địa chỉ mạng, khóa hay đường dẫn riêng của máy. Giờ ghi theo giờ Việt Nam. Sự cố mới thêm lên đầu.

## 02/12/2026: bộ canh báo hỏng suốt hơn một giờ sau khi mở máy (tra tên miền trong máy lỗi)

**Tóm tắt.** Bộ canh ghi **30 lượt hỏng liên tiếp từ 08:41 đến 10:01** và đã khởi động lại `cloudflared` bốn lần (08:43, 08:54, 09:04, 10:01); lần cuối (10:01:11) thì trang vào lại được (10:02:04). Ứng dụng, PostgreSQL và Redis khỏe suốt thời gian đó. Máy vừa mở lại lúc 08:18 (lần chạy trước kết thúc 06:54).

### Diễn biến (theo nhật ký của bộ canh và của `cloudflared`)

| Giờ | Sự kiện |
|---|---|
| 08:41 | Lượt hỏng đầu tiên (hết giờ chờ kết nối); lúc này `cloudflared` có 2 rồi 4 kết nối http2 |
| 08:42–08:43 | Hai lượt tiếp theo hỏng do **tra tên miền quá 8 giây**; tunnel báo sẵn sàng 4/4 |
| 08:43 | Bộ canh khởi động lại `cloudflared`. Lần khởi động lại **không lên được**: tra tên miền của Cloudflare lỗi (`lookup ...: i/o timeout` ở bộ phân giải của WSL), `systemctl` quá thời gian |
| 08:54, 09:04 | Hai lần khởi động lại nữa, cùng kết quả (không lên được). Dịch vụ của bộ canh cũng bị `systemd` ngắt vì quá thời gian chờ khởi động (08:45, 08:56) |
| 09:11 | Lượt hỏng thứ 29; **không có lượt nào từ 09:12 đến 10:01** |
| 10:01 | Lượt 30 hỏng, khởi động lại lần thứ tư; `cloudflared` đủ kết nối, bộ canh báo đạt lại lúc 10:02 |

### Nguyên nhân

- **Đã chắc chắn:** trong khoảng này bộ phân giải tên miền của WSL bị hết giờ chờ, khiến cả bộ canh lẫn `cloudflared` không tra được tên.
- **Có cơ sở, chưa kiểm chứng:** ban đầu tunnel còn 4/4 kết nối; chính việc khởi động lại lúc 08:43 làm tunnel không dựng lại được (vì chưa tra được tên), nên một lỗi chỉ ở phía máy có thể đã thành mất đường vào thật. Chưa có số đo từ bên ngoài cho 08:41–08:43.
- **Chưa xác định:** vì sao bộ phân giải lỗi đúng lúc này và vì sao tự hết lúc 10:01. Lần ghi nhận trước có dấu hiệu cùng loại (01/12 lúc 03:41, trang không vào được khoảng 3 phút, bộ canh khởi động lại thì lên lại).
- **Ảnh hưởng:** chủ dự án cho biết buổi sáng hôm đó chỉ có Phiên thi thử (chạy thử chức năng), không có Phiên thi thật. Chưa đối chiếu từng lượt truy cập trong khoảng 08:41–10:01.

### Việc để làm sau (chủ dự án chốt 2/12/2026: chưa sửa ngay, chỉ ghi nhận; cần duyệt thiết kế trước khi làm)

| Việc | Lý do |
|---|---|
| Bộ canh không khởi động lại `cloudflared` khi tunnel còn đủ kết nối và lỗi chỉ là tra tên miền trong máy | Tránh biến lỗi cục bộ thành mất đường vào |
| Đặt giới hạn thời gian cho bước khởi động lại để dịch vụ bộ canh không bị `systemd` ngắt và không ngừng canh gần 50 phút | Khoảng 09:12–10:01 không có lượt kiểm nào |
| Kiểm lúc mở máy: tra được tên miền Cloudflare trước giờ thi | `prod-preflight` hiện chưa báo mục này |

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
- **Đã loại:** ứng dụng, cơ sở dữ liệu, Redis, bản deploy sáng cùng ngày.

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
- **Trang ngừng ngoài giờ thi vì Ubuntu không chạy:** khoảng 10:01–15:17 (máy tắt rồi bật lại mà chưa mở Ubuntu) và 16:28–21:14 (sau khi thoát hết phiên Ubuntu). Không có Phiên thi nào trong hai khoảng này. Cách tránh ở [trien-khai.md mục 4](./trien-khai.md). Chưa có cách tự động.

### Bài học

1. Kết quả tự kiểm lúc khởi động của đường hầm phải được xem trước giờ thi (nay `prod-preflight` làm).
2. Khi kiểm hệ thống đang thi, luôn gọi **địa chỉ công khai**, đừng chỉ kiểm bên trong máy.
3. Không có cảnh báo thì sự cố chỉ được phát hiện khi tình cờ nhìn thấy.
