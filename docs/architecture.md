# Kiến trúc hệ thống

> Trạng thái: **đã duyệt và đang chạy thật** (bản 0.5.2, 24/11/2026); phần phát triển sau bản 0.1 (Xuất Bộ đề, Rút câu theo Phần, Mã đề của Phiên thi) có thiết kế riêng ở [plan/](plan) và được tóm tắt ở mục 5. Thuật ngữ theo [GLOSSARY.md](../GLOSSARY.md). Các quyết định khó đảo ngược nằm trong [docs/adr](./adr).

## 1. Yêu cầu định hướng thiết kế

| Yêu cầu | Con số / ràng buộc |
|---|---|
| Tổng Người dùng | ~2.000 |
| Người dự thi đồng thời | 200–300 trong một Phiên thi; khi bắt đầu, có thể tất cả cùng bấm trong vòng ~1 phút |
| Thiết bị | Điện thoại là ưu tiên số 1; máy tính đứng thứ 2 |
| Hình thức thi | Chủ yếu tập trung tại lớp hoặc phòng máy, mạng Wi-Fi dùng chung có thể chập chờn |
| Triển khai | Podman pod trên WSL Ubuntu (giai đoạn 1), sau đó chuyển sang VPS; CI/CD bằng GitHub Actions |
| Nguyên tắc vàng | **Không bao giờ mất Câu trả lời**; server là nguồn sự thật duy nhất về thời gian và điểm |

## 2. Sơ đồ tổng thể

```
           ┌──────────── Điện thoại / Máy tính (PWA) ─────────────┐
           │ React SPA · Service Worker · IndexedDB (hàng đợi lưu)│
           └───────────────┬───────────────────────┬──────────────┘
                     HTTPS │ REST (JSON)           │ WSS (Socket.IO)
                           ▼                       ▼
                 ┌──────── Cloudflare (TLS, cache static) ────────┐
                 └───────────────────────┬────────────────────────┘
                                         │ Cloudflare Tunnel (cloudflared trên WSL)
═════════════════ Podman pod `prod-exam` ▼ (mạng chung localhost) ═════════════════
   ┌───────────────────────────────────────────────┐
   │ web: nginx  :80  → host :8180                 │  SPA tĩnh · /api, /ws → api
   │                                               │  /media → X-Accel-Redirect
   └──────────────────────┬────────────────────────┘
                 ┌────────▼─────────┐
                 │ api: NestJS :3000│  modular monolith (HTTP + WebSocket)
                 └──┬─────┬──────┬──┘
                    │     │      │
                    │     │  ┌───▼────────┐
                    │     │  │ redis :6379│  phiên đăng nhập · rate-limit · BullMQ
                    │     │  └───▲────────┘  Socket.IO adapter · presence · cache Bộ đề
                    │     │      │
                    │     │  ┌───┴────────┐
                    │     │  │ worker     │  tự Nộp bài · xử lý ảnh · import Excel
                    │     │  └───┬────────┘  Gửi thư · Chốt kết quả
                    ▼     ▼      ▼
   ┌──────────────────────┐   ┌────────────────────────┐
   │ postgres :5432       │   │ volume `exam_media`    │  ảnh gốc + biến thể WebP
   │ → host 127.0.0.1:5436│   │ (mount vào api, worker,│
   │ volume `exam_pgdata` │   │  web)                  │
   └──────────────────────┘   └────────────────────────┘
```

## 3. Công nghệ (đã duyệt)

| Lớp | Lựa chọn | Lý do |
|---|---|---|
| Ngôn ngữ | **TypeScript** cả frontend lẫn backend | Một ngôn ngữ; schema Zod dùng chung cho Câu hỏi và Câu trả lời ([ADR-0003](./adr/0003-modular-monolith-typescript.md)) |
| Runtime | Node.js LTS (24.x) | Ổn định, tối ưu cho tác vụ I/O |
| Backend | **NestJS 12** (adapter Fastify) | Chia module theo nghiệp vụ, có sẵn DI, guard và interceptor cho phân quyền. Đây là NestJS, framework backend, không phải Next.js (Next.js đã bị loại ở [ADR-0003](./adr/0003-modular-monolith-typescript.md)). Gói NestJS 12 chỉ có ESM; api biên dịch ra CommonJS và nạp các gói này qua `require(esm)` của Node 24 |
| Truy cập DB | **Drizzle ORM** + node-postgres | Gần với SQL, hỗ trợ tốt JSONB và partial index; migration sinh dạng file SQL dễ review |
| CSDL | **PostgreSQL 17/18** (managed) | [ADR-0001](./adr/0001-postgresql-la-noi-luu-tru-goc.md) |
| Cache / hàng đợi | **Redis 7+** + **BullMQ** | [ADR-0002](./adr/0002-redis-chi-chua-du-lieu-tam.md) |
| Thời gian thực | **Socket.IO** + Redis adapter | Đẩy thông báo cộng giờ hoặc buộc Nộp bài; theo dõi Phiên thi; tự kết nối lại khi rớt mạng |
| Frontend | **React 19 + Vite**, TanStack Router + Query, Tailwind CSS | SPA nhẹ, tách code theo route; giao diện thiết kế cho điện thoại trước |
| PWA | vite-plugin-pwa (Workbox) | Cài lên màn hình chính, cache vỏ ứng dụng, chịu được mạng chập chờn |
| Soạn nội dung | TipTap (rich text) + **MathLive** (soạn công thức trực quan, có bàn phím toán ảo) + KaTeX (hiển thị) | Công thức lưu dạng LaTeX trong node riêng của TipTap; mã lệnh là khối mã và mã trong dòng, một bộ dựng hiển thị chung cho mọi màn và bộ xuất Word riêng ([thiết kế](plan/ma-lenh-trong-cau-hoi-thiet-ke.md)). Trang làm bài chỉ tải KaTeX (nhẹ); MathLive chỉ tải ở trang soạn câu hỏi |
| Excel | ExcelJS (trong worker) | Nhập câu hỏi theo mẫu, nhập Yêu cầu cấp tài khoản, xuất Kết quả |
| Ngôn ngữ giao diện | i18next | Giai đoạn 1 chỉ có tiếng Việt; chuỗi giao diện tách ra file |
| Ảnh | sharp (trong worker) + lưu trên volume | Tạo biến thể WebP 480/960/1600 px để điện thoại tải nhanh. Việc lưu file nằm sau một interface `MediaStore`, hiện dùng filesystem, sau này đổi sang S3/R2 mà không sửa nghiệp vụ ([ADR-0006](./adr/0006-podman-pod-tren-wsl-qua-cloudflare-tunnel.md)) |
| Mật khẩu | Argon2id | Chuẩn OWASP hiện hành |
| Kiểm thử | Vitest, Playwright (gồm cả kích thước màn hình điện thoại) | Integration test dùng Postgres + Redis thật trong pod (`dev-exam` trên máy, `ci-exam` trên CI), nhưng trên database `exam_test` và Redis DB 15 riêng, được làm sạch mỗi lần chạy, nên không đụng dữ liệu demo |
| Quan sát | pino (log JSON), OpenTelemetry, Sentry | |

## 4. Module backend

```
apps/api/src/modules/
  identity/      Người dùng, vai trò, đăng nhập, phiên, Khóa đăng nhập, Xóa người dùng, lịch sử đăng nhập
  audit/         nhật ký thao tác (chỉ ghi thêm)
  notifications/ thông báo trong ứng dụng (chuông); module khác gọi NotificationsService để gửi
  mail/          hàng đợi thư bền (`email_outbox`), hạn mức, xoay vòng giữa Người ra đề, thử lại, mẫu thư và MIME, bộ vận chuyển SMTP (ADR-0009, PR 7b); module khác chỉ gọi `MailService.enqueue`
  backup/        màn hình "Sao lưu" chỉ đọc cho Quản trị viên, bảng backup_runs (do script sao lưu ghi), job `backup.check` báo chuông (Q362–Q366)
  question-bank/ Chủ đề, Câu hỏi, Hình minh họa
  exam/          Bộ đề, Phần, Phát hành (tạo bản chụp)
  session/       Phiên thi, Danh sách dự thi, Khung giờ, thiết lập
  attempt/       bắt đầu Lượt làm bài, xáo trộn, lưu Câu trả lời, Nộp bài, đồng hồ
  grading/       chấm tự động, chấm Câu tự luận, Công bố kết quả, Phúc khảo, Chốt kết quả
  realtime/      gateway Socket.IO (presence, theo dõi, đẩy sự kiện)
```

Quy tắc: một module chỉ gọi module khác qua service công khai của module đó, không đọc trực tiếp bảng của module khác. Module `attempt` và `grading` chỉ đọc bản chụp trong `exam_items` ([ADR-0005](./adr/0005-chup-noi-dung-khi-phat-hanh.md)).

**Cổng giữa các module** (đặt ở `apps/api/src/common/`, nối ở các module `*-wiring.module.ts`): bên cần dữ liệu khai báo một interface nghiệp vụ nhỏ, bên sở hữu dữ liệu cài đặt, nên hai module không import nhau. Đã có: `EXAM_USAGE`, `OWNED_CONTENT`, `SESSION_USAGE`, `EXAM_CATALOG` (`session` hỏi `exam`), `CANDIDATE_DIRECTORY` (`session` hỏi `identity`), `SESSION_ENTRY` (`attempt` hỏi `session`: được vào Phiên thi nào, theo thiết lập nào), `EXAM_CONTENT` (`attempt` hỏi `exam`: chỉ đọc bản chụp), `SESSION_ATTEMPTS` (`session` hỏi `attempt`: đã có Lượt chưa, đóng Lượt khi Hủy, thiết bị), `CANDIDATE_MEDIA` (`question-bank` hỏi `attempt`: được xem ảnh của đề không), `USER_DEACTIVATION_HOOKS` (`identity` báo `attempt` khi Khóa hoặc Xóa người dùng), `ANSWER_EXPOSURE` (`question-bank` và `exam` hỏi `live-game`: câu nào đã Hé lộ đáp án ở bao nhiêu Ván chơi, ADR-0013). Cổng đặt theo việc cần làm (một lần gọi trả đủ thứ bên dùng cần), không theo từng bảng.

**Giới hạn truy vấn nặng đồng thời** (`common/heavy-query-gate.ts`, [plan/quy-mo-lon-thiet-ke.md](plan/quy-mo-lon-thiet-ke.md) mục 6.2). API danh sách và tìm kiếm có thể chậm (Câu hỏi, Chủ đề, Người dùng, gợi ý người khi lập Danh sách dự thi, Lịch sử đăng nhập, Nhật ký thao tác) đánh dấu `@HeavyQuery(nhóm)`: mỗi người tối đa 1 trang đang chạy (Câu hỏi 2), tổng 3 trang trên một tiến trình api, phần còn lại xếp hàng (20 mỗi người, chờ 10 giây) rồi trả `SERVER_BUSY`. Nhờ vậy pool kết nối luôn còn chỗ cho đường làm bài. API danh sách mới có thể chậm thì thêm đánh dấu này; đường của Người dự thi **không** bao giờ đi qua cổng.

**Danh sách lớn đếm có chặn** (`common/pagination.ts` `paginateCapped`, `LIST_TOTAL_CAP` = 10.000). Câu hỏi, Người dùng, Lịch sử đăng nhập, Nhật ký thao tác chỉ đếm tới 10.000, trả thêm `totalCapped`, không trả dòng nào sau mức đó; giao diện ghi "hơn 10.000" và gợi ý lọc. Số câu theo Chủ đề vẫn chính xác.

**Job theo lịch** (`queue/`): lần chạy xong bị xóa ngay khỏi Redis, lần lỗi giữ tối đa 500 bản ghi; worker khởi động thì dọn bản ghi đã xong còn tồn. Trạng thái nghiệp vụ luôn nằm ở PostgreSQL.

**Module `mail` (PR 7b).** Giao diện nhỏ: `enqueue`, `enqueueMany`, `enqueueWithCooldown` (giới hạn gửi lại), `sendTest`, và vài truy vấn chỉ đọc (`counts`, `get`). Hạn mức, làn khẩn và hàng loạt, xoay vòng giữa người xếp thư, warm-up, thử lại, khôi phục việc kẹt, ngắt mạch khi sai đăng nhập SMTP, che bí mật đều nằm **bên trong**. Hai đường nối thật: `MAIL_TRANSPORT` (hai adapter chính `SmtpTransport` và bản giả của test, cộng `ConsoleTransport` chỉ cho dev; giá trị `null` là chế độ không gửi) và `MESSAGE_BUILDER` (do `identity` cài ở PR 7c để sinh mã lúc gửi; `mail` chỉ nhận dữ liệu như họ tên, liên kết, hạn rồi tự dựng thư, nên `mail` không biết gì về mã hay người dùng và không vòng phụ thuộc với `identity`). Cổng `MAIL_PAUSE` (chờ giữa hai thư) để test tua đồng hồ giả thay vì chờ thật. Hàm chọn thư kế tiếp `planBatch` là hàm thuần không chạm cơ sở dữ liệu. Cấu hình và vận hành: [ops/gui-thu.md](ops/gui-thu.md). **`AuthLinks` (PR 7c-1, trong `identity`).** Giao diện: `issue`, `status` (chỉ đọc, không tiêu mã), `consume` (đặt mật khẩu); kết quả có kiểu `ok`, `expired`, `used`, `replaced`, `blocked`, `unknown`, `policy`. Băm, hạn, một lần dùng (kể cả hai lần đồng thời), vô hiệu mã cũ, thu hồi phiên, nhật ký nằm bên trong. `AuthLinksMessageBuilder` của `identity` tự đăng ký vào `MessageBuilderRegistry` của `mail` lúc khởi động và sinh mã **lúc gửi**, nên `mail` không import `identity` (không vòng phụ thuộc). `AccountRecoveryService` quyết ai nhận thư (Hoạt động có email đã xác thực nhận thư đặt lại; Chờ kích hoạt nhận thư kích hoạt; Khóa, Xóa, email chưa xác thực không nhận gì) và luôn trả cùng một câu; `RecoveryRateLimiter` (Redis, theo `Clock`) giới hạn 3 yêu cầu mỗi giờ và cách nhau 60 giây cho mỗi người, 20 mỗi giờ cho mỗi IP. API công khai `POST /api/auth/forgot-password`, `links/status`, `links/consume`; mã đi trong thân POST. Web: `/forgot-password`, `/activate#<mã>`, `/reset-password#<mã>`; mã ở mảnh `#` (không gửi lên máy chủ, không vào log) và bị xóa khỏi thanh địa chỉ sau khi đọc. **Đổi và xác thực email, Lời mời gửi thư (PR 7c-2b).** `AccountEmailService` (cần mật khẩu hiện tại, không trùng email chưa Xóa, 3 lần mỗi giờ và 60 giây) xếp thư `email_change` tới địa chỉ MỚI; `AuthLinks.confirmEmail` chỉ đổi email khi bấm liên kết (kiểm trùng lần nữa lúc bấm) và đánh dấu đã xác thực; `AccountRecoveryService.confirmEmail` gửi thư `email_changed_notice` tới email cũ (không liên kết, địa chỉ mới che bớt). Lời mời: `InvitationsService` chỉ xếp thư (`context: { invitationId }`), còn **mã được sinh lúc gửi** trong `AuthLinksMessageBuilder` (hạn 7 ngày tính từ lúc gửi); Tạo lại làm liên kết cũ chết ngay, Thu hồi hủy thư đang chờ qua `MailService.cancelPending`. API Lời mời đổi sang `POST /api/invitations/preview` và `accept` (mã trong thân), trang `/invite#<mã>`; `/invite/<mã>` kiểu cũ báo không dùng được. Web: mục Email ở trang Tài khoản, trang `/verify-email#<mã>` (xác nhận bằng nút bấm để trình quét liên kết không vô tình xác nhận thay người dùng). Test kiến trúc `src/architecture.test.ts` cấm `session` và `attempt` import bảng của module khác; các cặp nợ cũ nằm trong danh sách cố định ở đầu file đó. Quyết định: [slice-4.md Q223, Q228](./plan/slice-4.md).

## 5. Các luồng nghiệp vụ quan trọng

### 5.1 Bắt đầu Lượt làm bài
0. Trên điện thoại: đăng nhập → nhập **Mã vào thi** do Người ra đề công bố tại lớp → hệ thống tìm Phiên thi tương ứng. Sai mã quá 5 lần trong 10 phút thì bị chặn tạm thời (đếm trước khi kiểm mã, nên gửi dồn không vượt được); mỗi người tối đa 20 lần nhập mã, đúng hay sai, trong 10 phút. Mã tự đặt từ 6 đến 12 ký tự.
1. Kiểm tra: người dùng có trong Danh sách dự thi, đang trong Khung giờ, còn lượt làm bài.
2. Tạo `attempt` với `seed` ngẫu nhiên. Sinh thứ tự Câu hỏi trong từng Phần và thứ tự Phương án, lưu vào `attempt.layout`. Thứ tự này **cố định suốt Lượt làm bài**.
   - **Mã đề của Phiên thi (docs/plan/ma-de-phien-thi-thiet-ke.md):** Phiên thi `shared` không rút lại cho từng người: bộ câu của Mã đề đã **rút một lần khi lưu Phiên thi** và lưu ở `session_variant_items`. Bước này lấy Mã đề của người trong `session_roster.variant_id` (người chưa có Mã đề, hiếm, nhận Mã đề ít người nhất trong cùng giao dịch, khóa tư vấn khi có nhiều Mã đề), chỉ xáo thứ tự trên bộ câu đó và ghi `attempts.variant_id` (bất biến). Phiên thi `per_candidate` giữ nguyên cách rút riêng bên dưới.
   - **Rút câu theo Phần (Q438):** nếu Phần có tỷ lệ rút dưới 100 %, bước này chọn trước `k` câu của Phần (`k` = tỷ lệ hiệu lực × số câu, làm tròn nửa lên, tối thiểu 1 nếu tỷ lệ lớn hơn 0) rồi mới xáo thứ tự. Tỷ lệ hiệu lực = ghi đè của Phiên thi, rồi mặc định của Bộ đề, rồi 100 % (`effectiveDrawPercents`). Việc chọn dùng luồng ngẫu nhiên **riêng**, hạt giống băm từ mã Phiên thi, mã người và mã Phần (không phải `seed` của Lượt): cùng một người ra cùng một bộ câu ở mọi Lượt, không cần bảng lưu riêng, còn thứ tự xáo vẫn theo `seed` của Lượt. `layout` chỉ chứa các câu đã rút, và `saveResponses` chỉ nhận câu trong `layout`. Không cấu hình hoặc 100 % thì kết quả giống hệt trước khi có Rút câu.
3. `deadline = min(started_at + duration, window_close_at) + extension`. Server lưu giá trị này; client chỉ hiển thị.
4. Đặt job BullMQ có độ trễ để tự Nộp bài tại `deadline + grace` (mặc định 30 giây).
5. Trả về nội dung đã lọc **không có Đáp án đúng**, theo thứ tự trong `layout`, kèm URL ảnh có chữ ký hết hạn sau 2 giờ.

### 5.2 Lưu Câu trả lời
- Client lưu ngay khi người dùng chọn. Với Câu tự luận, client debounce 2 giây rồi lưu.
- Gửi `PUT /attempts/:id/responses/:itemId { value, clientSeq }`.
- Server upsert, chỉ nhận khi `clientSeq` lớn hơn giá trị đang lưu (chống ghi đè dữ liệu cũ). Từ chối nếu đã quá `deadline + grace`.
- Mất mạng: Câu trả lời nằm trong hàng đợi IndexedDB (cùng bản sao đề, nên tải lại trang vẫn làm tiếp được) và được gửi lại khi có mạng. Giao diện hiển thị trạng thái "Đã lưu ✓" hoặc "Đang chờ mạng…".

### 5.3 Nộp bài
- Nộp bài là idempotent (gửi nhiều lần cho cùng kết quả), dùng khóa Redis chống bấm đúp.
- Chấm tự động các câu có Đáp án đúng chạy **ở nền** sau commit của mọi đường nộp (hook sau commit báo job BullMQ `grading.autograde`, kèm job quét `grading.sweep` mỗi 5 giây bắt Lượt chưa chấm: quét nhanh 15 phút gần nhất, mỗi phút một lần quét sâu 24 giờ; Q286), không nằm trong request Nộp bài. Câu tự luận có nội dung chuyển sang "chờ chấm"; câu tự luận bỏ trống tự được 0 điểm (Q288).
- Khi tới hạn mà client chưa gửi phần còn trong hàng đợi, server Nộp bài với những gì đã nhận.

### 5.4 Theo dõi Phiên thi (màn hình của Người ra đề)
- Người dự thi gửi **heartbeat** `POST /take/attempts/:id/heartbeat` mỗi 15 giây (Q213); Redis (`presence:{sessionId}`) giữ lần báo gần nhất, "mất kết nối" suy ra khi đọc (quá 45 giây). Response mang hạn hiện tại, trạng thái, thiết bị còn hợp lệ không và thông báo mới (Cộng giờ, Cảnh cáo) nên mọi thay đổi đến Người dự thi trong tối đa 15 giây dù không có kênh đẩy. **Kênh đẩy Socket.IO** (`/ws`, PR 4d-3) chỉ là phần tăng tốc: hỏng thì hệ thống vẫn đúng. Tin đẩy không mang dữ liệu, chỉ bảo trình duyệt hỏi lại REST: `attempt.nudge` cho Người dự thi (gửi heartbeat ngay) và `monitor.changed` cho Người ra đề (tải lại ảnh chụp, gộp tối đa một tin mỗi 2 giây). Bắt tay xác thực cookie `exam_sid` và kiểm `Origin`; vào phòng chỉ khi có quyền (chủ Phiên thi; Người dự thi đúng Lượt và đúng thiết bị). Nguồn tin là kênh Redis `realtime:events` nên api và worker (job quét tự nộp) đều báo được và nhiều bản api vẫn đúng; các module báo sau khi giao dịch xác nhận qua cổng `REALTIME_NOTIFIER`. Ván chơi là ngoại lệ: tin đẩy mang Lựa chọn tạm và Chốt ([ADR-0014](./adr/0014-van-choi-tin-day-mang-du-lieu.md)). Module `live-game` có cổng socket riêng (`LiveGameGateway`) trên cùng máy chủ `/ws` và cùng bước bắt tay; nguồn tin là kênh Redis `live-game:events`; job `live-game.close-round` (BullMQ có độ trễ) đóng vòng đúng `deadline`.
- Sự kiện bất thường (rời màn hình, mất mạng) ghi vào `session_events`, không ghi từng nhịp.
- Màn Theo dõi đọc `GET /sessions/:id/monitor`: trạng thái, tiến độ, thiết bị và dấu hiệu Cần chú ý của cả phòng, tính ở server bằng hàm thuần ở `packages/shared`. Mở lại màn hình trên thiết bị khác lấy lại đủ trạng thái; máy của Người ra đề không nằm trong đường găng của Người dự thi (hạn, job quét, lưu bài đều ở server).
- Người ra đề có thể, cho một Lượt, một nhóm hoặc cả phòng: **Cộng giờ** (kèm lý do, mã lô chống cộng hai lần khi thử lại), **Buộc nộp**; cho một Lượt: **Cảnh cáo** hoặc **Đình chỉ** (kèm lý do); **Đóng và Mở lại cửa vào thi**; **Thu hồi thiết bị** và **Hoàn tác Thu hồi**. Mỗi thao tác ghi `audit_logs`.
- Sau khi Phiên thi đã mở, chỉ được kéo dài Khung giờ hoặc Thời lượng, đổi Mã vào thi và thêm người vào Danh sách dự thi.

### 5.5 Chấm tự động
| Loại | Tỷ lệ (`Proportional`) | Đúng hết (`AllOrNothing`) |
|---|---|---|
| Câu chọn một | — (đúng thì đủ điểm, sai thì 0) | — |
| Câu chọn nhiều | `điểm × max(0, (số đúng đã chọn − số sai đã chọn) / số Phương án đúng)` | đủ điểm khi tập đã chọn trùng khớp Đáp án đúng |
| Chùm đúng/sai | `điểm × số Mệnh đề nhận định đúng / tổng số Mệnh đề` | đủ điểm khi mọi Mệnh đề đều đúng |

Mệnh đề thí sinh để trống tính là *không đúng*. Câu trả lời không hợp lệ (Phương án không còn trong đề, dữ liệu hỏng) tính 0 điểm và không ảnh hưởng việc chấm các câu khác. Điểm từng câu làm tròn đến 0,01; Điểm thô là tổng các điểm đó; Điểm quy đổi thang 10 làm tròn đến 0,1 (Q287).

Chùm đúng/sai có thêm quy tắc **Bậc thang**: `điểm × ladder[số Mệnh đề nhận định đúng]`. Người ra đề tự nhập bảng khi soạn câu, ví dụ `[0, 0.1, 0.25, 0.5, 1]` cho chùm 4 Mệnh đề.

Mọi hàm chấm nằm trong `packages/scoring` dưới dạng hàm thuần (pure function), được unit test đầy đủ.

Với Phiên thi rút câu, chấm tự động chỉ tạo điểm cho các câu trong `layout` của từng Lượt (cổng `GRADING_SOURCE` trả `itemIds`), nên câu chưa từng hiện không có điểm. Điểm tối đa và số câu mỗi người nhận tính một nơi (`sessionDrawTotals` ở `packages/shared`, `drawTotalsOfContent` ở API) rồi dùng cho bảng Kết quả, thang 10, hạn mức Phúc khảo, tổng số câu ở màn Theo dõi và xuất Excel.

### 5.6 Kết quả và Phúc khảo
`Đã nộp → Đã chấm → Đã Công bố → (Thời hạn phúc khảo 1–14 ngày, mặc định 3 ngày, Q298) → Đã Chốt`. "Đã chấm" suy ra từ bảng điểm, không phải một giá trị của `attempts.status` (ADR-0008); Kết quả của một người tính khi đọc (Q295). Chi tiết quyết định ở [plan/slice-5.md](plan/slice-5.md). Kết quả luôn chờ Người ra đề bấm Công bố. Khi xem Kết quả, Người dự thi thấy điểm từng câu và trạng thái *đúng / chưa đúng hoàn toàn / sai*. Không đánh dấu riêng Phương án hay Mệnh đề nào sai; với chùm đúng/sai chỉ hiện tổng, ví dụ "đúng 3/4 Mệnh đề". API **không bao giờ trả về Đáp án đúng**, kể cả sau khi Chốt, để giữ ngân hàng câu hỏi dùng được lâu dài. Nút Công bố chỉ bật khi mọi Câu tự luận đã được chấm. Nếu Phúc khảo cho thấy Đáp án đúng bị nhập sai, Người ra đề thực hiện **Đính chính đáp án**: worker chấm lại câu đó cho mọi Lượt làm bài thuộc các Phiên thi **chưa Chốt** dùng Bộ đề này (Phiên thi đã Chốt giữ nguyên) và ghi `key_corrections` cùng nhật ký thao tác. Người dự thi gửi Phúc khảo cho từng câu kèm lý do. Người ra đề chấm lại một lần; điểm cũ và điểm mới đều được lưu vết. Worker tự Chốt kết quả khi hết hạn và không còn Phúc khảo đang mở.

### 5.7 Mã đề của Phiên thi
Phiên thi `shared` có 1 đến 10 **Mã đề**. Thiết kế đầy đủ ở [plan/ma-de-phien-thi-thiet-ke.md](plan/ma-de-phien-thi-thiet-ke.md); hướng dẫn ở [huong-dan/ma-de-phien-thi.md](huong-dan/ma-de-phien-thi.md).
- **Dữ liệu** (module `session`, migration `0030`): `session_variants` (hạt giống), `session_variant_items` (bộ câu **đã lưu**, không tính lại từ hạt giống), `session_roster.variant_id`, `attempts.variant_id` (bất biến). Trigger khóa Mã đề và bộ câu sau Lượt đầu tiên.
- **Rút và chia:** hàm thuần ở `packages/shared/src/variant.ts` (`drawVariantItems`, `assignBalanced`, `leastLoadedVariant`, `layoutInputForVariant`); `SessionVariantsService` lưu Mã đề khi tạo hay sửa Phiên thi và gán Danh sách (`assignRoster`): chia lại cả Danh sách khi đổi số Mã đề hay Cách ra đề, nếu không thì chỉ gán người chưa có (Mã đề ít người nhất). Đổi tay và Chia lại qua `SessionRosterService.setVariant` và `SessionsService.rebalanceVariants`; Rút lại qua `redrawVariants`.
- **Ranh giới module qua cổng:** `attempt` đọc Mã đề qua `SESSION_ENTRY` (`variantFor`, `variantLabelOf`, `variantsOf`); `grading` đọc số câu và điểm tối đa theo Mã đề qua `GRADING_SESSIONS` (`variantTotals`) và nhãn Mã đề của từng người ở `roster()`; `paper` đọc bộ câu và Danh sách qua `SESSION_INFO` (`variantsOf`, `peopleOf`).
- **Điểm tối đa theo Mã đề:** mọi Mã đề bắt buộc cùng tổng điểm nên điểm quy đổi thang 10 công bằng; số câu và điểm tối đa lấy từ bộ câu của Mã đề (`drawTotalsOfContent` với `variantTotals`), không suy từ tỷ lệ.
- **Hiển thị:** Mã đề chỉ hiện khi Phiên thi có từ hai Mã đề (Người dự thi, Theo dõi, Danh sách, Excel Kết quả).
- **Xuất:** `PaperService` xuất từng Mã đề (`variant`), tất cả Mã đề thành zip (`exportVariantsZip`, kèm Excel phân Mã đề) và Excel phân Mã đề.

## 6. Bảo mật

- **Xác thực:**
  - Dùng opaque session cookie ([ADR-0004](./adr/0004-phien-dang-nhap-opaque-cookie.md)).
  - Băm mật khẩu bằng Argon2id.
  - Khóa tạm 15 phút sau 5 lần đăng nhập sai liên tiếp, theo mạng của người gõ; trình duyệt đã đăng nhập đúng được đếm riêng ([ADR-0010](./adr/0010-thiet-bi-quen-khi-gioi-han-dang-nhap.md)). Bảng giới hạn đầy đủ: [plan/bao-mat-dot-1.md](plan/bao-mat-dot-1.md).
  - Buộc đổi mật khẩu ở lần đăng nhập đầu tiên. Mật khẩu dài 10–128 ký tự, chặn mật khẩu phổ biến; mật khẩu tạm hết hạn sau 7 ngày.
  - Phiên hết hạn sau 12 giờ không hoạt động, tối đa 7 ngày; với Quản trị viên là 30 phút và 12 giờ. Được đăng nhập nhiều thiết bị cùng lúc.
  - Chống CSRF: ngoài `SameSite=Lax`, mọi request đổi dữ liệu phải có header `Origin` đúng.
  - (Cũ, đã thay từ PR 7c) Giai đoạn 1 không gửi email: Lời mời là link do Quản trị viên tự gửi, mật khẩu tạm giao qua Phiếu tài khoản.
  - **Đã duyệt, áp dụng dần (PR 7b đến 7d; tới 7c-2a các đường tạo tài khoản đã đổi sang Chờ kích hoạt và thư kích hoạt): [ADR-0009](./adr/0009-email-chinh-chu-va-thu-qua-hang-doi-ben.md).** Email chính chủ làm gốc danh tính; kích hoạt và quên mật khẩu qua email; bỏ Phiếu tài khoản và mật khẩu tạm (trừ `prod-bootstrap`, `prod-recover-admin`). Từ PR 7d-3 (16/11/2026) Phiếu tài khoản và "Cấp lại mật khẩu tạm" đã bị bỏ hẳn (migration `0026_bo_phieu_tai_khoan`).
- **Phân quyền:**
  - Kiểm tra vai trò bằng guard.
  - Kiểm tra quyền sở hữu ở tầng service: Người ra đề chỉ thấy Chủ đề, Bộ đề và Phiên thi của mình.
  - Người dự thi chỉ thấy Lượt làm bài của mình.
- **Dữ liệu thi:**
  - Không gửi Đáp án đúng xuống client. Ngoại lệ: Ván chơi gửi Đáp án đúng của một Vòng sau khi Hé lộ ([ADR-0013](./adr/0013-van-choi-he-lo-dap-an.md)).
  - Server tính giờ và tính điểm.
  - Ảnh phục vụ qua `/media` kèm token ký ngắn hạn. nginx chỉ trả file khi api đã kiểm tra quyền (X-Accel-Redirect); volume ảnh không công khai trực tiếp.
- **Tại phòng thi:**
  - Người ra đề đặt trước Mã vào thi cho Phiên thi và công bố tại lớp; có thể đổi mã bất cứ lúc nào.
  - Mỗi Lượt làm bài chỉ cho một phiên hoạt động; sang thiết bị khác phải được Người ra đề cho phép.
- **Web:**
  - Bật HTTPS/HSTS và CSP chặt: tiêu đề nằm ở [infra/containers/security-headers.conf](../infra/containers/security-headers.conf). Máy chủ xem trước của E2E đọc đúng file đó; thêm nguồn tài nguyên mới (script, phông, khung nhúng, địa chỉ kết nối) thì sửa file đó. Không dùng `eval` (Zod chạy chế độ `jitless` trên trình duyệt). Cloudflare chèn mã dò bot vào trang và gắn `nonce` đọc từ tiêu đề này.
  - Lọc HTML do người dùng nhập.
  - Giới hạn tần suất theo IP và theo người dùng.
  - Kiểm tra định dạng, kích thước và loại MIME thật của ảnh tải lên.
- **Vận hành:**
  - Khóa bí mật lưu trong env file ngoài repo (`~/exam-prod-secrets/*.env`, quyền `600`).
  - Sao lưu 4 lớp (bản đầy đủ, lưu liên tục WAL, bản ngoài máy đã mã hóa, thử khôi phục định kỳ): xem [docs/plan/slice-6.md](plan/slice-6.md) mục "Thiết kế sao lưu và khôi phục".
  - Nhật ký thao tác chỉ ghi thêm.
  - Mục tiêu đạt OWASP ASVS cấp 2.

## 7. Trải nghiệm làm bài trên điện thoại

Đã chốt sau khi thử prototype (nhánh `prototype/exam-taking-ui`): có **hai chế độ xem**, Người dự thi chuyển qua lại bất cứ lúc nào: màn rộng từ 900 px bằng nút gạt "Từng câu | Cả đề" ở thanh đầu, điện thoại trong bảng "Hiển thị" (nút Aa). Hai chế độ dùng chung Lượt làm bài: Câu trả lời, đánh dấu, đồng hồ và trạng thái lưu. Chuyển chế độ luôn giữ đúng câu đang làm. Lựa chọn được nhớ trên thiết bị; mặc định điện thoại mở chế độ 1 câu, màn hình rộng (≥ 900 px) mở chế độ Cả đề. Phương án "vùng ngón cái" (vuốt ngang, đáp án dồn xuống đáy) bị loại.

- **Chế độ 1 câu:** mỗi màn hình một câu. Thanh trên cùng có đồng hồ và trạng thái lưu. Thanh dưới có nút "Trước / Sau" và nút mở lưới số câu (bottom sheet) cho biết câu đã làm, làm dở, chưa làm, đánh dấu xem lại, chưa lưu.
- **Chế độ Cả đề:** toàn bộ Bộ đề cuộn liên tục theo Phần, giống đề giấy. Dải số câu dính ở trên, tự sáng theo câu đang đọc và chạm vào để nhảy tới câu đó; nút Nộp bài nằm cuối dải.
- Vùng chạm tối thiểu 48 px. Cả dòng Phương án đều bấm được. Chùm đúng/sai hiển thị dạng bảng với 2 nút Đ/S cỡ lớn cho mỗi Mệnh đề.
- Ảnh tải lười (lazy load) theo câu kế tiếp, chạm để phóng to và kéo bằng hai ngón.
- Ngân sách hiệu năng: JS ban đầu của trang làm bài dưới 150 KB (gzip); LCP dưới 2,5 giây trên mạng 4G.
- Khi còn 5 phút và 1 phút: hiển thị cảnh báo và rung (nếu máy hỗ trợ). Trước khi Nộp bài, hiện màn hình xác nhận liệt kê các câu chưa làm.

## 8. Triển khai (giai đoạn 1: Podman pod trên WSL)

Làm theo cùng mô hình đã chạy ổn định ở `plo-tracker-bluni` ([ADR-0006](./adr/0006-podman-pod-tren-wsl-qua-cloudflare-tunnel.md)). Hướng dẫn vận hành (lệnh `make -C infra prod-*`) ở [ops/trien-khai.md](./ops/trien-khai.md); số đo sức chứa và checklist ở [ops/demo-wsl.md](./ops/demo-wsl.md):

| Thành phần | Container trong pod `prod-exam` | Ghi chú |
|---|---|---|
| web | nginx (image tự build) | Cổng duy nhất mở ra host: `:8180` (tránh `:8080` và `:8000` của plo-tracker) |
| api | NestJS | Chỉ nghe trong pod, `localhost:3000` |
| worker | cùng image với api, lệnh khởi động khác | |
| postgres | PostgreSQL 17 | `127.0.0.1:5436` trên host để quản trị (5433 đã có `devplotracker` dùng); volume `exam_pgdata` |
| redis | Redis 7 | Chỉ trong pod |

- **Ra Internet:** dùng chung `cloudflared` đang chạy trên máy. Thêm một ingress rule `exam.<tên-miền>` → `http://localhost:8180`. Tunnel hỗ trợ WebSocket nên Socket.IO chạy được. Đã kiểm 4/11/2026: Socket.IO nối và vào phòng qua chính `infra/containers/nginx.conf` (nginx 1.29) cả bằng WebSocket thẳng lẫn nâng cấp từ polling; phần Cloudflare Tunnel chưa thử được vì chưa có tên miền (Socket.IO ping 25 giây giữ kết nối dưới hạn 100 giây không có dữ liệu của Cloudflare).
- **Đường hầm trong vận hành** (từ 30/11/2026, [sổ sự cố](ops/su-co.md)): nối bằng `http2` (TCP) thay vì QUIC; một timer systemd chạy ngoài pod gọi địa chỉ công khai mỗi phút, báo healthchecks và khởi động lại `cloudflared` khi đường hầm kẹt ([trien-khai.md](ops/trien-khai.md)).
- **Bí mật:** đặt trong `~/exam-prod-secrets/{api,postgres}.env`, không nằm trong repo.
- **Sao lưu:** phương án đã duyệt ở [docs/plan/slice-6.md](plan/slice-6.md): mất tối đa 1 đến 5 phút dữ liệu, bản ở `~/exam-prod-backups/` (WSL), ổ D: của Windows và Cloudflare R2, giữ theo bảng Q325. Chưa có code (lát cắt 6).
- **Rủi ro riêng của WSL:** Windows ngủ, cập nhật hoặc khởi động lại trong giờ thi; Ubuntu không tự mở lại và có thể tự dừng khi không còn cửa sổ nào mở. Cần tắt sleep, đặt Active Hours cho Windows Update và có checklist trước mỗi Phiên thi quan trọng.
- **Chuyển sang VPS:** dùng nguyên các image và Makefile. Chỉ đổi env file và runner. Nếu VPS có Podman ≥ 4.4, có thể chuyển sang Quadlet (systemd) để tự khởi động lại.

## 9. CI/CD bằng GitHub Actions

```
Pull request / push ──► lint · typecheck · unit test · integration (Podman: postgres + redis)
                     ──► build SPA · Playwright e2e (desktop + mobile viewport)
                     ──► kiểm tra migration drift · quét bảo mật (pnpm audit; CodeQL khi có GitHub Advanced Security)

push main ──► build + push image lên GHCR (tag = commit SHA), chỉ khi kiểm tra và integration xanh

bấm tay "Deploy (bấm tay)" (workflow_dispatch, Environment production: chủ dự án Approve, chỉ nhánh main)
          ──► job chạy trên runner [self-hosted, wsl-exam], gọi infra/scripts/exam-ctl.sh deploy
                1. chọn tag (trống = main mới nhất; dán mã cũ = lùi bản), kiểm là commit của main và ảnh đã có trên GHCR
                2. chốt chặn: dừng nếu đang có Phiên thi (FORCE_REASON để ép, có ghi lại)
                3. pg_dump -Fc trước khi deploy, kiểm đọc được; hỏng thì dừng
                4. chạy migration
                5. thay lần lượt api → worker → web, đợi health check
                6. kiểm /api/health trong máy (version đúng tag); lỗi thì tự lùi về bản trước một lần
                7. kiểm qua https://exam.<tên-miền>/api/health (trượt chỉ cảnh báo)
                8. ghi audit_logs (ops.deploy), dọn ảnh cũ, tóm tắt lần chạy
```

Deploy không chạy tự động sau mỗi lần push main: chủ dự án quyết định thời điểm (Q331). Thiết kế và lý do ở [docs/plan/slice-6.md](plan/slice-6.md) (Q342–Q350), hướng dẫn bấm ở [docs/ops/trien-khai.md](ops/trien-khai.md).

- Runner `wsl-exam` (`~/actions-runner-exam-sys`, dịch vụ hệ thống) đăng ký riêng cho repo này, vì tài khoản GitHub cá nhân không có runner dùng chung nhiều repo; runner của plo-tracker ở `~/actions-runner` là runner khác. Repo công khai nên **chỉ** workflow deploy được dùng runner `wsl-exam` (`ci.yml` chỉ dùng `ubuntu-latest`); PR từ người ngoài phải chờ chủ dự án duyệt mới chạy workflow.
- Migration chỉ được thêm, không phá vỡ dữ liệu cũ (expand → migrate → contract).
- Hạ tầng dev và CI dùng chung `infra/Makefile` (`make -C infra dev-up`, `ci-up`, ...) theo ADR Podman pod của plo-tracker, với tên pod/volume khác nhau cho từng môi trường.

## 10. Cấu trúc monorepo

```
exam-system/
  apps/
    api/        NestJS (HTTP + WebSocket); worker BullMQ ở src/worker, cùng mã và cùng image, lệnh khởi động khác
    web/        React PWA (route /admin, /examiner, /take)
  packages/
    shared/     schema Zod: Câu hỏi, Câu trả lời, Quy tắc chấm, DTO
    scoring/    hàm chấm thuần (pure), kiểm thử kỹ bằng unit test
  infra/
    Makefile    dev-up / ci-up / prod-bootstrap (Podman pod)
    containers/ Containerfile cho api, web
    scripts/    bootstrap, backup, restore
  docs/
  .github/workflows/
```

## 11. Ước tính tải

- **Bắt đầu thi:** 300 lượt bắt đầu trong khoảng 60 giây, tức khoảng 5 request/giây. Nội dung Bộ đề lấy từ cache Redis, ảnh tải qua CDN.
- **Lưu Câu trả lời:** khoảng 60 lượt ghi/giây lúc cao điểm, mỗi lượt là 1 câu lệnh upsert.
- **Heartbeat:** 300 kết nối WebSocket, mỗi kết nối gửi 15 giây một lần.

Một container api (Node.js) trên máy WSL hiện tại đủ đáp ứng với dư địa lớn; điểm nghẽn thực tế nhiều khả năng là đường truyền mạng của máy chủ và Wi-Fi phòng học. Trước Phiên thi thật đầu tiên sẽ chạy kiểm thử tải bằng k6 với kịch bản 500 người.

### Ngân sách phản hồi (đề xuất 3/11/2026, chờ chủ dự án duyệt con số)

Chủ dự án coi phản hồi tức thời là yêu cầu hàng đầu: người dùng chờ quá 2–3 giây là đã chậm, hệ thống cần trả lời trong cỡ mili giây. Ngân sách đề xuất:

| Việc | Ngân sách |
|---|---|
| Thao tác thường của API (lưu câu trả lời, đọc đề, danh sách, tìm kiếm) | p95 dưới 200 ms (một người dùng), dưới 1 giây khi 100 người cùng lúc |
| Báo lỗi (403, 404, 409…) | hiện trong dưới 0,5 giây; không thử lại lỗi 4xx (`lib/query-policy.ts`) |
| Mọi chỗ chờ quá 1 giây | có chỉ báo đang xử lý (đã có ở các thao tác nặng) |
| Tải trang đầu trên điện thoại | LCP dưới 2,5 giây trên mạng 4G giả lập (chưa đo trên 4G giả lập, mới đo cục bộ) |

Số đo ngày 3/11/2026 (một tiến trình, PostgreSQL thật, máy phát triển, đo trong bộ test tích hợp nên chưa gồm mạng):

| Đường | Một người | 100 người cùng lúc (p50 / p95) |
|---|---|---|
| Vào thi (`join`) | 15 ms | 376 / 443 ms |
| Bắt đầu Lượt (`start`) | 30 ms | 982 / 1030 ms |
| Đọc đề (`view`) | 13 ms | 409 / 445 ms |
| Lưu Câu trả lời (1000 lần lưu) | 14 ms | 468 / 508 ms |
| Nộp bài | 12 ms | 228 / 326 ms |
| Danh sách / tìm kiếm Câu hỏi, 20.000 câu của một Người ra đề | 20–25 ms | không đo |

Số đo lọc nhiều tag (27/11/2026, bản 0.7.0, 1.000.000 Câu hỏi của một Người ra đề, `quy-mo-bench`, p50): lọc ba tag 8–238 ms; danh sách tag của một Chủ đề 101 ms, của mọi Chủ đề 400 ms. Hộp thêm câu mở tới khi thấy câu đầu khoảng 0,3 giây trên máy phát triển (đo bằng bài giao diện).

Số đo chấm tự động (6/11/2026, PR 5a, một tiến trình, PostgreSQL thật): chấm 500 Lượt (Bộ đề bốn Loại câu) theo lô 50 mất 0,36 giây, 0,7 ms mỗi Lượt (ngân sách 10 giây và 20 ms); request Nộp bài chỉ thêm một lệnh xếp job Redis, không chờ chấm.

Số đo chấm tay và Kết quả (6/11/2026, PR 5b-1, 500 Lượt đã chấm tự động, PostgreSQL thật): bảng Kết quả 500 người 48 ms, hàng đợi chấm 500 bài 30 ms, mở một bài tự luận 33 ms, lưu điểm một bài 32 ms, Thống kê câu 24 ms.

Số đo quy mô lớn (26/11/2026, 1.000.000 Câu hỏi và 1.000.000 tài khoản, bộ đo `apps/api/test/quy-mo-bench.int.test.ts`, chạy khi đặt `QUY_MO_BENCH=1`): 37 trên 38 ngưỡng đạt; bảng và chỗ chưa đạt ở [plan/quy-mo-lon-thiet-ke.md](plan/quy-mo-lon-thiet-ke.md) mục 6.7. Thay đổi truy vấn danh sách thì chạy lại bộ đo này.

Số đo Mã đề của Phiên thi (23/11/2026, V5a, một tiến trình, PostgreSQL thật, bộ đo `apps/api/test/ma-de-bench.int.test.ts`, chạy khi đặt `MA_DE_BENCH=1`): Phiên thi 10 Mã đề từ Bộ đề 100 câu (rút 50 %), Danh sách 500 người.

| Việc | Số đo | Ngân sách |
|---|---|---|
| Lưu Phiên thi 10 Mã đề (rút và lưu bộ câu) | 88 ms | 1 giây |
| Thêm 500 người vào Danh sách (kèm chia Mã đề cân bằng) | 146 ms | 1 giây |
| Xem một trang Danh sách (50 người, có Mã đề) | 26 ms | 300 ms |
| Chia lại 500 người | 56 ms | 1 giây |
| Mở Theo dõi 500 người | 46 ms | 1 giây |
| Xuất zip 10 Mã đề (10 tệp Đề, 10 tệp Đáp án, Excel phân Mã đề; 108 KB) | 352 ms | 3 giây |

Mọi việc đều dưới ngân sách; việc chậm nhất là xuất zip (khoảng 17 ms mỗi tệp Word), nên chưa cần tối ưu.

Số đo Công bố và Kết quả (7/11/2026, PR 5c, 500 người, PostgreSQL thật): Công bố 98 ms, Kết quả của một Người dự thi 14 ms, xuất Excel 145 ms (32 KB) (ngân sách 1 giây, 300 ms, 1 giây).

Số đo vào thi khi Rút câu (21/11/2026, R2b, Bộ đề 100 câu gồm 5 Phần, một tiến trình, PostgreSQL thật, đo trong bộ test tích hợp nên chưa gồm mạng; chạy bằng `RUT_CAU_BENCH=1`, tệp `apps/api/test/rut-cau-bench.int.test.ts`; hai lần chạy):

| Đường | Đủ 100 câu (như trước) | Rút 40 % (40 câu) |
|---|---|---|
| Bắt đầu Lượt, một người | 57–60 ms, 60 KB | 41–44 ms, 25 KB |
| Bắt đầu Lượt, 99 người cùng lúc (p50 / p95) | 1461–1478 / 1654–1666 ms | 1330–1339 / 1466–1477 ms |
| Đọc đề, 99 người cùng lúc (p50 / p95) | 573–605 / 757–795 ms | 517–550 / 641–687 ms |

Rút câu không làm vào thi chậm hơn (nhẹ hơn vì ít câu hơn). Đo từng bước cho thấy bắt đầu Lượt chạy 29 truy vấn và đọc nội dung Bộ đề (3 truy vấn, 72 KB) **hai lần**, rồi đọc lại ở mỗi lần đọc đề và lưu bài; nội dung Bộ đề đã Phát hành bất biến (ADR-0005) nên nay được nhớ trong bộ nhớ (`ExamContentCache`, tối đa 50 Bộ đề, đóng băng). Số đo sau đó (cùng bài đo, hai lần chạy):

| Đường | Đủ 100 câu | Rút 40 % |
|---|---|---|
| Bắt đầu Lượt, một người | 42 ms | 44–46 ms |
| Bắt đầu Lượt, 99 người cùng lúc (p50 / p95) | 972–989 / 1096–1114 ms | 841–885 / 912–949 ms |
| Đọc đề, 99 người cùng lúc (p50 / p95) | 434–442 / 551 ms | 343–351 / 403–418 ms |

Rút 40 % nay nằm trong ngân sách (dưới 1 giây khi 100 người cùng lúc); Bộ đề 100 câu đủ còn khoảng 1,1 giây, hơi quá. Còn dư địa: bước "bắt đầu rồi đọc đề" lặp lại cổng vào thi, kiểm thiết bị và đọc Lượt (khoảng 7 truy vấn).

Số đo quy mô lớn (22/11/2026, R5, cùng bài đo với `RUT_CAU_N=500`, Bộ đề 100 câu, rút 40 % = 40 câu mỗi người, một tiến trình, PostgreSQL thật, chưa gồm mạng):

| Việc | 100 người | 500 người |
|---|---|---|
| Bắt đầu Lượt, p50 / p95, tất cả cùng một lúc (rút 40 %) | 766 / 825 ms | 3756 / 4056 ms |
| Bắt đầu Lượt, p50 / p95, tất cả cùng một lúc (đủ 100 câu) | 842 / 953 ms | 4251 / 4839 ms |
| Đọc đề, p50 / p95 (rút 40 %) | 304 / 361 ms | 1527 / 1824 ms |
| Chấm tự động cả Phiên thi (theo lô 50) | 680 ms (6,8 ms mỗi Lượt) | 2852 ms (5,7 ms mỗi Lượt) |
| Bảng Kết quả | 49 ms | 119 ms |
| Xuất Excel | 155 ms (37 KB) | 474 ms (153 KB) |

Cách đọc: 500 người bấm bắt đầu **đúng cùng một lúc** là trường hợp xấu nhất; thông lượng đo được khoảng **125 lượt bắt đầu mỗi giây**, gấp hơn 20 lần giả định ở mục 11 (300 lượt trong 60 giây, khoảng 5 mỗi giây), nên thực tế mỗi người chỉ chờ vài chục mili giây. Chấm (5,7 ms mỗi Lượt, ngân sách 20 ms), bảng Kết quả và Excel (ngân sách 300 ms và 1 giây ở 500 người đã đạt cả hai lần đo trước) đều nằm trong ngân sách với bộ câu riêng của từng người.

Mức trùng bộ câu giữa hai người (Bộ đề 100 câu, rút 40 %, 300 người, 44 850 cặp; `packages/shared/src/draw-overlap.test.ts`): trung bình trùng **16,00 trên 40 câu (40,0 %)**, nhiều nhất 26 trên 40, không có hai người cùng một bộ câu, và mỗi câu được chọn với xác suất như nhau.

Số đo của kênh đẩy (4/11/2026, máy phát triển, cổng thật qua WebSocket): tin đến Người dự thi sau Cộng giờ 26–38 ms; tin đến Người ra đề sau heartbeat 10–11 ms; phát tán một tin tới 300 kết nối cùng nghe một phòng 25–33 ms. Người dùng thấy (E2E, trình duyệt thật, không tua đồng hồ): từ lúc Người ra đề bấm đến màn hình Người dự thi đổi là Cộng giờ 360–550 ms, Thu hồi 170–300 ms, Buộc nộp 180–350 ms; Người dự thi chọn đáp án đến lúc màn Theo dõi đổi 1,4–2,5 giây (gồm độ trễ lưu 300 ms của Người dự thi và cửa sổ gộp tối đa 2 giây). Trang quản trị `/admin/users` hiện sau 280–460 ms và không mở kết nối Socket.IO.

Số đo tải (4/11/2026, `pnpm -C apps/api load:exam`, 100 người, máy phát triển chạy `nice -n 19`, api production-mode, kênh HTTP và WebSocket thật, 0 lỗi): heartbeat p50 9 ms, p95 12 ms, p99 68 ms (ngưỡng 100 ms); heartbeat ngay sau tin đẩy Cộng giờ (cả phòng, khoảng trải 400 ms ở 100 người) p99 94 ms (ngưỡng 300 ms); `monitor` của 3 Người ra đề p95 41 ms (ngưỡng 100 ms); `start` p99 56 ms, `save` p99 53 ms; Cộng giờ cả phòng 36 ms; tin đẩy tới 100 Người dự thi p99 44 ms và Người dự thi thấy thông báo Cộng giờ p99 388 ms; ngắt rồi nối lại đồng loạt 100 kết nối Socket.IO mất 327 ms. Xóa Người ra đề chuyển 51 Phiên thi: 56 ms (một câu `UPDATE`). Trang chi tiết người dùng kèm dải cảnh báo hiện sau 330–370 ms (tải lại cả trang). **Bản 500 người (4/11/2026, cùng điều kiện, 0 lỗi).** *Một bản api* không đạt: trong khoảng 3 giây quanh Cộng giờ cả phòng và quanh đợt nối lại đồng loạt, một tiến trình Node chạy đầy một lõi (profile: chi phí rải đều ở ghi socket, dựng truy vấn drizzle, đọc kết quả pg, không có một hàm nào chiếm trội; DB, Redis và máy đo không phải điểm nghẽn: tăng `DB_POOL_MAX` lên 30 không đổi, vòng lặp của script đo trễ tối đa 0,25 giây), nên heartbeat p99 1,1 giây, heartbeat sau tin đẩy p99 1,5–1,8 giây, `monitor` p95 118 ms. Thông số ngoài các cửa sổ đó vẫn tốt (heartbeat p50 9 ms, `start` p99 145 ms, `save` p95 86 ms). *Hai bản api* (cùng Redis và cơ sở dữ liệu; tin đẩy đi qua Redis nên đúng ở mọi bản) **đạt mọi ngưỡng**: heartbeat p99 64 ms, heartbeat sau tin đẩy p99 162 ms, `monitor` p95 58 ms, `start` p99 79 ms, `save` p99 89 ms, Cộng giờ cả phòng 100 ms, tin đẩy tới 500 người p99 127 ms, Người dự thi thấy thông báo Cộng giờ p50 1,2 giây, p99 2,1 giây (do khoảng trải ngẫu nhiên của tin đẩy, xem dưới; trước đây tối đa 15 giây), nối lại đồng loạt 500 kết nối trong 1,3 giây (ngưỡng 10 giây). **Khuyến nghị: phòng thi từ khoảng 300 người trở lên chạy hai bản api** (chủ dự án quyết định khi triển khai: nginx cần `upstream` hai địa chỉ, pod thêm một container api). Q268: **không làm cache nội dung Bộ đề** (`start` p99 79–145 ms, xa ngưỡng 1 giây). Khoảng trải của tin đẩy: server kèm `spread = clamp(4 ms × số Lượt bị tác động, 300 ms, 2 s)` để trình duyệt chờ ngẫu nhiên trong khoảng đó trước khi gửi heartbeat (một người vẫn 300 ms).

Số đo Ván chơi (15/12/2026, `pnpm -C apps/api load:game`, 300 Người chơi, 5 vòng 10 giây, mỗi người chạm 3–5 lần mỗi vòng, 80% tự Chốt, một api và một worker production-mode, máy phát triển `nice -n 19`, 0 lỗi, đạt mọi ngưỡng mục 8.5 của [tài liệu thiết kế](plan/van-choi-tai-lop-thiet-ke.md)): Lựa chọn tạm (xác nhận) p95 19 ms; chạm → Bảng điều khiển thấy p95 107 ms (ngưỡng 300 ms, gồm nhịp gộp 100 ms); Chốt (xác nhận sau khi ghi) p95 32 ms (ngưỡng 300 ms); mở vòng → điện thoại p95 54 ms; `deadline` → điện thoại nhận tin hết giờ (job ở worker) p95 188 ms; Hé lộ → mọi điện thoại p95 279 ms (ngưỡng 1 giây). Bảng điều khiển nhận khoảng 5 tin mỗi giây, mỗi tin khoảng 37 KB (cả danh sách 300 người), 187 KB mỗi giây. Vào ván lúc 300 người đăng nhập dồn trong 5 giây p95 483 ms (CPU băm mật khẩu của đăng nhập).

Số đo Ván chơi sau Lời giải (16/12/2026, cùng điều kiện, mỗi Câu có Lời giải 4.000 ký tự, mức tối đa): đóng vòng (`deadline` → điện thoại nhận tin hết giờ) p95 250 ms, vòng chậm nhất 252 ms; Hé lộ → mọi điện thoại p95 338 ms (321 ms khi không có Lời giải); tin Hé lộ tới một điện thoại 6,6 KB (1,0 KB khi không có Lời giải); Bảng điều khiển khoảng 5 tin mỗi giây, mỗi tin khoảng 64 KB (37 KB ở số đo 15/12, tăng do các trường của G3 và G4), 321 KB mỗi giây. Đạt mọi ngưỡng mục 8.5. `LOAD_EXPLANATION_CHARS=0` đo không kèm Lời giải.

**Điều tra "đóng vòng chậm" (16/12/2026): không phải độ trễ của đường đóng vòng.** Có lần đo thấy `closed` p95 1,2–1,4 giây, và cả 300 điện thoại của một vòng cùng trễ đúng một con số (1307–1334 ms) trong khi vòng khác chỉ 150–250 ms. Ghi mốc tuyệt đối ở cả hai phía cho thấy server đóng vòng trong 10–93 ms sau `deadline`, xong trong 97–202 ms và phát tin cho 300 người trong khoảng 10 ms; điện thoại nhận tin đầu tiên chỉ 192 ms sau hạn. Nguyên nhân: giờ treo tường của máy WSL2 này (dùng chung với prod: container dùng chung đồng hồ nhân, nên prod cũng bị; hậu quả chỉ là thỉnh thoảng một vòng hoặc hạn giờ dài thêm khoảng 1 giây) nhảy lùi khoảng 1,1 giây mỗi khoảng 32 giây (đo riêng bằng cách so `Date.now()` với `performance.now()` trong 60 giây: hai lần nhảy −1118 ms và −1088 ms), còn script đo cũ quy `deadline` ra `performance.now()`, nên vòng nào bị nhảy giờ giữa chừng thì cộng sai cho cả phòng. Job hẹn giờ (BullMQ, Redis) tính theo giờ treo tường nên vòng đó cũng thật sự dài thêm khoảng 1,1 giây. Script đo nay tính `closed` thuần theo giờ treo tường ở cả hai đầu và in cảnh báo "giờ treo tường của máy lệch ... ms" khi đồng hồ máy nhảy trong lúc đo. Mã của server không đổi.

Số đo sau giờ thi (8/11/2026, PR 5e, `pnpm -C apps/api load:exam`, 100 người, Bộ đề 40 câu đủ bốn Loại, một api và một worker chạy production-mode, máy phát triển `nice -n 19`, HTTP và WebSocket thật, 0 lỗi, mọi ngưỡng đạt): Buộc nộp cả phòng 23 ms; **chấm xong 90 Lượt (3.600 dòng điểm) sau 442 ms** kể từ Buộc nộp (ngân sách Q306: 10 giây); lưu bài của người làm muộn trong lúc phòng đang được chấm p99 35 ms; bảng Kết quả 39 ms; chấm một bài tự luận (lần lượt) p50 27 ms, p99 42 ms (ngân sách 150 ms); hàng đợi chấm 23 ms; Thống kê câu 24 ms; xuất Excel 100 ms (23 KB); Công bố 48 ms; Người dự thi mở Kết quả (rải trong 10 giây) p99 28 ms (ngân sách 300 ms); 50 Phúc khảo gửi cùng lúc p99 685 ms; xử lý một Phúc khảo p99 36 ms; xem trước Đính chính 41 ms, xác nhận 37 ms, chấm lại 100 Lượt ở nền 265 ms. **Bản 500 người, hai api và một worker, cùng điều kiện (8/11/2026, 0 lỗi):** chấm xong 450 Lượt (18.000 dòng điểm) sau Buộc nộp **2,2 giây**; lưu bài của 50 người làm muộn trong lúc phòng đang chấm p99 285 ms; bảng Kết quả 112 ms; chấm một bài tự luận p99 22 ms; mở một bài 115 ms; Thống kê câu 85 ms; Excel 300 ms (83 KB); Công bố 137 ms; Người dự thi mở Kết quả (rải 20 giây) p99 26 ms; 50 Phúc khảo gửi cùng lúc p99 534 ms; xử lý một Phúc khảo p99 31 ms; Đính chính: xem trước 123 ms, xác nhận 18 ms, chấm lại 500 Lượt 571 ms; chấm tay trọn 2.000 bài 21,5 giây; giai đoạn làm bài đạt mọi ngưỡng (heartbeat p99 59 ms, lưu bài p99 86 ms, nối lại 500 kết nối 1,2 giây). **Chưa đạt: 500 người mở Kết quả trong cùng một khoảnh khắc** p50 2,0 giây, p99 2,6 giây (ngưỡng 1 giây): khoảng 7 ms CPU mỗi yêu cầu, hai api xử lý khoảng 190–200 yêu cầu mỗi giây nên các yêu cầu xếp hàng; mở rải rác (trường hợp thường) p99 26 ms. Hướng cải thiện nếu thực tế cần: api thứ ba hoặc bộ nhớ đệm cho Kết quả. Đo tải này tìm ra hai điểm đã sửa: gửi hoặc xử lý Phúc khảo giữ kết nối trong giao dịch rồi xin thêm một kết nối (nhiều yêu cầu cùng lúc làm api treo; có test hồi quy), và lưu điểm một bài nạp điểm cả Phiên thi mỗi lần (p50 85 ms ở 500 người, giờ p50 19 ms); xem [docs/plan/slice-5.md](plan/slice-5.md) mục "PR 5e").

Ước tính ở trên (5 lượt bắt đầu mỗi giây) thấp hơn nhiều so với khả năng đo được (khoảng 100 lượt bắt đầu mỗi giây trên một tiến trình), nên còn dư địa lớn. Chưa làm: k6 nhiều máy nếu cần, đo LCP trên 4G giả lập, thử nghiệm giữ nội dung Bộ đề trong bộ nhớ để `start` khỏi đọc hai lần.

## 12. Phạm vi giai đoạn 1 và backlog

**Giai đoạn 1** gồm các nghiệp vụ đã chốt trong [GLOSSARY.md](../GLOSSARY.md):
- Người dùng: Quản trị viên, Nhãn vai trò, Lời mời, Yêu cầu cấp tài khoản (kèm bảng theo dõi kích hoạt), Khóa đăng nhập, Xóa người dùng, Chuyển giao.
- Ngân hàng câu hỏi: 4 Loại câu hỏi, Hình minh họa, soạn công thức trực quan, nhập Excel cả bốn Loại (mỗi Loại một sheet).
- Bộ đề: danh sách câu cố định, Phần, đặt điểm nhanh, Phát hành, Xem thử, Nhân bản, Lưu trữ, Xuất ra Word; **Rút câu theo Phần** (Tỷ lệ rút ở Bộ đề và Phiên thi, bản 0.3.0).
- Phiên thi: Mã vào thi, Khung giờ, nhiều lượt làm bài, theo dõi trực tiếp, cộng giờ, Cho phép đổi thiết bị, Vi phạm và Đình chỉ; **Mã đề** (cả Phiên thi dùng chung 1 đến 10 bộ câu hoặc mỗi người một đề, bản 0.5.0).
- Kết quả: chấm tự động, chấm Câu tự luận theo câu (có thể ẩn tên), Công bố kết quả, Phúc khảo, Đính chính đáp án, Chốt kết quả, xuất Excel, thông báo trong ứng dụng.

**Backlog (giai đoạn sau):**
- Rút ngẫu nhiên câu hỏi theo Chủ đề.
- Thống kê câu hỏi (độ khó, độ phân biệt).
- Nhập câu hỏi từ Word.
- Tải ảnh hoặc file trong Câu tự luận.
- Giao diện tiếng Anh.
- Chuyển hạ tầng sang VPS.
- Gửi email (Lời mời, link đặt mật khẩu, tự đặt lại mật khẩu khi quên) qua interface `MailSender`; chọn nhà cung cấp bằng ADR. **Đã mở lại 11/11/2026, đang thiết kế (lát cắt 7): [ADR-0009](./adr/0009-email-chinh-chu-va-thu-qua-hang-doi-ben.md), `accepted` (11/11/2026).**
- Xác thực hai lớp (TOTP) cho Quản trị viên.
