# Xuất bài làm của Người dự thi

**Trạng thái: `accepted`** (29/11/2026, chủ dự án đồng ý Q560–Q566). **Đã làm xong cả E0–E3** (1/12/2026): E1 và Q566 phát hành ở `0.10.0` (mục 13), E2 Bản in bài làm ở `0.11.0` (mục 14), E3 hướng dẫn, checklist và đo quy mô (mục 15).

Người ra đề cần lưu trữ bài làm sau khi Công bố kết quả. Hiện chỉ xuất được Excel điểm (*Tổng hợp* và *Chi tiết*); [xuất Bộ đề](xuat-bo-de-thiet-ke.md) mục 13 đã để việc in bài làm ra ngoài phạm vi.

Ưu tiên của chủ dự án: nhanh, ít tốn bộ nhớ, tải thẳng về máy, không hiện sai công thức và hình.

## 1. Quyết định đã chốt (29/11/2026)

| Câu | Quyết định |
|---|---|
| Q541 | Chỉ **chủ Phiên thi** xuất. Người được Ủy quyền chấm, Quản trị viên và Người dự thi không xuất được. Người dự thi đã có xem lại bài trên giao diện khi được bật; cho tải tệp sẽ làm lộ câu của ngân hàng |
| Q542 | Mục đích lưu trữ |
| Q543, Q544 | Chỉ xuất **sau Công bố**. Mỗi câu có kết luận đúng, sai hay đúng một phần và điểm; **không có Đáp án đúng** |
| Q545 | Hiện lựa chọn của chính Người dự thi; không đánh dấu đúng sai từng Phương án hay Mệnh đề |
| Q546 | Chỉ Lượt được tính điểm, ghi rõ (ví dụ "lượt 2 trong 3") |
| Q547 | Câu tự luận: bài viết, điểm, nhận xét; không có Hướng dẫn chấm |
| Q548 | Điểm thô, Mức xử lý kèm lý do, điểm sau Mức xử lý, điểm quy đổi; ghi chú khi đã Phúc khảo hoặc Hủy kết quả |
| Q549 | Người không có Lượt thì không có tệp; tệp zip kèm Excel danh sách mọi người (điểm, tên tệp, ai không làm bài) |
| Q550 | Đầu trang: trường, đơn vị, tên Phiên thi, họ tên, Mã định danh, Lớp, Mã đề, giờ nộp, ngày xuất, số trang. Cuối: chỗ ký Người dự thi và Người ra đề. Từng phần bật tắt được khi xuất |
| Q556 | **Hai bản xuất** (mục 2); không chạy trình duyệt trên máy chủ |
| Q557 | Bản đầy đủ in từng người, tối đa **10 người** mỗi lần (thay "cả phòng dạng zip" cho bản này) |
| Q558 | Phiếu kết quả có cột "Đã chọn"; mặc định bật mọi phần |

## 2. Hai bản xuất

| | **Phiếu kết quả** | **Bản in bài làm** |
|---|---|---|
| Dùng để | Lưu điểm cả phòng, cho Người dự thi ký | Lưu trọn bài làm của một người |
| Nội dung câu hỏi | Không | Có (phần dẫn, hình, công thức, mã, Phương án, Mệnh đề) |
| Mỗi câu | Số câu, đã chọn, kết luận, điểm | Như trên kèm nội dung; tự luận có bài viết và nhận xét |
| Chọn người | Một, nhiều hoặc cả phòng | 1 đến 10 |
| Dựng ở đâu | Máy chủ (`pdfkit`) | Trình duyệt người ra đề: **In → Lưu dưới dạng PDF** |
| Tệp | Một PDF (mỗi người bắt đầu trang mới), hoặc zip mỗi người một PDF kèm Excel | Một PDF mỗi lần in |
| Độ dài (đề 40 câu) | 1 trang mỗi người | 11 đến 15 trang mỗi người |

"Đã chọn" ghi: chữ cái Phương án (`B`, `A, C`); chùm đúng sai `a:Đ b:S c:— d:Đ`; tự luận ghi số từ; bỏ trống ghi `—`.

### Tùy chọn hiển thị

Luôn hiện: họ tên, điểm, kết luận và điểm từng câu. Bật tắt được, mặc định bật: đơn vị ở đầu trang; Mã định danh, Lớp, Mã đề; giờ nộp và Lượt; cột "Đã chọn" (Phiếu) hay lựa chọn đã làm (Bản in); bài viết tự luận; nhận xét; Mức xử lý và lý do; chỗ ký Người dự thi; chỗ ký Người ra đề. Bản in thêm công tắc **Gọn** (Phương án ngắn xếp 2 hoặc 4 cột, hình nhỏ hơn; mặc định tắt). Lựa chọn nhớ trên thiết bị (`localStorage`), như hộp Xuất Word.

## 3. Giao diện

Vào từ trang **Kết quả** của Phiên thi, cạnh nút Xuất Excel. Chỉ chủ Phiên thi thấy nút. Chưa Công bố thì nút vô hiệu, kèm dòng "Xuất được sau khi Công bố kết quả".

```text
┌ Xuất bài làm ──────────────────────────────────┐
│ Loại      (•) Phiếu kết quả  ( ) Bản in bài làm│
│ Người     (•) Cả phòng (48 có bài, 2 không)    │
│           ( ) Đã chọn trong bảng (3)           │
│ Tệp       (•) Một tệp PDF  ( ) Zip, mỗi người 1│
│ Đơn vị    [ Khoa ...                         ] │
│ ▸ Phần hiển thị (đang bật hết)                 │
│                        [Hủy]  [Tải Phiếu về]   │
└────────────────────────────────────────────────┘
```

- Chọn **Bản in bài làm** thì ô "Cả phòng" và "Tệp" ẩn; quá 10 người thì nút vô hiệu và nói cần bớt bao nhiêu. Nút chính thành **Mở bản in**.
- Đang tạo tệp: nút hiện trạng thái đang chạy, không bấm lại được; lỗi thì giữ nguyên lựa chọn và nói cách thử lại.
- Bảng Kết quả thêm ô chọn từng người; dùng được bằng bàn phím và trên điện thoại.
- **Trang bản in** (một đường dẫn riêng): thanh trên có "In / Lưu PDF", số người, số trang không đoán trước. Nút in chỉ bật khi phông và mọi hình đã tải xong. Hình lỗi thì liệt kê người và số câu, có nút tải lại; không in ra tệp thiếu hình mà không báo. Thanh này không in ra giấy.
- Tiêu đề trang đặt theo `<mã Phiên thi>-<Mã định danh>` để trình duyệt gợi ý tên tệp.

## 4. Thứ tự câu và Phương án

**Yêu cầu của chủ dự án (29/11/2026):** bản xuất phải chính xác như lúc Người dự thi tham gia Phiên thi, theo Mã đề của họ tại thời điểm làm; xem lại bài cũng phải giống hệt thứ tự câu và hoán vị Phương án đã nhận.

| Thứ đã hiện lúc làm bài | Vì sao còn giữ được đúng | Xem lại hiện nay | Bản xuất |
|---|---|---|---|
| Bộ câu (Mã đề hoặc rút riêng) của Lượt được tính | Bố cục của Lượt không sửa được; Mã đề khóa khi đã có Lượt (trigger) | Đúng | Đúng |
| Thứ tự và số câu | Bố cục của Lượt | Đúng | Đúng |
| Hoán vị Phương án; Mệnh đề không xáo (Q215) | Bố cục của Lượt | Đúng sau lát E0 | Đúng |
| Phần dẫn, Phương án, Mệnh đề, công thức, mã lệnh | Bản chụp `exam_items.snapshot` | Đúng | Đúng |
| Điểm từng câu | Bản chụp | Đúng | Đúng |
| Hình trong câu | Hình đã chụp theo Bộ đề | Đúng sau Q565 (đường ảnh riêng cho Kết quả) | Phải hiện |
| Nhãn Mã đề | Khóa khi đã có Lượt | **Không hiện** (Q566) | Hiện (Q550) |
| Tên và hướng dẫn của Phần, hướng dẫn chung của Bộ đề | Bản chụp | **Không hiện** (Q566) | Hiện (Q566) |

Bài kiểm giữ yêu cầu này: `grading-review-fidelity.int.test.ts` so đề nhận lúc làm bài với màn xem lại (bộ câu, số câu, thứ tự, Phương án, nội dung, điểm) trên Phiên thi nhiều Phần, rút câu, xáo cả câu lẫn Phương án, mỗi người hai Lượt, ở cả Mã đề dùng chung lẫn rút riêng. Khi làm E1, bản xuất dựng đề bằng **cùng hàm với màn làm bài** và được thêm vào bài kiểm này.

Cỡ chữ và kiểu chữ có chân hay không là tùy chọn riêng trên thiết bị của Người dự thi, bản xuất không theo.

### Lỗi thứ tự Phương án ở màn xem lại Kết quả (tái hiện 29/11/2026, sửa ở #201)

Trước khi sửa, màn **xem lại Kết quả** của Người dự thi xếp câu theo thứ tự đã thấy nhưng **Phương án theo thứ tự gốc**: `candidate-result.service.ts` không áp `optionOrder` của Lượt, khác `attempt-view.ts`.

| Kiểm | Kết quả |
|---|---|
| Tích hợp API, bật xáo Phương án, 4 Người dự thi, câu chọn một và chọn nhiều | 7 trong 8 lượt xem lại khác thứ tự lúc thi (lượt còn lại trùng do xáo ra đúng thứ tự gốc) |
| Cùng bài, tắt xáo (đối chứng) | 0 trong 8 |
| Trình duyệt, điện thoại giả lập | Lúc thi "A. Huế" (đã chọn); xem lại thành "B. Huế, Bạn đã chọn" |

- Chỉ xảy ra khi Phiên thi bật **cả** xáo Phương án và cho xem lại đề.
- **Điểm không bị ảnh hưởng:** Câu trả lời lưu theo mã Phương án; dấu "Bạn đã chọn" vẫn đúng nội dung. Đối chiếu chỉ đọc trên prod (1.176 câu trắc nghiệm đã trả lời ở hai Phiên thi đã Công bố): kết luận đã chấm khớp đáp án ở mọi câu.
- Mệnh đề của chùm đúng/sai không xáo (Q215) nên không ảnh hưởng.
- Màn xử lý Phúc khảo của Người ra đề giữ Phương án theo thứ tự gốc; trước đây không cho biết Người dự thi đã thấy chữ cái nào.

**Đã sửa (lát E0):** kết quả của Người dự thi áp `optionOrder` của Lượt được tính, bằng cùng một hàm với lúc làm bài (`inAttemptOrder` ở `@exam/shared`). Màn xử lý Phúc khảo ghi cạnh bài làm "Người dự thi thấy: B" khi khác thứ tự gốc. Giữ bằng bài tích hợp API và bài trình duyệt.

## 5. Máy chủ

### Một mô-đun dựng kết quả

`CandidateResultService.result()` đang tự gom: Lượt được tính, thứ tự đã thấy, điểm từng câu, Mức xử lý, nội dung đã bỏ đáp án. Tách phần đó thành một mô-đun sâu trong `grading`, cả màn Kết quả của Người dự thi lẫn hai bản xuất cùng gọi:

```ts
/** Kết quả Lượt được tính của từng người, theo thứ tự họ đã thấy. Không bao giờ chứa Đáp án đúng hay Hướng dẫn chấm. */
resultsFor(info, userIds, { content: boolean }): Promise<PersonResult[]>
```

Quy tắc "không lộ đáp án" nhờ vậy nằm ở một chỗ. Nội dung câu đi qua `candidateViewOf(…, { showScoringRules: false })` và chỉ đọc bản chụp `exam_items.snapshot`. Khác với Người dự thi, chủ Phiên thi nhận nội dung kể cả khi Phiên thi không bật xem lại đề. Dữ liệu đọc theo nhóm 50 người, không hỏi từng người một.

### Đường API

| Đường | Trả về | Giới hạn |
|---|---|---|
| `POST /api/sessions/:id/results/sheets` `{ userIds?, file: 'pdf' \| 'zip', unit, show }` | Tệp tải về | Cả Danh sách dự thi |
| `POST /api/sessions/:id/results/attempt-prints` `{ userIds }` | JSON cho trang bản in | 1 đến 10 người |
| `GET /api/sessions/:id/try-media/:hình/:cỡ` (đã có) | Hình trong đề cho chủ Phiên thi | |

- Chỉ chủ Phiên thi còn là Người ra đề; người khác, kể cả người được Ủy quyền chấm và Quản trị viên, nhận **404**.
- Chưa Công bố: 409 `NOT_RELEASED`. Người trong `userIds` không có Lượt đã nộp thì bỏ qua (và có trong Excel của zip).
- **Không lưu tệp trên máy chủ**, không migration, không thư viện mới: `pdfkit`, `jszip`, `exceljs` đã có; phông **Be Vietnam Pro** đã nằm ở `apps/api/assets/fonts` (đủ 146/146 chữ cái tiếng Việt).
- Dựng PDF chạy trong tiến trình api đang phục vụ người thi, nên **nhường vòng lặp sau mỗi người** để yêu cầu khác không phải chờ.
- Mỗi lần xuất ghi **Nhật ký thao tác**: `session.export_result_sheets`, `session.export_attempt_prints`, kèm số người và loại tệp; không ghi nội dung.

## 6. Trang bản in: hiển thị đúng

| Rủi ro (đã gặp ở bản thử) | Cách làm |
|---|---|
| Công thức dài hơn khổ giấy làm cắt mép cả tệp | Khung bề rộng cố định bằng vùng in A4; bảng bao ngoài dùng bề rộng cột cố định; đo và thu nhỏ công thức quá rộng (lớp `katex-base`); tự kiểm không còn phần tử tràn |
| Chữ Việt trong công thức | Dùng `@exam/shared/katex` (đã sửa ở bản 0.9.1) |
| Hình tải lười, chưa kịp hiện | Bản in tải hình ngay, chờ `decode()` rồi mới bật nút in |
| Giao diện tối, nền bị bỏ khi in | Trang bản in luôn dùng giao diện sáng; không truyền ý nghĩa chỉ bằng màu nền |
| Không biết trang của ai | Tên và Mã định danh lặp ở đầu mỗi trang; mỗi người bắt đầu trang mới; số trang ở lề dưới |

Mã lệnh tự xuống dòng như trên màn hình. Hỗ trợ **Chrome và Edge**; Firefox và Safari chưa thử, trang bản in ghi rõ.

## 7. Số đo và ngân sách

Số đo bản thử trên máy này, dữ liệu hư cấu 40 câu, **chưa gồm thời gian đọc cơ sở dữ liệu**:

| Việc | Đo được | Ngân sách khi làm thật |
|---|---|---|
| Phiếu 50 người, một PDF | 0,5 giây (0,2 MB) | dưới 2 giây |
| Phiếu 500 người, một PDF | 3,5 giây (1,5 MB) | dưới 10 giây |
| Phiếu 500 người, zip | 21 giây (19 MB) | dưới 40 giây |
| Mở bản in 1 người | dưới 1 giây | dưới 2 giây |
| Bản in 10 người | khoảng 5 giây | dưới 10 giây |
| Dữ liệu bản in 10 người từ api | chưa đo | dưới 500 ms |

Yêu cầu khác của api trong lúc tạo Phiếu 500 người không được chậm quá 300 ms; đo bằng bài kiểm hiệu năng trên bộ dữ liệu quy mô lớn.

Ảnh trong đề được gửi dạng WebP; khi in, trình duyệt lưu không mất dữ liệu nên một ảnh chụp thêm khoảng 0,35 MB. Chưa đổi định dạng ở đợt này; làm sau nếu tệp thật quá nặng.

## 8. Thuật ngữ đề xuất (chưa đưa vào GLOSSARY)

| Thuật ngữ | Tên mã | Nghĩa | Tránh |
|---|---|---|---|
| **Phiếu kết quả** | `ResultSheet` | Tệp một trang cho một Người dự thi: điểm và kết luận từng câu của Lượt được tính, không có nội dung câu | bảng điểm, phiếu điểm |
| **Bản in bài làm** | `AttemptPrint` | Bản lưu trữ đầy đủ Lượt được tính của một Người dự thi, có nội dung câu, không có Đáp án đúng | xuất đề, in đáp án |

## 9. Lát cắt

| Lát | Nội dung | Phụ thuộc |
|---|---|---|
| E0 (xong, #201) | Màn xem lại Kết quả xếp Phương án theo thứ tự đã thấy; màn Phúc khảo ghi chữ cái đã thấy (mục 4) | |
| Q565 (xong, #202) | Hình trong câu hiện khi xem lại: `GET /api/review-media/:Phiên thi/:hình/:cỡ` | E0 |
| E1 | Mô-đun dựng kết quả; Phiếu kết quả; hộp Xuất; Nhật ký thao tác; nhãn Mã đề và Phần ở màn xem lại (Q566) | E0 |
| E2 | API và trang bản in bài làm | E1 |
| E3 | Hướng dẫn Người ra đề, checklist, đo quy mô lớn | E2 |

Mỗi lát một PR, viết bài kiểm trước.

## 10. Chỗ đặt bài kiểm (đồng ý ở Q564)

| Chỗ | Bắt được | Không bắt được |
|---|---|---|
| Tích hợp API (hai đường mới) | Quyền (chủ, người được Ủy quyền, Quản trị viên, Người dự thi), chưa Công bố, đúng người, Lượt được tính, thứ tự đã thấy, **không có trường đáp án nào**, Nhật ký thao tác | Hình thức tệp |
| Đơn vị: dựng Phiếu, đọc lại chữ trong PDF | Đủ nội dung, bật tắt từng phần, tên dài, trên 50 câu sang trang | Đẹp hay xấu (xem mắt) |
| Trình duyệt: hộp Xuất và trang bản in | Không tràn lề, hình đã tải, nút in chỉ bật khi sẵn sàng, tối đa 10 người | Hộp In của hệ điều hành |
| Hiệu năng quy mô lớn | Thời gian xuất và độ trễ yêu cầu khác trong lúc xuất | Máy người ra đề chậm |

## 11. Ngoài phạm vi và rủi ro

- Không có zip tự động các **Bản in bài làm** cho cả phòng; nếu thật cần thì thêm trình duyệt trên máy chủ (bản thử: 500 người khoảng 2 phút, cần 1 GB bộ nhớ, ảnh máy chủ thêm 650 MB).
- Kết quả còn đổi được khi chưa Chốt (Phúc khảo, Đính chính đáp án): tệp đã tải không tự cập nhật (xem Q562).
- Bản in cho thấy nội dung câu hỏi: Người ra đề tự giữ tệp. Muốn cho Người dự thi ký thì dùng Phiếu kết quả.
- Nhật ký ghi lúc **lấy dữ liệu** bản in; hệ thống không biết người dùng có in ra hay không.
- Không có chữ ký số.

## 12. Cần duyệt

29/11/2026: chủ dự án **đồng ý Q560–Q564** theo đề xuất (điều nêu ở Q561 đã kiểm lại, kết quả ở mục 4).

| Câu | Câu hỏi | Đề xuất |
|---|---|---|
| **Q560** | Dùng hai thuật ngữ **Phiếu kết quả** và **Bản in bài làm**? | Có, thêm vào GLOSSARY khi làm E1 |
| **Q561** | Sửa màn xem lại Kết quả để Phương án theo thứ tự đã thấy (E0)? | Có, PR riêng làm trước; nếu thứ tự gốc là cố ý thì bản xuất vẫn theo thứ tự đã thấy |
| **Q562** | Cho xuất khi chưa Chốt, và in dòng "Kết quả tại thời điểm xuất, chưa Chốt"? | Có |
| **Q563** | Tên đơn vị ở đầu trang lấy thế nào? | Điền sẵn Đơn vị của chủ Phiên thi, sửa được trong hộp Xuất, như xuất Word |
| **Q564** | Đồng ý các chỗ đặt bài kiểm (mục 10) và thứ tự lát cắt (mục 9)? | Đồng ý |

### Phát hiện khi làm E0 (chủ dự án đồng ý Q565, Q566 ngày 29/11/2026)

| Câu | Câu hỏi | Đề xuất |
|---|---|---|
| **Q565** | Hình trong câu không hiện khi xem lại: Người dự thi chỉ được tải hình khi Lượt đang làm (Q219), màn xem lại lại gọi đường của Người ra đề nên bị từ chối. Mở thêm quyền? | Thêm đường ảnh cho kết quả: chỉ khi đã Công bố, Phiên thi cho xem lại đề, người hỏi có trong Danh sách, và hình thuộc câu trong bố cục Lượt được tính. PR riêng ngay sau E0 |
| **Q566** | Xem lại và bản xuất có hiện nhãn Mã đề, tên và hướng dẫn của Phần, hướng dẫn chung không? | Có, đúng chỗ như lúc làm bài; làm cùng E1 |

## 13. E1 đã làm (1/12/2026)

Phát hành ở bản `0.10.0` (deploy 1/12/2026). Chưa thử tay trên prod lúc phát hành.

- **Máy chủ:** `grading/person-results.service.ts` (mô-đun dựng kết quả, dùng chung với màn Kết quả của Người dự thi), `result-sheet.ts` (vẽ Phiếu bằng `pdfkit`), `result-sheets.service.ts` (quyền, zip, Excel, Nhật ký thao tác); đường `POST /api/sessions/:id/results/sheets`. Không migration, không thư viện mới.
- **Giao diện:** nút **Xuất Phiếu kết quả** ở trang Kết quả (chỉ chủ Phiên thi; vô hiệu trước Công bố), ô chọn từng người, hộp Xuất nhớ loại tệp và phần hiển thị. Vì chưa có Bản in bài làm nên hộp chưa có mục "Loại" và mang tên Phiếu; E2 đổi thành "Xuất bài làm".
- **Q566:** màn xem lại hiện "Mã đề của bạn", mục "Hướng dẫn làm bài", tên Phần trên mỗi câu và hướng dẫn Phần ở câu đầu của Phần. Bài đối chiếu `grading-review-fidelity.int.test.ts` so cả các phần này với đề đã nhận.
- **Khác thiết kế:** (1) đề trên 22 câu chia bảng hai cột để 40 câu vừa một trang; nếu có câu mà cột "Đã chọn" không đủ chỗ (chùm nhiều Mệnh đề) thì dùng một cột, không cắt chữ; (2) bị Hủy kết quả thì Phiếu luôn ghi, kể cả khi tắt phần Mức xử lý.
- **Số đo** (máy phát triển, 500 người, đề 40 câu chọn một, gồm đọc cơ sở dữ liệu; `result-sheets-bench.int.test.ts`):

| Việc | Đo được | Yêu cầu khác chậm nhất trong lúc đó | Ngân sách |
|---|---|---|---|
| Phiếu 50 người, một PDF | 0,4 giây (0,1 MB) | 105 ms | dưới 2 giây |
| Phiếu 500 người, một PDF | 1,8–2,1 giây (1,1 MB) | 53 ms | dưới 10 giây |
| Phiếu 500 người, zip | 16 giây (11,6 MB) | 185 ms | dưới 40 giây |

## 14. E2 đã làm (1/12/2026)

- **Máy chủ:** `grading/attempt-prints.service.ts`, đường `POST /api/sessions/:id/results/attempt-prints` (1 đến 10 người); phạm vi người dùng chung với Phiếu ở `export-people.service.ts`. Đề dựng bằng **cùng hàm với màn làm bài** (`buildAttemptSections`, qua `GradingSource.papersOf`). Không migration, không thư viện mới.
- **Giao diện:** hộp đổi thành **"Xuất bài làm"** có mục Loại; trang `/examiner/sessions/:id/print` mở ở thẻ mới, không có khung ứng dụng, luôn giao diện sáng. Phần hiển thị và bản **Gọn** nhớ trên thiết bị.
- **Công thức quá rộng:** thu nhỏ tối đa còn 75 %; rộng hơn nữa thì **xuống dòng** giữa các đoạn của công thức (thu nhỏ nữa không đọc được).
- **Khác thiết kế:** tên tệp trình duyệt gợi ý là `ban-in-<tên Phiên thi>-<Mã định danh>` (nhiều người thì bỏ Mã định danh), vì Phiên thi không có "mã Phiên thi" riêng ngoài Mã vào thi; số trang đánh theo cả tệp ("Trang x / y").
- **Số đo** (máy phát triển): dữ liệu 10 người, đề 40 câu: 87 ms (0,26 MB); mở bản in 2 người có hình và công thức: 1,2–1,8 giây. **Chưa đo** mở bản in 10 người đề 40 câu có nhiều hình, và chưa thử in ra giấy; Firefox, Safari chưa thử.

## 15. E3 (1/12/2026): hướng dẫn, checklist, đo quy mô

- **Hướng dẫn Người ra đề:** mục 7.5 "Xuất bài làm" và các dòng mới ở mục 8 (Hỏi đáp).
- **Checklist:** mục "Sau thi" thêm việc lưu trữ bài làm.
- **Phát hành:** E2 ở bản `0.11.0`; chủ dự án đã mở Bản in cho 10 người trên prod, xử lý khá nhanh. Chưa ghi nhận in ra giấy.
- **Số đo đầy đủ** (máy phát triển; đề 40 câu, 8 câu có hình 960 px, nhiều công thức):

| Việc | Đo được | Ngân sách (mục 7) |
|---|---|---|
| Phiếu 50 người, một PDF | 0,4 giây (0,1 MB) | dưới 2 giây |
| Phiếu 500 người, một PDF | 1,8–2,1 giây (1,1 MB) | dưới 10 giây |
| Phiếu 500 người, zip | 16 giây (11,6 MB) | dưới 40 giây |
| Dữ liệu bản in 10 người từ api | 87 ms (0,26 MB) | dưới 500 ms |
| Mở bản in 1 người | 0,9–1,0 giây | dưới 2 giây |
| Mở bản in 10 người | 4,2 giây | dưới 10 giây |
| Trình duyệt tạo PDF 10 người | 6,8 giây; 170 trang; 3,2 MB | chưa đặt ngân sách |

Một người, đề kiểu này, in ra khoảng **17 trang** (bản thử ước 11–15): bật **Gọn** nếu muốn tiết kiệm giấy. Bài đo: `result-sheets-bench.int.test.ts` (`GRADING_BENCH=1`) và `attempt-print-bench.spec.ts` (`PRINT_BENCH=1`; dữ liệu trả thay cho api, hình thật).

**Còn lại, chưa làm:** thử Firefox và Safari; đề có hình chụp nặng (tệp PDF lớn hơn đáng kể, xem mục 7); dựng lại tệp Word hướng dẫn.

