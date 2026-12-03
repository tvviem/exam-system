# Hướng dẫn sử dụng

Hướng dẫn viết bằng lời của người dùng, chia theo vai: **Quản trị viên**, **Người ra đề**, **Người dự thi**. Thuật ngữ in hoa theo [GLOSSARY.md](../../GLOSSARY.md). Các hướng dẫn chuyên đề dưới đây là nền; ba tài liệu trọn bộ theo vai nằm ở mục tiếp theo. Cập nhật đến **bản 0.9.0** (29/11/2026: xem mật khẩu, Thiết bị quen, quyền hỗ trợ tài khoản; bản 0.8.0 thêm gợi ý tag khi soạn, thêm bỏ tag hàng loạt, đổi tên và gộp tag; bản 0.7.0 thêm lọc nhiều tag, ô tìm Chủ đề, hộp thêm câu mới, hướng dẫn đặt tag); ba tệp Word đã dựng lại cho bản 0.9.0 ngày 29/11/2026, ảnh chụp cùng ngày (tệp Word không nằm trong kho mã).

## Đã có

| Hướng dẫn | Vai | Nội dung | Từ bản |
|---|---|---|---|
| [cham-diem-va-phuc-khao.md](cham-diem-va-phuc-khao.md) | Người ra đề, Người dự thi | Chấm tự động và chấm Câu tự luận, quyết Mức xử lý cho Vi phạm, Công bố kết quả, Phúc khảo, Đính chính đáp án, Ủy quyền chấm, xem Kết quả của tôi | 0.1.0 |
| [rut-cau-theo-phan.md](rut-cau-theo-phan.md) | Người ra đề, Người dự thi | Tỷ lệ rút câu ở Bộ đề và Phiên thi, chuyển nhanh giữa các Phần, thẻ tổng quan và lọc của Bộ đề đã Phát hành, Xem thử, chấm theo bộ câu của từng người | 0.3.0 |
| [ma-lenh-trong-cau-hoi.md](ma-lenh-trong-cau-hoi.md) | Người ra đề, Người dự thi | Mã trong dòng và Khối mã: soạn trên web, nhập từ Excel (kể cả cách in dấu `` ` ``), hiển thị trên màn làm bài, xuất Word, giới hạn và sự cố thường gặp | 0.6.0 |
| [ma-de-phien-thi.md](ma-de-phien-thi.md) | Người ra đề, Người dự thi | Cách ra đề, Mã đề, chia và đổi tay Người dự thi, Chia lại, Rút lại, xuất Word và zip, Theo dõi và Excel theo Mã đề | 0.5.0 |

## Tài liệu trọn bộ theo vai (nguồn của bản Word)

Ba tài liệu đầy đủ, mỗi vai một tệp, viết từ đầu đến cuối việc của vai đó (có phần hỏi đáp và sự cố thường gặp). Ảnh chụp màn hình có đánh số ①②③ được sinh tự động và **không** nằm trong kho mã; xem [../../tools/huong-dan/README.md](../../tools/huong-dan/README.md) để chụp ảnh và dựng tệp Word.

| Tài liệu | Vai | Nội dung chính | Bản |
|---|---|---|---|
| [tai-lieu/nguoi-du-thi.md](tai-lieu/nguoi-du-thi.md) | Người dự thi | Kích hoạt tài khoản, đăng nhập, quên mật khẩu, Vào thi, làm bài trên điện thoại (Từng câu và Cả đề, bốn Loại câu hỏi, câu có mã lệnh, bảng câu, nộp bài), Kết quả và Phúc khảo, sự cố thường gặp | 0.11.2 |
| [tai-lieu/nguoi-ra-de.md](tai-lieu/nguoi-ra-de.md) | Người ra đề | Lời mời và Yêu cầu cấp tài khoản, Ngân hàng câu hỏi (kể cả mã lệnh), soạn Bộ đề và Rút câu, Phiên thi và Mã đề, theo dõi phòng thi, chấm, Công bố, Phúc khảo | 0.11.2 |
| [tai-lieu/quan-tri-vien.md](tai-lieu/quan-tri-vien.md) | Quản trị viên | Người dùng, Lời mời, duyệt Yêu cầu cấp tài khoản, Đơn vị, Ủy quyền chấm, nhật ký, Hàng đợi thư, Sao lưu, trạng thái hệ thống khi vận hành (bộ canh, lịch sử máy ngừng), kiểm tra trước giờ thi | 0.11.2 |

Còn thiếu: bản PDF (nếu cần, xuất từ tệp Word sau khi chỉnh).

## Quy ước khi viết hướng dẫn

- Mỗi hướng dẫn mở đầu bằng **Dành cho** vai nào, rồi **Từ bản** nào; viết theo việc người dùng muốn làm, không theo cấu trúc mã.
- Dùng đúng nhãn trên giao diện (in đậm), ví dụ nút **Thêm câu hỏi**, tab **Danh sách**; khi giao diện đổi nhãn thì sửa hướng dẫn cùng PR.
- Ảnh chụp màn hình (nếu có) dùng dữ liệu mẫu, không có tên, mã sinh viên hay email của người thật (kho mã nguồn công khai).
- Không ghi đường dẫn máy chủ, khóa, mật khẩu hay địa chỉ nội bộ.
- Không nêu cách khai thác lỗ hổng; việc vận hành máy chủ nằm ở [../ops/](../ops).
