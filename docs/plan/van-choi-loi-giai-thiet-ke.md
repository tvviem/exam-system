# Lời giải cho Câu chọn một trong Ván chơi (G3e, Q590)

> Trạng thái: **accepted** (16/12/2026): chủ dự án đồng ý Q627–Q632 theo đề xuất, làm E1 trước. E1 (ngân hàng) đã merge (#261); E2 (hiện trong Ván chơi) làm ở PR sau; E3 chưa làm. Dựa trên [van-choi-g3-g4.md](van-choi-g3-g4.md) mục 6 và [ADR-0013](../adr/0013-van-choi-he-lo-dap-an.md). Số quyết định: Q627–Q632.

## 1. Mục tiêu và phạm vi

Chủ dự án chọn hoàn chỉnh Ván chơi cho **Câu chọn một có Lời giải** trước, để Chùm đúng/sai (G4c) lại sau.

**Lời giải** là phần giải thích tùy chọn của một Câu hỏi: vì sao Phương án đó đúng, hoặc công thức giải nhanh. Ngay sau **Hé lộ**, Lời giải hiện trên Màn chiếu, trên điện thoại từng Người chơi và trên Bảng điều khiển của Người ra đề, để cả lớp hiểu ngay tại chỗ.

Trong phạm vi:
- nhập và sửa Lời giải ở ngân hàng Câu hỏi (trình soạn và file Excel);
- đi vào bản chụp Bộ đề khi Phát hành;
- hiện sau Hé lộ trong Ván chơi;
- bất biến: không bao giờ đến tay Người dự thi trong Phiên thi.

Ngoài phạm vi (đợt này): Câu chọn nhiều, Chùm đúng/sai, Tự luận (Tự luận đã có "Hướng dẫn chấm" riêng); ảnh trong Lời giải; thống kê "ai mở Lời giải".

## 2. Phát hiện từ mã hiện tại (cắt giảm việc phải làm)

| Phát hiện | Hệ quả |
|---|---|
| `questions.payload` là `jsonb`, Tự luận đã có `payload.rubric` (văn bản có định dạng, tùy chọn) | Thêm `payload.explanation` cùng kiểu: **không cần migration** |
| Phát hành sao nguyên `payload` vào `exam_items.snapshot` ([ADR-0005](../adr/0005-chup-noi-dung-khi-phat-hanh.md)) | Lời giải tự nằm trong bản chụp; không sửa mã Phát hành |
| `candidate-view.ts` và `attempt-view.ts` **xây mới** từ danh sách trường cho phép, không "xóa khóa" (đã ghi trong mã) | Trường mới trong `payload` không lọt ra Người dự thi; vẫn cần ca kiểm thử khóa lại |
| `paper-spec.ts` (Word cho Người dự thi) cũng là danh sách cho phép | Lời giải không vào Đề in; chỉ thêm có chủ ý vào tài liệu Đáp án |
| Mẫu Excel đã có cột tùy chọn "Hướng dẫn chấm" ở sheet Tự luận, đọc bằng `cellToDoc` | Cột "Lời giải" làm theo đúng khuôn này; file cũ thiếu cột vẫn nhập được |
| `stage-view.ts` chỉ đưa `answer` khi `revealed`; `play.service.ts` chỉ đưa `result.key` khi `phase === 'revealed'` | Lời giải đi cùng hai điểm này, cùng điều kiện |

## 3. Các quyết định cần chốt

### Q627. Lưu ở đâu?

| Phương án | Ưu | Nhược |
|---|---|---|
| **A. `payload.explanation` (đề xuất)** | Không migration; đi theo bản chụp; khớp tiền lệ `rubric` | Không lọc/sắp xếp được bằng SQL (không cần) |
| B. Cột riêng `questions.explanation` | Truy vấn trực tiếp | Migration; phải chép thêm vào bản chụp; Excel/nhân bản/chuyển giao đều phải thêm cột |

Đề xuất **A**. Schema: `explanation: richTextSchema.optional()` trong `singleChoicePayload` (đợt này chỉ Chọn một; mở cho Chọn nhiều sau bằng cách thêm vào schema loại đó).

### Q628. Bộ đề đã Phát hành có được bổ sung Lời giải không?

Bản chụp bất biến ([ADR-0005](../adr/0005-chup-noi-dung-khi-phat-hanh.md)), nên **Bộ đề đã Phát hành trước đây không có Lời giải** và việc sửa Câu hỏi trong ngân hàng không làm đổi nó. Muốn có Lời giải: sửa Câu hỏi, **Nhân bản Bộ đề** (đã có), Phát hành bản mới.

| Phương án | Hệ quả |
|---|---|
| **A. Không đụng bản chụp cũ (đề xuất)** | Giữ nguyên bất biến; Người ra đề phải Nhân bản và Phát hành lại Bộ đề muốn dùng Lời giải |
| B. Cho phép ghi đè riêng `explanation` vào bản chụp đã Phát hành | Tiện, nhưng phá bất biến "Lượt làm bài, Chấm, Phúc khảo chỉ đọc bản chụp" và cần ADR mới |

Đề xuất **A**. Giao diện tạo Ván chơi hiện số câu có Lời giải của Bộ đề ("12/20 câu có Lời giải") để Người ra đề biết bản chụp đang dùng có hay không.

### Q629. Ai thấy Lời giải, lúc nào?

- **Chỉ trong Ván chơi, chỉ sau Hé lộ của chính Vòng đó**: Màn chiếu, điện thoại Người chơi, Bảng điều khiển. Cùng điều kiện với Đáp án đúng; trước Hé lộ không response hay tin đẩy nào chứa Lời giải (Lời giải thường nêu luôn đáp án).
- **Không bao giờ** đến Người dự thi trong Phiên thi, kể cả sau Công bố kết quả (trừ khi chủ dự án quyết khác).
- Văn bản bất biến trong AGENTS.md giữ nguyên; thêm một đoạn "Cập nhật" vào ADR-0013: Lời giải chịu cùng ngoại lệ với Đáp án đúng, không phải ngoại lệ mới.
- Nhãn "Đã lộ đáp án" (G4a) không đổi: Hé lộ vẫn là thời điểm lộ.

### Q630. Nội dung và giới hạn

- Văn bản có định dạng như Phần dẫn: đoạn, danh sách, in đậm, **công thức** (`$...$`), **mã lệnh**.
- **Không ảnh** đợt này: `game-media` chỉ kiểm "ảnh thuộc Bộ đề", không kiểm theo Vòng, nên ảnh trong Lời giải có thể xem được trước Hé lộ nếu đoán được mã ảnh. Trình soạn Lời giải tắt nút ảnh; schema từ chối node `image` trong `explanation`.
- Giới hạn **4.000 ký tự** (Phần dẫn 20.000, Phương án 2.000): đủ vài đoạn giải, vừa một màn điện thoại. Hằng `EXPLANATION_MAX_CHARS` ở `@exam/shared`.
- Công thức trong Lời giải tính vào hạn mức `MATH_MAX_PER_QUESTION` của Câu hỏi (thêm đường dẫn `payload.explanation` vào `richTextFieldsOf`).
- Không đưa Lời giải vào `search_text` (tìm kiếm ngân hàng theo Phần dẫn và Phương án như cũ).

### Q631. Excel và Word

- **Excel**: thêm cột tùy chọn **"Lời giải"** vào sheet "Chọn một" của mẫu, kèm ví dụ trong hai dòng mẫu và một dòng ghi chú ở sheet "Hướng dẫn". Khóa cột `explanation` trong bộ đọc; file cũ không có cột vẫn nhập bình thường; cột "Lời giải" ở sheet khác bị bỏ qua. Ô dài quá giới hạn báo lỗi `field_too_long`; công thức/mã lệnh kiểm như Phần dẫn.
- **Word**: **không** vào Đề in cho Người dự thi (danh sách cho phép). Đề xuất đưa vào tài liệu **Đáp án** dành cho Người ra đề, dưới mỗi câu có Lời giải, như phần "Hướng dẫn chấm" của Tự luận. Làm ở lát cuối, tách PR, bỏ được mà không ảnh hưởng phần còn lại.

### Q632. Hiển thị trong Ván chơi

```text
Màn chiếu, sau Hé lộ                 Điện thoại, sau Hé lộ
┌───────────────────────────┐        ┌────────────────────┐
│ Câu 4/10   [Đáp án: C]    │        │ ✔ Bạn đúng +820    │
│ A  B  [C]  D  (thanh đếm) │        │ Bạn đã tiến 3 bậc  │
│ ───────────────────────── │        │ ────────────────── │
│ Lời giải                  │        │ Lời giải           │
│ Tập con của n phần tử ... │        │ Mỗi phần tử có 2.. │
└───────────────────────────┘        └────────────────────┘
```

- Màn chiếu: khung "Lời giải" dưới hàng Phương án, chữ lớn, cuộn được khi dài (mục tiêu đọc xa, có thể bấm gọn lại). Không có Lời giải thì không hiện khung.
- Điện thoại: thẻ "Lời giải" dưới kết quả và thứ hạng, mở sẵn, cuộn trong trang.
- Bảng điều khiển: cùng nội dung ở khung xanh để Người ra đề đọc theo khi giảng. Chỉ sau Hé lộ, dù Bảng điều khiển đã thấy Đáp án đúng từ đầu vòng, để một quy tắc cho cả ba nơi và một ca kiểm thử.
- Màn chiếu hiện Lời giải sau mốc lộ đáp án của Cảnh (không làm lộ trước hoạt họa), có nút "Ẩn Lời giải" để lộ lại Cảnh; mỗi Vòng mở lại ở trạng thái hiện.
- Hộp tạo Ván: mỗi câu có Lời giải mang nhãn "Có Lời giải"; chân hộp báo "n/N câu đã chọn có Lời giải" và nhắc cách thêm khi còn câu chưa có (Q628). Chi tiết Bộ đề đã Phát hành trả `hasExplanation` mỗi câu, đọc từ bản chụp.
- Đạt trợ năng như các màn khác (vùng cuộn có `aria-label`, nhãn không chỉ bằng màu).

## 4. Các lát PR

```text
E1  Ngân hàng: schema + trình soạn + cột Excel + xem Câu hỏi   (chưa động tới Ván chơi)
E2  Ván chơi: GameQuestion.explanation → Màn chiếu, điện thoại, Bảng điều khiển; số câu có Lời giải khi tạo ván
E3  Tài liệu Đáp án Word (tùy chọn)
```

Điểm nối kiểm thử (TDD):
- `question.test.ts`: `explanation` hợp lệ/quá dài/có ảnh; công thức tính vào hạn mức.
- `candidate-view.test.ts`, `attempt-view` (và `paper-spec`): bản xem của Người dự thi **không chứa** `explanation` dù bản chụp có.
- `question-import-file.test.ts`: có cột, thiếu cột, quá dài, sheet khác bỏ qua.
- Tích hợp `live-game`: trước Hé lộ, response Màn chiếu, điện thoại và tin đẩy không chứa Lời giải; sau Hé lộ của Vòng đó có; Vòng sau vẫn không.
- E2E `van-choi`: Lời giải hiện ở Màn chiếu và điện thoại sau Hé lộ.

Không migration; không đổi bảng; Bộ đề cũ chạy bình thường (thiếu `explanation` là không có Lời giải).

## 5. Rủi ro

| Rủi ro | Cách xử lý |
|---|---|
| Lời giải lọt trước Hé lộ vì dùng chung đường với `stem` | Lời giải chỉ nằm trong `GameQuestion` ở nhánh `revealed`, kèm ca tích hợp ở mục 4 |
| Tin đẩy Hé lộ nặng hơn (300 điện thoại × tối đa 4.000 ký tự) | Đã đo 16/12: tin Hé lộ 1,0 → 6,6 KB mỗi điện thoại, p95 Hé lộ 321 → 338 ms (ngưỡng 1 giây); số liệu ở [architecture.md](../architecture.md) |
| Người ra đề tưởng Bộ đề cũ tự có Lời giải | Hộp tạo Ván hiện "n/N câu có Lời giải" (Q628) |

## 6. Việc còn lại để Ván chơi "hoàn chỉnh" cho Câu chọn một

1. **Lời giải** (tài liệu này).
2. ~~**Đóng Vòng chậm**~~ Đã điều tra 16/12: không phải độ trễ của server. Đồng hồ treo tường của máy WSL2 này (dùng chung với prod) nhảy lùi khoảng 1,1 giây mỗi khoảng 32 giây và script đo cũ trộn hai đồng hồ; đóng vòng p95 250 ms. Chi tiết ở [architecture.md](../architecture.md).
3. Chủ dự án kiểm toàn bộ trên production; gắn tag v0.13.0 chỉ khi chủ dự án đồng ý.

Để sau: Chùm đúng/sai (G4c); bảng tổng kết và Excel tách theo đội; "tiến n bậc" theo đội.

## 7. Bảng quyết định đề xuất

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q627 | Lưu ở `payload.explanation` (không migration) hay cột riêng? | Có, `payload.explanation` |
| Q628 | Có cho bổ sung Lời giải vào Bộ đề đã Phát hành không? | Không; Nhân bản + Phát hành lại; hộp tạo Ván hiện "n/N câu có Lời giải" |
| Q629 | Lời giải chỉ sau Hé lộ trong Ván chơi, không bao giờ tới Người dự thi? | Có; ghi vào ADR-0013 |
| Q630 | Nội dung: có công thức và mã, không ảnh, tối đa 4.000 ký tự? | Có |
| Q631 | Excel thêm cột "Lời giải" ở sheet "Chọn một"; Word chỉ vào tài liệu Đáp án (lát E3, tùy chọn)? | Có |
| Q632 | Màn chiếu, điện thoại, Bảng điều khiển hiện như mục 3 (Q632)? | Có |
