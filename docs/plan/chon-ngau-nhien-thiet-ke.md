# Chọn ngẫu nhiên N câu khi thêm vào Bộ đề

**Trạng thái: `accepted`** (05/12/2026, chủ dự án đồng ý Q575–Q583, mục 9). Tiến độ: **B1** và **B2** đã phát hành ở `v0.12.0` (6/12/2026; phần B2 đã làm và checklist thử tay ở mục 10); lỗi nút Back trên Safari iOS (Q583) sửa ở `v0.12.1` (7/12/2026). Đây là phần đầu của lát G3 trong [loc-nhieu-tag-thiet-ke.md](loc-nhieu-tag-thiet-ke.md) (mục 5). **Ma trận đề** (điền bảng, hệ thống chọn cả đề) và trang Quản lý Chủ đề (T2, T3) **chưa làm**.

## 1. Yêu cầu và phạm vi

Trong hộp **Thêm câu hỏi vào Bộ đề**, Người ra đề lọc câu (Chủ đề, Loại, tag, từ khóa), nhập số **N**, hệ thống tick giúp N câu ngẫu nhiên trong số câu đang khớp. Hiện nay phải tick từng câu hoặc "chọn cả trang", mà các trang xếp theo **câu mới sửa trước**, không phải ngẫu nhiên.

Ví dụ dựng đề theo bảng bằng tay:

| Bước | Lọc | Chọn ngẫu nhiên | Đã chọn |
|---|---|---|---|
| 1 | `chương 1` và `nhận biết` | 4 | 4 |
| 2 | `chương 1` và `thông hiểu` | 3 | 7 |
| 3 | `chương 2` và `nhận biết` | 6 | 13 |

Lựa chọn được giữ khi đổi bộ lọc (như hiện nay), nên cộng dồn qua các bước rồi **Thêm vào Phần** một lần.

**Khác Rút câu:** Chọn ngẫu nhiên diễn ra **một lần, lúc soạn**; kết quả là các câu cụ thể nằm trong Bộ đề, mọi người nhận như nhau. **Rút câu** diễn ra theo Phiên thi và cho từng Người dự thi hoặc Mã đề. Hai tính năng dùng chung được.

**Ngoài phạm vi:** ma trận đề; rút theo ma trận cho từng Mã đề; phát hiện câu gần trùng nội dung; cân bằng điểm; lặp lại đúng một lần chọn trước đó.

## 2. Thuật ngữ (đã thêm vào GLOSSARY, Q575)

**Chọn ngẫu nhiên** (`RandomPick`):
Thao tác của Người ra đề để hệ thống tick giúp một số câu bất kỳ trong các câu đang khớp bộ lọc khi thêm câu vào Bộ đề. Chọn một lần lúc soạn; kết quả là các câu cụ thể, Người ra đề xem và bỏ bớt được trước khi thêm.
_Avoid_: Rút câu (khái niệm khác), bốc câu, random, ma trận đề

## 3. Hành vi

1. Câu được chọn lấy từ **mọi câu khớp bộ lọc** (mọi trang), không chỉ trang đang xem. Luôn chỉ câu của người gọi, chưa Lưu trữ.
2. **Không chọn lại** câu đã có trong Bộ đề hoặc đang được tick.
3. N từ 1 đến số chỗ còn lại (Bộ đề tối đa 200 câu, trừ câu đã có và câu đang tick).
4. Kết quả được **tick vào danh sách đã chọn**, chưa vào Bộ đề. Người ra đề xem, bỏ bớt, rồi bấm **Thêm n câu** như hiện nay (Q576).
5. Còn ít hơn N câu khớp thì tick hết số còn lại và nói rõ. Không còn câu nào thì không đổi gì và nói rõ (Q577).
6. Ngay sau mỗi lượt có **Chọn lại** (bỏ lượt vừa rồi và chọn ngẫu nhiên lại N câu; câu của lượt cũ có thể trúng lại) và **Bỏ** (bỏ tick lượt vừa rồi). Đổi bộ lọc hoặc đóng hộp thì hai nút này mất, lựa chọn vẫn giữ (Q578).
7. Từ khóa đang gõ dở (chưa qua nhịp chờ 250 ms) vẫn được tính đúng lúc bấm.

## 4. Giao diện

Nút nằm ở hàng "Chọn cả trang / lật trang". Bấm thì mở một dòng nhập ngay dưới hàng đó, không mở hộp thoại chồng.

```text
☐ Chọn cả 20 câu trên trang này      [⤨ Chọn ngẫu nhiên]      31 câu  ‹ 1/2 ›
  Số câu [ 4    ]  [Chọn]  [×]                                   ← mở khi bấm nút

Đã chọn ngẫu nhiên 4 câu.   [Chọn lại]  [Bỏ]                     ← sau khi chọn
```

- Ô số có nhãn nhìn thấy, bàn phím số trên điện thoại (`inputmode="numeric"`), Enter để chọn, Esc **chỉ đóng dòng nhập**. Sai (trống, 0, quá chỗ) thì báo ngay dưới ô: "Nhập số từ 1 đến n".
- Đang chờ máy chủ: nút khóa, có dấu đang xử lý. Lỗi mạng: giữ nguyên lựa chọn, hiện lỗi; **Chọn lại** chỉ thay lượt cũ khi đã nhận được lượt mới.
- Thông báo kết quả đi qua vùng `aria-live`.
- Điện thoại: khi chưa mở dòng nhập, số câu nhìn thấy trong danh sách không ít hơn trước; vùng bấm ≥ 48 px. *Đổi khi làm B1:* nút chỉ còn **biểu tượng** (nhãn trợ năng "Chọn ngẫu nhiên") và chữ của ô chọn cả trang rút thành **Cả n câu**, vì nút có chữ đẩy phân trang xuống thêm một dòng ở 390 px. Ở 360 px hàng này vốn đã xuống dòng từ trước.

### Xem câu đã chọn (Q579)

Các câu trúng thường nằm rải ở nhiều trang, nên cần một chỗ xem lại. Chữ **Đã chọn n câu** ở chân hộp thành nút; bấm thì vùng danh sách chuyển sang các câu đã chọn:

```text
‹ Về danh sách                                   Đã chọn 13 câu
chương     chương 1: 7 · chương 2: 6
mức độ     nhận biết: 10 · thông hiểu: 3
┌ ☑ Phần dẫn …                                             [Xem] ┐
│   Loại · Chủ đề · tag · điểm                                    │
└─────────────────────────────────────────────────────────────────┘
```

- Bỏ tick để loại câu; **Xem** mở chi tiết như hiện nay.
- Bảng đếm theo tag, gom theo Loại tag, giúp đối chiếu với ma trận của mình. Chỉ đếm **câu đang chọn trong hộp**, không gồm câu đã có trong Bộ đề.
- Phím Back hoặc Esc trở về danh sách, giữ bộ lọc và trang.

## 5. API và mã

### 5.1. API (thêm một đường, không đổi đường cũ)

`POST /api/questions/random` (nhãn Người ra đề, trả 200, không ghi gì, đi qua cổng truy vấn nặng như danh sách câu)

```jsonc
// gửi
{ "count": 4,                         // 1..200
  "excludeIds": ["…"],                // ≤ 200: câu đã có trong Bộ đề và đang tick
  "topicId": "…", "type": "…", "q": "…",
  "tags": ["chương 1", "nhận biết"], "tagMatch": "all" }   // cùng ý nghĩa với GET /api/questions
// nhận
{ "items": [ { "id", "type", "topicId", "topicName", "preview", "tags", "defaultPoints" } ] }  // tối đa count
```

`items` ít hơn `count` nghĩa là đã lấy hết câu còn khớp; không cần trả thêm số đếm. Dùng `POST` vì danh sách loại trừ quá dài cho địa chỉ.

Chọn ở **máy chủ** vì trình duyệt chỉ có một trang kết quả.

### 5.2. Mã

| Mô-đun | Thay đổi |
|---|---|
| `QuestionsService` | tách điều kiện "câu khớp bộ lọc" thành một hàm riêng, `list` và `pickRandom` cùng dùng, để hai đường không lệch nghĩa; `pickRandom` chọn id theo `ORDER BY random() LIMIT n` rồi mới lấy phần tóm tắt |
| `lib/question-selection.ts` (thuần) | thêm lượt mới vào lựa chọn, bỏ hoặc thay một lượt, đếm tag của lựa chọn |
| `question-picker.tsx` | dòng nhập, thông báo lượt, màn "câu đã chọn". Tệp đã dài, nên hai phần mới tách thành thành phần riêng |

**Không đổi bảng, không migration, không lưu** việc câu được chọn bằng cách nào (Q580). Không đụng bất biến: chỉ Người ra đề gọi, trên câu của mình; Bộ đề đã Phát hành không đổi. Không cần ADR (dễ đổi lại).

## 6. Hiệu năng

`ORDER BY random()` phải đọc mọi câu khớp. Ngân sách: dưới **100 ms** ở cỡ thực tế (vài nghìn câu), dưới **500 ms** ở 1.000.000 câu (bằng ngưỡng lọc). Đo bằng `quy-mo-bench` với ba trường hợp: không lọc, lọc một Chủ đề, lọc ba tag. Không đạt ở 1.000.000 thì dừng lại, trình số đo và phương án khác trước khi phát hành.

**Đã đo (05/12/2026, `quy-mo-bench`, mỗi lần chọn 40 câu, p50, một lần chạy):**

| Trường hợp | 100.000 câu | 1.000.000 câu | Ngưỡng |
|---|---|---|---|
| Không lọc | 38 ms | 203 ms | 500 ms |
| Không lọc, loại trừ 200 câu | 44 ms | 260 ms | 500 ms |
| Một Chủ đề | 9 ms | 74 ms | 500 ms |
| Ba tag khớp rộng | 53 ms | 334 ms | 500 ms |
| Tag hiếm | 17 ms | 5 ms | 500 ms |

Ở lần chạy 1.000.000, mục duy nhất trượt là "gợi ý người khi gõ tên rất phổ biến" (662 ms, ngưỡng 500), đã ghi là chưa đạt từ trước và không liên quan đường này. Trên giao diện, từ lúc bấm mở tới lúc thấy câu được tick (ba thao tác) đo 150–210 ms khi chạy riêng, 350–510 ms khi chạy chung nhiều luồng.

## 7. Các lát

| Lát | Nội dung |
|---|---|
| **B1** | API, dòng nhập, tick kết quả, Chọn lại và Bỏ |
| **B2** | Màn "câu đã chọn" và bảng đếm tag |

Mỗi lát một PR; phát hành chung một bản MINOR `0.12.0` (Q582). Chỉ đổi API (thêm) và giao diện; deploy ngoài giờ thi.

## 8. Kiểm thử (đỏ trước, xanh sau)

Ba điểm kiểm (seam) cần xác nhận (Q581): hàm thuần; API qua HTTP với PostgreSQL thật; giao diện Playwright.

| Mã | Tầng | Hành vi |
|---|---|---|
| U-01 | Đơn vị | thêm một lượt không vượt số chỗ, không trùng |
| U-02 | Đơn vị | bỏ và thay đúng lượt vừa rồi, không đụng câu tick tay; câu đã bỏ tick tay không làm hỏng việc bỏ lượt |
| U-03 | Đơn vị | đếm tag theo Loại tag, đúng thứ tự (mức độ từ thấp tới cao) |
| I-01 | API | trả đúng `count` câu, không trùng, mọi câu khớp bộ lọc (Chủ đề, Loại, tag hai chế độ, từ khóa) |
| I-02 | API | không trả câu trong `excludeIds`, câu đã Lưu trữ, câu của người khác |
| I-03 | API | khớp ít hơn `count` thì trả hết; không khớp thì danh sách rỗng |
| I-04 | API | `count` 0 hoặc quá 200, `excludeIds` quá 200 bị từ chối; người không có nhãn Người ra đề bị từ chối |
| I-05 | API | thật sự ngẫu nhiên: nhiều lần chọn 5 trong 30 câu cho ra các bộ khác nhau |
| E-01 | Giao diện | lọc hai tag, chọn 4: đúng 4 câu được tick, có câu ở trang khác; Thêm đưa đúng các câu đó vào đúng Phần |
| E-02 | Giao diện | cộng dồn hai lượt với hai bộ lọc; Chọn lại và Bỏ chỉ đụng lượt cuối |
| E-03 | Giao diện | thiếu câu, không còn câu, số sai, lỗi mạng: thông báo đúng, lựa chọn không mất |
| E-04 | Giao diện | màn câu đã chọn: bảng đếm đúng, bỏ tick cập nhật, Back giữ bộ lọc |
| E-05 | Giao diện | điện thoại 360 px: không tràn ngang, vùng bấm, số câu thấy được; Esc và bàn phím; trợ năng |
| P-01 | Quy mô | ngân sách ở mục 6 |

Cùng PR: cập nhật hướng dẫn Người ra đề (mục soạn Bộ đề, kèm ảnh), checklist thử tay, README.

## 9. Quyết định (chủ dự án đồng ý ngày 05/12/2026)

| Câu | Nội dung | Đã chốt |
|---|---|---|
| Q575 | Thêm thuật ngữ **Chọn ngẫu nhiên** (`RandomPick`) như mục 2? | Có |
| Q576 | Kết quả **chỉ tick**, Người ra đề xem rồi mới Thêm (không đưa thẳng vào Bộ đề)? | Có |
| Q577 | Thiếu câu thì tick hết số còn lại và báo (không từ chối)? | Có |
| Q578 | Có **Chọn lại** và **Bỏ** cho lượt vừa rồi? | Có |
| Q579 | Làm màn **câu đã chọn** kèm bảng đếm tag (lát B2)? | Có, vì không có thì khó kiểm các câu trúng |
| Q580 | Không lưu việc câu được chọn ngẫu nhiên, không đổi cơ sở dữ liệu? | Có |
| Q581 | Đồng ý ba điểm kiểm thử ở mục 8? | Có |
| Q582 | B1 và B2 phát hành chung `0.12.0`? | Có |
| Q583 | Nút Back trên iPhone (Safari iOS) làm rời trang soạn Bộ đề và mất các câu đang chọn dở: sửa **chung cho mọi `Dialog`** (Back = Esc của hộp đang mở) hay chỉ hộp chọn câu? (06/12/2026, sau khi chủ dự án thử trên iPhone) | Chung cho mọi `Dialog`; phát hành `0.12.1` |

## 10. B2 đã làm (06/12/2026)

- **Giao diện:** chữ **Đã chọn n câu** ở chân hộp là nút; màn câu đã chọn gồm **Về danh sách**, bảng đếm theo tag và danh sách. Danh sách chính chỉ bị ẩn nên bộ lọc, trang, chỗ đang cuộn và hai nút **Chọn lại**, **Bỏ** còn nguyên khi trở về.
- **Mã:** `question-chosen-review.tsx` (mới), `question-picker-row.tsx` (dòng câu hỏi dùng chung cho hai danh sách), `tagTally` trong `lib/question-selection.ts`. Không đổi API, không đổi cơ sở dữ liệu.
- **Khác hoặc rõ thêm so với mục 4:**
  1. Đầu màn ghi **Các câu đã chọn**; số câu chỉ hiện ở chân hộp, không lặp lại.
  2. Câu vừa bỏ tick **vẫn ở lại danh sách** đến khi rời màn, để lỡ tay thì tick lại.
  3. Máy tính vẫn thấy cột lọc: đổi bộ lọc thì tự trở về danh sách để thấy kết quả.
  4. Tag dạng `loại: giá trị` chỉ hiện giá trị dưới tên loại; tag không thuộc loại nào gom ở **tag khác**, nhiều câu đứng trước.
  5. Điện thoại: nút bỏ chọn ở chân hộp rút chữ thành **Bỏ chọn** (nhãn trợ năng vẫn là "Bỏ chọn tất cả"). Nhờ vậy chân hộp không cao hơn trước (390 và 360 px).
- **Đo được** (máy phát triển, 10 câu đã chọn): mở màn câu đã chọn 80–135 ms; chọn ngẫu nhiên 150–240 ms.

### Checklist thử tay (bản `0.12.0`, nút Back sửa ở `0.12.1`)

Làm trên một Bộ đề nháp.

- [ ] Máy tính: lọc hai tag, **Chọn ngẫu nhiên** 4 câu; **Chọn lại**; **Bỏ**.
- [ ] Máy tính: lọc lần lượt vài bộ lọc cho đủ bảng phân bổ, bấm **Đã chọn n câu**, đối chiếu số câu theo tag.
- [ ] Màn câu đã chọn: bỏ tick một câu rồi tick lại; **Xem** chi tiết; **Esc** về đúng bộ lọc và trang.
- [ ] Điện thoại thật: **nút Back của máy** ở màn câu đã chọn trở về danh sách, không đóng hộp. Bản `0.12.0` lỗi trên Safari iOS (rời trang, mất câu đã tick; Q583); đã sửa và đang chạy ở `0.12.1` (7/12/2026), **thử lại trên iPhone chưa**.
- [ ] Điện thoại thật: ô **Số câu** hiện bàn phím số; chân hộp không che danh sách.
- [ ] **Thêm n câu** đưa đúng các câu vào đúng Phần.

