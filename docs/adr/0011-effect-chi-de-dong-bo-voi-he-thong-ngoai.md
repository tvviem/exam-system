---
status: accepted
---

# Effect chỉ để đồng bộ với hệ thống ngoài React; bật React Compiler sau khi đo

Chủ dự án duyệt ngày 12/12/2026 (Q596–Q599), chấp nhận cả bốn đề xuất. Chủ dự án hỏi: nên thay `useEffect` bằng kỹ thuật nào mới hơn để giao diện tối ưu hơn? ADR này trả lời bằng tài liệu React chính thức (react.dev, tra qua Context7) cho đúng bản đang dùng: React 19.3.1, Vite 8, `@vitejs/plugin-react` 6.

## Bối cảnh

React không bỏ `useEffect`. Hướng dẫn chính thức ("You Might Not Need an Effect") nói Effect là **lối thoát để đồng bộ với hệ thống ngoài React**: mạng, hẹn giờ, DOM, API của trình duyệt, thư viện không viết bằng React. Dùng Effect cho việc khác (tính dữ liệu suy ra, đặt lại state khi prop đổi, chạy logic của một sự kiện) gây thêm một lượt render với dữ liệu cũ, khó đọc, và dễ sinh lỗi về thứ tự.

React 19 đã có công cụ chuyên cho từng việc mà trước đây phải nhét vào Effect:

| Việc | Kỹ thuật được khuyên dùng |
|---|---|
| Đọc giá trị từ trình duyệt hoặc kho ngoài (`matchMedia`, mạng có/mất, toàn màn hình, `location.hash`) | `useSyncExternalStore` |
| Effect cần đọc prop/state mới nhất mà không chạy lại (trình nghe phím, hẹn giờ, socket) | `useEffectEvent` (ổn định từ React 19.2), thay cho mẫu gán `ref.current = hàm` trong lúc render |
| Giá trị suy ra từ prop/state | Tính ngay khi render (thêm `useMemo` nếu đắt) |
| Đặt lại state khi một prop đổi | Đổi `key` của thành phần, hoặc chỉnh state ngay khi render theo giá trị trước đó |
| Logic do người dùng bấm/gửi gây ra | Đặt trong hàm xử lý sự kiện hoặc `onSuccess` của mutation |
| Ghi nhớ thủ công (`useMemo`, `useCallback`, `memo`) | React Compiler tự làm khi build |

### Hiện trạng `apps/web` (đếm ngày 12/12/2026, không tính bản thử)

76 lần gọi `useEffect` trong 44 tệp; 6 lần `useSyncExternalStore`; 0 lần `useEffectEvent`; 35 lần ghi nhớ thủ công; 5 chỗ ghi `ref.current` trong lúc render. Phân loại từng lần:

| Nhóm | Số | Ví dụ | Hướng xử lý |
|---|---|---|---|
| A. Đồng bộ với hệ thống ngoài: đúng chỗ dùng Effect | 47 | Chờ gõ xong rồi tìm (debounce), `dialog.showModal()`, socket Theo dõi, nhịp tim Lượt làm bài, đồng hồ đếm ngược, `beforeunload`, nạp KaTeX/MathLive, đưa con trỏ vào ô nhập | Giữ nguyên |
| B. Đọc API trình duyệt bằng Effect + state | 3 | `matchMedia` ở `monitor/parts.tsx`, `take/use-prefs.ts`; `hashchange` ở `auth-links.ts` | `useSyncExternalStore` (một hook `useMediaQuery` dùng chung) |
| C. Mẫu "ref giữ hàm mới nhất" | 3 Effect + 5 lần ghi ref trong render | Phím tắt ở `appeal-screen`, `result-review`, `grading-screen`; `dismiss.current`, `callbacks.current` | `useEffectEvent` |
| D. Đặt lại hoặc suy ra state trong Effect | 11 | `setPage(1)` khi đổi bộ lọc (`session-roster`), `setLimit` (`monitor/screen`), `setForm` khi tài khoản đổi, `setText` theo điểm (`exam-editor`), chọn mục đầu (`grading-screen`) | Suy ra khi render, đổi `key`, hoặc đặt lại ngay trong hàm xử lý đổi bộ lọc |
| E. Logic sự kiện hoặc cờ "đã mount / lần đầu" | 12 | Làm mới truy vấn khi mutation xong (`key-correction-dialog`), gợi ý mã khi đổi nhóm (`sessions/new`), `alive`/`mounted`/`firstRender` ref (`take-attempt`, `question-random-pick`, `use-prefs`) | Chuyển vào hàm xử lý hoặc `onSuccess`; bỏ cờ mount (React 18+ không còn cảnh báo cập nhật sau khi gỡ) |

Như vậy khoảng 29 trên 76 chỗ (38%) nên đổi; 47 chỗ là đúng chỗ dùng Effect và giữ nguyên. "Bỏ hết `useEffect`" không đúng với React và không đem lại gì.

Trang làm bài (`take-attempt.tsx` và `lib/take/`) có 11 Effect thuộc nhóm D, E. Đây là đường đi quan trọng nhất của hệ thống (bất biến: ghi PostgreSQL trước khi báo lưu, server quyết định thời gian), nên làm sau cùng và cẩn thận nhất.

## Quyết định

1. **Quy ước viết mã:** chỉ dùng Effect để đồng bộ với hệ thống ngoài React. Các việc ở bảng đầu dùng đúng kỹ thuật tương ứng. Ghi một mục ngắn "Mã React" trong AGENTS.md để người viết mã và tác tử AI cùng theo.
2. **Rà theo đợt, mỗi đợt một PR nhỏ,** theo nhóm B → C → D → E, khu quản trị và ra đề trước, trang làm bài sau cùng. Mỗi PR viết test trước theo `tdd` cho hành vi có thể đổi (đặt lại trang khi đổi bộ lọc, phím tắt chấm bài, đồng bộ toàn màn hình…), giữ nguyên hành vi người dùng thấy, và ghi thời gian chạy test theo mục "Hiệu năng" của AGENTS.md.
3. **React Compiler: thử đo rồi mới quyết, sau khi rà xong nhóm C, D, E.** Trình biên dịch tự ghi nhớ thành phần và giá trị, nên bỏ được phần lớn `useMemo`/`useCallback`. Nhưng nó giả định mã theo "luật của React" (không ghi ref trong lúc render, không đổi state trong Effect một cách vòng vo); bật trước khi rà thì dễ gặp hành vi khó đoán. Cách thử: nhánh riêng, `reactCompilerPreset` của `@vitejs/plugin-react` qua `@rolldown/plugin-babel`, chế độ `annotation` (chỉ biên dịch thành phần có `"use memo"`) cho vài màn đông dữ liệu (Theo dõi 300 người, danh sách Câu hỏi, Chấm bài), rồi đo trước/sau: thời gian build, cỡ gói JS của trang làm bài, thời gian render khi socket đẩy cập nhật. Chỉ bật rộng (`infer`) khi số đo tốt hơn rõ ràng.

## Các phương án đã cân nhắc

- **Giữ nguyên:** mã đang chạy đúng trên prod. Nhưng 29 chỗ thuộc nhóm B–E làm thêm lượt render và khó đọc; người viết sau dễ chép tiếp mẫu cũ.
- **Viết lại một lần cho cả ứng dụng:** nhanh trên giấy, nhưng một PR đụng 44 tệp, gồm cả trang làm bài, rất khó rà và khó lần lỗi trước kỳ thi.
- **Bật React Compiler ngay để "khỏi phải rà":** trình biên dịch không xóa Effect thừa, chỉ ghi nhớ; với mã còn ghi ref trong render, nó có thể bỏ qua thành phần hoặc làm hành vi khác đi.
- **Thêm thư viện hook bên thứ ba:** không cần; React 19 đã có đủ công cụ.

## Hệ quả

- Biome (công cụ lint hiện có) có kiểm danh sách phụ thuộc của hook, nhưng **không** có các luật mới của React như "không gọi setState trong Effect", "không đọc/ghi ref trong render" hay luật cho `useEffectEvent`. Các luật này (`set-state-in-effect`, `refs`, `purity`…) nằm trong bộ `recommended` của `eslint-plugin-react-hooks`, chạy bằng chính bộ phân tích của React Compiler. Muốn máy kiểm thay người thì phải thêm ESLint chỉ với plugin này vào CI, đổi lại là thêm một công cụ (Q598).
- React Compiler qua Babel làm build chậm hơn: `@vitejs/plugin-react` 6 đã bỏ Babel mặc định, bật trình biên dịch là thêm lại một lượt Babel. Phải đo trước khi chốt (bước 3).
- Bản thử Ván chơi (nhánh `prototype/van-choi`) đã viết theo quy ước này; G1 làm thật sẽ theo luôn.

## Câu hỏi đã quyết (12/12/2026)

| Mã | Câu hỏi | Quyết định |
|---|---|---|
| Q596 | Chấp nhận quy ước "Effect chỉ để đồng bộ với hệ thống ngoài React" và bảng kỹ thuật ở trên? | Chấp nhận |
| Q597 | Rà 29 chỗ theo đợt B → C → D → E, mỗi đợt một PR nhỏ có test, trang làm bài sau cùng và không làm sát ngày thi? | Đồng ý; khoảng 4–5 PR |
| Q598 | Thêm ESLint chỉ với `eslint-plugin-react-hooks` vào CI để máy kiểm các luật mới (Biome không có)? | Có, chạy cùng Biome, chỉ bật luật của plugin này |
| Q599 | React Compiler: thử đo trên nhánh riêng sau khi rà xong, chế độ `annotation` trước, chỉ bật rộng khi số đo tốt hơn? | Đồng ý; quyết bật hay không bằng ADR sau khi có số đo (đã đo: [ADR-0012](0012-react-compiler-che-do-annotation.md)) |
