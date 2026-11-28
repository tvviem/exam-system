# Bảo mật đợt 1: giới hạn đăng nhập, Mã vào thi, tiêu đề bảo vệ, quyền hỗ trợ tài khoản

Chủ dự án duyệt ngày 29/11/2026 (Q534, Q535 phương án A, Q536). Quyết định Thiết bị quen: [ADR-0010](../adr/0010-thiet-bi-quen-khi-gioi-han-dang-nhap.md).

## 1. Quyết định

| Câu | Nội dung | Trạng thái |
|---|---|---|
| Q534 | Làm đợt sửa 1: giới hạn theo địa chỉ IPv6 và nhật ký, giới hạn Mã vào thi, tiêu đề bảo vệ, thông báo khi bị lớp chắn phía trước từ chối | duyệt |
| Q535 | **Phương án A:** tài khoản có vai Người ra đề chỉ Quản trị viên hỗ trợ; Quản trị viên được chuông mỗi khi Người ra đề sửa email hoặc tạo Liên kết hỗ trợ. Quyền theo Q384 với tài khoản sinh viên giữ nguyên | duyệt |
| Q536 | Thiết bị quen: đăng nhập từ trình duyệt đã đăng nhập đúng được đếm riêng | duyệt |

Các con số dưới đây do người thực hiện chọn trong phạm vi đã duyệt; đổi được khi chủ dự án muốn:

| Câu | Chọn | Lý do |
|---|---|---|
| Q537 | HSTS `max-age` 30 ngày, không `includeSubDomains`, không `preload` | tên miền gốc còn phục vụ trang khác; tăng dần khi chạy ổn |
| Q538 | Mã vào thi tự đặt từ **6** ký tự (trước là 4) | cùng độ dài mã hệ thống gợi ý; Phiên thi cũ mã ngắn vẫn vào thi được, chỉ khi sửa thiết lập mới phải đổi mã |
| Q539 | Mỗi người tối đa **20 lần nhập mã** (đúng hay sai) trong 10 phút, thêm vào trần 5 lần sai | người thật nhập vài lần |
| Q540 | Thiết bị quen nhớ **180 ngày**, tối đa **10** máy mỗi người | đủ một học kỳ; máy dùng chung không phình |

## 2. Bảng giới hạn đang áp dụng

"Mạng" là địa chỉ IPv4, hoặc dải /64 của địa chỉ IPv6 (`identity/auth/rate-key.ts`).

| Việc | Giới hạn | Đếm theo | Nơi cài |
|---|---|---|---|
| Đăng nhập, máy lạ | 1.000 mỗi 10 phút ở prod (`LOGIN_MAX_PER_IP`) | mạng | `login-rate-limiter.ts` |
| Đăng nhập, máy lạ | 10 mỗi 10 phút (`LOGIN_MAX_PER_IDENTIFIER_AND_IP`) | (tên đã gõ, mạng) | như trên |
| Đăng nhập, máy lạ | 200 mỗi 10 phút | tên đã gõ | như trên |
| Đăng nhập, Thiết bị quen | 10 mỗi 10 phút | (người, thiết bị) | như trên |
| Sai mật khẩu | 5 lần liên tiếp thì khóa tạm 15 phút | (tài khoản, mạng) hoặc (tài khoản, thiết bị) | `login-block.ts` |
| Ghi lịch sử lần bị từ chối vì quá giới hạn | 1 dòng mỗi 10 phút | mạng | `auth.service.ts` |
| Quên mật khẩu, nhận Lời mời | như ADR-0009 | nay đếm theo mạng | `recovery-rate-limiter.ts`, `invitation-rate-limiter.ts` |
| Nhập sai Mã vào thi | 5 mỗi 10 phút, giữ lượt **trước** khi kiểm mã | người | `attempt/join-rate-limiter.ts` |
| Nhập Mã vào thi | 20 mỗi 10 phút | người | `attempt/request-rate-limiter.ts` |
| Cloudflare (ngoài mã nguồn) | luật riêng cho đúng `/api/auth/login` | địa chỉ | bảng điều khiển |

Thứ tự khi đăng nhập:

```text
có cookie exam_kd và người đó biết thiết bị này?
  có    -> chỉ giới hạn (người, thiết bị); khóa tạm theo thiết bị
  không -> giới hạn mạng, (tên, mạng), tên; khóa tạm theo mạng
luôn băm kiểm mật khẩu; sai thì trả cùng một lỗi
đúng -> mở Phiên đăng nhập, nhớ thiết bị, đặt cookie
```

Yêu cầu không kèm cookie thiết bị được đếm **trước** khi tra người dùng, nên gửi dồn bị chặn mà không chạm bảng người dùng.

## 3. Dữ liệu mới trong Redis

| Khóa | Nội dung | Hạn |
|---|---|---|
| `auth:known:{người}` | tập bản băm mã thiết bị, điểm là mốc hết hạn | 180 ngày |
| `auth:device:{bản băm}` | đánh dấu mã do hệ thống cấp | 180 ngày |
| `auth:rl:known:{người}:{nguồn}:{cửa sổ}` | đếm lượt trên Thiết bị quen | 10 phút |
| `auth:rl:logged:{mạng}:{cửa sổ}` | đã ghi lần bị từ chối | 10 phút |

Không đổi lược đồ PostgreSQL. Thông báo mới `account.supported_by_examiner` (`userId`, `name`, `actorName`, `action` = `email_change` hoặc `link`, `reason`) dùng bảng `notifications` sẵn có.

## 4. Tiêu đề bảo vệ

Nguồn duy nhất: [infra/containers/security-headers.conf](../../infra/containers/security-headers.conf). nginx `include` nó ở cấp server và ở mọi `location` có `add_header` riêng.

| Tiêu đề | Giá trị chính |
|---|---|
| Strict-Transport-Security | `max-age=2592000` |
| Content-Security-Policy | mặc định `'self'`; script chỉ của mình và mang `nonce`; style cho phép `'unsafe-inline'` (KaTeX); ảnh và phông thêm `data:` (ảnh thêm `blob:`); kết nối `'self'` và `wss://` cùng tên máy; không khung nhúng, không `object` |
| X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy | `nosniff`, `DENY`, `no-referrer`, tắt camera, micro, vị trí, thanh toán, USB |

- **Nonce:** mỗi phản hồi một giá trị (`$request_id`). Cloudflare đọc nó và gắn vào đoạn mã dò bot chèn vào trang.
- **Không `eval`:** Zod chạy chế độ `jitless` trong trình duyệt (`packages/shared/src/jitless.ts`, import đầu tiên của `index.ts`).
- **Máy chủ xem trước của E2E** đọc cùng file nên cả bộ kiểm thử trình duyệt chạy dưới chính sách này.
- **Thêm tài nguyên mới** (script ngoài, phông, khung nhúng, địa chỉ kết nối): sửa file trên, chạy `bash infra/containers/test-nginx-xff.sh` và `e2e/security-headers.spec.ts`.

## 5. Quyền hỗ trợ tài khoản (Q535)

`canSupport` (hàm thuần, `account-support/support-policy.ts`):

| Người làm | Tài khoản đích | Được |
|---|---|---|
| Quản trị viên | mọi tài khoản chưa Xóa, không Bị Khóa | Gửi lại, Sửa email, Liên kết hỗ trợ |
| Người ra đề | sinh viên Chờ kích hoạt có quan hệ (Q384) | như trên; Sửa email và Liên kết hỗ trợ **báo chuông** cho mọi Quản trị viên |
| Người ra đề | tài khoản có vai Người ra đề hoặc Quản trị viên | không (`403`); bảng Theo dõi kích hoạt không hiện nút, "Gửi lại cho tất cả" bỏ qua |

## 6. Kiểm thử

| Nội dung | Tệp |
|---|---|
| Thiết bị quen: 19 tình huống K1 đến K19 (cookie, chống làm nghẽn từ nhiều địa chỉ và cùng địa chỉ, giới hạn riêng, cookie giả, hết hạn, trần 10 máy, đổi và đặt lại mật khẩu) | `apps/api/test/known-device.int.test.ts` |
| Thiết bị quen trên trình duyệt: cùng địa chỉ, máy lạ bị chặn, máy quen vào được | `apps/web/e2e/known-device.spec.ts` |
| IPv6 theo dải, nhật ký lần bị từ chối | `rate-key.test.ts`, `login-abuse.int.test.ts` (V3) |
| Mã vào thi gửi dồn, trần 20 lần, tối thiểu 6 ký tự | `attempt-take.int.test.ts`, `packages/shared/src/session.test.ts` |
| Quyền hỗ trợ và chuông | `support-policy.test.ts`, `account-support.int.test.ts` (Q535), `e2e/activation-tracking.spec.ts` |
| Tiêu đề bảo vệ | `infra/containers/test-nginx-xff.sh` (chạy tay, nginx thật), `e2e/security-headers.spec.ts` |
| Thông báo khi bị lớp chắn phía trước từ chối | `apps/web/src/lib/api.test.ts` |

## 7. Sau khi đưa lên prod

1. `curl -sI https://<tên miền>/` có đủ tiêu đề ở bảng mục 4.
2. Mở trang đăng nhập trên trình duyệt, công cụ nhà phát triển không có lỗi "Content Security Policy" (đoạn mã Cloudflare chèn phải chạy được; chỉ kiểm được sau Cloudflare).
3. Đăng nhập, xem cookie `exam_kd` có `HttpOnly`, `Secure`, `Path=/api`.
4. Làm thử một lượt thi: công thức, hình, kênh cập nhật trực tiếp (Theo dõi), xuất Word.

**Lùi bản:** lùi được như mọi bản. Cookie `exam_kd` còn trên trình duyệt không gây lỗi cho bản cũ. Trình duyệt đã nhận HSTS vẫn buộc HTTPS trong 30 ngày (trang chỉ chạy HTTPS nên không ảnh hưởng).
