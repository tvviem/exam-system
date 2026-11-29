# Tài khoản và mật khẩu: cách hệ thống hoạt động, và xử lý khi quên mật khẩu

Tài liệu cho người vận hành (chủ dự án, Quản trị viên), để **tra cứu và học lâu dài**. Mô tả **đúng những gì hệ thống đang làm** (rà lại ngày 29/11/2026), kể cả điểm yếu đã biết. Quyết định gốc: [ADR-0009](../adr/0009-email-chinh-chu-va-thu-qua-hang-doi-ben.md) (email chính chủ, thư qua hàng đợi), [ADR-0010](../adr/0010-thiet-bi-quen-khi-gioi-han-dang-nhap.md) (Thiết bị quen).

> **Tóm tắt một dòng:** người dùng **tự đặt mật khẩu** bằng liên kết gửi qua email; quên mật khẩu thì dùng **"Quên mật khẩu?"**; thư không tới thì Quản trị viên tạo **Liên kết hỗ trợ**. Không ai biết mật khẩu của người khác. Mật khẩu tạm chỉ còn ở hai lệnh chạy trên máy chủ (mục 3.3).

## 1. Ba loại tài khoản và cách mỗi loại được tạo

| Vai | Tạo bằng cách nào | Mật khẩu ban đầu |
|---|---|---|
| **Quản trị viên đầu tiên** | lệnh dựng hệ thống `make -C infra prod-bootstrap` (tạo `quantri`), người vận hành tự nhập mật khẩu | do người vận hành đặt, **buộc đổi** ở lần đăng nhập đầu |
| **Quản trị viên khác** | Quản trị viên tạo ở mục Người dùng bằng **họ tên và email** (tài khoản Quản trị viên **tách riêng**, không mang Nhãn vai trò; người vừa quản trị vừa ra đề dùng hai tài khoản). **Từ PR 7c-2a (13/11/2026):** tài khoản ở **Chờ kích hoạt**, hệ thống **gửi thư kích hoạt** (làn khẩn) tới email đó | người nhận **tự đặt mật khẩu** bằng liên kết trong thư (không có mật khẩu tạm; Quản trị viên không biết mật khẩu); tên đăng nhập mặc định là email |
| **Người ra đề** | **Lời mời**: Quản trị viên tạo, hệ thống **tự gửi thư** (liên kết dùng một lần, hạn 7 ngày kể từ lúc gửi); Quản trị viên có nút **Gửi lại** và **Thu hồi** | người nhận **tự đặt mật khẩu** khi mở liên kết |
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

**Mật khẩu tạm** (chỉ từ lệnh trên máy chủ, mục 3.3):
- **10 ký tự** ngẫu nhiên, bỏ các ký tự dễ nhầm (0, O, o, 1, l, I, i); **hạn 7 ngày**.
- Người dùng **buộc đổi** ngay khi đăng nhập: chưa đổi thì chỉ vào được trang đổi mật khẩu.
- Mật khẩu tự đặt dùng được vô thời hạn cho tới khi người đó đổi hoặc đặt lại.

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

| Tình huống | Ai làm | Cách làm |
|---|---|---|
| Có **email đã xác thực** (trường hợp thường) | chính người đó | **"Quên mật khẩu?"** ở màn đăng nhập (mục 3.1) |
| Còn **Chờ kích hoạt** (chưa đặt mật khẩu lần nào) | chính người đó, hoặc người hỗ trợ | "Quên mật khẩu?" gửi lại thư kích hoạt; hoặc Gửi lại, Sửa email, Liên kết hỗ trợ (mục 1b) |
| Thư không tới, hoặc email **chưa xác thực** | **Quản trị viên** | **Liên kết hỗ trợ** (mục 3.2) |
| **Quản trị viên** quên và không nhận được thư | Quản trị viên **khác** | Liên kết hỗ trợ (không tự tạo cho chính mình) |
| **Không Quản trị viên nào đăng nhập được** | người có quyền vào máy chủ | lệnh khôi phục (mục 3.3) |

**Người ra đề** chỉ hỗ trợ được sinh viên **còn Chờ kích hoạt** thuộc phạm vi của mình, không hỗ trợ tài khoản đã Hoạt động, tài khoản Người ra đề hay Quản trị viên (mục 1b, 1d).

### 3.1. "Quên mật khẩu?"

1. Nhập tên đăng nhập hoặc email. Hệ thống **luôn trả cùng một câu**, dù tài khoản có hay không.
2. Tài khoản có email đã xác thực nhận **liên kết đặt lại**: dùng một lần, hạn **60 phút**.
3. Mở liên kết, đặt mật khẩu mới theo quy tắc ở mục 2, rồi đăng nhập.

Giới hạn: mỗi người 3 yêu cầu mỗi giờ, cách nhau ít nhất 60 giây; mỗi địa chỉ mạng 20 yêu cầu mỗi giờ; cả hệ thống 30 thư mỗi giờ và 60 thư mỗi ngày cho đường này. Vượt giới hạn thì không có thư: dùng Liên kết hỗ trợ. Email **chưa xác thực** không nhận thư đặt lại.

### 3.2. Quản trị viên tạo Liên kết hỗ trợ

1. **Xác minh danh tính** người xin hỗ trợ (mục 4). Hệ thống không làm thay được bước này.
2. Menu **Người dùng**, tìm theo tên (không cần dấu), tên đăng nhập, email, mã định danh hoặc lớp; mở trang chi tiết.
3. Thẻ **Kích hoạt và email**: **Tạo liên kết hỗ trợ**, ghi **lý do**.
4. Liên kết **chỉ hiện một lần**, hạn **60 phút**: sao chép và đưa tận tay hoặc qua kênh riêng.
5. Người đó mở liên kết và **tự đặt mật khẩu**. Quản trị viên không biết mật khẩu.

Điều xảy ra khi người đó đặt mật khẩu mới:
- Mật khẩu cũ mất hiệu lực, **mọi phiên đăng nhập bị thu hồi**.
- Gỡ **khóa tạm** do nhập sai; mọi **Thiết bị quen** bị quên.
- Email **không** được coi là đã xác thực nhờ liên kết hỗ trợ (liên kết không chứng minh hộp thư là của họ).
- **Không** mở "Khóa đăng nhập": tài khoản Bị Khóa hay đã Xóa không tạo liên kết được.
- Ghi **Nhật ký thao tác** (ai tạo, cho ai, lý do; không ghi liên kết hay mật khẩu).
- Khi **đặt lại** (không phải kích hoạt lần đầu): người đó có email thì nhận thư báo mật khẩu đã đổi; mật khẩu của **Người ra đề hoặc Quản trị viên** được đặt lại thì các Quản trị viên khác nhận **chuông**.

### 3.3. Mật khẩu tạm từ máy chủ

| Lệnh | Dùng khi | Kết quả |
|---|---|---|
| `make -C infra prod-bootstrap` | dựng hệ thống lần đầu | tạo Quản trị viên đầu tiên, người vận hành tự nhập mật khẩu, buộc đổi |
| `make -C infra prod-recover-admin ADMIN=<tên>` | không Quản trị viên nào vào được | mở Khóa đăng nhập, gỡ khóa tạm, quên Thiết bị quen, in **một lần** mật khẩu tạm, thu hồi mọi phiên, ghi `cli.recover-admin`. Chỉ áp dụng cho Quản trị viên ([trien-khai.md](./trien-khai.md) mục 5) |

## 4. Quy trình vận hành khuyến nghị (cần người làm)

Kẻ giả danh xin "hỗ trợ đăng nhập" là rủi ro thật:
1. **Xác minh danh tính** trước khi hỗ trợ: gặp trực tiếp, hoặc qua kênh đã biết chắc là của người đó; không làm chỉ vì một tin nhắn lạ.
2. **Đưa liên kết qua kênh riêng**, không gửi vào nhóm: ai mở trước là người đặt được mật khẩu.
3. Dặn người đó **đặt mật khẩu ngay** (liên kết hết hạn sau 60 phút), không dùng lại mật khẩu ở nơi khác.
4. Thấy chuông hoặc **Nhật ký thao tác** có việc hỗ trợ không ai nhận là mình làm thì điều tra, **Khóa đăng nhập** tài khoản nếu cần.

## 5. Giới hạn đã biết (nói thẳng)

1. **Người tạo Liên kết hỗ trợ có thể tự mở nó** và đặt mật khẩu thay chủ tài khoản. Chỉ có lý do bắt buộc, nhật ký, chuông và thư báo để phát hiện.
2. **Quản trị viên và Người ra đề chỉ có mật khẩu**, chưa có xác thực hai lớp.
3. **Tài khoản không có email đã xác thực** luôn phải nhờ Quản trị viên.
4. **Hạn mức thư** (Gmail và trần của "Quên mật khẩu") có thể làm thư đến chậm hoặc không gửi trong ngày cao điểm.
5. **Hệ thống không xác minh danh tính**; chỉ có quy trình ở mục 4.

## 6. Kiểm thử bảo vệ cơ chế này

| Bài | Kiểm gì |
|---|---|
| `apps/api/test/auth-recovery.int.test.ts`, `auth-links.int.test.ts`, `recovery-budget.int.test.ts` | quên mật khẩu, liên kết một lần, giới hạn tần suất và ngân sách thư, không lộ tài khoản |
| `apps/api/test/account-support.int.test.ts` | Gửi lại, Sửa email, Liên kết hỗ trợ, quyền theo vai, chuông cho Quản trị viên |
| `apps/api/test/known-device.int.test.ts`, `login-abuse.int.test.ts` | Thiết bị quen, khóa tạm, giới hạn đăng nhập |
| `apps/api/test/cli.int.test.ts` | `bootstrap-admin`, `recover-admin` (mật khẩu tạm, hạn 7 ngày) |
| `apps/web/e2e/password-recovery.spec.ts`, `auth-links.spec.ts`, `account-support.spec.ts` | trên trình duyệt thật |

## 7. Học thêm: vì sao thiết kế như vậy

- **Vì sao Quản trị viên không cấp mật khẩu nữa.** Người cấp biết mật khẩu thì đăng nhập được thay chủ tài khoản mà không ai phân biệt. Liên kết để chủ tài khoản tự đặt, nên chỉ họ biết.
- **Vì sao thu hồi mọi phiên khi đặt lại.** Nếu mật khẩu bị lộ, kẻ xấu có thể đang đăng nhập sẵn; thu hồi buộc mọi thiết bị đăng nhập lại.
- **Vì sao báo lỗi chung "tên đăng nhập hoặc mật khẩu không đúng".** Nói riêng "không có tài khoản này" giúp kẻ xấu dò xem tài khoản nào tồn tại. Hệ thống cũng băm một mật khẩu giả khi không tìm thấy người dùng để **thời gian phản hồi bằng nhau**.
- **Vì sao mật khẩu tạm bỏ ký tự dễ nhầm.** `0` với `O`, `1` với `l` và `I` dễ đọc nhầm khi chép tay.
- **Vì sao Quản trị viên có phiên ngắn hơn (30 phút nhàn rỗi, 12 giờ tối đa).** Quyền cao thì rủi ro khi để máy mở cao; đổi lại phải đăng nhập lại thường xuyên.
- **Vì sao tách "khóa tạm do sai mật khẩu" và "Khóa đăng nhập".** Khóa tạm (15 phút) là chống đoán mật khẩu, tự hết; Khóa đăng nhập là quyết định của Quản trị viên (nghi lộ tài khoản, hoặc người đó nghỉ), không tự hết. Đặt lại mật khẩu gỡ khóa tạm nhưng **không** mở Khóa đăng nhập.
