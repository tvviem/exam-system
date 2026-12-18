# Xóa Ván chơi và bảo vệ Mã ván (G6, Q633–Q640)

> Trạng thái: **accepted** (18/12/2026): chủ dự án đồng ý Q633–Q640 đúng theo đề xuất (từng câu). G6a (xóa ván) làm ở PR riêng; G6b, G6c làm sau. Xuất phát từ ba câu hỏi kiểm production sau khi deploy a81b3ed: (1) xóa ván cũ, (2) ai vào được ván, (3) lọc theo loại câu. Câu (3) đã làm ở PR riêng (chỉ giao diện). Tài liệu này là câu (1) và (2). Dựa trên [van-choi-g1.md](van-choi-g1.md) (Q585, Q604, Q607) và [ADR-0013](../adr/0013-van-choi-he-lo-dap-an.md). Số quyết định: Q633–Q640.

## 1. Hiện trạng (đã đọc mã, chưa thử trên prod)

| Việc | Hiện trạng |
|---|---|
| Xóa ván | **Không có** route xóa, không có nút xóa. Ván đã kết thúc chỉ có **Tạo lại**. Danh sách `/examiner/games` chỉ hiện 50 ván mới nhất; ván cũ hơn vẫn nằm trong CSDL. |
| Cascade | Người chơi, Vòng, Chốt, đường đi của Lựa chọn tạm đều `ON DELETE CASCADE` theo ván; xóa cứng làm được về kỹ thuật. |
| Vào ván | `POST /play/join` chỉ đòi nhãn vai Người dự thi. Không ràng buộc theo lớp, Người ra đề hay Bộ đề. Ván chưa kết thúc (sảnh hoặc đang chơi) thì vào được, kể cả vào muộn. |
| Mã ván | 6 chữ số, duy nhất trong các ván chưa kết thúc (Q604). **Không có giới hạn số lần nhập sai** ở `/play/join`. |
| Nhãn "Đã lộ đáp án" | `AnswerExposureService` đếm theo các Vòng đã Hé lộ trong `live_game_rounds`. **Xóa cứng ván làm mất dấu này** (ADR-0013). |

## 2. Rủi ro cần chặn

Bất kỳ tài khoản Người dự thi nào cũng có thể: (a) dò Mã ván (1.000.000 khả năng, không bị chặn), rồi (b) vào ván của lớp khác, (c) tăng số người, làm nhiễu bảng xếp hạng, Bản đồ phân vân và thống kê, (d) vào muộn sau khi đã nghe đáp án từ bạn. Vào ván không lộ đáp án (bất biến vẫn giữ), nhưng làm hỏng buổi học và số liệu tổng kết. "Người dự thi ảo" ở đây là tài khoản thật nhưng không thuộc lớp đang chơi, hoặc nhiều tài khoản cùng một người.

## 3. Đề xuất

### 3.1 Xóa ván (Q633–Q635)

`DELETE /games/:id` (chỉ chủ ván), nút **Xóa** trên danh sách và trên Bảng điều khiển ván đã kết thúc, có hộp xác nhận nói rõ hệ quả.

| Trạng thái ván | Kết quả |
|---|---|
| Sảnh hoặc đang chơi | Từ chối (`INVALID_STATE`, lý do `GAME_NOT_ENDED`): **Kết thúc** trước. |
| Đã kết thúc, **chưa Vòng nào Hé lộ** (kể cả có Người chơi) | **Xóa cứng** (cascade): không còn câu nào bị lộ đáp án, không mất thông tin bảo vệ ngân hàng. |
| Đã kết thúc, **có Vòng đã Hé lộ** | **Ẩn khỏi danh sách** (`live_games.hidden_at`), dữ liệu giữ nguyên để nhãn "Đã lộ đáp án" còn đúng. Tạo lại và tổng kết của ván này không còn từ danh sách. |

- Một nút **Xóa**; server quyết định xóa cứng hay ẩn và trả `{ result: 'deleted' | 'hidden' }`; giao diện báo đúng (Q633).
- Hộp xác nhận ghi: số Người chơi, "Người chơi sẽ không xem lại được thẻ tổng kết", gợi ý **Tải Excel trước khi xóa** (Q634).
- Ván ẩn không tính vào giới hạn 50 của danh sách nên ván cũ hơn hiện lên (Q635). Ghi nhật ký thao tác (người xóa, mã ván, kết quả).
- Không xóa hàng loạt ở bản này; thêm sau nếu cần ("Xóa các ván đã kết thúc trước ngày…").

Dữ liệu: **một cột** `live_games.hidden_at timestamptz NULL` (migration 0039, an toàn lùi: cột tùy chọn). `listOwned`, `again` và các route của ván ẩn: ván ẩn trả NOT_FOUND cho chủ ván; `AnswerExposure` **không** lọc `hidden_at`.

### 3.2 Bảo vệ vào ván (Q636–Q639)

1. **Giới hạn nhập sai Mã ván (Q636).** Redis, đúng khuôn `SupportRateLimiter` (thời gian lấy từ `Clock`): mỗi tài khoản tối đa **5 lần sai trong 1 phút**, quá thì khóa **5 phút** (trả `RATE_LIMITED`, kèm số giây chờ); thêm trần theo địa chỉ IP **20 lần sai trong 5 phút** để chặn nhiều tài khoản từ một chỗ. Vào đúng không bị tính và cũng KHÔNG xóa bộ đếm (G6c bỏ việc xóa, xem mục 8). Phản hồi "không có ván" và "ván đã kết thúc" giữ giống nhau (không lộ ván nào tồn tại).
2. **Khóa ván (Q637).** Người ra đề bật **Khóa ván** ngay ở sảnh hoặc giữa ván: người mới không vào được (`GAME_LOCKED`), người đã vào thì vào lại bình thường. Mặc định **không khóa** (giữ "vào muộn được" như Q585); lúc tạo ván có tùy chọn **Tự khóa khi bắt đầu Vòng 1** (mặc định bật, vì ván trong lớp thường không cần vào muộn; đổi được ở Bảng điều khiển).
3. **Mời ra (Q638).** Người ra đề bấm **Mời ra** trên một Người chơi: người đó bị loại khỏi ván và **không vào lại được** (bảng `live_game_bans`: `game_id`, `user_id`). Server xóa Người chơi cùng các Chốt và đường đi của họ trong ván này trong một giao dịch, nên bảng xếp hạng, thống kê và Excel tính lại theo người còn lại; Người ra đề được cảnh báo "điểm các Vòng đã Hé lộ sẽ tính lại". Màn chiếu và Bảng điều khiển cập nhật ngay; điện thoại người bị mời nhận một tin riêng và về màn nhập mã.
4. **Báo người lạ vào (Q639).** Bảng điều khiển hiện giờ vào của từng Người chơi (đã có `joined_at`), nhóm "Vào sau khi ván đã bắt đầu", để Người ra đề thấy ai vào muộn mà mời ra.

Không làm ở bản này, ghi để chọn sau (Q640): danh sách cho phép theo lớp hoặc Phiên thi (chỉ ai trong danh sách mới vào được); Mã ván dài hơn (8 chữ số) hoặc kèm mật khẩu ngắn. Hai việc này đổi cả cách dạy học lẫn dữ liệu nên cần bàn riêng; giới hạn nhập sai cộng Khóa ván cộng Mời ra đã đủ chặn quấy nhiễu thông thường.

### 3.3 Dữ liệu và API

| Thay đổi | Chi tiết |
|---|---|
| Migration | **0039 (G6a, đã có):** `live_games.hidden_at timestamptz NULL`. **0040 (G6c):** `live_games.lock_on_start boolean NOT NULL DEFAULT true`; `live_games.locked boolean NOT NULL DEFAULT false`; bảng `live_game_bans (game_id uuid FK cascade, user_id uuid FK, banned_at timestamptz, PK (game_id, user_id))`. |
| API Người ra đề | `DELETE /games/:id`; `PATCH /games/:id/lock` (`{ locked }`); `DELETE /games/:id/players/:userId` (Mời ra). Tạo ván nhận `lockOnStart`. |
| API Người chơi | `POST /play/join` trả `RATE_LIMITED` (kèm `retryAfterSeconds`), `GAME_LOCKED`, hoặc NOT_FOUND chung cho bị cấm (không lộ "bạn bị mời ra" bằng mã khác, trừ khi đã ở trong ván). |
| Socket | tin `kicked` riêng tới người bị mời; ván khóa không đổi gì với người đang ở trong. |

## 4. Kiểm thử (viết trước khi code)

Tích hợp (CSDL và Redis thật, đồng hồ tua được):
- Xóa: ván sảnh/đang chơi bị từ chối; ván kết thúc không Hé lộ xóa cứng (kể cả có Người chơi, mọi bảng con sạch); ván có Hé lộ chỉ ẩn, vẫn đếm trong `revealedGamesOf`, biến khỏi danh sách và NOT_FOUND với chủ; người khác (kể cả Người ra đề khác) xóa bị NOT_FOUND; ván ẩn không còn Tạo lại.
- Giới hạn nhập sai: lần thứ 6 trong 1 phút bị chặn; sau khóa 5 phút vào được; vào đúng không tính; hai tài khoản cùng IP dùng chung trần IP; tài khoản khác không bị ảnh hưởng; phản hồi sai mã và ván đã kết thúc không phân biệt được.
- Khóa ván: người mới bị chặn, người đã vào vào lại được; tự khóa khi bắt đầu Vòng 1 chỉ khi bật; mở khóa lại cho vào.
- Mời ra: chốt và điểm của người bị mời biến khỏi xếp hạng, Excel và tổng kết; không vào lại được; chỉ chủ ván được mời; mời giữa Vòng đang mở không làm hỏng việc đóng vòng; người bị mời không gọi được `commit`, `lean`, `state`.
- Rò rỉ: `leaks()` rỗng ở mọi response mới; không route mới nào trả đáp án cho Người chơi.
- Giới hạn tải: `pnpm load:game` 300 người vẫn đạt (đường vào ván có thêm một lần đọc Redis).

E2E: xóa ván từ danh sách (hai nhánh), Khóa ván rồi điện thoại thứ hai bị từ chối, Mời ra rồi điện thoại về màn nhập mã, nhập sai sáu lần thấy báo chờ.

Giao diện: hộp xác nhận xóa, công tắc Khóa ván, nút Mời ra trên danh sách Người chơi; chuỗi tiếng Việt vào `vi.json`; rà trợ năng và tràn ngang.

## 5. Phương án khác đã cân nhắc

| Phương án | Vì sao không chọn |
|---|---|
| Luôn xóa cứng | Mất dấu "Đã lộ đáp án", làm cảnh báo khi Phát hành (ADR-0013) sai âm. |
| Luôn ẩn, không bao giờ xóa cứng | Dữ liệu cũ phình mãi, Người ra đề không thật sự xóa được ván trống. |
| Giữ hàng Người chơi bị mời, đánh dấu `removed_at` | Mọi truy vấn xếp hạng, thống kê, Excel phải nhớ lọc; xóa cứng kèm bảng cấm đơn giản hơn và khó sai. |
| Mã ván dài hơn ngay | Khó đọc to trong lớp; giới hạn nhập sai đã đưa xác suất dò thành công về mức không đáng kể. |

## 6. Thứ tự làm đề xuất

1. **G6a**: migration, xóa ván (API, giao diện, kiểm thử).
2. **G6b**: giới hạn nhập sai Mã ván (API, giao diện báo chờ, kiểm thử).
3. **G6c**: Khóa ván, tự khóa, Mời ra, giờ vào (API, socket, giao diện, kiểm thử).

Mỗi bước là một PR nhỏ chạy được riêng. Thuật ngữ mới (**Khóa ván**, **Mời ra**) sẽ thêm vào GLOSSARY khi chủ dự án đồng ý.

## 7. Quyết định (chủ dự án chọn đúng đề xuất cả tám câu, 18/12/2026)

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q633 | Xóa ván: một nút, server chọn xóa cứng (chưa Hé lộ) hay ẩn (đã Hé lộ)? | **Có** (đã chốt 18/12) |
| Q634 | Hộp xác nhận nhắc tải Excel trước khi xóa? | **Có** |
| Q635 | Ván ẩn không tính vào giới hạn 50 của danh sách? | **Có** |
| Q636 | Giới hạn nhập sai: 5 lần/phút/tài khoản (khóa 5 phút) và 20 lần/5 phút/IP? | **Có** |
| Q637 | Khóa ván, mặc định tự khóa khi bắt đầu Vòng 1 (đổi được)? | **Có** |
| Q638 | Mời ra: xóa Người chơi và Chốt của họ trong ván, cấm vào lại? | **Có** |
| Q639 | Bảng điều khiển hiện nhóm "Vào sau khi ván đã bắt đầu"? | **Có** |
| Q640 | Danh sách cho phép theo lớp/Phiên thi và Mã ván dài hơn: để sau? | **Để sau** |

## 8. Tiến độ

- **G6a (xóa ván): làm xong.** `DELETE /games/:id` (`LiveGameService.remove`), nút **Xóa ván** trên danh sách và Bảng điều khiển ván đã Kết thúc, hộp xác nhận nhắc số Người chơi và tải Excel. Ván đã ẩn trả NOT_FOUND ở mọi route của chủ ván (`owned()` lọc `hidden_at`); Người chơi vẫn xem được thẻ tổng kết của ván ẩn; `AnswerExposureService` không lọc `hidden_at`. Nhật ký thao tác `live_game.deleted` (kết quả `deleted` hoặc `hidden`, mã ván, số Vòng, số Người chơi; không ghi nội dung câu). Kiểm thử: `test/live-game-delete.int.test.ts` (13), E2E `van-choi-xoa`.
- **G6b (giới hạn nhập sai Mã ván): làm xong.** `JoinRateLimiter` (Redis, giờ từ `Clock`, script Lua nguyên tử): tài khoản 5 lần sai/1 phút thì khóa 5 phút; IP 100 lần sai/5 phút thì khóa 5 phút. **Lệch đề xuất có lý do:** hạn mức IP là **100** chứ không phải 20, vì cả lớp thường dùng chung một Wi-Fi (một IP) và 20 sẽ khóa oan cả lớp khi vài bạn gõ nhầm; hạn mức tài khoản (5/phút) mới là lớp chặn chính (một tài khoản dò được tối đa khoảng 5 mã mỗi 6 phút, rất thấp so với 1.000.000 khả năng). Đang khóa thì mã đúng cũng nhận cùng lỗi `RATE_LIMITED` (kèm `retryAfterMs`); vào đúng không bị tính (từ G6c cũng không xóa bộ đếm nữa); mã ván đã kết thúc và mã không tồn tại cho cùng phản hồi và cùng bị đếm; mã sai định dạng trả 400 và không đếm; Redis hỏng thì không chặn (ADR-0002). Kiểm thử: `test/live-game-join-limit.int.test.ts` (12; thử đột biến tắt `guard` thì đỏ 6/12), web `join-blocked.test.ts`, E2E `van-choi-nhap-sai`; tải 300 người đạt (join p95 573 ms, 0 lỗi).
- **G6c (Khóa ván, Mời ra, giờ vào): làm xong.** Migration 0040 (`locked`, `lock_on_start`, bảng `live_game_bans`). Hộp tạo ván có ô "Tự khóa khi bắt đầu câu 1" (mặc định bật; Tạo lại giữ lựa chọn). Bảng điều khiển có ô "Khóa ván" (`PATCH /games/:id/lock`), danh sách Người chơi có nút Mời ra kèm hộp xác nhận (`DELETE /games/:id/players/:userId`) và nhóm "Vào sau khi ván đã bắt đầu" kèm giờ vào (Q639). Ván khóa: người mới nhận 409 `INVALID_STATE` lý do `GAME_LOCKED` (không bị tính là nhập sai vì mã đã đúng), người đã vào vào lại bình thường. Mời ra (chỉ ván chưa kết thúc): xóa Người chơi cùng mọi Chốt và đường đi của họ, thêm vào `live_game_bans`, ghi nhật ký `live_game.player_removed`; xếp hạng, thống kê, Excel, bảng đội tính lại; điện thoại của họ nhận `game.kicked` và về màn "không còn trong ván"; gõ lại mã nhận 404 giống mã sai và bị đếm như nhập sai; đóng vòng đang mở không Chốt thay hay ghi đường đi cho người đã bị mời (Lựa chọn tạm còn trong Redis được lọc theo người còn trong ván). **Siết thêm G6b:** vào đúng không còn xóa bộ đếm lần sai của tài khoản, vì nếu xóa thì kẻ có một mã đúng đã biết có thể xen mã đúng giữa các lần đoán để dò mãi; các lần sai vẫn tự rơi khỏi cửa sổ 1 phút. Kiểm thử: `test/live-game-moderation.int.test.ts` (18, thử đột biến tắt lọc hay tắt tự khóa thì đỏ), `live-game-socket.int.test.ts` (thêm 1 ca `game.kicked`), `live-game-join-limit.int.test.ts` (ca "vào đúng không xóa bộ đếm"), E2E `van-choi-khoa`; tải 300 người đạt (0 lỗi, join p95 871 ms, đóng vòng p95 187 ms, Hé lộ p95 309 ms, Bảng điều khiển trung bình 79 KB/tin).
