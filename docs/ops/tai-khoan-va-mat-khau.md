# Tài khoản và mật khẩu: cách hệ thống hoạt động, và xử lý khi quên mật khẩu

Tài liệu cho người vận hành (chủ dự án, Quản trị viên), để **tra cứu và học lâu dài**. Mô tả **đúng những gì hệ thống đang làm** (đã kiểm bằng mã và bài kiểm thử, 10/11/2026), kể cả điểm yếu đã biết. Thiết kế gốc: [docs/plan/slice-1.md](../plan/slice-1.md) (Q44 đến Q70). Kế hoạch cải tiến cách cấp lại mật khẩu: [docs/plan/slice-7.md](../plan/slice-7.md).

> **Sắp đổi (11/11/2026):** chủ dự án đã mở lại phương án B (email chính chủ, kích hoạt và quên mật khẩu qua email, bỏ mật khẩu tạm). Tài liệu này vẫn **đúng với hệ thống đang chạy** cho tới khi các PR 7b đến 7d xong; thiết kế ở [slice-7-phuong-an-b-email.md](../plan/slice-7-phuong-an-b-email.md), quyết định ở [ADR-0009](../adr/0009-email-chinh-chu-va-thu-qua-hang-doi-ben.md).

> **Tóm tắt một dòng:** hệ thống **không gửi email**, nên "quên mật khẩu" luôn do **Quản trị viên** (hoặc người vận hành có quyền vào máy) **cấp lại mật khẩu tạm**; người đó đăng nhập bằng mật khẩu tạm rồi **tự đặt mật khẩu mới**.

> **Đã có từ PR 7c-1 (12/11/2026):** trang **"Quên mật khẩu?"** ở màn hình đăng nhập và hai trang **kích hoạt** (`/activate`) và **đặt lại mật khẩu** (`/reset-password`) bằng **Liên kết một lần** gửi qua email. Người có email đã xác thực tự đặt lại mật khẩu, không cần Quản trị viên. **Từ PR 7c-2b:** Lời mời Người ra đề **tự gửi thư** (liên kết `/invite#mã`, hạn 7 ngày từ lúc gửi; Quản trị viên chỉ còn nút Gửi lại và Thu hồi, không còn sao chép liên kết), và mỗi người **tự đổi hoặc xác thực email** ở trang Tài khoản (cần mật khẩu hiện tại; email chỉ đổi khi bấm liên kết gửi tới địa chỉ mới; thư báo tới email cũ). Hai Quản trị viên của production dùng mục này để xác thực email, rồi mới nhận được thư đặt lại mật khẩu. Còn các luồng tạo tài khoản Người dự thi bằng email (nhập Excel bắt buộc email, Quản trị viên tạo Quản trị viên bằng email) ở PR 7c-2a và 7d, và nút "Cấp lại mật khẩu tạm" bên dưới vẫn dùng được cho tới khi 7d bỏ. Chi tiết: [plan/slice-7c-thiet-ke-kiem-thu.md](../plan/slice-7c-thiet-ke-kiem-thu.md) mục 11.

## 1. Ba loại tài khoản và cách mỗi loại được tạo

| Vai | Tạo bằng cách nào | Mật khẩu ban đầu |
|---|---|---|
| **Quản trị viên đầu tiên** | lệnh dựng hệ thống `make -C infra prod-bootstrap` (tạo `quantri`), người vận hành tự nhập mật khẩu | do người vận hành đặt, **buộc đổi** ở lần đăng nhập đầu |
| **Quản trị viên khác** | Quản trị viên tạo ở mục Người dùng bằng **họ tên và email** (tài khoản Quản trị viên **tách riêng**, không mang Nhãn vai trò; người vừa quản trị vừa ra đề dùng hai tài khoản). **Từ PR 7c-2a (13/11/2026):** tài khoản ở **Chờ kích hoạt**, hệ thống **gửi thư kích hoạt** (làn khẩn) tới email đó | người nhận **tự đặt mật khẩu** bằng liên kết trong thư (không có mật khẩu tạm; Quản trị viên không biết mật khẩu); tên đăng nhập mặc định là email |
| **Người ra đề** | **Lời mời**: Quản trị viên tạo, hệ thống hiện một **liên kết dùng một lần** (hạn 7 ngày); Quản trị viên tự gửi liên kết (Zalo, email của bạn) | người nhận **tự đặt mật khẩu** khi mở liên kết (không có mật khẩu tạm) |
| **Người dự thi** | **Yêu cầu cấp tài khoản**: Người ra đề tải file Excel hoặc CSV, **mỗi dòng bắt buộc có email** (mã định danh tùy chọn); Quản trị viên duyệt; **từ PR 7c-2a (13/11/2026)** hệ thống tạo tài khoản **Chờ kích hoạt** và **gửi thư kích hoạt** tới từng người (làn hàng loạt, gửi dần theo hạn mức Gmail, xoay vòng giữa các Người ra đề). **Không còn Phiếu tài khoản** khi duyệt | người dùng **tự đặt mật khẩu** bằng liên kết trong thư; tài khoản có sẵn (khớp mã hoặc email) **giữ nguyên email và không nhận thư** |

## 1b. Khi thư không tới: Gửi lại, Sửa email, Liên kết hỗ trợ (từ PR 7d-1, 14/11/2026)

Dành cho **Quản trị viên**: trang chi tiết người dùng có thẻ **"Kích hoạt và email"**. **Người ra đề** (từ PR 7d-2) dùng cùng chức năng cho sinh viên Chờ kích hoạt của mình ở **bảng "Theo dõi kích hoạt"** (mục 1c).

| Tình huống | Việc làm | Điều cần biết |
|---|---|---|
| Sinh viên không thấy thư | **Gửi lại thư kích hoạt** | mỗi sinh viên **1 lần mỗi 24 giờ**; liên kết cũ chết khi thư mới được dựng; nhắc kiểm cả thư rác |
| Gõ nhầm email | **Sửa email** (bắt buộc lý do) | liên kết cũ chết; thư kích hoạt mới tới email mới ngay; tài khoản đã Hoạt động thì email mới **chưa xác thực**, email cũ nhận thư báo |
| Thư vẫn không tới mà sinh viên đang có mặt | **Tạo liên kết hỗ trợ** (bắt buộc lý do) | liên kết **hiện một lần**, hạn **60 phút**, đưa tận tay hoặc qua Zalo; người dùng **tự đặt mật khẩu** (anh không biết); tài khoản sau đó **Hoạt động nhưng email chưa xác thực** |

Mọi thao tác ghi **nhật ký** (ai, cho ai, lý do; không có mã). Không ai nhìn thấy mật khẩu của người khác. Tài khoản **Bị Khóa** hoặc **đã Xóa** không hỗ trợ được. Đặt lại mật khẩu của **Người ra đề hoặc Quản trị viên** (qua email hay liên kết hỗ trợ) gửi **chuông** cho các Quản trị viên khác để phát hiện nếu có người chiếm hộp thư.

**Chống lạm dụng đăng nhập (15/11/2026):** giới hạn thử và khóa tạm theo **cặp (tên đăng nhập, IP)**: kẻ tấn công chỉ khóa được IP của chính họ, không khóa được sinh viên; trần 200 lần mỗi 10 phút theo tên chống đoán mật khẩu từ nhiều IP; tối đa 4 lần băm mật khẩu đồng thời, quá hàng đợi 400 thì báo "Máy chủ đang bận" (503), người dùng thử lại sau vài giây.

**Chống lạm dụng thư:** "Quên mật khẩu" có **ngân sách thư ẩn danh** toàn hệ thống (30 thư mỗi giờ, 60 thư mỗi ngày) để kẻ dùng nhiều IP không đốt hết hạn mức Gmail dành cho thư khẩn; vượt ngân sách thì người dùng vẫn nhận câu trả lời giống nhau nhưng không có thư, khi đó dùng **liên kết hỗ trợ**. Chi tiết và các lỗ hổng còn chờ quyết: [plan/slice-7d-thiet-ke-kiem-thu.md](../plan/slice-7d-thiet-ke-kiem-thu.md) mục 12. Khuyến nghị bật **Bot Fight Mode** và một **luật giới hạn tần suất** cho đúng đường dẫn `/api/auth/login` trên Cloudflare (không đặt cho cả `/api/auth/`: trang nào cũng gọi `/api/auth/me`, mà cả trường thường chung một địa chỉ IP). Người bị luật đó chặn thấy thông báo "Máy chủ đang bận".

## 1c. Theo dõi kích hoạt trước ngày thi (từ PR 7d-2, 15/11/2026)

Sau khi Yêu cầu cấp tài khoản được duyệt, trang chi tiết **Yêu cầu** (của Người ra đề đã gửi, và của Quản trị viên) có bảng **"Theo dõi kích hoạt"**:

- **Khung hạn mức:** "Đã gửi X/400 thư trong 24 giờ"; nếu có thư của bạn đang chờ thì thêm "còn N thư trước thư của bạn, dự kiến xong khoảng HH:MM" (tính theo đúng lịch gửi thật, kể cả xoay vòng giữa hai Người ra đề).
- **Sáu trạng thái:** Chưa gửi thư, Đã gửi thư, **Thư lỗi** (bị từ chối ngay, thường sai địa chỉ), **Cần kiểm tra** (đã gửi quá **48 giờ** mà chưa kích hoạt: có thể vào thư rác hoặc bị trả lại, hỏi sinh viên rồi **Sửa email**), Đã kích hoạt, Email chưa xác thực. Nút lọc **"Chờ kích hoạt"** gom bốn trạng thái đầu: bấm một lần là thấy ai còn phải nhắc.
- **Gửi lại cho tất cả:** chỉ gửi cho người còn Chờ kích hoạt, chưa được Gửi lại trong 24 giờ và **chưa nhận thư kích hoạt nào trong 24 giờ qua** (kể cả thư tạo hoặc khôi phục tài khoản, đang chờ gửi hoặc đã gửi; thư bị từ chối hoặc lỗi thì không tính). Lý do: thư mới làm liên kết trong thư cũ hết hiệu lực và tốn gấp đôi hạn mức Gmail. Báo "đã xếp N thư, bỏ qua M người" kèm số người bị bỏ qua vì vừa nhận thư. Người ra đề tối đa **một lần mỗi 6 giờ** (không ai đủ điều kiện thì không mất lượt); Quản trị viên không bị giới hạn 6 giờ.
- **Từng dòng:** Sửa email, Liên kết hỗ trợ (như mục 1b).
- Trong **Danh sách dự thi của Phiên thi**, sinh viên chưa kích hoạt có dấu trạng thái và hai việc Sửa email, Liên kết hỗ trợ trong menu của dòng.

**Quản trị viên** có thêm màn **Hàng đợi thư** (thanh điều hướng): số thư theo trạng thái, 24 giờ so với trần 400, và các thư chưa gửi được (đang chờ, lỗi, bị từ chối) kèm lỗi gần nhất; **không hiện mã nào**. Khi số thư 24 giờ **vượt 70 % trần (280/400)** có **chuông** cho mọi Quản trị viên (tối đa một chuông mỗi ngày, tự gỡ khi hạ xuống): nên giãn việc nhập danh sách lớn sang ngày sau.

## 1d. Nhiều giảng viên dạy chung một lớp, và sinh viên đã bị Xóa (từ 16/11/2026)

**Lớp có nhiều giảng viên:** mỗi sinh viên chỉ có **một** tài khoản. Giảng viên đến sau **không cần gửi Yêu cầu** cho sinh viên đã có tài khoản: thêm thẳng vào Danh sách dự thi của Phiên thi bằng mã định danh. Nếu vẫn gửi file có sinh viên đã có tài khoản, dòng đó là "Khớp tài khoản có sẵn": khi duyệt chỉ đảm bảo nhãn Người dự thi, **không tạo tài khoản mới và không gửi thư**.

**Hai giảng viên gửi cùng lúc** (cả hai thấy "Người mới" vì chưa ai được duyệt): duyệt Yêu cầu nào trước thì tạo tài khoản; Yêu cầu sau được **gộp vào tài khoản đó** nếu họ tên khớp (kết quả "Đã thêm vai trò"), còn họ tên khác hẳn thì bị bỏ qua kèm lý do để Quản trị viên xử lý riêng.

**Quyền theo dòng ở bảng "Theo dõi kích hoạt":** Người ra đề chỉ **thao tác** (Gửi lại, Sửa email, Liên kết hỗ trợ, và nằm trong "Gửi lại cho tất cả") với sinh viên do **Yêu cầu của chính mình tạo hoặc khôi phục**, hoặc đang trong Danh sách dự thi chưa kết thúc của mình. Sinh viên do giảng viên khác tạo vẫn hiện **trạng thái** nhưng không có nút. Quản trị viên thao tác được mọi dòng.

**Từ 29/11/2026:** tài khoản **có vai Người ra đề** chỉ Quản trị viên hỗ trợ (dòng đó không có nút). Mỗi khi Người ra đề **Sửa email** hoặc **tạo Liên kết hỗ trợ**, mọi Quản trị viên nhận **chuông** ghi ai làm, cho ai và lý do; bấm vào chuông mở trang người đó. Quản trị viên thấy việc không đúng thì sửa lại email, **Khóa đăng nhập** nếu cần, và xem **Nhật ký thao tác**.

**Màn duyệt Yêu cầu (Quản trị viên):** ba thẻ **Sẵn sàng duyệt / Cần xác nhận / Không duyệt được** (bấm để lọc), một nút chính **"Duyệt N dòng sẵn sàng"** ở thanh dưới ("Từ chối yêu cầu" nằm trong menu ⋯), "Từ chối dòng" ở menu ⋯ của từng dòng. **Dòng khớp tài khoản đã Xóa:** nếu tài khoản đã Xóa chỉ có nhãn Người dự thi, dòng là **"Khôi phục tài khoản đã Xóa"**. Quản trị viên thấy dòng ở nhóm **"Cần xác nhận"** (không nằm trong nút "Duyệt N dòng sẵn sàng"): bấm **"Xem và xác nhận"** để mở hộp thoại **"Đối chiếu dòng N"** (file so với tài khoản có sẵn, trường khác nhau ghi chữ "Khác", đã Xóa lúc nào và bởi ai, vai trò, hậu quả của việc khôi phục) rồi chọn **Khôi phục tài khoản**, **Từ chối dòng** hoặc **Để sau**. Duyệt thì **khôi phục chính tài khoản đó**: giữ họ tên, mã, lịch sử thi và điểm; về **Chờ kích hoạt**; mật khẩu cũ bị xóa; email lấy từ file; gửi một thư kích hoạt mới; mọi liên kết cũ chết. Tài khoản đã Xóa **từng là Quản trị viên hoặc có vai trò khác** thì **không tự khôi phục**: dòng bị chặn, nhờ Quản trị viên xử lý riêng. Người ra đề chỉ thấy "Đang chờ Quản trị viên xác nhận", không thấy chi tiết tài khoản bị khớp.

## 2. Quy tắc mật khẩu và đăng nhập (đang áp dụng)

**Mật khẩu của người dùng** (khi đặt hoặc đổi):
- Từ **10 đến 128 ký tự**.
- **Không** nằm trong danh sách 10.000 mật khẩu phổ biến (có cả một số mật khẩu tiếng Việt hay gặp).
- **Không chứa** tên đăng nhập hoặc mã định danh của chính người đó (từ 4 ký tự trở lên); không trùng email.
- Lưu bằng **Argon2id** (băm một chiều theo khuyến nghị OWASP). Không ai, kể cả Quản trị viên, xem lại được mật khẩu.

**Mật khẩu tạm:**
- **10 ký tự** ngẫu nhiên, **bỏ các ký tự dễ nhầm** khi đọc trên giấy (0, O, o, 1, l, I, i).
- **Hạn 7 ngày.** Quá hạn mà chưa đổi thì không đăng nhập được (báo "Mật khẩu tạm đã hết hạn..."); phải cấp lại.
- Người dùng **buộc đổi** ngay khi đăng nhập bằng mật khẩu tạm: chưa đổi thì mọi chức năng khác bị chặn (chỉ vào được trang đổi mật khẩu).
- Sau khi người dùng đã đổi mật khẩu thì **không còn hạn 7 ngày**: mật khẩu tự đặt dùng được vô thời hạn cho tới khi họ đổi hoặc bị cấp lại.

**Phiên đăng nhập:** Quản trị viên: hết hạn nếu **không hoạt động 30 phút**, tối đa **12 giờ**. Người ra đề và Người dự thi: **12 giờ** không hoạt động, tối đa **7 ngày**. (Vì vậy Quản trị viên phải đăng nhập lại trước khi cấp lại mật khẩu nếu để lâu.)

**Chống đoán mật khẩu:**
- Sai **5 lần liên tiếp** thì **chặn đăng nhập 15 phút** (khóa tạm; khác với "Khóa đăng nhập" do Quản trị viên đặt).
- Giới hạn **10 lần thử trong 10 phút** cho mỗi cặp (tên đăng nhập, địa chỉ mạng), trần 200 lần cho mỗi tên đăng nhập trên cả hệ thống, và có giới hạn theo địa chỉ IP. Con số 10 chỉnh được bằng `LOGIN_MAX_PER_IDENTIFIER_AND_IP`; **production giữ mặc định**.
- Thông báo lỗi luôn **chung**: "Tên đăng nhập hoặc mật khẩu không đúng." (không cho biết tài khoản có tồn tại hay không); thời gian phản hồi giữ như nhau.
- "Địa chỉ mạng" để đếm: IPv4 từng địa chỉ; **IPv6 gộp theo dải /64** (một máy đổi được địa chỉ trong dải). Lịch sử vẫn lưu địa chỉ đầy đủ.
- Mọi lần đăng nhập, thành công hay thất bại, ghi vào **Lịch sử đăng nhập** (xóa sau 12 tháng). Riêng lần **bị từ chối vì quá giới hạn** chỉ ghi lần đầu của mỗi địa chỉ mạng trong mỗi 10 phút.

### 2.1. Thiết bị quen (từ 29/11/2026)

Trình duyệt đã đăng nhập đúng một tài khoản được nhớ 180 ngày là **Thiết bị quen** của tài khoản đó ([ADR-0010](../adr/0010-thiet-bi-quen-khi-gioi-han-dang-nhap.md)).

| Tình huống | Trên máy lạ | Trên Thiết bị quen |
|---|---|---|
| Người khác gõ sai tên của mình từ nhiều nơi | có thể bị tạm từ chối trong 10 phút | **không ảnh hưởng** |
| Người cùng Wi-Fi gõ sai tên của mình 5 lần | bị khóa tạm 15 phút trên Wi-Fi đó | **không ảnh hưởng** |
| Tự mình gõ sai 5 lần | khóa tạm 15 phút | khóa tạm 15 phút trên máy đó, máy khác vẫn vào được |
| Xóa dữ liệu trình duyệt, đổi trình duyệt, chế độ ẩn danh | — | máy trở thành máy lạ |
| Đổi mật khẩu | — | quên mọi máy khác, giữ máy đang dùng |
| Đặt lại mật khẩu bằng liên kết | — | quên mọi máy |

**Cách dùng hiệu quả:** đăng nhập **trước ngày thi, trên đúng điện thoại và đúng trình duyệt** sẽ dùng để thi. Không đăng nhập bằng chế độ ẩn danh.

## 3. Khi một người quên mật khẩu: ai xử lý và xử lý thế nào

Đây là kịch bản thường gặp nhất: tài khoản tạo từ lâu, người đó đã đổi mật khẩu từ lần đầu, rất lâu sau thì quên.

| Ai quên | Ai xử lý | Cách làm |
|---|---|---|
| **Người ra đề** hoặc **Người dự thi** (mọi trường hợp) | **Quản trị viên** | giao diện: **Người dùng** → mở người đó → **"Cấp lại mật khẩu tạm"** (mục 3.1) |
| **Người dự thi** (trường hợp hẹp) | **Người ra đề** đã xin cấp tài khoản cho họ | **Gửi lại**, **Sửa email**, **Liên kết hỗ trợ** cho sinh viên **còn Chờ kích hoạt** (mục 1b, 1c). Từ PR 7d-3 không còn "Cấp lại mật khẩu tạm": không ai ngoài chủ tài khoản biết mật khẩu |
| **Quản trị viên** | Quản trị viên **khác** | như trên (được cấp lại cho Quản trị viên khác; **không tự cấp cho chính mình**) |
| **Quản trị viên duy nhất / không ai đăng nhập được** | người có quyền vào máy chủ | `make -C infra prod-recover-admin ADMIN=<tên>`: mở Khóa đăng nhập, gỡ khóa tạm, in **một lần** mật khẩu tạm, thu hồi mọi phiên, ghi nhật ký `cli.recover-admin` ([trien-khai.md](./trien-khai.md) mục 5) |

### 3.1 Từng bước cho Quản trị viên

1. **Xác minh danh tính người xin cấp lại** (mục 4). Đây là bước quan trọng nhất và hệ thống không làm thay được.
2. Đăng nhập Quản trị viên (nếu phiên đã hết hạn).
3. Menu **Người dùng**, tìm theo tên (không cần dấu), tên đăng nhập, email, mã định danh hoặc lớp; mở trang chi tiết.
4. Bấm **"Cấp lại mật khẩu tạm"** và xác nhận trong hộp thoại ("Mật khẩu cũ mất hiệu lực, mọi Phiên đăng nhập bị thu hồi...").
5. **Chép mật khẩu tạm** hiện ra (nút Sao chép). Hộp thoại **không đóng được bằng Esc hay bấm ra ngoài**: phải bấm "Tôi đã lưu mật khẩu". **Mật khẩu chỉ hiện đúng một lần**, mất thì phải cấp lại.
6. Chuyển cho người đó qua kênh riêng tư (mục 4) và dặn **đổi ngay** khi đăng nhập.

### 3.2 Điều xảy ra khi cấp lại

- Sinh mật khẩu tạm mới (10 ký tự, **hạn 7 ngày**), người đó **bị buộc đổi** ở lần đăng nhập tới.
- **Mật khẩu cũ mất hiệu lực ngay.**
- **Mọi phiên đăng nhập đang mở của người đó bị thu hồi** (đăng xuất khỏi mọi thiết bị).
- Gỡ **khóa tạm** do nhập sai nhiều lần (nếu đang bị chặn 15 phút thì vào lại được).
- **Không** mở "Khóa đăng nhập" do Quản trị viên đặt: người đang bị Khóa vẫn bị Khóa (phải "Mở khóa" riêng).
- **Không cấp lại được** cho người đã bị **Xóa** (hệ thống từ chối), và Quản trị viên **không tự cấp cho chính mình**.
- Không bị chặn khi người đó đang trong Phiên thi (Quản trị viên vẫn cấp được); nhưng người đó sẽ bị đăng xuất, nên chỉ làm khi thật cần.
- Ghi vào **Nhật ký thao tác**: `user.temporary-password.reissue` (ai cấp cho ai, lúc nào, hạn). **Mật khẩu không bao giờ được ghi** vào nhật ký hay cơ sở dữ liệu ở dạng đọc được.
- Người đó đặt mật khẩu mới thì ghi `account.change-password` và **mọi phiên khác bị thu hồi** (trừ phiên đang dùng).

### 3.3 Các tình huống kèm theo

| Tình huống | Điều xảy ra |
|---|---|
| Mật khẩu tạm quá 7 ngày chưa dùng | đăng nhập báo "Mật khẩu tạm đã hết hạn"; Quản trị viên cấp lại (mật khẩu tạm cũ bị thay) |
| Cấp lại hai lần liên tiếp | chỉ mật khẩu tạm **mới nhất** dùng được |
| Người đó gõ sai nhiều lần và bị chặn 15 phút | cấp lại sẽ gỡ chặn ngay |
| Người đó đang bị "Khóa đăng nhập" | cấp lại không mở khóa; đăng nhập báo "Tài khoản đã bị Khóa đăng nhập" |
| Quản trị viên để lâu mới cấp (phiên hết hạn) | đăng nhập lại rồi cấp |

## 4. Quy trình vận hành khuyến nghị (không nằm trong hệ thống, nên cần người làm)

Vì đây là **tài khoản cá nhân**, kẻ giả danh xin "quên mật khẩu" là rủi ro thật:
1. **Xác minh danh tính** trước khi cấp: gặp trực tiếp, hoặc qua kênh đã biết chắc là của người đó (số điện thoại đã đăng ký, mã sinh viên kèm giấy tờ); không cấp chỉ vì một tin nhắn lạ.
2. **Chuyển mật khẩu tạm qua kênh riêng** (nói trực tiếp, tin nhắn cá nhân). **Không gửi vào nhóm.**
3. **Dặn đổi ngay** khi đăng nhập và không dùng lại mật khẩu cũ ở nơi khác.
4. Sau khi cấp, **xem Nhật ký thao tác** nếu nghi ngờ; nếu cả Quản trị viên lẫn người dùng đều không nhận ra việc cấp lại, đó là dấu hiệu cần điều tra (xem thêm Lịch sử đăng nhập).
5. Với tài khoản **Quản trị viên**, ưu tiên cấp lại **trực tiếp** (ngồi cùng nhau), vì quyền rất cao.

## 5. Giới hạn đã biết của cách hiện tại (nói thẳng)

1. **Quản trị viên biết mật khẩu tạm** khi cấp lại, nên về nguyên tắc có thể **đăng nhập bằng tài khoản người khác** trước khi họ kịp đổi. Có nhật ký ghi việc cấp lại, nhưng hệ thống không ngăn.
2. **Không có thông báo cho chủ tài khoản** khi mật khẩu của họ bị cấp lại (họ đang không đăng nhập được nên không thấy chuông).
3. **Không tự phục vụ**: người quên luôn phải nhờ người khác; ngoài giờ làm việc không ai cấp được thì phải chờ.
4. **Hệ thống không xác minh danh tính**; chỉ có quy trình ở mục 4.
5. **Hạn 7 ngày** của mật khẩu tạm khá dài so với nhu cầu (thường dùng trong vài phút).

**Hướng cải tiến đã chọn** (ngày 10/11/2026, [slice-7.md](../plan/slice-7.md), Q371): thêm **liên kết đặt lại dùng một lần**, trong đó Quản trị viên **không bao giờ biết mật khẩu**; chủ tài khoản mở liên kết và tự đặt mật khẩu mới. Cấp mật khẩu tạm vẫn giữ làm phương án dự phòng. Thiết kế đang được duyệt từng câu; khi xong tài liệu này sẽ được cập nhật.

## 6. Kiểm thử bảo vệ cơ chế này

| Bài | Kiểm gì |
|---|---|
| `apps/api/test/password-recovery.int.test.ts` (16 bài, PR 7a) | **trọn kịch bản** cho cả Người ra đề và Người dự thi: tài khoản 120 ngày tuổi quên mật khẩu → Quản trị viên cấp lại → mật khẩu cũ mất hiệu lực → dùng mật khẩu tạm bị buộc đổi, mọi chức năng khác bị chặn → tự đặt mật khẩu mới → mật khẩu tạm không dùng lại được, 30 ngày sau vẫn đăng nhập được, không còn hạn 7 ngày; nhật ký ghi đủ và **không chứa mật khẩu nào**; phiên cũ bị thu hồi; hết hạn 7 ngày rồi cấp lại; cấp lại hai lần; người bị Khóa; mật khẩu yếu bị từ chối; người đã Xóa; **Quản trị viên thứ hai cấp lại cho Quản trị viên quên**, không tự cấp cho mình; chỉ Quản trị viên được cấp |
| `apps/web/e2e/password-recovery.spec.ts` (4 bài, PR 7a) | trên **trình duyệt thật** (desktop và điện thoại): Quản trị viên tìm người, bấm cấp lại, mật khẩu hiện một lần, **không đóng bằng Esc**, tải lại trang không còn; người đó thử mật khẩu cũ bị từ chối, dùng mật khẩu tạm, bị buộc đổi, mật khẩu yếu bị từ chối, đặt mật khẩu mới, mật khẩu tạm không dùng lại được |
| `apps/api/test/admin-users.int.test.ts`, `auth.int.test.ts`, `cli.int.test.ts`, `session-reissue.int.test.ts`, `account.int.test.ts` | các mảnh lẻ: cấp lại (Q61), hết hạn 7 ngày (Q48), `prod-recover-admin`, Người ra đề cấp lại cho Người dự thi (chỉ khi chưa đổi mật khẩu), đổi mật khẩu |

Chạy lại: `make -C infra dev-up` rồi `pnpm -C apps/api exec vitest run --project integration test/password-recovery.int.test.ts`; trình duyệt: `pnpm -C apps/api build && pnpm -C apps/web exec playwright test password-recovery`.

## 7. Học thêm: vì sao thiết kế như vậy

- **Vì sao không có "quên mật khẩu" tự phục vụ.** Tự phục vụ thường dựa vào **email**: gửi liên kết đặt lại tới hộp thư của chủ tài khoản. Hệ thống này không gửi email (giai đoạn 1) và nhiều Người dự thi không có email; vì vậy cách an toàn nhất có thể hiện nay là một người có thẩm quyền xác minh rồi cấp lại.
- **Vì sao thu hồi mọi phiên khi cấp lại.** Nếu mật khẩu bị lộ, kẻ xấu có thể đang đăng nhập sẵn; đổi mật khẩu mà không thu hồi phiên thì họ vẫn ở trong. Thu hồi buộc mọi thiết bị đăng nhập lại.
- **Vì sao báo lỗi chung "tên đăng nhập hoặc mật khẩu không đúng".** Nói riêng "không có tài khoản này" giúp kẻ xấu dò xem tài khoản nào tồn tại. Hệ thống cũng băm một mật khẩu giả khi không tìm thấy người dùng để **thời gian phản hồi bằng nhau**.
- **Vì sao mật khẩu tạm (nay chỉ còn ở lệnh `prod-recover-admin`) bỏ ký tự dễ nhầm.** `0` với `O`, `1` với `l` và `I` dễ đọc nhầm khi chép tay. Bớt ký tự dễ nhầm làm người dùng gõ đúng ngay lần đầu.
- **Vì sao Quản trị viên có phiên ngắn hơn (30 phút nhàn rỗi, 12 giờ tối đa).** Quyền cao thì rủi ro khi để máy mở cao; đổi lại phải đăng nhập lại thường xuyên.
- **Vì sao tách "khóa tạm do sai mật khẩu" và "Khóa đăng nhập".** Khóa tạm (15 phút) là chống đoán mật khẩu, tự hết; Khóa đăng nhập là quyết định của Quản trị viên (nghi bị lộ tài khoản, hoặc người đó nghỉ), không tự hết. Cấp lại mật khẩu gỡ khóa tạm nhưng **không** mở Khóa đăng nhập.
