---
status: accepted
---

# Đếm giới hạn đăng nhập riêng cho Thiết bị quen

Chủ dự án duyệt ngày 29/11/2026 (Q536).

## Bối cảnh

Hệ thống chống đoán mật khẩu bằng ba trần: theo cặp (tên đăng nhập, địa chỉ mạng), theo tên đăng nhập trên cả hệ thống, và theo địa chỉ mạng; sai 5 lần thì khóa tạm cặp (tài khoản, địa chỉ mạng). Cả ba đều chỉ biết **tên** và **địa chỉ**, nên người khác có thể dùng chính các trần đó để làm chủ tài khoản không đăng nhập được: gõ sai tên người đó từ nhiều nơi, hoặc từ cùng một địa chỉ. Trường học thường ra Internet bằng một địa chỉ chung, nên "cùng một địa chỉ" là chuyện thường.

## Quyết định

Trình duyệt đã đăng nhập đúng một tài khoản được nhớ là **Thiết bị quen** của tài khoản đó. Lần đăng nhập đến từ Thiết bị quen được đếm và khóa tạm **theo thiết bị**, tách khỏi mọi bộ đếm theo địa chỉ và theo tên.

| Điểm | Quy định |
|---|---|
| Nhận diện | Mã ngẫu nhiên 256 bit trong cookie `exam_kd`: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api`, sống 180 ngày |
| Cấp khi nào | Mỗi lần mở Phiên đăng nhập thành công (đăng nhập bằng mật khẩu, nhận Lời mời tạo tài khoản). Đăng nhập sai không cấp |
| Lưu ở đâu | Redis, tập `auth:known:{người dùng}`, chỉ bản băm SHA-256, kèm hạn; tối đa 10 thiết bị mỗi người, bỏ thiết bị lâu không dùng nhất; gia hạn mỗi lần đăng nhập đúng |
| Mã do máy khách gửi mà hệ thống không biết | Coi là máy lạ. Khi đăng nhập đúng, nếu mã không thuộc người nào đã được hệ thống nhớ thì thay bằng mã mới |
| Giới hạn trên Thiết bị quen | 10 lần thử mỗi 10 phút cho cặp (người dùng, thiết bị); sai 5 lần liên tiếp khóa tạm 15 phút trên thiết bị đó |
| Không áp dụng cho Thiết bị quen | Trần theo địa chỉ mạng, trần theo cặp (tên, địa chỉ), trần theo tên, khóa tạm theo địa chỉ |
| Vẫn áp dụng | Mật khẩu, trạng thái Bị Khóa, mật khẩu tạm hết hạn, giới hạn băm mật khẩu đồng thời |
| Quên thiết bị | Đổi mật khẩu: quên mọi thiết bị trừ cái đang dùng. Đặt lại mật khẩu bằng liên kết, khôi phục Quản trị viên: quên tất cả |

Thiết bị quen **không phải** đăng nhập tự động và không thay mật khẩu. Nó khác Thiết bị dự thi (ADR-0007): khác cookie, khác vòng đời, không ảnh hưởng việc làm bài.

## Các phương án đã loại

- **Cho địa chỉ chưa từng sai thử thêm vài lần khi chạm trần theo tên:** không giúp gì khi kẻ gõ sai ở cùng địa chỉ, và làm yếu trần theo tên trước tấn công từ rất nhiều địa chỉ.
- **Dùng lại cookie Thiết bị dự thi `exam_did`:** hai mục đích, hai vòng đời. Quên thiết bị khi đổi mật khẩu sẽ phá việc gắn thiết bị của Phiên thi.
- **CAPTCHA:** thêm bước cho người thật đúng lúc vội, phụ thuộc dịch vụ ngoài.
- **Lưu trong PostgreSQL:** thêm bảng và migration cho dữ liệu mất đi cũng không sao.

## Consequences

- Lần đầu trên một máy vẫn chịu các trần cũ, nên người dùng vẫn có thể bị người khác làm nghẽn ở lần đăng nhập đầu. Hướng dẫn: đăng nhập trước ngày thi, trên đúng máy sẽ dùng.
- Xóa dữ liệu trình duyệt, đổi trình duyệt hoặc dùng chế độ ẩn danh thì máy thành lạ.
- Redis mất dữ liệu thì mọi máy thành lạ cho tới lần đăng nhập đúng kế tiếp; hệ thống không lỗi (ADR-0002).
- Máy dùng chung (phòng máy): người ngồi cùng máy đó gõ sai tên người từng đăng nhập ở đó thì khóa tạm được người ấy **trên máy đó**, không khóa ở máy khác.
- Kẻ lấy được cookie chỉ có đúng số lượt thử của một thiết bị, không đăng nhập được nếu không biết mật khẩu.
