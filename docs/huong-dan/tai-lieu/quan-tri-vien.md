# Hướng dẫn sử dụng BLUni Exam dành cho Quản trị viên

<!-- doi-tuong: Quản trị viên -->

## 1. Giới thiệu

**Quản trị viên** là người quản lý tài khoản và theo dõi hoạt động của hệ thống **BLUni Exam**. Quản trị viên **không soạn đề hay tổ chức Phiên thi** (đó là việc của Người ra đề); Quản trị viên làm các việc sau:

- Quản lý **Người dùng**: xem, sửa thông tin, gắn **Nhãn vai trò**, Khóa đăng nhập, Xóa.
- Mời **Người ra đề** bằng **Lời mời**.
- Duyệt **Yêu cầu cấp tài khoản** (danh sách Người dự thi do Người ra đề gửi lên).
- Quản lý **Đơn vị** (khoa, bộ môn).
- **Ủy quyền chấm** khi chủ Phiên thi gặp sự cố.
- Theo dõi **Lịch sử đăng nhập**, **Nhật ký thao tác**, **Hàng đợi thư** và **Sao lưu dữ liệu** (chương 6).
- **Giữ cho hệ thống sống và khỏe trong những ngày thi**: biết xem trạng thái hệ thống, kiểm trước giờ thi và xử lý khi trang không vào được (chương 7 và 8).

**Hai lớp việc.** Tài liệu này nói về hai lớp, thường do cùng một người làm khi hệ thống chạy trên một máy của đơn vị:

| Lớp | Làm ở đâu | Việc chính |
|---|---|---|
| **Quản trị viên** (tài khoản trong ứng dụng) | Trình duyệt, khu quản trị | Người dùng, Lời mời, Yêu cầu, Ủy quyền chấm, xem Hàng đợi thư, Sao lưu dữ liệu, Nhật ký (chương 2 đến 6) |
| **Người vận hành máy chủ** | Cửa sổ lệnh trên máy chạy hệ thống | Kiểm trạng thái hệ thống, kiểm trước giờ thi, đọc cảnh báo, xử lý khi máy hoặc đường truyền hỏng (chương 7 và 8) |

Nếu đơn vị bạn có người vận hành riêng, hãy đưa chương 7 và 8 cho người đó; Quản trị viên chỉ cần biết **hỏi gì và báo ai**.

> **Quan trọng:** hệ thống nên có **ít nhất hai Quản trị viên** đang hoạt động, để một người vắng mặt thì người kia vẫn xử lý được sự cố. Quản trị viên đầu tiên được tạo khi cài đặt hệ thống (do người triển khai thực hiện); từ đó bạn tạo thêm Quản trị viên khác ngay trong ứng dụng (mục 4.5).

### 1.1. Các vai trò trong hệ thống

| Vai trò | Làm được gì |
|---|---|
| **Quản trị viên** | Quản lý người dùng và hệ thống (tài liệu này). |
| **Người ra đề** | Soạn câu hỏi, Bộ đề, tổ chức Phiên thi, chấm và công bố. |
| **Người dự thi** | Vào thi, làm bài, xem kết quả, gửi Phúc khảo. |

Một người có thể mang **Nhãn vai trò** Người ra đề, Người dự thi, hoặc cả hai. Tài khoản **Quản trị viên** là loại riêng, không mang Nhãn vai trò.

## 2. Đăng nhập và làm quen với giao diện

### 2.1. Đăng nhập

Mở trang đăng nhập, nhập **Tên đăng nhập hoặc email** và **Mật khẩu**, bấm **Đăng nhập**.

![Màn đăng nhập](anh:chung/dang-nhap-may-tinh)

> **Lưu ý:** đăng nhập sai nhiều lần liên tiếp sẽ bị chặn tạm thời 15 phút để chống dò mật khẩu. Xem mục 9 nếu bạn hoặc người dùng bị chặn.

### 2.2. Giao diện quản trị

Sau khi đăng nhập, bạn vào trang **Người dùng**. Thanh bên trái liệt kê các mục quản trị:

![Trang Người dùng và thanh điều hướng](anh:quan-tri/01-nguoi-dung)

| Mục | Dùng để |
|---|---|
| **Người dùng** | Xem và quản lý mọi tài khoản. |
| **Yêu cầu cấp tài khoản** | Duyệt danh sách Người dự thi mới. |
| **Lời mời** | Mời Người ra đề. |
| **Đơn vị** | Quản lý khoa, bộ môn. |
| **Ủy quyền chấm** | Giao quyền chấm thay chủ Phiên thi. |
| **Lịch sử đăng nhập** | Xem ai đăng nhập, thành công hay thất bại. |
| **Nhật ký thao tác** | Xem các thao tác quan trọng đã làm. |
| **Hàng đợi thư** | Theo dõi việc gửi thư của hệ thống. |
| **Sao lưu dữ liệu** | Xem tình trạng sao lưu. |

Biểu tượng **chuông** ở góc phải là **Thông báo** (ví dụ "có Yêu cầu cấp tài khoản mới"). Biểu tượng người ở góc phải mở **Tài khoản của tôi** (xem mục 9.5).

> **Mẹo:** trên điện thoại, thanh điều hướng nằm ở đáy màn hình; mục ít dùng nằm trong menu **Thêm**.

## 3. Quản lý Đơn vị

**Đơn vị** là khoa hoặc bộ môn. Mỗi Người ra đề thuộc một Đơn vị, nên cần tạo Đơn vị **trước khi mời Người ra đề**.

1. Vào **Đơn vị**, bấm **Thêm Đơn vị**.
2. Nhập **Mã Đơn vị** (ngắn, ví dụ CNTT) và **Tên Đơn vị** (đầy đủ).
3. Bấm **Lưu thay đổi**.

![Thêm Đơn vị](anh:quan-tri/02-them-don-vi)

![Danh sách Đơn vị](anh:quan-tri/03-danh-sach-don-vi)

Bấm biểu tượng bút ở cuối dòng để sửa Đơn vị.

## 4. Quản lý tài khoản

### 4.1. Mời Người ra đề (Lời mời)

1. Vào **Lời mời**, bấm **Mời Người ra đề**.
2. Nhập **Họ tên**, **Email người được mời** và chọn **Đơn vị**.
3. Bấm **Gửi thư mời**.

![Mời Người ra đề](anh:quan-tri/04-moi-nguoi-ra-de)

Hệ thống **tự gửi thư mời** tới email đó. Liên kết trong thư **dùng được một lần** và có **hạn 7 ngày** kể từ lúc thư được gửi. Người được mời mở liên kết, đặt mật khẩu và vào hệ thống.

![Lời mời đã gửi](anh:quan-tri/05-loi-moi-da-gui)

Trạng thái và thao tác của một Lời mời:

- **Đang chờ**: chưa được nhận. Bạn có thể **Gửi lại thư mời** (liên kết cũ mất hiệu lực ngay, thư mới có hạn 7 ngày) hoặc **Thu hồi** (liên kết đã gửi không dùng được nữa).
- **Đã nhận**: người được mời đã tạo tài khoản.
- Lời mời hết hạn: gửi lại để tạo liên kết mới.

> **Lưu ý:** mã của Lời mời chỉ nằm trong thư, hệ thống không hiển thị lại. Nếu người được mời không thấy thư, nhờ họ kiểm tra thư rác hoặc dùng **Gửi lại thư mời**.

### 4.2. Duyệt Yêu cầu cấp tài khoản

Người ra đề gửi danh sách lớp (file Excel hoặc CSV, mỗi dòng có email). Khi có yêu cầu mới, bạn nhận **Thông báo** (chuông).

![Thông báo có yêu cầu mới](anh:quan-tri/06-chuong-thong-bao)

Bấm vào thông báo để mở yêu cầu. Trang yêu cầu chia các dòng thành ba nhóm:

- **Sẵn sàng duyệt**: người mới, hoặc khớp với tài khoản có sẵn (hệ thống làm nổi bật dòng khớp để bạn đối chiếu).
- **Cần xác nhận**: khôi phục tài khoản đã Xóa, hoặc khác họ tên: bạn xem **đối chiếu** rồi quyết định.
- **Không duyệt được**: dòng lỗi hoặc bị chặn, kèm lý do.

![Xem yêu cầu](anh:quan-tri/07-xem-yeu-cau)

Bấm **Duyệt … dòng sẵn sàng** để tạo tài khoản. Bạn cũng có thể chọn từng dòng để duyệt hoặc **Không duyệt**, hay **Từ chối yêu cầu** (menu **Thao tác khác với yêu cầu**, nhập lý do).

![Yêu cầu đã duyệt](anh:quan-tri/09-da-duyet)

Sau khi duyệt:

- Mỗi người mới có tài khoản ở trạng thái **Chờ kích hoạt**.
- Hệ thống **gửi thư kích hoạt** tới email từng người (gửi dần theo hạn mức thư mỗi ngày, xem ở **Hàng đợi thư**). Mỗi người **tự đặt mật khẩu** bằng liên kết trong thư; **không có phiếu hay mật khẩu tạm**.
- Bảng **Theo dõi kích hoạt** (cả bạn và Người ra đề gửi yêu cầu cùng xem được) cho biết ai đã kích hoạt, ai chưa nhận thư, thư lỗi. Có các nút **Gửi lại cho tất cả**, **Sửa email…** và **Liên kết hỗ trợ…**.

> **Mẹo:** nhắc người dùng kiểm tra cả thư mục **Spam (thư rác)**. Thư kích hoạt có thể lọt vào đó.

### 4.3. Danh sách Người dùng

Trang **Người dùng** liệt kê mọi tài khoản (có phân trang).

- **Tìm Người dùng**: theo họ tên, tên đăng nhập, email, Mã định danh hoặc Lớp; không cần gõ dấu (gõ "do duc" tìm ra "Đỗ Đức"). Từ 3 ký tự trở lên tìm nhanh hơn.
- Khi có hơn 10.000 người khớp, danh sách ghi **"hơn 10.000"** và chỉ cho xem 10.000 người mới tạo nhất; Lịch sử đăng nhập và Nhật ký thao tác cũng vậy. Hãy lọc hoặc tìm để thu hẹp.
- Lọc **Trạng thái**, **Nhãn vai trò** và **Kích hoạt** (**Chờ kích hoạt**, **Email chưa xác thực**, **Thư lỗi**).

![Lọc người chờ kích hoạt](anh:quan-tri/10-loc-cho-kich-hoat)

> **Mẹo:** trước kỳ thi, lọc **Chờ kích hoạt** để biết ai còn chưa vào được hệ thống.

### 4.4. Trang chi tiết một người dùng

Bấm tên một người để mở trang chi tiết.

![Chi tiết người dùng](anh:quan-tri/11-chi-tiet-nguoi-dung)

- **Thông tin**: sửa Họ tên, Mã định danh, Lớp, Ngày sinh, Giới tính rồi bấm **Lưu thay đổi**.
- **Nhãn vai trò**: tick **Người ra đề** hoặc **Người dự thi**. Người dùng không còn nhãn nào thì đăng nhập được nhưng **không vào được khu nào**.
- **Tài khoản**: lần đăng nhập gần nhất, ngày tạo; liên kết nhanh tới **Lịch sử đăng nhập** và **Nhật ký thao tác** của người đó.
- **Kích hoạt và email** (không hiện ở trang của chính bạn): **Gửi lại** thư kích hoạt hoặc xác thực, **Sửa email…**, **Tạo liên kết hỗ trợ…** (đưa trực tiếp khi thư không tới: kích hoạt tài khoản, hoặc đặt lại mật khẩu nếu tài khoản đã hoạt động).
- **Thao tác**: **Khóa đăng nhập** và **Xóa người dùng**.

**Chuông "… vừa đổi email của …" hoặc "… vừa tạo Liên kết hỗ trợ cho tài khoản của …":** một Người ra đề vừa hỗ trợ tài khoản chưa kích hoạt. Hai việc này cho phép vào tài khoản của người khác, nên hãy đọc lý do; thấy lạ thì bấm vào chuông để mở trang người đó, sửa lại email, **Khóa đăng nhập** nếu cần, xem **Nhật ký thao tác** và hỏi lại Người ra đề. Tài khoản có vai Người ra đề chỉ Quản trị viên hỗ trợ được.

**Khóa đăng nhập**: mọi Phiên đăng nhập của người này bị thu hồi ngay và họ không đăng nhập được cho tới khi **Mở khóa**. Nhập **Lý do** (lưu vào Nhật ký thao tác).

![Khóa đăng nhập](anh:quan-tri/12-khoa-dang-nhap)

**Xóa người dùng**: đưa người này ra khỏi sử dụng vĩnh viễn, không khôi phục được; lịch sử và kết quả liên quan vẫn được giữ.

> **Cảnh báo:** không Khóa hay Xóa được người đang tham gia **Phiên thi đang diễn ra**. Trang người dùng báo rõ Phiên thi nào và vô hiệu hai nút này.

**Xóa Người ra đề** có thêm một bước: hệ thống chuyển **Chủ đề, Bộ đề nháp và các Phiên thi** của người đó cho một Người ra đề khác bạn chọn (**Chuyển giao**), để không mất dữ liệu.

### 4.5. Tạo thêm Quản trị viên

Bấm **Tạo Quản trị viên** ở đầu trang **Người dùng**:

1. Nhập **Họ tên** và **Email nhận thư kích hoạt** (email không trùng tài khoản khác).
2. Có thể nhập **Tên đăng nhập** (nếu bỏ trống, hệ thống dùng email làm tên đăng nhập).
3. Bấm **Tạo tài khoản**.

![Tạo Quản trị viên](anh:quan-tri/13-tao-quan-tri-vien)

Hệ thống gửi **thư kích hoạt** tới email đó. Người nhận tự đặt mật khẩu. Tài khoản Quản trị viên tách riêng và không mang Nhãn vai trò.

## 5. Ủy quyền chấm

Khi chủ Phiên thi gặp sự cố (ốm, mất liên lạc) trong lúc đang chấm, bạn có thể giao quyền chấm cho một Người ra đề khác.

1. Vào **Ủy quyền chấm**, **tìm Phiên thi** theo tên.
2. Bấm **Ủy quyền** ở dòng Phiên thi.

![Ủy quyền chấm](anh:quan-tri/18-uy-quyen-cham)

3. Gõ tên vào ô **Tìm Người ra đề**, bấm **Ủy quyền** ở người được chọn.

![Chọn người chấm thay](anh:quan-tri/19-chon-nguoi-cham-thay)

![Đã ủy quyền](anh:quan-tri/20-da-uy-quyen)

Người được ủy quyền (người này **không** có tên trong Danh sách dự thi) được chấm Tự luận, quyết Mức xử lý, Công bố, xử lý Phúc khảo và xuất Excel. Họ **không** sửa hay Hủy Phiên thi, không Đính chính đáp án, không xem Theo dõi trực tiếp. Bạn có thể bấm **Thu hồi** để thu lại quyền đã giao (cùng hộp thoại). Mọi thao tác ghi vào nhật ký.

## 6. Các màn theo dõi trong ứng dụng

### 6.1. Lịch sử đăng nhập

Mục **Lịch sử đăng nhập** liệt kê mọi lần đăng nhập: thời điểm, người dùng, địa chỉ IP, kết quả (thành công, sai mật khẩu, bị khóa...). Lọc theo **Kết quả** để tìm đăng nhập thất bại bất thường.

![Lịch sử đăng nhập](anh:quan-tri/14-lich-su-dang-nhap)

Lần **bị từ chối vì thử quá nhiều** chỉ được ghi lần đầu của mỗi địa chỉ trong 10 phút: thấy một dòng như vậy thì địa chỉ đó có thể đã gửi rất nhiều lần.

### 6.2. Nhật ký thao tác

Mục **Nhật ký thao tác** ghi lại các việc quan trọng: tạo Lời mời, duyệt Yêu cầu, Khóa đăng nhập, ủy quyền chấm, Công bố kết quả, Cộng giờ, Buộc nộp... kèm người thực hiện, thời điểm, địa chỉ IP và chi tiết. Lọc theo **Hành động**.

![Nhật ký thao tác](anh:quan-tri/15-nhat-ky-thao-tac)

Nhật ký dùng để truy vết khi có thắc mắc ("ai đã làm việc này, lúc nào, vì sao").

### 6.3. Hàng đợi thư

Hệ thống gửi thư (kích hoạt, quên mật khẩu, Lời mời) qua **hàng đợi bền**: nếu mạng hay máy chủ thư gặp lỗi, thư được thử lại, **không mất thư**.

![Hàng đợi thư](anh:quan-tri/16-hang-doi-thu)

Màn hình cho biết **Đã gửi … thư trong 24 giờ** so với hạn mức, số thư **Đang chờ**, **Đang gửi**, **Đã gửi**, **Lỗi**, **Bị từ chối**, và danh sách **Thư chưa gửi được**. Thư vượt hạn mức trong ngày tự chờ đến khi còn chỗ.

> **Mẹo:** trước ngày gửi hàng loạt (ví dụ kích hoạt cả khóa), hãy xem hạn mức còn lại để dự trù thời gian.

### 6.4. Sao lưu dữ liệu

Mục **Sao lưu dữ liệu** chỉ để **xem** tình trạng: **Bản đêm gần nhất**, **Bản nền gần nhất**, **Thử khôi phục gần nhất** và **Lần chạy gần đây**. Việc sao lưu do máy chủ tự chạy; khôi phục là việc của người vận hành máy chủ.

![Sao lưu dữ liệu](anh:quan-tri/17-sao-luu-du-lieu)

> **Quan trọng:** nếu thấy dải cảnh báo đỏ hoặc bản đêm quá cũ, hãy báo ngay người vận hành máy chủ.

## 7. Trạng thái hệ thống khi vận hành

Chương này dành cho người **giữ cho hệ thống sống** trong những ngày thi (Quản trị viên kiêm người vận hành, hoặc người vận hành máy chủ). Mục tiêu: **biết hệ thống đang khỏe hay yếu trước khi người dự thi phát hiện**.

### 7.1. Hệ thống gồm những gì

| Thành phần | Làm gì | Hỏng thì người dùng thấy |
|---|---|---|
| **Ứng dụng** (api, web, worker) | Phục vụ trang, nhận câu trả lời, chấm, gửi thư | Trang lỗi, "Máy chủ đang bận", không lưu được |
| **Cơ sở dữ liệu** (PostgreSQL) | Lưu mọi câu trả lời **trước khi** báo đã lưu | Không lưu được bài |
| **Bộ nhớ tạm** (Redis) | Đồng hồ, thông báo trực tiếp, phiên đăng nhập | Theo dõi không tự cập nhật, đăng nhập lỗi |
| **Đường vào công khai** (đường hầm Cloudflare, `cloudflared`) | Đưa trang ra Internet | **Cả trang không vào được**, dù ứng dụng vẫn khỏe |
| **Bộ canh** | Mỗi phút gọi địa chỉ công khai, báo thư khi hỏng, tự khởi động lại đường hầm khi kẹt, ghi lịch sử máy ngừng | Không thấy gì; bạn nhận thư khi có sự cố |
| **Sao lưu** | Bản đêm, bản nền, lưu liên tục (WAL), chép ra ổ ngoài và đám mây | Không thấy gì cho tới khi cần khôi phục |
| **Gửi thư** | Thư kích hoạt, quên mật khẩu, Lời mời | Không nhận được thư |
| **Máy chạy hệ thống** (laptop với Ubuntu trong Windows) | Chạy tất cả những thứ trên | **Máy tắt, ngủ hoặc mất điện thì cả hệ thống ngừng** |

Câu quan trọng nhất của cả chương: **ứng dụng khỏe chưa đủ**. Đường vào công khai và chính cái máy cũng phải khỏe.

### 7.2. Xem trạng thái ở đâu

| Bạn muốn biết | Xem ở | Cách |
|---|---|---|
| Hệ thống có sẵn sàng cho Phiên thi không | **Lệnh `prod-preflight`** | Mục 7.3 |
| Đang chạy bản nào, có Phiên thi nào đang diễn ra | Lệnh `prod-status` | Mục 7.3 |
| Sao lưu có mới không | Màn **Sao lưu dữ liệu** (mục 6.4) hoặc lệnh `prod-backup-status` | |
| Thư có gửi được không, còn bao nhiêu hạn mức | Màn **Hàng đợi thư** (mục 6.3) | |
| Ai đăng nhập, có ai bị chặn | **Lịch sử đăng nhập** (mục 6.1) | |
| Ai đã làm thao tác nào | **Nhật ký thao tác** (mục 6.2) | |
| Đường vào có hỏng, máy có từng ngừng | **Thư của bộ canh** và **lịch sử máy ngừng** | Mục 7.4 |
| Người dự thi có đang "Mất kết nối" hàng loạt | Màn **Theo dõi** của Người ra đề | Mục 7.7 |

### 7.3. Lệnh kiểm trạng thái (người vận hành)

Chạy trong cửa sổ Ubuntu, ở thư mục mã nguồn của hệ thống.

| Lệnh | Cho biết |
|---|---|
| `make -C infra prod-status` | Bản đang chạy, các tiến trình, sức khỏe, và **có Phiên thi đang diễn ra hoặc bắt đầu trong 60 phút tới không** |
| `make -C infra prod-preflight` | **Kiểm đầy đủ trước Phiên thi** (bảng bên dưới) |
| `make -C infra prod-active-sessions` | Chỉ số Phiên thi đang diễn ra hoặc sắp bắt đầu và số Lượt làm bài đang làm dở |
| `make -C infra prod-backup-status` | Tình trạng sao lưu chi tiết |
| `make -C infra prod-logs C=api` | Nhật ký của api (đổi `api` thành `worker` hoặc `web`) |

**Cách đọc `prod-preflight`.** Mỗi dòng bắt đầu bằng một dấu:

- **✓** đạt;
- **⚠** nên xem nhưng chưa chặn;
- **✗** **không đạt**: chưa mở Phiên thi thật cho tới khi xử lý xong.

Dòng cuối phải là **"máy kiểm đạt hết"**. Lệnh chạy khoảng 20 giây.

| Nhóm | Dòng kiểm | Ngưỡng đạt |
|---|---|---|
| **Hệ thống** | api khỏe (PostgreSQL và Redis lên), đúng bản đang chạy | `ok` |
| | Người giám sát (conmon) của api, worker, web | còn sống |
| | Bộ nhớ Redis | dưới 50 % trần (bình thường vài MB) |
| | Địa chỉ công khai | trả `ok`, đúng bản đang chạy |
| | Đường hầm | giao thức `http2`, đủ **4/4** kết nối, tự kiểm gần nhất đạt, bộ canh đang bật |
| | Phiên thi | đúng số Phiên thi dự kiến |
| | Quản trị viên | **ít nhất 2** đang hoạt động |
| | Runner GitHub (để deploy) | đang chạy |
| **Sao lưu** | Bản đêm | mới hơn **26 giờ** |
| | Bản nền | mới hơn **8 ngày** |
| | Thử khôi phục | **ĐẠT**, không quá **35 ngày** |
| | Lưu liên tục (WAL) | bật, dãy liền nhau |
| | Hàng chờ chép ra ổ ngoài và đám mây | không quá 5 tệp |
| | Bộ hẹn giờ sao lưu | đủ **6/6** |
| **Thư** | Đã cấu hình gửi thư, hàng đợi | không có thư chờ gửi quá 48 giờ |
| **Đĩa** | Chỗ trống ổ chạy hệ thống và ổ chép | còn ít nhất **5 GB** |

> **Lưu ý:** lệnh chỉ kiểm phần **máy tự kiểm được**. Những việc còn lại (người dự thi đã đăng nhập thử, Mã vào thi đã gửi, có người ngồi cạnh máy…) là việc của người, xem chương 8.

### 7.4. Bộ canh và lịch sử máy ngừng

**Bộ canh** là một chương trình nhỏ chạy mỗi phút trên máy chủ. Nó gọi `/api/health` qua **địa chỉ công khai** (đúng đường người dự thi đi), rồi:

| Tình huống | Bộ canh làm gì |
|---|---|
| Trả ok | Báo "còn sống" cho dịch vụ healthchecks.io |
| Hỏng 3 phút liền | Báo lỗi; healthchecks.io **gửi thư** cho người vận hành (việc theo dõi tên `exam-site`) |
| Đường hầm 0 kết nối, hoặc mất một phần kết nối mà máy tra được tên miền | **Tự khởi động lại** `cloudflared` sau 3 phút |
| Đường hầm đủ kết nối, tên miền tốt, ứng dụng khỏe mà công khai vẫn hỏng | Tự khởi động lại sau 10 phút |
| Đường hầm còn kết nối **mà máy không tra được tên miền** (máy ngủ, mạng chập chờn) | **Không** khởi động lại (vô ích); chỉ báo thư |
| Máy vừa thức dậy sau khi ngừng | Đếm lại từ đầu; 3 phút ân hạn không khởi động lại |

Bộ canh **không thay** người vận hành: nó chữa được lỗi đường hầm kẹt, **không** chữa được máy tắt hay ngủ.

**Lịch sử máy ngừng.** Bộ canh không ghi được lúc máy tắt, nên mỗi phút nó ghi một "điểm sống"; khi lượt canh đến muộn quá 3 phút, nó dựng lại khoảng ngừng, hỏi nhật ký Windows xem do đâu và ghi một dòng. Xem 20 dòng gần nhất:

```
sudo tail -n 20 /var/lib/exam-tunnel-watch/history.jsonl
```

| Dòng `loai` | Ý nghĩa | Đọc thế nào |
|---|---|---|
| `ngung` | Máy ngừng | `nguyen_nhan`: `tat-may` (tắt máy), `ngu` (tự ngủ), `mat-dien`, `khoi-dong-lai`, `khong-ro`; `phut`: bao lâu |
| `hong` | Địa chỉ công khai hỏng từ 3 lượt trở lên rồi thông lại | `tu`, `den`, `ly_do` |
| `khoi-dong-lai` | Bộ canh đã khởi động lại đường hầm | `quyet_dinh` cho biết vì sao |
| `bo-qua-khoi-dong-lai` | Có lỗi nhưng cố ý không khởi động lại | `ly_do`: `dns-trong-may` |

Lịch sử nằm **chỉ trên máy chủ**, giữ vòng 12 tệp. Nên đọc **sau mỗi kỳ thi** và ghi những lần ngừng đáng kể vào sổ vận hành.

> **Quan trọng:** thư của healthchecks.io đến **hộp thư đăng ký ở dịch vụ đó**, không phải hộp thư Quản trị viên trong BLUni Exam. Hãy đảm bảo người vận hành nhận được thư này **trên điện thoại** trong giờ thi.

### 7.5. Những điều thường làm máy chủ ngừng

Sự cố thật của hệ thống từ trước tới nay phần lớn **không phải lỗi phần mềm**:

| Nguyên nhân | Dấu hiệu | Phòng tránh |
|---|---|---|
| **Tắt máy** từ menu Start | Lịch sử ghi `tat-may`; Ubuntu khởi động lại | **Không tắt máy** từ lúc chuẩn bị thi tới khi thi xong |
| **Máy tự ngủ** (khi chạy pin, Windows ngủ sau 30 phút không thao tác) | Lịch sử ghi `ngu`; trang không vào được cả giờ | **Cắm điện**; không để máy ngủ; không đóng nắp |
| **Mất điện** | Lịch sử ghi `mat-dien` hoặc `khoi-dong-lai` | Cắm sạc, có người ngồi cạnh máy |
| **Windows tự cập nhật rồi khởi động lại** | Ubuntu khởi động lại, hệ thống ngừng cho tới khi mở Ubuntu | Đặt **giờ hoạt động** hoặc tạm dừng cập nhật tới sau kỳ thi |
| **Ubuntu chưa mở** sau khi bật máy | Trang không vào được dù Windows chạy | **Mở Ubuntu** (đừng trông vào việc tự mở); bật máy trước giờ thi ít nhất 60 phút |
| Đường hầm đứt, mạng của máy chập chờn | Địa chỉ công khai lỗi 530 hoặc quá thời gian | Bộ canh tự xử lý hoặc báo thư; có đường 4G dự phòng |

### 7.6. Trong giờ thi: không làm gì

Từ **1 ngày trước** tới khi thi xong:

- **Không deploy**, không bấm workflow Deploy trên GitHub.
- **Không** chạy `prod-stop`, `prod-down`, `prod-scale`.
- **Không** `wsl --shutdown`, **không** đóng hết cửa sổ Ubuntu, **không** đóng nắp laptop, **không** tắt máy.
- **Không** chạy việc nặng (thử khôi phục, bản nền). Các việc đó tự hoãn khi có Phiên thi đang diễn ra.
- Thấy "Mất kết nối" hàng loạt trên màn **Theo dõi**: làm theo mục 7.7, **đừng khởi động lại máy**.

### 7.7. Mất kết nối giữa giờ thi

**1. Báo ngay cho phòng thi** (qua Người ra đề): "Giữ nguyên trang, **không tải lại, không đóng trình duyệt**, cứ làm bài tiếp. Câu trả lời còn giữ trên máy và tự gửi khi có mạng lại."

**2. Tìm chỗ hỏng** (trên máy chủ):

| Lệnh | Kết quả | Nghĩa là | Làm gì |
|---|---|---|---|
| `curl -s http://127.0.0.1:8180/api/health` | không trả `ok` | **Ứng dụng** hỏng | `make -C infra prod-status`, `prod-logs C=api` |
| `curl -s http://127.0.0.1:20241/ready` | `readyConnections` là 0 hoặc không trả lời | **Đường hầm** đứt | `sudo systemctl restart cloudflared` (bộ canh tự làm sau 3 phút) |
| `curl -s https://exam.plotrackerbluni.site/api/health` | không trả `ok` dù hai lệnh trên đạt | Mạng của máy, DNS hoặc Cloudflare | Kiểm mạng; chuyển sang 4G dự phòng rồi khởi động lại `cloudflared` |
| (cả ba đạt) | Máy chủ ổn | **Mạng của phòng thi** | Cho đổi sang Wi-Fi khác hoặc 4G |

Xem bộ canh đã thấy gì: `journalctl -u exam-tunnel-watch --since '30 min ago' | grep -E 'lượt|Khởi động lại'`.

**3. Khi trang thông lại**, nhờ Người ra đề mở **Theo dõi**, đợi mọi người hết "Mất kết nối", rồi quyết **Cộng giờ cả phòng…** (ghi lý do) nếu thời gian làm bài bị ảnh hưởng. Cộng **trước khi hết hạn nộp**.

**4. Sau giờ thi**, ghi lại giờ bắt đầu và giờ thông lại, đọc lịch sử máy ngừng và nhật ký bộ canh, rồi ghi một mục vào sổ sự cố.

## 8. Kiểm tra trước giờ thi

Bảng này gom việc của **Quản trị viên**, **người vận hành** và việc **nhờ Người ra đề**. Dùng như một danh sách tick; nếu một mục không đạt, xem cột **Nếu không đạt**.

### 8.1. Trước 1 tuần

| Việc | Ai | Nếu không đạt |
|---|---|---|
| Có ít nhất **2 Quản trị viên** hoạt động, **người thứ hai đăng nhập thử được** | Quản trị viên | Tạo thêm Quản trị viên (mục 4.5) |
| Bản nền sao lưu dưới 8 ngày; thử khôi phục gần nhất **ĐẠT** và không quá 35 ngày | `prod-preflight` | `make -C infra prod-backup-basebackup ARGS=--force`, `prod-backup-restore-test` (lúc không có Phiên thi) |
| **Kích hoạt đủ**: lọc **Chờ kích hoạt** ở **Người dùng**, hoặc xem bảng **Theo dõi kích hoạt** ở trang Yêu cầu; xử lý từng người (Gửi lại, Sửa email, Liên kết hỗ trợ) | Quản trị viên | Ưu tiên nhóm **Thư lỗi**, **Cần kiểm tra** |
| **Hàng đợi thư** không có thư lỗi; xem hạn mức còn lại | Quản trị viên | Mục 9.1 |
| Đã thử gửi thư vào hộp thư của bạn: `make -C infra prod-mail-test ADDRESS=<email>` | Người vận hành | |
| Đọc thư gần đây của healthchecks.io: không có thư LỖI hoặc IM LẶNG chưa xử lý | Người vận hành | |
| **Sau mỗi lần đưa bản mới lên**, trước kỳ thi đầu tiên: chạy thử **một Phiên thi thử trọn vẹn bằng điện thoại thật** (đăng nhập, Mã vào thi, bài có công thức và hình, tắt mạng rồi bật lại, nộp bài, Người ra đề mở Theo dõi) | Người ra đề và người vận hành | Báo ngay, không thi thật trên bản chưa thử |

### 8.2. Trước 1 ngày

| Việc | Ai | Nếu không đạt |
|---|---|---|
| **Không deploy nữa** từ giờ tới khi thi xong | Người vận hành | |
| Nhắc Người ra đề dặn Người dự thi **đăng nhập một lần trên đúng điện thoại sẽ dùng** | Quản trị viên | |
| `prod-preflight`: dòng **bộ nhớ Redis** là ✓; dòng **sao lưu** không ✗; bản đêm mới hơn 26 giờ | Người vận hành | Mục 8.5 |
| Ổ chạy hệ thống và ổ chép còn **≥ 5 GB** | `prod-preflight` | Dọn chỗ trước khi thi |
| **Cắm sạc**; tắt chế độ ngủ khi cắm sạc; đặt **giờ hoạt động** cho Windows Update | Người vận hành | Cài đặt Windows → Nguồn, Windows Update |
| Biết **ai ngồi cạnh máy** trong lúc thi và có số điện thoại | Người vận hành | |
| Ca đông cùng một mạng (trên 100 người): xem lại luật giới hạn đăng nhập ở Cloudflare | Người vận hành | |
| Phòng thi từ khoảng **300 người trở lên**: đã quyết dùng hai bản api và đã thử | Người vận hành | Dưới 100 người: một bản api là đủ |
| **Người ra đề**: Danh sách dự thi đủ người; Mã vào thi đã gửi; Phiên thi nhiều Mã đề thì số người mỗi Mã đề đều và không ai thiếu Mã đề | Người ra đề | |

### 8.3. Trước 1 giờ

| Việc | Ai | Nếu không đạt |
|---|---|---|
| **Bật máy ít nhất 60 phút trước giờ thi và mở Ubuntu** | Người vận hành | |
| **Cắm điện, không tắt máy, không để máy ngủ**; giữ một cửa sổ Ubuntu mở | Người vận hành | |
| **Chạy lại `make -C infra prod-preflight`: dòng cuối phải là "máy kiểm đạt hết"** | Người vận hành | Mục 8.5. Có ✗ thì **chưa mở Phiên thi** |
| `prod-active-sessions` hiện đúng Phiên thi dự kiến (không thừa, không thiếu) | Người vận hành | |
| Địa chỉ công khai trả ok và đúng bản đang chạy; đủ 4/4 kết nối đường hầm; bộ canh đang bật | `prod-preflight` | Mục 7.4 |
| Điện thoại người vận hành **nhận được thư** của healthchecks.io | Người vận hành | Kiểm hộp thư và kênh báo ở dịch vụ đó |
| Có sẵn đường mạng dự phòng (điện thoại phát 4G) và biết cách chuyển máy sang đó | Người vận hành | |
| Chạy tay một bản dump mới: `make -C infra prod-backup-dump` | Người vận hành | |
| Mở trang bằng **điện thoại thật qua 4G** (không phải Wi-Fi nhà), đăng nhập một tài khoản Người dự thi thử | Người vận hành | |
| Đóng các chương trình nặng khác trên laptop | Người vận hành | |

### 8.4. Trong thi và sau thi

| Thời điểm | Việc |
|---|---|
| **Trong thi** | Giữ điện thoại để hỗ trợ Người ra đề (khóa tài khoản, kích hoạt). Có người ngồi cạnh máy, máy cắm điện. **Không làm các việc ở mục 7.6.** Người ra đề giữ màn **Theo dõi** mở. |
| **Sau thi** | Người ra đề **Công bố** kết quả; trong vòng 10 phút phải có **bản sao lưu sau Công bố** mới (`prod-backup-status`). Mở **Sao lưu dữ liệu**: không có dải đỏ, bản đêm còn mới. Đọc **lịch sử máy ngừng** (mục 7.4). Nếu đã bật hai bản api, đưa về một bản. Ghi số liệu thật (số người, sự cố, thời gian chậm nhất) vào sổ vận hành. |
| **Lưu trữ bài làm** | Sau khi **Chốt** (hết Thời hạn Phúc khảo): Người ra đề dùng **Xuất bài làm** (Phiếu kết quả cả phòng; Bản in bài làm từng đợt tối đa 10 người). Tệp tự giữ ở nơi chỉ họ truy cập. |

### 8.5. Khi một mục không đạt

| Dấu hiệu | Làm gì |
|---|---|
| ✗ bản đêm quá cũ | `make -C infra prod-backup-dump`, rồi xem `prod-backup-status` và thư healthchecks |
| ✗ bản nền hoặc thử khôi phục quá cũ hoặc không đạt | Làm lúc **không có Phiên thi** (bảng ở mục 8.1) |
| ✗ lưu liên tục (WAL) lỗi hoặc dãy WAL đứt | **Xử lý ngay**, vì ổ đĩa có thể đầy; báo người có hướng dẫn khôi phục |
| ✗ chỉ có 1 Quản trị viên | Tạo người thứ hai trước khi mở Phiên thi |
| ✗ thư chờ gửi quá 48 giờ | Kiểm cấu hình gửi thư, xem **Hàng đợi thư** |
| ✗ người giám sát (conmon) chết | Khôi phục lúc không có Phiên thi; không thi cho tới khi xử lý |
| ✗ đường hầm 0/4 kết nối hoặc giao thức không phải `http2` | `sudo systemctl restart cloudflared`; kiểm `protocol: http2` trong cấu hình đường hầm |
| ✗ địa chỉ công khai không trả ok | Hệ thống trong máy vẫn chạy; kiểm đường hầm và mạng (mục 7.7) |
| ⚠ bất kỳ | Đọc dòng giải thích; xử lý nếu có thể, ghi nhận nếu chấp nhận |

> **Quan trọng:** **không mở Phiên thi thật khi `prod-preflight` còn dòng ✗.** Lệnh thoát khác 0 khi có ✗, để có thể gắn vào một bước kiểm tự động.

## 9. Các tình huống thường gặp

> **Báo "Máy chủ đang bận"** khi tìm hoặc mở danh sách: hệ thống giới hạn số lượt tìm nặng chạy cùng lúc để không làm chậm người đang thi. Đợi vài giây rồi thử lại, tránh bấm tìm liên tiếp.

### 9.1. Người dùng không nhận được thư kích hoạt

1. Kiểm tra email trên trang chi tiết người dùng có đúng không; nếu sai, **Sửa email…**.
2. Bấm **Gửi lại thư kích hoạt**.
3. Nhắc kiểm tra thư mục **Spam**.
4. Nếu vẫn không được và người dùng đang ở bên cạnh: **Tạo liên kết hỗ trợ…** rồi đưa liên kết trực tiếp (liên kết chỉ hiện một lần).

### 9.2. Người dùng quên mật khẩu

Hướng dẫn họ dùng **Quên mật khẩu?** ở màn đăng nhập; họ nhận **liên kết đặt lại** (dùng một lần) qua email đã xác thực.

### 9.3. Người dùng bị chặn vì đăng nhập sai nhiều lần

Sau 5 lần sai, việc đăng nhập bị chặn tạm 15 phút **ở nơi đã gõ sai** (mạng đó, hoặc máy đó nếu là máy đã từng đăng nhập). Cách xử lý, theo thứ tự:

1. Đăng nhập trên **máy đã từng đăng nhập** của người đó, nếu người gõ sai không phải họ.
2. Đổi sang mạng khác (ví dụ dữ liệu di động), hoặc đợi hết 15 phút.
3. Nếu quên mật khẩu: **Quên mật khẩu?** hoặc **Tạo liên kết hỗ trợ…** (đặt lại mật khẩu xong thì mọi chặn được gỡ).

Nếu **chính Quản trị viên** bị chặn mà không còn Quản trị viên nào khác, hãy báo người vận hành máy chủ để mở khóa.

### 9.4. Người ra đề nghỉ việc hoặc chuyển công tác

1. **Chuyển giao** Chủ đề, Bộ đề nháp và Phiên thi cho người nhận trước (hoặc khi Xóa người dùng, hệ thống hỏi người nhận).
2. **Khóa đăng nhập** hoặc **Xóa người dùng**.

### 9.5. Đổi thông tin tài khoản của chính bạn

Biểu tượng người ở góc phải mở **Tài khoản của tôi**: sửa **Họ và tên**, **Ngày sinh**, **Giới tính**; xem thông tin do Quản trị viên quản lý; đổi **Email** (cần xác thực bằng thư); và đổi mật khẩu.

![Tài khoản của tôi](anh:chung/tai-khoan-cua-toi)

### 9.6. Người dùng thắc mắc "ai đã làm việc này"

Mở **Nhật ký thao tác**, lọc theo **Hành động** hoặc xem trang chi tiết người dùng và mục **Nhật ký thao tác**.

### 9.7. Nhận thư báo của healthchecks.io

Thư có tên việc theo dõi **`exam-site`** nghĩa là **địa chỉ công khai không trả ok** từ 3 phút liền.

1. Mở trang bằng **điện thoại qua 4G**: vào được thì có thể chỉ là chập chờn ngắn; chưa vào được thì sang bước 2.
2. Trên máy chủ chạy `make -C infra prod-preflight` và đọc các dòng nhóm **Hệ thống** (ứng dụng, đường hầm, bộ canh).
3. Đọc `journalctl -u exam-tunnel-watch --since '30 min ago'`: bộ canh ghi lý do từng lượt hỏng và việc nó đã làm.
4. Đối chiếu bảng ở mục 7.7 để biết hỏng ở ứng dụng, đường hầm hay mạng.
5. Khi trang thông lại sẽ có **thư báo đã thông**. Ghi giờ hỏng và giờ thông vào sổ vận hành.

Nếu **không nhận được thư nào** dù trang hỏng, có thể **máy đang tắt hoặc ngủ** (bộ canh cũng ngừng theo): kiểm máy trước.

### 9.8. Người dự thi báo "không vào được" hoặc "mất kết nối"

1. Hỏi **bao nhiêu người** bị: một vài người thường là mạng hoặc máy của họ; **cả phòng** thì kiểm trang bằng điện thoại 4G của bạn.
2. Chỉ một vài người: dặn **không tải lại, không đóng trình duyệt**; câu trả lời được giữ trên máy và tự gửi khi có mạng lại.
3. Cả phòng cùng bị: làm theo mục 7.7 (tìm chỗ hỏng, báo phòng thi, nhờ Người ra đề **Cộng giờ** nếu cần).
4. Một người bị chặn đăng nhập: xem mục 9.3.

## 10. Phụ lục: thuật ngữ

| Thuật ngữ | Ý nghĩa |
|---|---|
| **Nhãn vai trò** | Quyền vào khu của Người ra đề hoặc Người dự thi. |
| **Đơn vị** | Khoa, bộ môn của Người ra đề. |
| **Lời mời** | Thư mời Người ra đề tạo tài khoản, dùng một lần, hạn 7 ngày. |
| **Yêu cầu cấp tài khoản** | Danh sách Người dự thi do Người ra đề gửi, chờ Quản trị viên duyệt. |
| **Chờ kích hoạt** | Tài khoản đã tạo nhưng người dùng chưa đặt mật khẩu qua thư kích hoạt. |
| **Khóa đăng nhập** | Chặn người dùng đăng nhập, thu hồi mọi phiên đang mở. |
| **Chuyển giao** | Giao Chủ đề, Bộ đề nháp, Phiên thi của một Người ra đề cho người khác. |
| **Ủy quyền chấm** | Cho người khác chấm thay chủ Phiên thi khi có sự cố. |
| **Đường hầm** (`cloudflared`) | Đường đưa trang của hệ thống ra Internet qua Cloudflare. Đứt thì cả trang không vào được dù ứng dụng khỏe. |
| **Bộ canh** | Chương trình nhỏ chạy mỗi phút: kiểm địa chỉ công khai, báo thư khi hỏng, tự khởi động lại đường hầm khi kẹt, ghi lịch sử máy ngừng. |
| **Lịch sử máy ngừng** | Các dòng ghi mỗi lần máy tắt, ngủ hoặc mất điện, kèm nguyên nhân và thời lượng (mục 7.4). |
| **`prod-preflight`** | Lệnh kiểm đầy đủ trước Phiên thi; có ✗ thì chưa mở Phiên thi thật. |
| **healthchecks.io** | Dịch vụ ngoài máy nhận tín hiệu "còn sống" của bộ canh và gửi thư cho người vận hành khi hỏng. |
