# Ván chơi G1: module `live-game`, Câu chọn một, giao diện đơn giản

> Trạng thái: **accepted** (14/12/2026): chủ dự án đồng ý toàn bộ kế hoạch, Q604–Q609 theo đề xuất. Lát G1 của [van-choi-tai-lop-thiet-ke.md](van-choi-tai-lop-thiet-ke.md) mục 11. Quyết định đã có: Q584–Q595, [ADR-0013](../adr/0013-van-choi-he-lo-dap-an.md), [ADR-0014](../adr/0014-van-choi-tin-day-mang-du-lieu.md). Quyết định mới: Q604–Q609 (mục 6).

## 1. Phạm vi

Có trong G1:

- Người ra đề tạo Ván chơi từ một Bộ đề đã Phát hành của mình. Chỉ lấy Câu chọn một; các Loại khác bị bỏ qua và báo số câu bị bỏ trước khi tạo.
- Mở ván (sinh Mã ván), Người dự thi đăng nhập rồi vào bằng Mã ván. Vào muộn được.
- Vòng: Bắt đầu vòng, Lựa chọn tạm, Chốt, hết giờ thì Chốt thay, +10 giây, Hé lộ, Câu tiếp, Kết thúc ván.
- Điểm vòng theo mục 5.3 (1.000 nếu đúng, thưởng nhanh tối đa 30%, chuỗi đúng tối đa 20%); bảng xếp hạng 5 người đầu.
- Giao diện đơn giản, không Cảnh, không Canvas:
  - Bảng điều khiển ván dạng danh sách: số người theo từng Phương án, ai chưa Chốt, các nút điều nhịp.
  - Điện thoại: câu hỏi, nút Phương án, nút Chốt, kết quả sau Hé lộ.
- Script tải 300 Người chơi giả, đo theo ngân sách mục 8.5.

Để sau: Màn chiếu và Cảnh (G2), tổng kết có hoạt họa và đường đi từng người (G3), Chùm đúng/sai, nhãn Câu đã lộ đáp án, chế độ đội (G4), Tạm dừng, bỏ qua câu.

## 2. Mô hình dữ liệu (migration `0033_van_choi`)

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `live_games` | `id`, `owner_id` → users, `exam_id` → exams, `code` (6 chữ số), `status` (`lobby`, `playing`, `ended`), `settings` JSONB (`roundSeconds` 5–120, mặc định 20; `leaderboard` `off`/`top5`/`full`), `item_ids` uuid[] (danh sách câu đã chọn, theo thứ tự), `created_at`, `started_at`, `ended_at` | Chỉ mục duy nhất một phần trên `code` khi `status <> 'ended'` |
| `live_game_players` | `game_id`, `user_id`, `display_name`, `joined_at` | Khóa chính (`game_id`, `user_id`) |
| `live_game_rounds` | `id`, `game_id`, `ordinal`, `exam_item_id`, `opened_at`, `deadline`, `closed_at`, `revealed_at` | Duy nhất (`game_id`, `ordinal`) |
| `live_game_commits` | `round_id`, `user_id`, `option_id`, `auto` (chốt khi hết giờ), `committed_at`, `changes` (số lần đổi), `correct`, `points` | Khóa chính (`round_id`, `user_id`); `correct`, `points` ghi lúc Hé lộ |

- Lựa chọn tạm ở Redis: băm `live:{gameId}:r:{ordinal}` (người → phương án, số lần đổi), hết hạn 1 giờ (ADR-0002).
- Câu đã lộ đáp án suy ra từ `live_game_rounds.revealed_at`; chưa có cột riêng.
- Nội dung câu đọc từ bản chụp qua cổng `EXAM_CONTENT` hiện có (ADR-0005); `live-game` không đọc bảng của `exam`.
- Chi tiết vào [data-model.md](../data-model.md) trong PR G1a.

## 3. Giao tiếp

REST (`/games`, nguồn sự thật):

| Đường | Ai | Việc |
|---|---|---|
| `POST /games` | Người ra đề | Tạo từ Bộ đề, trả số câu dùng được và bị bỏ |
| `POST /games/:id/open` | chủ ván | Sinh Mã ván, sang `lobby` |
| `POST /games/:id/rounds` | chủ ván | Bắt đầu vòng kế tiếp, server đặt `deadline` |
| `POST /games/:id/rounds/current/extend` | chủ ván | +10 giây |
| `POST /games/:id/rounds/current/reveal` | chủ ván | Đóng vòng nếu chưa đóng, Chốt thay, chấm, Hé lộ |
| `POST /games/:id/end` | chủ ván | Kết thúc |
| `GET /games/:id/host` | chủ ván | Trạng thái Bảng điều khiển |
| `POST /play/join` | Người dự thi | Vào bằng Mã ván |
| `GET /play/:gameId` | Người chơi | Trạng thái vòng của mình (không có đáp án trước Hé lộ) |
| `POST /play/:gameId/commit` | Người chơi | Chốt (dự phòng khi không có kênh đẩy; idempotent) |

Socket.IO (ADR-0014), trên gateway hiện có:

- Lên: `game.lean {round, option}`, `game.commit {round, option}` có xác nhận.
- Xuống: `game.host` (phần thay đổi, gộp 100 ms) cho phòng `game:{id}:host`; `game.state` cho phòng `game:{id}:players` khi đổi pha (mở vòng, hết giờ, Hé lộ). Tin Hé lộ mang đáp án của vòng đó, không mang gì của vòng khác.
- Hết giờ: job hẹn giờ đóng vòng đúng `deadline` (BullMQ có độ trễ), Chốt thay từ Redis vào PostgreSQL.

## 4. Chia PR

| PR | Nội dung | Kiểm thử |
|---|---|---|
| G1a | Migration, module `live-game`, REST: tạo, mở, vào, vòng, Chốt qua REST, hết giờ Chốt thay, Hé lộ, điểm, kết thúc | Kiểm thử tích hợp qua HTTP |
| G1b | Kênh đẩy: Lựa chọn tạm, Chốt qua socket, gộp 100 ms, tin đổi pha; script tải | Kiểm thử tích hợp qua socket thật; script tải |
| G1c | Web: Bảng điều khiển dạng danh sách (`/games/...`), trang Người chơi (`/play`), mục menu | E2E hai trình duyệt (Người ra đề, Người chơi) |

## 5. Điểm kiểm thử (seam)

Kiểm ở biên công khai, không kiểm hàm bên trong:

1. **HTTP của `live-game`** (G1a, kiểm thử tích hợp với PostgreSQL và Redis thật như các `*.int.test.ts` hiện có).
   - Bắt: đúng quyền (chỉ chủ ván điều khiển, chỉ Người chơi đã vào mới thấy), luồng pha, `deadline` do server đặt, Chốt sau hạn bị từ chối, hết giờ Chốt Lựa chọn tạm (đánh dấu `auto`), điểm, **không response nào tới Người chơi chứa đáp án trước Hé lộ**, Mã ván trùng.
   - Bỏ sót: độ trễ thật của kênh đẩy.
2. **Hàm tính điểm vòng thuần** (`roundPoints(correct, elapsedMs, roundMs, streak)`, kiểm thử đơn vị).
   - Bắt: công thức mục 5.3 với các mốc cụ thể.
   - Bỏ sót: việc ghi điểm.
3. **Socket.IO thật** (G1b): một client Người chơi, một client Người ra đề.
   - Bắt: Lựa chọn tạm tới Bảng điều khiển trong nhịp gộp, Lựa chọn tạm sau `deadline` bị từ chối ngay, Chốt có xác nhận sau khi ghi, tin Hé lộ chỉ có đáp án vòng đó.
   - Bỏ sót: giao diện.
4. **E2E trình duyệt** (G1c): một ván hai câu từ đầu đến cuối, Người chơi chạm mà không Chốt và thấy "Hết giờ: đã chốt…".

## 6. Câu hỏi cần quyết

| Mã | Câu hỏi | Đã chốt (theo đề xuất) |
|---|---|---|
| Q604 | Mã ván: 6 chữ số, chỉ duy nhất trong các ván chưa kết thúc? | **Có**; sinh ngẫu nhiên, thử lại khi trùng |
| Q605 | Tên hiển thị của Người chơi lấy từ đâu? | **Tên gọi** (phần cuối họ tên tài khoản), G1 chưa cho tự đặt |
| Q606 | Một Ván chơi chơi được mấy lần? | **Một lần**; muốn chơi lại thì tạo ván mới từ cùng Bộ đề (G1 thêm nút "Tạo lại") |
| Q607 | Ván bị bỏ dở (Người ra đề đóng máy) thì sao? | Worker tự Kết thúc ván không có thao tác sau **3 giờ** |
| Q608 | Ai được tạo Ván chơi? | Mọi **Người ra đề**, từ Bộ đề đã Phát hành của chính mình |
| Q609 | Chia G1 thành ba PR G1a (REST), G1b (kênh đẩy), G1c (web) như mục 4? | **Có**; mỗi PR chờ CI và Thầy đồng ý merge |

## 7. Ghi chú khi làm G1a (15/12/2026)

- Tạo ván sinh Mã ván và vào sảnh luôn; bỏ bước `POST /games/:id/open` riêng (không có trạng thái nào giữa hai bước).
- Thêm `PUT /play/:gameId/lean` (Lựa chọn tạm qua REST): đường dự phòng khi không có kênh đẩy và để kiểm thử tích hợp G1a; G1b thêm đường Socket.IO dùng chung logic.
- Hết giờ: vòng được đóng ở lần đọc hoặc ghi kế tiếp sau `deadline` (Chốt thay trong cùng giao dịch khóa vòng). G1b thêm job hẹn giờ để báo điện thoại đúng lúc.
- Điểm vòng: thưởng nhanh `round(300 × (1 − thời gian chốt / thời gian vòng))`, không âm; chuỗi thêm 50 điểm cho mỗi câu đúng liên tiếp trước đó, tối đa 200. Chốt thay khi hết giờ không có thưởng nhanh.
- Hình minh họa trong Phần dẫn chưa hiện trong Ván chơi; làm cùng giao diện ở G1c.

## 8. Ghi chú khi làm G1b (15/12/2026)

- Cổng socket `LiveGameGateway` nằm trong module `live-game`, dùng chung máy chủ Socket.IO `/ws` và bước bắt tay (cookie, `Origin`) của `RealtimeGateway`; kênh Redis riêng `live-game:events`. Hợp đồng ở `packages/shared/src/live-game.ts`.
- Vào phòng bằng `game.join {gameId, as}` (chủ ván vào phòng Bảng điều khiển, Người chơi đã vào ván vào phòng Người chơi). Lựa chọn tạm và Chốt qua socket dùng chung logic với REST, trả lý do (`ROUND_CLOSED`, `ALREADY_COMMITTED`...) trong xác nhận.
- `game.host` gửi **cả trạng thái** Bảng điều khiển (như `GET /games/:id/host`), chưa gửi phần thay đổi: 300 người khoảng 37 KB mỗi tin, 187 KB mỗi giây, đủ cho Wi-Fi lớp học. Gửi phần thay đổi để sau nếu đo trong lớp thấy cần.
- `game.state` gửi trạng thái **riêng từng Người chơi** (như `GET /play/:gameId`, có Chốt và điểm của mình), dựng một lượt cho cả phòng, khi mở vòng, +10 giây, hết giờ, Hé lộ, kết thúc. Điện thoại không phải hỏi lại REST sau Hé lộ.
- Hết giờ: job `live-game.close-round` xếp với độ trễ tới `deadline` khi mở vòng và khi +10 giây; job tới sớm (vòng vừa được +10 giây) thì không làm gì. Đóng vòng lười của G1a vẫn giữ làm lưới an toàn khi Redis hay worker hỏng.
- Q607: job `live-game.sweep` mỗi 10 phút Kết thúc ván không có thao tác nào (tạo, vào ván, mở, đóng, Hé lộ vòng) trong 3 giờ.
- Script `pnpm -C apps/api load:game`; số đo ở [architecture.md](../architecture.md), mục Ngân sách phản hồi.


## 9. Ghi chú khi làm G1c (15/12/2026)

- Người ra đề: nút **Tạo Ván chơi** ở Bộ đề đã Phát hành (hỏi thời gian mỗi câu 5–120 giây), mục menu **Ván chơi** (`/examiner/games`, thêm `GET /games`: 50 ván mới nhất), Bảng điều khiển `/examiner/games/:id`: Mã ván cỡ lớn, nút điều nhịp, số người theo từng Phương án, ai chưa Chốt, 5 người dẫn đầu sau Hé lộ, danh sách Người chơi; ván đã kết thúc có nút **Tạo lại** (Q606).
- Bảng điều khiển chỉ đánh dấu Đáp án đúng **sau Hé lộ**, dù server có gửi: màn hình này hay được chiếu lên cho cả lớp.
- Người chơi: mục menu **Ván chơi** (`/play`) nhập Mã ván, rồi `/play/:gameId`: chạm Phương án đổi ngay trên máy, gửi Lựa chọn tạm và Chốt qua socket, đứt kênh thì qua REST; hết giờ hiện "Hết giờ: đã chốt phương án B thay bạn."; chạm trễ báo "lần chạm này không được tính".
- Hình minh họa: `GET /api/game-media/:gameId/:id/:cỡ` qua cổng `GAME_MEDIA` (chủ ván hoặc Người chơi đã vào ván, ảnh nằm trong Bộ đề).
- E2E `e2e/van-choi.spec.ts`: hai trình duyệt, vòng 5 giây, đồng hồ thật.

## 10. Tạo ván ở trang Ván chơi, chọn câu theo Chủ đề và tag (15/12/2026)

Góp ý của Thầy sau khi dùng G1c: nút tạo ván nằm ở trang Bộ đề là sai chỗ; ở lớp, mỗi ván chỉ vài câu của một Chủ đề hay nhóm Chủ đề, nên Người ra đề cần biết rõ câu nào lấy từ Chủ đề nào.

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q610 | Tạo ván ở đâu? | Ở trang **Ván chơi** (nút ở đầu trang; trang trống thì nút ở giữa). **Gỡ** nút ở trang Bộ đề. |
| Q611 | Có nhiều Bộ đề thì tìm thế nào? | Bước 1 của hộp thoại: ô tìm theo tên (không dấu cũng được), dùng API danh sách Bộ đề sẵn có với `status=published&q=`; chưa gõ thì hiện 10 Bộ đề mới nhất. API danh sách **không đổi**. |
| Q612 | Lấy câu nào vào ván? | Bước 2: Người ra đề **tự chọn**: các Câu chọn một gom theo **Chủ đề** (thứ tự xuất hiện trong Bộ đề), mỗi Chủ đề có "Chọn cả"; câu đi theo **thứ tự trong Bộ đề**, không xáo, không rút ngẫu nhiên. Mặc định chưa chọn câu nào. |
| Q613 | Có lọc theo tag không? | **Có**, dùng lại bộ lọc tag của Ngân hàng câu hỏi (cùng loại là "hoặc", khác loại là "và"); chỉ hiện tag có trong Bộ đề; "Chọn cả" chỉ chọn câu đang hiện; đổi lọc không bỏ câu đã chọn. |
| Q614 | "Tạo lại" lấy câu nào? | Đúng **các câu và thời gian mỗi câu** của ván cũ: `POST /games/:id/again`. |

API:
- `POST /games` thêm trường tùy chọn `questionIds` (1–500, không trùng). Không nêu thì lấy mọi Câu chọn một như trước. Câu ngoài Bộ đề hay không phải Câu chọn một: 400 `VALIDATION_FAILED` (`questionIds`, `not_playable`).
- Bảng điều khiển: câu hỏi của vòng có thêm `questionId`; web ghi tên Chủ đề cạnh "Câu 3/5", đọc từ chi tiết Bộ đề (`GET /exams/:id`, có sẵn). Màn Người chơi không nhận trường này.
- Hộp thoại đọc danh sách câu, Chủ đề, tag từ `GET /exams/:id` sẵn có: không thêm truy vấn cho chức năng khác.
