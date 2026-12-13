---
status: accepted
---

# Ván chơi: tin đẩy mang dữ liệu, Chốt ghi PostgreSQL trước khi báo

Chủ dự án duyệt thiết kế ngày 12/12/2026 ([tài liệu thiết kế Ván chơi](../plan/van-choi-tai-lop-thiet-ke.md), mục 8.2); bài học lần chạy thử G0 ngày 13/12/2026 (mục 13).

## Bối cảnh

Kênh đẩy Socket.IO hiện nay chỉ là phần tăng tốc: tin **không mang dữ liệu**, chỉ bảo trình duyệt hỏi lại REST; hỏng kênh thì hệ thống vẫn đúng ([architecture.md](../architecture.md) mục 5.4). Màn Theo dõi gộp tối đa một tin mỗi 2 giây.

Ván chơi cần Người ra đề thấy nhân vật đổi chỗ dưới 300 ms sau mỗi lần chạm, với 300 Người chơi đổi Lựa chọn tạm 3–5 lần mỗi Vòng. Hỏi lại REST sau mỗi lần chạm thì quá chậm và quá tải.

## Quyết định

Chỉ áp dụng cho module `live-game`; các module khác giữ nguyên cách cũ.

- **Lựa chọn tạm** đi qua Socket.IO trong một tin nhỏ `{round, option}`. Server kiểm Vòng còn mở **theo `deadline` ngay khi nhận** (không theo nhịp gộp), rồi giữ trong Redis (đúng ADR-0002). Mất tin không sai nghiệp vụ vì Lựa chọn tạm chỉ là thông tin quan sát.
- Server **gộp theo nhịp 100 ms** rồi gửi phần thay đổi cho phòng của Bảng điều khiển ván. Màn chiếu chỉ nhận số đã Chốt khi sương mù bật.
- **Chốt** qua Socket.IO có xác nhận: server ghi PostgreSQL xong mới báo thành công. Không có kênh đẩy thì điện thoại gửi Chốt qua REST.
- Hết giờ, server Chốt Lựa chọn tạm đang có, đánh dấu là chốt khi hết giờ. Lựa chọn tạm hay Chốt tới sau `deadline` bị từ chối; điện thoại hiện điều server đã ghi và báo lần chạm trễ không được tính.
- Đóng Vòng thì đường đi tóm tắt của từng người (tối đa 20 bước) được ghi một lần vào PostgreSQL; Redis chỉ giữ dữ liệu của Vòng đang chạy.

## Hệ quả

- `deadline` của Vòng do server quyết, như bất biến "server quyết định thời gian".
- Kiểm thử tích hợp có ca "Lựa chọn tạm tới sau hạn bị từ chối" và "hết giờ thì Chốt Lựa chọn tạm".
- Tải: đo bằng script giống `load:exam` (300 Người chơi giả), theo ngân sách ở mục 8.5 của tài liệu thiết kế.

## Phương án đã cân nhắc

- **Giữ tin không mang dữ liệu, Bảng điều khiển hỏi lại REST**: mỗi đợt chạm sinh hàng trăm yêu cầu đọc; cửa sổ gộp 2 giây của màn Theo dõi quá chậm cho Ván chơi.
- **Ghi mọi Lựa chọn tạm vào PostgreSQL**: hàng nghìn lần ghi mỗi Vòng cho dữ liệu chỉ để quan sát; Redis đủ và đúng vai trò dữ liệu tạm.
