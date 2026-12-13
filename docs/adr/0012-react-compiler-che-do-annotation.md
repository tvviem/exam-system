---
status: accepted
---

# React Compiler chế độ `annotation`, chỉ bật ở màn có số đo chứng minh lợi

Chủ dự án duyệt ngày 13/12/2026, đồng ý cả bốn đề xuất Q600–Q603. Trả lời Q599 của [ADR-0011](0011-effect-chi-de-dong-bo-voi-he-thong-ngoai.md): đo React Compiler trên nhánh riêng sau khi rà xong Effect, rồi quyết bật hay không. Số đo lấy ngày 13/12/2026 trên `main` 76b2d33 (React 19.3.1, Vite 8, `@vitejs/plugin-react` 6.1.2), nhánh đo `do/react-compiler` (commit e17aed5: cấu hình chọn bằng biến `RC`, `'use memo'` cho màn Theo dõi).

## Bối cảnh

`@vitejs/plugin-react` 6 có hai cách bật trình biên dịch:

- **Babel**: `reactCompilerPreset` + `@rolldown/plugin-babel` + `babel-plugin-react-compiler` 1.0 (bản ổn định).
- **Rust**: tùy chọn `compiler` dùng `oxc-transform-react` 0.152, tài liệu ghi rõ là đang thử nghiệm.

Mỗi cách có hai chế độ:

- `infer`: biên dịch mọi thành phần và hook.
- `annotation`: chỉ biên dịch hàm có chỉ thị `'use memo'` đặt **trong thân hàm**. Đặt ở đầu tệp thì không có tác dụng: đã thử, không hàm nào được biên dịch.

Phải dùng Babel 7 (`@babel/core` ^7.29). Với Babel 8, trình biên dịch 1.0 đọc sai giá trị mặc định khi tách props và bỏ qua 56 hàm thay vì 11.

### Cách đo

- Bài `apps/web/e2e/monitor-render-bench.spec.ts`, chạy tay bằng `MONITOR_BENCH=1`:
  - Bản build production, Chromium, CPU chậm 4 lần.
  - Màn Theo dõi với 300 người; api được thay bằng ảnh chụp hư cấu, mỗi lần tải lại chỉ một người đổi (như tin đẩy thật).
- Cách tính từng chỉ số:
  - Cập nhật: từ lúc đọc xong JSON đến lần đổi DOM đầu tiên.
  - Tương tác (gõ tìm, mở ngăn chi tiết, đổi chế độ xem): Event Timing API, giống cách trình duyệt tính INP.
  - CPU khi để yên: chỉ số `TaskDuration` của trình duyệt trong 10 giây.
- Mỗi cấu hình chạy hai lần xen kẽ; bảng ghi trung vị, đơn vị ms. Hai lần chạy lệch nhau dưới 15%.

### Số đo

| Chỉ số (ms, trung vị) | Không bật | Babel `infer` | Rust `infer` | Babel `annotation` (chỉ màn Theo dõi) |
|---|---|---|---|---|
| Cập nhật một người, chế độ Bảng | 110 | 58 | 58 | 60 |
| Cập nhật một người, chế độ Lưới | 78–90 | 77–82 | 72–80 | 86 |
| Gõ tìm, mỗi phím | 56–72 | 40 | 40 | 40 |
| Mở ngăn chi tiết một người | 176–184 | 136 | 136 | 136 |
| Đổi chế độ xem | 272–304 | 280–296 | 264–288 | 280 |
| CPU khi để yên 10 giây, chế độ Bảng | 757–780 | 653–746 | 670–691 | 668 |

| Chi phí | Không bật | Babel `infer` | Rust `infer` | Babel `annotation` (chỉ màn Theo dõi) |
|---|---|---|---|---|
| Thời gian build `apps/web` | 4,2–4,5 s | 18,5 s | 4,6 s | 6,1 s |
| Tổng JS (nén gzip) | 881 KB | 1 049 KB (+19%) | 1 053 KB (+19%) | gần như không đổi |
| JS khi mở trang làm bài (nén) | 219,8 KB | 224,8 KB | 224,8 KB | 219,8 KB (không đổi một byte mã) |
| JS khi mở trang Phiên thi của Người ra đề (nén) | 276,9 KB | 332,3 KB | 333,2 KB | 289,2 KB |
| Số hàm được biên dịch | 0 | 338 (11 bị bỏ qua, gồm `take-attempt`) | — | 28 (cả mô-đun Theo dõi) |

Ghi chú:

- Hàm bị bỏ qua là hàm dùng cú pháp trình biên dịch chưa hỗ trợ (`try/finally`, vòng `for` thiếu điều kiện…); nó vẫn chạy như mã gốc.
- E2E liên quan màn Theo dõi (theo dõi, tin đẩy, hoàn tác, Mã đề, quản trị phiên đang chạy, tràn màn hình, a11y) trên máy tính và điện thoại, bản build Babel `annotation`: 38 đạt, 4 bỏ qua như thường lệ.
- E2E toàn bộ với Babel `infer` (cả ứng dụng): 487 đạt, 19 bỏ qua, **4 đỏ**. Đó là 2 bài, mỗi bài đỏ trên cả máy tính và điện thoại. Cùng bộ test này trên `main` đạt hết:
  - **Thanh công cụ của trình soạn câu hỏi hiện sai trạng thái.** Bấm "Mã trong dòng" xong, nút vẫn báo chưa bật (`code-editor.spec.ts`).
    - Thanh công cụ đọc `editor.isActive(...)` trên đối tượng TipTap. Đối tượng này thay đổi bên trong mà giữ nguyên tham chiếu, nên trình biên dịch ghi nhớ kết quả cũ.
    - ESLint với các luật React Compiler không báo gì, vì mã không vi phạm luật nào mà nó nhìn thấy.
  - **Khu làm bài vượt ngân sách JS** 40 KB gzip (B1): 40,6 KB (`take-bundle.spec.ts`).

### Đọc số đo

- Lợi ích có thật nhưng tập trung ở màn đông dữ liệu: cập nhật ở chế độ Bảng nhanh gấp đôi, mở ngăn chi tiết và gõ tìm nhanh hơn khoảng 25–30%.
- Chế độ Lưới và đổi chế độ xem không đổi: phần tốn ở đó là dựng DOM mới, ghi nhớ không giúp được.
- Đánh dấu riêng màn Theo dõi đạt **đủ** mức lợi của `infer`. `infer` chỉ thêm chi phí:
  - tăng 19% JS, build chậm gấp 4 lần với Babel;
  - đụng thêm 310 hàm (gồm trang làm bài) mà không có số đo nào cho thấy lợi ở đó;
  - làm hỏng một hành vi thật và đẩy khu làm bài vượt ngân sách.

## Quyết định

1. **Bật React Compiler qua Babel, chế độ `annotation`.**
   - Dùng `babel-plugin-react-compiler` 1.0, `@babel/core` 7, `@rolldown/plugin-babel` 0.2 (đúng khoảng phiên bản mà plugin-react 6 khai báo).
   - Bộ lọc của preset chỉ chạy Babel trên tệp có chữ `use memo`, nên các tệp khác build như cũ.
2. **Chỉ đánh dấu `'use memo'` ở màn đã đo thấy lợi.** Bắt đầu bằng cả mô-đun `lib/ui/monitor/`.
   - Màn khác (danh sách Câu hỏi, Chấm bài…) chỉ đánh dấu khi có bài đo trước/sau tương tự cho thấy nhanh hơn rõ.
   - Thành phần đã đánh dấu vẫn giữ `useMemo`/`useCallback` hiện có. Bỏ chúng là việc riêng, cũng phải đo.
3. **Không đánh dấu trang làm bài.** Số đo hiện có không cho thấy cần, và trang này chạy trên điện thoại trong giờ thi.
4. **Chưa dùng bản Rust.** Nó cho cùng số đo với build gần như không chậm, nhưng còn thử nghiệm. Xem lại khi plugin-react ghi nó là ổn định; lúc đó đổi cách bật mà không phải sửa mã.
5. **Giữ bài đo trong repo** (`monitor-render-bench.spec.ts`, chạy tay) để đo lại khi nâng React, trình biên dịch hoặc đổi màn Theo dõi.

## Các phương án đã cân nhắc

- **Không bật:** an toàn nhất, nhưng bỏ phí lợi ích đo được ở màn Người ra đề dùng trong giờ thi.
- **`infer` cho cả ứng dụng:**
  - Không nhanh hơn `annotation` ở chỗ đã đo, nhưng nặng hơn 19% JS và build chậm gấp 4 lần.
  - Thay đổi cách chạy của 338 hàm cùng lúc. Lần đo này đã làm hỏng thanh công cụ của trình soạn và đẩy khu làm bài vượt ngân sách B1.
- **`infer` kèm `'use no memo'` để loại trừ:** rủi ro như trên, chỉ đảo chiều danh sách.
- **Bản Rust ngay:** build nhanh, nhưng phụ thuộc thử nghiệm ngay trên đường build của prod.

## Hệ quả

- Thêm 3 gói devDependency vào `apps/web`. Build chậm thêm khoảng 1,6 giây; màn Theo dõi nặng thêm 12 KB nén.
- `'use memo'` phải đặt ở dòng đầu thân hàm. Biome và TypeScript không kiểm việc này, nên đặt sai chỗ thì trình biên dịch lặng lẽ bỏ qua. Sau khi thêm, phải kiểm bằng bài đo hoặc xem có `memo_cache_sentinel` trong gói build.
- Thành phần đọc đối tượng thay đổi bên trong mà giữ nguyên tham chiếu (trình soạn TipTap, đối tượng của thư viện ngoài) **không** được đánh dấu, trừ khi đọc qua cơ chế đăng ký của thư viện (TipTap có `useEditorState`). Lỗi kiểu này ESLint không bắt được; chỉ E2E bắt được.
- Luật của `eslint-plugin-react-hooks` (ADR-0011, Q598) vẫn kiểm mọi thành phần, nên mã chưa đánh dấu vẫn sẵn sàng để bật sau.

## Câu hỏi đã quyết (13/12/2026)

| Mã | Câu hỏi | Quyết định |
|---|---|---|
| Q600 | Bật React Compiler qua Babel, chế độ `annotation`, đánh dấu cả mô-đun Theo dõi? | Có |
| Q601 | Không bật `infer` cho cả ứng dụng lúc này? | Đúng, vì số đo không cho thấy thêm lợi; xem lại khi bản Rust ổn định |
| Q602 | Không đánh dấu trang làm bài và trình soạn câu hỏi? | Đúng: `infer` đã làm khu làm bài vượt ngân sách và làm hỏng thanh công cụ của trình soạn |
| Q603 | Giữ bài đo `monitor-render-bench` trong repo, chạy tay (không vào CI)? | Có |
