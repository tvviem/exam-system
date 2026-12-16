# Kế hoạch Ván chơi G3 và G4: tổng kết, thống kê, loại câu, đội, nhãn đáp án

> Trạng thái: **accepted** (15/12/2026): chủ dự án đồng ý Q621–Q626 theo đề xuất. Dựa trên [van-choi-tai-lop-thiet-ke.md](van-choi-tai-lop-thiet-ke.md) mục 5.3, 5.4, 7, 9 (đã accepted); G1 [van-choi-g1.md](van-choi-g1.md), G2 [van-choi-g2.md](van-choi-g2.md) đã làm xong. Số quyết định tiếp theo: Q633.

## 1. Việc đã có, việc còn lại

| Đã có (G1–G2, G5) | Còn lại |
|---|---|
| Vòng, Lựa chọn tạm, Chốt, Hé lộ, điểm vòng, Màn chiếu, Cảnh | Tổng kết sau ván (Người chơi và Người ra đề) |
| Cột `leaderboard` (tắt / 5 đầu / đầy đủ) và Màn chiếu theo cột này | Hộp chọn mức xếp hạng lúc tạo ván; điện thoại báo "bạn đã tiến n bậc" |
| `live_game_commits` có `changes`, `correct`, `points` | Đường đi của từng người trong một Vòng (để phát lại, đếm đổi ý đúng→sai) |
| Chỉ Câu chọn một | Chùm đúng/sai; Câu chọn nhiều để sau |
| | Chế độ đội; nhãn "Đã lộ đáp án"; cảnh báo khi Phát hành; Lời giải (Q590) |

## 2. Hướng làm: sáu PR nhỏ, mỗi PR chạy được riêng

```text
G3a  API tổng kết + ghi đường đi          (không đổi giao diện)
G3b  Thẻ tổng kết trên điện thoại         (hoạt họa, danh hiệu)
G3c  Bản đồ phân vân + Excel + người cần kèm   (Người ra đề)
G3d  Phát lại dòng suy nghĩ của một câu   (Người ra đề)
G4a  Nhãn "Đã lộ đáp án" + cảnh báo Phát hành  (bảo vệ ngân hàng, ADR-0013)
G4b  Mức xếp hạng khi tạo ván + "tiến n bậc" + Chế độ đội
G4c  Chùm đúng/sai
G3e  Lời giải (Q590)  — thiết kế riêng, xem mục 6
```

Thứ tự gợi ý: **G4a trước** (là biện pháp bảo vệ ngân hàng cam kết trong ADR-0013, nên có trước khi chủ dự án cho giảng viên dùng thật), rồi G3a–G3d, G4b, G4c. Mỗi PR đi qua TDD ở các điểm nối nêu bên dưới.

## 3. G3: tổng kết và thống kê

### 3.1 Dữ liệu cần thêm

Đường đi lúc đóng vòng đã mất (Redis chỉ giữ Lựa chọn tạm hiện tại). Thêm **ghi nhật ký chạm**:

```text
live_game_moves (
  round_id → live_game_rounds ON DELETE CASCADE, user_id → users,
  at_ms int,            -- mili giây kể từ lúc mở vòng (server tính)
  option_id text,       -- Phương án chạm tới
  kind enum('lean','commit')
)  -- INDEX (round_id, at_ms)
```

- Ghi theo lô lúc **đóng vòng** từ danh sách Redis (mỗi chạm `RPUSH` vào `live:{gameId}:m:{ordinal}`, hết hạn 1 giờ như băm hiện có): không thêm truy vấn PostgreSQL vào đường chạm (ngân sách chạm giữ nguyên, ADR-0014).
- Quy mô: 300 người × ~3 chạm × 20 vòng ≈ 18.000 dòng một ván; xóa theo ván (`ON DELETE CASCADE`).
- Ván đã diễn ra trước G3a không có đường đi: Bản đồ phân vân vẫn có (từ `live_game_commits`), phát lại báo "ván này chưa ghi đường đi".

### 3.2 Điểm nối kiểm thử (seam)

- `summarize(commits, moves, rounds)` là hàm thuần: nhận dữ liệu, trả tổng kết (tỷ lệ đúng, đổi ý, thời gian Chốt trung vị, đổi đúng→sai, phương án nhiễu hút nhiều nhất, danh hiệu). Test đơn vị bằng ví dụ tay, không cần DB.
- HTTP: `GET /games/:id/summary` (chỉ chủ ván), `GET /play/:id/summary` (chỉ phần của chính người đó + số liệu cả lớp). Test tích hợp có kiểm bất biến: Người chơi **không** nhận Đáp án đúng của vòng chưa Hé lộ; cả ván chỉ trả sau `ended`.

### 3.3 Màn hình

- **Điện thoại (G3b)**: thẻ lướt "câu chuyện", năm thẻ như mục 7 của thiết kế gốc: Tổng, Danh hiệu, Khoảnh khắc đẹp nhất, Cả lớp, Gợi ý ôn. Số mọc dần và cột mọc lần lượt; tắt hoạt họa khi `prefers-reduced-motion`. Gợi ý ôn mở lại câu và đáp án (đã Hé lộ trong ván nên được xem).
- **Người ra đề (G3c)**: bảng Bản đồ phân vân (mỗi câu một dòng, hàng đầu là câu có tỷ lệ đổi đúng→sai cao), danh sách người đúng dưới 50% (chỉ Người ra đề thấy), nút xuất Excel (cột: họ tên, điểm, số câu đúng, danh hiệu, từng câu đúng/sai).
- **Phát lại (G3d)**: chọn một câu, kéo thanh thời gian; vẽ lại Cảnh bằng bộ vẽ hiện có, đặt nhân vật theo đường đi đã ghi. Không cần máy chủ phát lại: tải đường đi một lần rồi tua trên máy.

### 3.4 Danh hiệu (Q621, đề xuất định nghĩa)

| Danh hiệu | Điều kiện |
|---|---|
| Kiên định | Chốt trong nửa đầu thời gian và đúng, ít nhất 3 lần |
| Dám đổi ý | Có vòng đổi Lựa chọn tạm từ Phương án sai sang đúng rồi Chốt đúng |
| Bền bỉ | Có Chốt (không phải `auto`) ở mọi vòng |
| Tiến bộ | Tỷ lệ đúng nửa sau cao hơn nửa đầu |
| Thám tử | Đúng ở câu cả lớp thấy khó nhất (tỷ lệ đúng thấp nhất) |

Mỗi người nhận ít nhất một: nếu không đạt điều kiện nào thì nhận **"Có mặt"** (đã chơi đến cuối).

## 4. G4: loại câu, xếp hạng, đội, bảo vệ ngân hàng

### 4.1 G4a: nhãn và cảnh báo (ADR-0013 mục "biện pháp")

- Câu hỏi hiện nhãn **"Đã lộ đáp án (n Ván chơi)"** trong ngân hàng, trong bộ chọn câu của Bộ đề và khi chọn câu tạo ván. `n` đếm số ván có `live_game_rounds.revealed_at` khác rỗng với câu đó (qua `exam_items.question_id`); đếm hàng loạt một truy vấn cho cả trang, không N+1.
- Phát hành Bộ đề có câu đã lộ đáp án: hiện cảnh báo trước khi xác nhận, **không chặn**; ghi tên các câu.
- Không đổi dữ liệu mới: chỉ truy vấn thêm và hai chỗ giao diện.

### 4.2 G4b: xếp hạng và đội

> Làm thành hai PR: **G4b1** (hộp chọn mức xếp hạng và "tiến n bậc") và **G4b2** (chế độ đội). G4b1 không đổi dữ liệu: `PlayerState.round.result.rank = {before, now, of}` do hàm thuần `rankMovement` tính (hạng = 1 + số người điểm cao hơn hẳn, đồng điểm đồng hạng); không có khi bảng xếp hạng Tắt. Điện thoại chỉ nhắc "tiến n bậc" khi có tiến, ngược lại chỉ báo "Hạng k/N" và không báo khi ván chỉ có một người.
>
> **G4b2 (đã làm):** migration `0037_doi` (`live_games.teams`, `live_game_players.team`). Người ra đề chọn 2–6 đội lúc tạo ván (Tạo lại giữ số đội). Ở sảnh bấm "Chia N đội" (chia lại được); chưa chia thì tự chia khi bắt đầu câu 1; người vào sau khi đã chia hoặc đã bắt đầu vào đội ít người nhất. Điểm đội = trung bình điểm thành viên (làm tròn); đội rỗng bị bỏ. Ván theo đội: Màn chiếu hiện `teamBoard` thay bảng cá nhân (Bảng điều khiển hiện cả hai); nhân vật tô màu đội (`TEAM_HUES`), tên đội luôn kèm chữ. Dòng "tiến n bậc" trên điện thoại vẫn là hạng cá nhân. Bảng điều khiển và Excel tổng kết chưa tách theo đội (làm sau nếu cần).

- Hộp chọn "Bảng xếp hạng: Tắt / 5 người đầu / Đầy đủ" trong hộp thoại tạo ván; mặc định 5 người đầu. Cột đã có, chỉ thêm ô và tham số.
- Điện thoại: người ngoài nhóm đầu thấy "bạn đã tiến n bậc" sau mỗi Hé lộ (so thứ hạng trước và sau vòng, server tính).
- **Chế độ đội** (Q622): chia 2–6 đội theo màu, điểm đội là **trung bình** điểm thành viên. Đề xuất chia **ngẫu nhiên cân bằng** lúc bắt đầu (Người ra đề bấm "Chia đội"), thêm cột `live_game_players.team smallint NULL` và `live_games.teams smallint NULL`. Màn chiếu hiện bảng điểm đội thay bảng cá nhân; Cảnh tô màu nhân vật theo đội (màu đội ghi đè màu nhân vật, vẫn đủ tương phản).

### 4.3 G4c: Chùm đúng/sai (Q623)

> **G4c1 (API, đã làm):** migration `0038_chum` đổi `item_ids` thành `rounds_plan jsonb` (giữ dữ liệu cũ và thứ tự) và thêm `live_game_rounds.statement`. Tạo ván sinh một Vòng mỗi Mệnh đề (Câu chùm), một Vòng cho Câu chọn một; Câu chọn nhiều và tự luận vẫn bị bỏ qua. Nội dung Vòng đi qua một chỗ (`game-question.ts`): Câu chùm cho `stem` là Phần dẫn, `statement: {index, content}` (chỉ Mệnh đề của Vòng đó), hai Phương án cố định `true` (Đúng) và `false` (Sai); khóa lấy từ `key` của Mệnh đề. Điện thoại và Màn chiếu nhận `question.statement` (khóa vắng với Câu chọn một); Bảng điều khiển nhận `statement: null` hay giá trị. Tổng kết và Excel ghép Phần dẫn với "Mệnh đề a:" và nội dung Mệnh đề. > **G4c2 (giao diện, đã làm):** hộp tạo ván liệt kê cả Câu chùm (nhãn "Câu chùm đúng/sai: n Mệnh đề, mỗi Mệnh đề một Vòng"), footer đếm Vòng ("Đã chọn 1 câu · 2 Vòng · khoảng 1 phút"); chi tiết Bộ đề trả thêm `question.statementCount` (số Mệnh đề trong bản chụp, 0 với loại khác). Điện thoại, Bảng điều khiển và Màn chiếu hiện khung "Mệnh đề a" (`StatementBlock`, nhãn bằng chữ) dưới Phần dẫn, hai Phương án A. Đúng và B. Sai (giữ chữ cái như Câu chọn một để bản đồ phân vân, Excel và "Bạn đã Chốt A" dùng chung). Câu chùm không tính vào "n/N câu có Lời giải" và không có Lời giải (Lời giải chỉ có ở Câu chọn một, Q627).

Mỗi Mệnh đề là một Vòng có hai đảo **Đúng** và **Sai**, Phần dẫn hiện chung. Hiện `live_games.item_ids uuid[]` chỉ chứa mã Câu; Chùm cần "câu + số thứ tự Mệnh đề". Đề xuất:

- Đổi `item_ids` thành `rounds_plan jsonb` dạng `[{itemId, statement?: n}]` bằng migration giữ dữ liệu cũ (`statement` rỗng); `live_game_rounds` thêm `statement smallint NULL`.
- Chấm: đúng 1.000 điểm như Câu chọn một (không dùng thang điểm từng phần của Phiên thi vì mỗi Mệnh đề đã là một Vòng).
- Đọc đáp án từ `exam_items.snapshot` như mọi nơi khác; bất biến giữ nguyên (đáp án của Mệnh đề chỉ rời server sau Hé lộ của chính Vòng đó).
- Giao diện: Màn chiếu và điện thoại hiện Phần dẫn, Mệnh đề (a, b, c, d), hai đảo. Bộ vẽ đã có nhiều đảo, dùng hai.

Câu chọn nhiều: để sau như thiết kế gốc.

## 5. Phạm vi không làm

- Không đổi cách tính Kết quả của Phiên thi; điểm Ván chơi không vào Kết quả.
- Không thêm tài khoản khách (Q585 đã chốt bắt buộc tài khoản).
- Hướng B (Q591) để sau.

## 6. Lời giải (Q590): thiết kế riêng

> Đã thiết kế và được chấp nhận: xem [van-choi-loi-giai-thiet-ke.md](van-choi-loi-giai-thiet-ke.md) (Q627–Q632). Phần dưới là câu hỏi ban đầu.

Đụng mô hình dữ liệu ngân hàng và mẫu nhập Excel nên **không** gộp vào các PR trên. Đề xuất viết tài liệu riêng khi G3b xong, với các câu hỏi cần chốt:

1. Trường `explanation` (rich text, tùy chọn) trên `questions`; có vào `exam_items.snapshot` hay không (cần, vì Ván chơi chỉ đọc bản chụp).
2. Cột "Lời giải" trong mẫu nhập Excel và Word xuất Bộ đề.
3. Lời giải chỉ hiện trong Ván chơi sau Hé lộ; **không** gửi cho Người dự thi trong Phiên thi (bất biến), kể cả sau Công bố kết quả, trừ khi chủ dự án quyết khác.

## 7. Quyết định (đã chốt theo đề xuất)

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q621 | Danh hiệu và định nghĩa (mục 3.4), có danh hiệu "Có mặt" cho người không đạt điều kiện nào? | Như bảng; có "Có mặt" |
| Q622 | Chế độ đội: chia ngẫu nhiên cân bằng lúc bắt đầu, điểm đội là trung bình thành viên? | Có; để Người ra đề chia lại được trước vòng 1 |
| Q623 | Chùm đúng/sai: mỗi Mệnh đề một Vòng 1.000 điểm; đổi `item_ids` sang `rounds_plan jsonb`? | Có |
| Q624 | Ghi đường đi bằng bảng `live_game_moves` (ghi lúc đóng vòng, xóa theo ván)? | Có |
| Q625 | Thứ tự làm: G4a, G3a–G3d, G4b, G4c; Lời giải thiết kế riêng sau G3b? | Có |
| Q626 | Cảnh báo Phát hành câu đã lộ đáp án chỉ cảnh báo, không chặn? | Cảnh báo, không chặn (như ADR-0013) |
