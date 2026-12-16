---
status: accepted
---

# Ván chơi được Hé lộ Đáp án đúng tới Người chơi, ngoại lệ có chủ đích của bất biến

Chủ dự án duyệt ngày 12/12/2026 (Q584 trong [tài liệu thiết kế Ván chơi](../plan/van-choi-tai-lop-thiet-ke.md), mục 9.1 và 12).

## Bối cảnh

Bất biến của hệ thống: Đáp án đúng chỉ tồn tại ở server, không có trong response API nào gửi cho Người dự thi, kể cả sau khi Công bố kết quả. Lý do: Câu hỏi trong ngân hàng được dùng lại qua nhiều năm, lộ đáp án là mất câu.

Ván chơi là ôn tập tại lớp: Người ra đề điều nhịp cả lớp cùng trả lời từng câu, rồi **Hé lộ** đáp án để giảng ngay. Hé lộ là mục đích của Ván chơi; không Hé lộ thì không còn là Ván chơi.

## Quyết định

- **Phiên thi giữ nguyên bất biến**: không đường nào của Phiên thi, Lượt làm bài, Kết quả hay Bản in bài làm trả Đáp án đúng.
- **Ván chơi là ngoại lệ duy nhất**, và chỉ cho Vòng **đã Hé lộ**. Trước Hé lộ, không gói tin, response hay trạng thái nào gửi tới điện thoại của Người chơi hoặc Màn chiếu mang Đáp án đúng của Vòng đó (kể cả dưới dạng mã hóa, băm hay thứ tự Phương án). Server quyết đúng/sai và điểm của Vòng; điện thoại chỉ hiển thị.
- Ván chơi đọc nội dung từ **bản chụp** của Bộ đề đã Phát hành (ADR-0005), qua cổng riêng của module `live-game`; mã của Phiên thi không đổi.
- Bảo vệ ngân hàng câu hỏi:
  - Câu hỏi đã được Hé lộ trong ít nhất một Ván chơi là **Câu đã lộ đáp án**. Ngân hàng và màn thêm câu vào Bộ đề hiện nhãn "Đã lộ đáp án (n Ván chơi)".
  - Phát hành một Bộ đề có Câu đã lộ đáp án thì hệ thống **cảnh báo, không chặn**.
  - Hướng dẫn khuyên Người ra đề tách Bộ đề ôn tập riêng với Bộ đề thi.

## Hệ quả

- AGENTS.md và [architecture.md](../architecture.md) ghi bất biến kèm ngoại lệ này.
- Kiểm thử tích hợp của `live-game` phải có ca: trước Hé lộ, không response hay tin đẩy nào tới Người chơi chứa Đáp án đúng; sau Hé lộ chỉ Vòng đó được lộ.
- Nhãn Câu đã lộ đáp án và cảnh báo khi Phát hành làm ở lát G4; trước đó Người ra đề tự tách Bộ đề.

## Cập nhật 16/12/2026: Lời giải

**Lời giải** (giải thích tùy chọn của Câu chọn một, [plan/van-choi-loi-giai-thiet-ke.md](../plan/van-choi-loi-giai-thiet-ke.md), Q629) chịu **cùng ngoại lệ** với Đáp án đúng, không phải ngoại lệ mới: chỉ đến Người chơi và Màn chiếu sau Hé lộ của chính Vòng đó, vì Lời giải thường nêu luôn đáp án. Phiên thi, Lượt làm bài, Kết quả và Bản in bài làm không bao giờ có Lời giải, kể cả sau Công bố kết quả. Lời giải không có hình, vì cổng ảnh của Ván chơi chỉ kiểm ảnh thuộc Bộ đề, không kiểm theo Vòng.

## Phương án đã cân nhắc

- **Không Hé lộ, chỉ báo đúng/sai cho từng người**: giữ trọn bất biến, nhưng Người ra đề không giảng ngay được trên Màn chiếu và cả lớp mất khoảnh khắc chung, mục đích chính của Ván chơi.
- **Chỉ Hé lộ trên Màn chiếu, không gửi tới điện thoại**: Màn chiếu do Người ra đề mở nhưng cả lớp vẫn nhìn thấy đáp án, nên bảo vệ thêm được rất ít, trong khi điện thoại mất phản hồi của riêng mình.
