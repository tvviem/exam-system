# Ván chơi tại lớp: trắc nghiệm có hoạt họa, Người ra đề xem lựa chọn tạm theo thời gian thực

> Trạng thái: **accepted** (12/12/2026): chủ dự án đồng ý mọi đề xuất Q584–Q593 và yêu cầu thêm Q594–Q595 (mục 12). Bản thử G0 trên nhánh `prototype/van-choi` (mục 13), không gộp vào `main`. Thuật ngữ mục 3 đã vào [GLOSSARY.md](../../GLOSSARY.md) (mục Ván chơi); ngoại lệ đáp án ở [ADR-0013](../adr/0013-van-choi-he-lo-dap-an.md), tin đẩy mang dữ liệu ở [ADR-0014](../adr/0014-van-choi-tin-day-mang-du-lieu.md); giao diện ở [ui-design.md](../ui-design.md) mục 18. Mô hình dữ liệu chi tiết vào [data-model.md](../data-model.md) cùng PR đầu của G1.

## 1. Nguồn ý tưởng và nhận xét

Video tham khảo (50 giây, quay một lớp phổ thông, bài Vật lý về rơi tự do):

| Quan sát | Ý nghĩa trò chơi |
|---|---|
| Thanh ray ngang có 4 dây A, B, C, D, mỗi dây ghi số người đang bám | Mỗi Phương án là một "chỗ đứng" nhìn thấy được |
| Mỗi người chơi là một nhân vật nhỏ có tên, bám vào dây mình chọn; đổi ý thì nhân vật đu sang dây khác | **Lựa chọn tạm** hiện ra trực tiếp: giáo viên thấy cả lớp đang phân vân |
| Đồng hồ đếm ngược, dòng "26/29 HS đã chốt" | Nhịp chung, áp lực vừa phải |
| Nút "Chốt & cắt dây": dây sai đứt, nhân vật rơi xuống hồ có cá sấu, hiện "-1 ♥ (9/10)" | Hé lộ kịch tính, cảm xúc tập thể (cả lớp cười ồ) |
| Nút "Công thức giải nhanh", "Câu tiếp theo" | Giảng ngay sau khi lộ đáp án |

Điểm mạnh nên giữ: lựa chọn hiện thành hình, phản hồi tức thì, cảm xúc chung của cả lớp, giáo viên điều nhịp và giảng đúng lúc.

Điểm yếu nên sửa (nhận xét từ kinh nghiệm thiết kế trò chơi học tập):

1. **Hiệu ứng bầy đàn.** Màn chiếu hiện lựa chọn của mọi người trong lúc suy nghĩ, nên trong video gần như cả lớp dồn về dây C khi đồng hồ còn vài giây. Câu hỏi khi đó đo khả năng nhìn màn chiếu, không còn đo hiểu bài.
2. **Lộ người phân vân và người sai trước cả lớp.** Tên thật trên màn chiếu, người sai "bị cá sấu đớp": vui với người giỏi, ngại với người yếu. Đi ngược mục tiêu giảm áp lực.
3. **Mất mạng (♥) dẫn tới bị loại.** Người sai nhiều câu đầu sẽ bỏ cuộc tinh thần ở các câu sau, đúng lúc họ cần học nhất.
4. Chỉ hợp câu chọn một có 4 phương án.

Thiết kế dưới đây giữ cơ chế cốt lõi (chỗ đứng nhìn thấy được, lựa chọn tạm trực tiếp, hé lộ có hoạt họa) nhưng **không sao chép cảnh hồ cá sấu**: dùng cảnh riêng của hệ thống, rơi sai là ngã vui rồi quay lại, không loại ai.

## 2. Hai sản phẩm, làm theo thứ tự

| | A. Ván chơi tại lớp (trọng tâm) | B. Giao diện nhẹ nhàng cho Phiên thi (về sau) |
|---|---|---|
| Mục đích | Ôn tập, kiểm tra nhanh đầu giờ, củng cố cuối giờ (đánh giá quá trình) | Kiểm tra, thi tính điểm (đánh giá tổng kết) |
| Nhịp | Người ra đề điều nhịp, cả lớp cùng một câu | Mỗi người tự làm như Phiên thi hiện nay |
| Đáp án | Hé lộ sau mỗi câu (đó là mục đích) | **Không bao giờ** lộ, giữ nguyên bất biến |
| Hoạt họa | Đầy đủ: màn chiếu, điện thoại, tổng kết | Nhẹ: hành trình tiến độ, lời khích lệ; thống kê hoạt họa sau Công bố kết quả, chỉ dùng điểm |
| Dữ liệu | Module mới, không tạo Lượt làm bài | Dùng Phiên thi, Lượt làm bài hiện có |

Phần còn lại của tài liệu nói về A; B tóm tắt ở mục 10.

## 3. Thuật ngữ (đã vào GLOSSARY)

| Thuật ngữ | Tên trong mã | Định nghĩa | Tránh dùng |
|---|---|---|---|
| **Ván chơi** | `LiveGame` | Một lần Người ra đề cho cả lớp cùng trả lời các Câu hỏi của một Bộ đề đã Phát hành, từng câu một, theo nhịp Người ra đề điều khiển, có Hé lộ đáp án sau mỗi câu. Không phải Phiên thi, không tạo Lượt làm bài. | quiz, game show, phòng chơi |
| **Mã ván** | `GameCode` | Mã 6 chữ số do hệ thống sinh khi mở Ván chơi, Người dự thi nhập (hoặc quét QR) để vào. Khác Mã vào thi. | PIN, mã phòng |
| **Người chơi** | `Player` | Một Người dự thi đã vào một Ván chơi; mang tên hiển thị và nhân vật trong ván đó. | thí sinh |
| **Vòng** | `Round` | Phần của Ván chơi dành cho một Câu hỏi (hoặc một Mệnh đề của Chùm đúng/sai): mở câu, thời gian suy nghĩ, Chốt, Hé lộ. | lượt, câu |
| **Lựa chọn tạm** | `Lean` | Phương án Người chơi đang chạm chọn trong Vòng, đổi tự do trước khi Chốt. Không phải Câu trả lời; chỉ Người ra đề thấy. | nháp |
| **Chốt** | `Commit` | Người chơi xác nhận Lựa chọn tạm thành lựa chọn cuối của Vòng; hết giờ thì hệ thống chốt Lựa chọn tạm đang có. | khóa (trùng Khóa đăng nhập) |
| **Hé lộ** | `Reveal` | Người ra đề công bố Phương án đúng của Vòng cho cả lớp, kèm hoạt họa. | cắt dây, lật đáp án |
| **Màn chiếu** | `StageView` | Màn hình chiếu cho cả lớp xem; mặc định không lộ tên thật và che Lựa chọn tạm đến lúc Hé lộ. | |
| **Bảng điều khiển ván** | `HostConsole` | Màn hình riêng của Người ra đề: thấy tên thật, Lựa chọn tạm trực tiếp, ai chưa Chốt, các nút điều nhịp. | |
| **Cảnh** | `Scene` | Bộ hình và hoạt họa của Ván chơi (ví dụ Bến đảo, Trạm vũ trụ). Không liên quan Chủ đề câu hỏi. | chủ đề, theme (dễ nhầm với Chủ đề) |
| **Câu đã lộ đáp án** | `ExposedQuestion` | Câu hỏi đã từng được Hé lộ trong một Ván chơi. | |

## 4. Luồng một Ván chơi

```
Người ra đề                     Server                          Người chơi (điện thoại)
Tạo ván từ Bộ đề đã Phát hành → chụp danh sách câu (bản chụp exam_items)
Mở ván, chiếu QR + Mã ván                                      ← nhập mã / quét QR, chọn nhân vật
[Sảnh] thấy nhân vật lần lượt nhảy vào
Bấm "Bắt đầu vòng"            → hạn vòng = now + T (server)   → hiện câu, đồng hồ
                                Lựa chọn tạm (Redis)           ← chạm phương án, đổi tùy ý
Bảng điều khiển: nhân vật đu qua lại theo thời gian thực
                                Chốt → PostgreSQL rồi mới báo  ← bấm "Chốt" (hoặc hết giờ)
Bấm "Hé lộ"                   → chấm vòng, phát kết quả       → "Bạn đúng" hoặc "Chưa đúng, đáp án là B"
Màn chiếu: hoạt họa Hé lộ, biểu đồ vòng; Người ra đề giảng
Bấm "Câu tiếp" … lặp lại
Kết thúc ván                  → tổng kết                       → thẻ tổng kết cá nhân có hoạt họa
```

- **Server quyết định thời gian và điểm**, như mọi nơi trong hệ thống: điện thoại chỉ hiển thị đồng hồ theo hạn server gửi (tính theo `serverNow` server gửi kèm, như trang làm bài).
- Người ra đề có thể: kéo dài vòng 10 giây, Hé lộ sớm khi mọi người đã Chốt (tự gợi ý khi đủ 100%), bỏ qua câu, tạm dừng.
- Vào muộn được; vào giữa vòng thì chơi từ vòng đó.
- Rớt mạng: điện thoại nối lại và hỏi trạng thái vòng hiện tại; Lựa chọn tạm chưa gửi được thì thôi, Chốt có xác nhận và gửi lại an toàn (idempotent).

## 5. Thiết kế trò chơi

### 5.1 Cảnh gốc "Bến đảo" (mặc định, dùng cho mọi môn)

- Mỗi Phương án là một **hòn đảo nổi** mang nhãn A, B, C, D (hai đến tám đảo theo số Phương án), có số người đứng trên đảo.
- Nhân vật của Người chơi đứng ở bến xuất phát; chạm Phương án thì nhân vật **nhảy vòng cung** sang đảo đó (khoảng 450 ms, có nảy nhẹ khi đáp). Đổi ý thì nhảy tiếp: đường nhảy chính là "dòng suy nghĩ".
- Chốt: nhân vật cắm một lá cờ nhỏ, đứng yên.
- **Hé lộ:** đảo đúng bay lên, pháo giấy, nhân vật trên đó nhảy mừng; đảo sai **chìm từ từ**, nhân vật rơi xuống nước rồi **nổi lên trên phao** và bơi về bến (vui, không bị "ăn thịt", không bị loại).
- Người chơi chưa Chốt khi hết giờ: nhân vật ngồi ngủ gật ở bến (hài hước, không chê trách).

### 5.2 Cảnh theo nhóm môn (cùng cơ chế, đổi hình)

Người ra đề chọn Cảnh khi thiết kế Ván chơi (Q594). Mỗi nhóm môn có một Cảnh gợi ý; **Bến đảo** là Cảnh mặc định dùng chung cho mọi chủ đề, kể cả nhóm ngoài danh mục.

| Cảnh | Nhóm môn | Ví dụ học phần | Chỗ đứng | Hé lộ đúng | Hé lộ sai |
|---|---|---|---|---|---|
| Bến đảo | **Mặc định** (mọi chủ đề) | Mọi học phần | Đảo nổi | Đảo bay lên, pháo giấy | Đảo chìm từ từ, nhân vật nổi trên phao |
| Trạm vũ trụ | Khoa học tự nhiên | Toán, Vật lý, Hóa học, Sinh học, Khoa học môi trường | Bệ phóng có tên lửa | Tên lửa bốc lửa, bệ nâng lên | Tên lửa xì khói, nhân vật nhảy dù xuống |
| Bảng mạch | Kỹ thuật và Công nghệ thông tin | Lập trình, Cấu trúc dữ liệu, Mạng máy tính, Điện, Cơ khí | Con chip có đèn LED | LED sáng, dòng điện chạy | Mạch chập nhẹ, nhân vật tóc dựng đứng |
| Hải trình | Khoa học xã hội và nhân văn | Lịch sử, Địa lý, Văn học, Triết học, Kinh tế, Luật | Thuyền buồm trên bản đồ cổ | Thuyền cắm cờ, nổi cao | Thuyền lạc vào sương, nhân vật bám phao |
| Ga tàu chữ | Ngoại ngữ | Tiếng Anh, Tiếng Trung, Tiếng Pháp, Tiếng Khmer | Toa tàu | Toa sáng, tàu xả hơi | Toa tách lùi lại, nhân vật xuống đi bộ |

Cảnh là dữ liệu cộng một bộ hàm vẽ (nền, chỗ đứng, hoạt họa Hé lộ), không đụng logic ván: thêm Cảnh mới không sửa máy chủ. Bản thử G0 đã có đủ năm Cảnh trên.

### 5.3 Điểm, động lực, giảm áp lực

- **Không loại ai, không mạng (♥).** Sai thì nổi lên phao và chơi tiếp câu sau.
- Điểm vòng: đúng 1.000 điểm, thưởng nhanh tối đa thêm 30% (giảm dần theo thời gian), chuỗi đúng liên tiếp thêm tối đa 20%. Điểm của Ván chơi **không** là điểm học phần và không đi vào Kết quả.
- **Danh hiệu khích lệ** thay cho chỉ xếp hạng, mỗi người nhận ít nhất một: "Kiên định" (chốt sớm và đúng), "Dám đổi ý" (đổi từ sai sang đúng), "Bền bỉ" (trả lời đủ mọi vòng), "Tiến bộ" (nửa sau đúng nhiều hơn nửa đầu), "Thám tử" (đúng ở câu cả lớp thấy khó nhất).
- Bảng xếp hạng có ba mức Người ra đề chọn: tắt; chỉ 5 người đầu (mặc định); đầy đủ. Ai không nằm trong 5 người đầu chỉ thấy trên điện thoại của mình "bạn đã tiến 4 bậc".
- **Chế độ đội** (về sau): chia lớp thành 2–6 đội theo màu, điểm đội là trung bình điểm thành viên, khuyến khích kèm nhau.

### 5.4 Loại câu hỏi

| Loại | Trong Ván chơi |
|---|---|
| Câu chọn một | Có, 2–8 đảo |
| Chùm đúng/sai | Có: mỗi Mệnh đề là một Vòng có hai đảo Đúng và Sai, Phần dẫn hiện chung |
| Câu chọn nhiều | Giai đoạn sau: nhân vật cắm cờ trên nhiều đảo |
| Câu tự luận | Không dùng (Bộ đề có Câu tự luận thì bỏ qua câu đó, báo trước khi tạo ván) |

Công thức (KaTeX), mã lệnh, Hình minh họa hiện đúng như trang làm bài vì dùng chung bộ dựng nội dung, nên Toán, Hóa, Vật lý, Tin học không cần gì thêm.

## 6. Ba màn hình

### 6.1 Bảng điều khiển ván (laptop của Người ra đề)
- Cảnh đầy đủ với **tên thật**, Lựa chọn tạm cập nhật trực tiếp; chạm vào một nhân vật xem đường đi của người đó trong vòng (A → C → B).
- Thanh trên: Câu hiện tại, đồng hồ, "26/29 đã chốt"; danh sách người chưa Chốt.
- Đồng hồ phân vân của vòng: số lần đổi trung bình, phương án đang "hút" nhiều người đổi sang nhất.
- Nút: Bắt đầu vòng, +10 giây, Hé lộ, Câu tiếp, Tạm dừng, Kết thúc ván. Phím tắt: phím cách = bước kế tiếp.
- Mở được trên điện thoại của Người ra đề làm "điều khiển từ xa" khi Màn chiếu chạy trên máy lớp.

### 6.2 Màn chiếu (máy chiếu cho cả lớp)
- Mặc định **sương mù**: trong lúc suy nghĩ, nhân vật đứng ở bến, chỉ hiện "26/29 đã chốt" và đồng hồ; Lựa chọn tạm hiện ra đúng lúc Hé lộ (tất cả nhân vật cùng nhảy về đảo đã chốt rồi mới chìm, nổi). Tránh hiệu ứng bầy đàn mà vẫn giữ được khoảnh khắc kịch tính.
- Người ra đề có thể tắt sương mù cho câu khảo sát ý kiến hoặc khởi động.
- Tên trên Màn chiếu: tên gọi (phần cuối họ tên) mặc định; có thể chuyển sang ẩn danh (chỉ nhân vật). Không bao giờ hiện Mã định danh.
- Sau Hé lộ: biểu đồ cột mọc lên theo số người mỗi Phương án, cột đúng sáng lên.

### 6.3 Điện thoại của Người chơi
- Câu hỏi và các nút Phương án lớn (≥ 48 px, giống trang làm bài), một con nhân vật của mình ở góc nhảy theo lựa chọn; nút **Chốt** lớn ở đáy.
- **Không thấy** người khác chọn gì.
- Sau Hé lộ: "Chính xác! +1.240" hoặc "Chưa đúng, đáp án là B. Câu sau nhé!" (giọng khích lệ), kèm thứ hạng nếu bảng xếp hạng bật.
- Nhẹ: React và CSS transform, không canvas, không tải thư viện hoạt họa.

## 7. Thống kê có hoạt họa sau Ván chơi

**Cho Người chơi (điện thoại), dạng thẻ lướt như "câu chuyện":**
1. Tổng: số câu đúng, điểm, số mọc dần.
2. Danh hiệu nhận được, huy hiệu lật ra.
3. "Khoảnh khắc đẹp nhất": câu đổi ý từ sai sang đúng, hoặc câu khó nhất bạn làm đúng.
4. Cả lớp: tỷ lệ đúng từng câu (cột mọc lần lượt), câu lớp thấy khó nhất.
5. Gợi ý ôn: các câu mình sai, bấm xem lại câu và đáp án (đã Hé lộ trong ván nên được xem).

**Cho Người ra đề:**
- **Bản đồ phân vân**: mỗi câu một dòng gồm tỷ lệ đúng, số lần đổi trung bình, thời gian Chốt trung vị, tỷ lệ **đổi từ đúng sang sai** (dấu hiệu Phương án nhiễu quá mạnh hoặc câu viết mơ hồ, nên xem lại câu), phương án nhiễu hút người nhất.
- **Phát lại dòng suy nghĩ** của một câu: tua lại chuyển động của cả lớp theo thời gian thật, dùng khi giảng.
- Danh sách người cần kèm thêm (đúng dưới 50%), chỉ Người ra đề thấy.
- Xuất Excel như Kết quả hiện nay.

## 8. Kỹ thuật

### 8.1 Module và tái sử dụng
- Module backend mới `live-game` (tên đường dẫn API `/games`), theo đúng quy tắc mô-đun hiện có: chỉ gọi module khác qua cổng.
  - Lấy nội dung câu từ **bản chụp** của Bộ đề đã Phát hành qua một cổng mới `GAME_CONTENT` do `exam` cài (cùng kiểu `EXAM_CONTENT`), nên ván không đọc bảng của `exam` và không bị ảnh hưởng nếu câu hỏi gốc bị sửa sau đó (ADR-0005).
  - Chấm vòng dùng lại hàm chấm thuần `scoreResponse` của gói `@exam/scoring` (cùng hàm Chấm tự động đang dùng).
  - Đăng nhập bằng tài khoản Người dự thi hiện có (Q585).
- Thời gian thực dùng lại gateway Socket.IO, Redis adapter và cách xác thực cookie, kiểm `Origin` của module `realtime`; thêm phòng `game:{id}:host`, `game:{id}:stage`, `game:{id}:players`.
- Web: route mới lazy-load, `/games/...` cho Người ra đề và `/play` cho Người chơi; không làm tăng JS ban đầu của trang làm bài (ngân sách 150 KB gzip).

### 8.2 Khác biệt cố ý so với kênh đẩy hiện tại (ADR-0014)
Hiện nay tin đẩy **không mang dữ liệu** và chỉ là phần tăng tốc; nguồn sự thật là REST ([architecture.md](../architecture.md) mục 5.4). Ván chơi cần độ trễ dưới 300 ms cho từng lần chạm, nên:
- **Lựa chọn tạm** đi qua Socket.IO (một tin nhỏ `{round, option}`), server kiểm vòng còn mở và giữ trong Redis (bảng băm theo vòng, kèm đếm số lần đổi và thời điểm). Mất tin không sai nghiệp vụ vì Lựa chọn tạm chỉ là thông tin quan sát.
- Server **gộp theo nhịp 100 ms** rồi gửi một gói thay đổi gọn cho phòng `host` (không gửi từng lần chạm), phòng `stage` chỉ nhận số đã Chốt khi sương mù bật.
- **Chốt** cũng qua Socket.IO nhưng có xác nhận: server ghi PostgreSQL xong mới báo thành công (giữ đúng tinh thần "ghi trước khi báo lưu"); không có kênh đẩy thì điện thoại gửi Chốt qua REST.
- Redis chỉ giữ dữ liệu tạm của vòng đang chạy (đúng ADR-0002); khi đóng vòng, đường đi tóm tắt của từng người (tối đa 20 bước, mỗi bước là phương án và mili giây) được ghi một lần vào PostgreSQL.

### 8.3 Mô hình dữ liệu (phác thảo, viết chi tiết vào data-model.md sau khi duyệt)
- `live_games`: chủ (Người ra đề), Bộ đề, Mã ván, Cảnh, thiết lập (thời gian mỗi vòng, sương mù, kiểu tên, bảng xếp hạng), trạng thái (sảnh, đang chơi, đã kết thúc), thời điểm.
- `live_game_players`: ván, Người dự thi, tên hiển thị, nhân vật, thời điểm vào.
- `live_game_rounds`: ván, thứ tự, mục bản chụp (và Mệnh đề nếu là Chùm), mở lúc, hạn, Hé lộ lúc.
- `live_game_commits`: vòng, Người chơi, phương án cuối, đúng/sai, điểm, mili giây tới Lựa chọn tạm đầu tiên, số lần đổi, đường đi tóm tắt (JSONB). Khóa duy nhất (vòng, Người chơi).
- Câu đã lộ đáp án: suy ra từ `live_game_rounds` có Hé lộ, không cần cột riêng.

### 8.4 Hoạt họa và hiệu năng
- **Bảng điều khiển và Màn chiếu: Canvas 2D tự viết**, không thêm thư viện. Một vòng lặp `requestAnimationFrame`; vị trí nhân vật theo lò xo (spring) tới đảo đích, đường nhảy vòng cung; mỗi nhân vật vẽ sẵn một lần vào ảnh đệm (sprite atlas) nên mỗi khung chỉ còn sao chép ảnh. 300 nhân vật ở 60 khung hình mỗi giây là trong tầm laptop phổ thông; xác nhận bằng số đo ở bản thử G0.
- Một đảo quá 40 người thì nhân vật xếp thành đám đông có số đếm; tên chỉ hiện khi rê chuột hoặc khi lớp nhỏ.
- Điện thoại: CSS transform và Web Animations API, chỉ một nhân vật, không canvas.
- `prefers-reduced-motion`: thay nhảy, chìm, pháo giấy bằng mờ dần và đổi màu; mọi trạng thái luôn có chữ hoặc biểu tượng, không chỉ dựa vào chuyển động hay màu.
- Âm thanh (Web Audio): bật trên Màn chiếu, tắt mặc định trên điện thoại.
- Phương án dự phòng nếu Canvas 2D không đạt: thư viện WebGL (ví dụ PixiJS), chỉ tải ở route Màn chiếu; quyết sau khi đo, không thêm trước.

### 8.5 Ngân sách phản hồi đề xuất
| Thao tác | Ngưỡng (p95, Wi-Fi lớp học, 300 Người chơi, một api) |
|---|---|
| Chạm Phương án → nhân vật trên điện thoại di chuyển | ≤ 100 ms (cục bộ, không chờ server) |
| Chạm Phương án → nhân vật trên Bảng điều khiển di chuyển | ≤ 300 ms |
| Chốt → điện thoại báo đã chốt | ≤ 300 ms |
| Bấm Hé lộ → mọi điện thoại thấy kết quả | ≤ 1 giây |
| Màn chiếu, 300 nhân vật | ≥ 50 khung hình mỗi giây trên laptop của Người ra đề |

Đo bằng một script tải giống `load:exam` (300 Người chơi giả, mỗi người đổi Lựa chọn tạm 3–5 lần mỗi vòng).

## 9. Đụng chạm với quyết định đã duyệt

1. **Bất biến "Đáp án đúng chỉ tồn tại ở server, không có trong response nào gửi cho Người dự thi, kể cả sau khi Công bố kết quả".** Ván chơi Hé lộ đáp án cho điện thoại của Người chơi, và Màn chiếu (do Người ra đề chiếu) cho cả lớp thấy. Đã ghi ở [ADR-0013](../adr/0013-van-choi-he-lo-dap-an.md): bất biến giữ nguyên cho **Phiên thi**; **Ván chơi** là ngoại lệ có chủ đích, và chỉ sau Hé lộ của từng vòng (trước Hé lộ, không gói tin nào tới điện thoại mang đáp án). Kèm biện pháp bảo vệ ngân hàng:
   - Câu hỏi hiện nhãn **"Đã lộ đáp án (n Ván chơi)"** trong ngân hàng và khi thêm câu vào Bộ đề.
   - Phát hành một Bộ đề để dùng cho Phiên thi mà có Câu đã lộ đáp án thì hệ thống cảnh báo (không chặn).
   - Khuyến nghị Người ra đề tách Bộ đề ôn tập riêng.
2. **ui-design.md nguyên tắc 1 và 5** ("yên tĩnh khi làm bài", tránh giao diện "vui nhộn" không hợp thi cử). Ván chơi không phải làm bài thi nên có mục riêng "Giao diện Ván chơi" ([ui-design.md](../ui-design.md) mục 18), giữ nguyên hai nguyên tắc cho Phiên thi. Hướng B (mục 10) mới thật sự đổi nguyên tắc cho Phiên thi, cần chủ dự án quyết riêng.

Hướng đi về màu và chữ: giữ **Be Vietnam Pro** (đã tự host, đủ dấu tiếng Việt) thay cho các font "trẻ con" mà công cụ tra cứu gợi ý; màu Cảnh tươi hơn bảng màu thi nhưng nút, chữ vẫn đạt tương phản 4,5:1 và có chế độ tối.

## 10. Hướng B: giao diện nhẹ nhàng cho Phiên thi (tóm tắt, làm sau)

- Người ra đề bật cho từng Phiên thi (mặc định tắt).
- Thanh tiến độ thành **hành trình**: nhân vật đi trên con đường, mỗi câu đã trả lời là một bước; không lộ đúng sai.
- Mốc khích lệ nhẹ ("Đã qua nửa chặng"), nhắc nghỉ thở 10 giây với Phiên thi dài; tôn trọng `prefers-reduced-motion`, có nút tắt hoạt họa.
- Sau Công bố kết quả: thẻ tổng kết có hoạt họa chỉ dùng điểm, phân bố điểm của lớp, câu đúng hay sai **không kèm đáp án**, giữ nguyên bất biến.

## 11. Lộ trình lát cắt

| Lát | Nội dung | Ghi chú |
|---|---|---|
| **G0** | Bản thử (prototype) bỏ đi được: Màn chiếu Canvas với 300 Người chơi giả, điện thoại thật chạm Lựa chọn tạm qua máy chủ giả | Để chủ dự án xem cảm giác và để đo khung hình trước khi chốt Q589 |
| G1 | Module `live-game`: tạo, mở, vào ván bằng Mã ván, vòng, Lựa chọn tạm, Chốt, Hé lộ cho Câu chọn một; Bảng điều khiển dạng danh sách đơn giản | Kiểm thử tích hợp, script tải |
| G2 | Cảnh Bến đảo đầy đủ trên Bảng điều khiển và Màn chiếu (sương mù, Hé lộ) | |
| G3 | Tổng kết có hoạt họa cho Người chơi, Bản đồ phân vân, phát lại, xuất Excel | |
| G4 | Chùm đúng/sai, bảng xếp hạng ba mức, chế độ đội, nhãn Câu đã lộ đáp án | |
| G5 | Thêm Cảnh theo môn | Cột `live_games.scene`; chọn Cảnh lúc tạo ván và đổi được trên Bảng điều khiển; Màn chiếu, Bảng điều khiển theo Cảnh của ván; "Tạo lại" giữ Cảnh. Bộ vẽ đã có đủ năm Cảnh từ G0 |
| G6 | Hướng B | Cần quyết riêng |

## 12. Quyết định

Chủ dự án đồng ý toàn bộ đề xuất Q584–Q593 (12/12/2026) và bổ sung Q594–Q595.

| Mã | Câu hỏi | Đã chốt |
|---|---|---|
| Q584 | Cho Ván chơi Hé lộ đáp án tới Người chơi (ngoại lệ có chủ đích của bất biến, viết ADR mới)? | **Có**, kèm nhãn Câu đã lộ đáp án và cảnh báo khi Phát hành (mục 9.1) |
| Q585 | Người chơi phải đăng nhập tài khoản Người dự thi, hay cho vào bằng biệt danh không cần tài khoản? | **Bắt buộc tài khoản** (thống kê gắn đúng người, không cần thêm cơ chế chống phá); vào bằng biệt danh để sau |
| Q586 | Màn chiếu mặc định sương mù (che Lựa chọn tạm đến Hé lộ)? | **Có**, Người ra đề tắt được theo từng ván |
| Q587 | Tên trên Màn chiếu? | **Tên gọi** mặc định, chuyển được sang ẩn danh; tên thật đầy đủ chỉ ở Bảng điều khiển |
| Q588 | Không loại người chơi, không mạng (♥)? | **Không loại**; sai thì nổi lên phao chơi tiếp |
| Q589 | Vẽ hoạt họa bằng Canvas 2D tự viết hay thêm thư viện WebGL? | **Canvas 2D**, quyết cuối sau số đo G0 |
| Q590 | Thêm trường "Lời giải" (tùy chọn) cho Câu hỏi để hiện ngay sau Hé lộ (như nút "Công thức giải nhanh" trong video)? | **Có, ở G3**; đụng mô hình dữ liệu ngân hàng và mẫu nhập Excel nên thiết kế riêng |
| Q591 | Có làm hướng B (đổi nguyên tắc "yên tĩnh" cho Phiên thi) không? | **Để sau**, quyết lại khi A đã chạy thật ở lớp |
| Q592 | Tên gọi tính năng trên giao diện: "Ván chơi", "Trắc nghiệm vui" hay tên khác? | "**Ván chơi**" trong mã và tài liệu; nhãn menu có thể là "Trắc nghiệm vui tại lớp" |
| Q593 | Bắt đầu bằng G0 (bản thử để xem cảm giác) trước khi viết mã thật? | **Có** |
| Q594 | Hoạt họa theo nhóm môn? | Người ra đề chọn Cảnh khi thiết kế Ván chơi; năm Cảnh ở mục 5.2, **Bến đảo là mặc định** cho mọi chủ đề và nhóm ngoài danh mục |
| Q595 | Giao diện thiết bị nào? | Mọi màn (Bảng điều khiển, Màn chiếu, Người chơi) dùng tốt cả trên điện thoại lẫn máy tính |

## 13. Bản thử G0 (12/12/2026)

Nhánh `prototype/van-choi`, mã ở `apps/web/src/prototype/van-choi/`, route `/van-choi-thu/...`, chỉ chạy khi `vite dev` (máy chủ giả là plugin Vite, tin đi qua kênh WebSocket của Vite, trạng thái trong bộ nhớ; không cần api, cơ sở dữ liệu, đăng nhập). Chạy: `pnpm -C apps/web dev:van-choi`.

Số đo (Playwright, Chromium headless trên máy phát triển, 1 vòng có 300 người chơi giả và 2 điện thoại giả lập):

| Thao tác | Ngân sách (mục 8.5) | Đo được |
|---|---|---|
| Chạm Phương án → nhân vật trên Bảng điều khiển di chuyển | ≤ 300 ms | 86–274 ms (đa số khoảng 100 ms, gồm nhịp gộp 100 ms) |
| Chốt → điện thoại báo đã chốt | ≤ 300 ms | 71–96 ms |
| Hé lộ → điện thoại thấy kết quả | ≤ 1 giây | 99–130 ms |
| Canvas 2D, 302 nhân vật | ≥ 50 khung hình/giây | 60 (Bảng điều khiển và Màn chiếu cùng lúc) |

Kết luận cho Q589: Canvas 2D tự viết đủ dùng, không cần thư viện WebGL. Còn phải đo lại trên laptop thật của Người ra đề và máy chiếu trong lớp.

Bài học từ G0 đưa vào G1–G2:
- Màn hẹp vẫn xếp chỗ đứng thành cột ngang (bố cục hàng dọc làm nhân vật và tên đè nhau); cỡ nhân vật tính theo từng chỗ đứng để đám đông 150 người vẫn vừa khung.
- Sương mù phải che cả số đếm trên nhãn, không chỉ che nhân vật.
- Hạng trên điện thoại: chế độ "5 người đầu" chỉ hiện con số cho người trong top 5; người khác chỉ thấy "Tiến X bậc", không báo lùi.
- Máy chủ giả gửi cả ảnh trạng thái cho Bảng điều khiển ở mỗi nhịp 100 ms (đo được 10–11 gói mỗi giây); bản thật gửi phần thay đổi để nhẹ đường truyền khi lớp đông.
- WSL mạng NAT: điện thoại vào máy phát triển cần chuyển cổng trên Windows (`mo-cong-wsl.ps1`, `dong-cong-wsl.ps1`); máy chủ thật không bị việc này.

Góp ý của chủ dự án sau lần chạy thử đầu (12/12/2026), đã sửa trong G0:
- Mỗi tab là một Người chơi riêng (mã trong sessionStorage, tab nhân bản tự đổi mã). Bản thật: Người chơi là tài khoản; mở tab thứ hai thì tab cũ thôi nhận.
- Màn chiếu bỏ khung biểu đồ nổi (từng che Phương án D); số người chọn hiện thành thanh ngay trong từng dòng Phương án.
- Nút toàn màn hình theo trạng thái thật của trình duyệt ("Toàn màn hình" / "Thoát toàn màn hình"), phím F, tự ẩn nút và con trỏ khi chuột đứng yên.
- Hé lộ có nhịp và tương phản rõ: hồi hộp (rung, "Đáp án là…", trống) → chỗ đứng sai gãy đôi → người chọn sai rơi lộn vòng xuống vùng nguy hiểm của Cảnh (hồ cá sấu, hồ chất nhờn, Vùng lỗi đầy bọ, biển bạch tuộc, đầm ếch), ngồi chóng mặt nhưng không ai bị loại hay bị cắn → nhóm đúng bay lên dưới đèn rọi, mặt reo, pháo giấy. Vùng nguy hiểm hiện sẵn từ đầu vòng. Âm thanh tổng hợp bằng Web Audio, bật/tắt trên Màn chiếu.
- Chú giải trên Màn chiếu, phản hồi và điểm trên điện thoại chờ đúng mốc lộ đáp án của Canvas (khoảng 2 giây khi bật sương mù), để không lộ trước màn hồi hộp. Vì vậy "Hé lộ → điện thoại thấy kết quả" giờ đo được khoảng 2,4 giây; đó là chủ ý, không phải chậm.
- Bảng mạch làm lại theo phong cách neon: nền xanh đêm, đường mạch có gói dữ liệu chạy, chip viền phát sáng, Vùng lỗi đỏ nhấp nháy.
- React: đọc dữ liệu máy chủ và trạng thái toàn màn hình bằng `useSyncExternalStore`, gọi lại từ Canvas và phím tắt bằng `useEffectEvent`, chỉnh state ngay khi render thay cho Effect đặt lại state; `useEffect` chỉ còn ở chỗ đồng bộ với hệ thống ngoài React (bộ vẽ, kênh mạng, hẹn giờ, trình nghe sự kiện).

Góp ý lần chạy thử thứ hai (13/12/2026): người chơi đã chạm Phương án mà không bấm Chốt thì sao khi hết giờ? Máy chủ chốt Lựa chọn tạm đang có (đúng nghĩa **Chốt** ở mục 3), chấm như người tự chốt nhưng thời điểm chốt tính bằng hết giờ. Đã sửa trong G0:
- Điện thoại báo rõ hệ thống đã chốt thay: "Hết giờ: đã chốt B theo lựa chọn của bạn", nhãn "Chốt khi hết giờ" trên Phương án, và sau Hé lộ là "Đã chốt B khi hết giờ".
- Hết giờ hoặc đã chốt thì điện thoại chỉ hiện điều máy chủ đã ghi, không hiện lựa chọn trên máy. Lần chạm cuối tới máy chủ sau hạn (mạng chậm) thì báo "Lần chạm C đến máy chủ sau khi hết giờ nên không được tính", để không ai tưởng mình chọn C trong khi hệ thống ghi A.
- Bài học cho G1: máy chủ thật phải từ chối mọi Lựa chọn tạm và Chốt đến sau `deadline` ngay khi nhận (G0 chỉ kiểm hạn theo nhịp 100 ms nên còn nhận một lần chạm trễ trong nhịp đó). Kiểm thử tích hợp có ca "chạm sau hạn bị từ chối" và "hết giờ chốt Lựa chọn tạm".
