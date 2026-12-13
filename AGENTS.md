# exam-system

BLUni Exam, hệ thống thi trực tuyến của Trường Đại học Bạc Liêu, ưu tiên làm bài trên điện thoại. Viết tài liệu, nội dung giao diện và trao đổi với chủ dự án bằng tiếng Việt; tên trong mã nguồn bằng tiếng Anh.

## Ngôn ngữ nghiệp vụ

Dùng đúng thuật ngữ trong [GLOSSARY.md](GLOSSARY.md) (ví dụ Người ra đề / `Examiner`, Người dự thi / `Candidate`, Lượt làm bài / `Attempt`) cho tên biến, bảng, API và giao diện. Gặp khái niệm chưa có trong glossary thì thống nhất với chủ dự án trước, rồi mới bổ sung.

## Tài liệu thiết kế

- Đọc [docs/architecture.md](docs/architecture.md) trước khi thêm module, luồng nghiệp vụ hoặc thay đổi hạ tầng.
- Đọc [docs/data-model.md](docs/data-model.md) trước khi viết migration hoặc truy vấn.
- Đọc [docs/adr/](docs/adr) trước khi thay đổi một quyết định đã ghi; muốn đổi thì viết ADR mới thay thế.

## Bất biến của hệ thống

- Đáp án đúng chỉ tồn tại ở server: không có trong response API nào gửi cho Người dự thi, kể cả sau khi Công bố kết quả. Ngoại lệ duy nhất: Vòng đã Hé lộ của Ván chơi ([ADR-0013](docs/adr/0013-van-choi-he-lo-dap-an.md)).
- Server quyết định thời gian (`deadline`) và điểm; client chỉ hiển thị.
- Câu trả lời được ghi vào PostgreSQL trước khi API báo lưu thành công.
- Lượt làm bài, Chấm và Phúc khảo chỉ đọc bản chụp trong `exam_items.snapshot`.

## Quy trình làm việc

Chủ dự án duyệt thiết kế trước khi viết code: đề xuất thay đổi kiến trúc hoặc mô hình dữ liệu dưới dạng tài liệu hoặc ADR ở trạng thái `proposed`, chờ đồng ý rồi mới triển khai.

## Phát hành

Gắn tag và tạo Release (hành động công khai) khi chủ dự án đồng ý, trên commit đã chạy thật ở prod và đã kiểm tra. Đọc [docs/ops/phat-hanh.md](docs/ops/phat-hanh.md) trước khi gắn tag hoặc viết ghi chú Release.

## Skill

Nạp skill ngay khi bắt đầu việc, trước khi thiết kế hoặc viết mã:

- Tính năng, sửa lỗi: `tdd`
- Lỗi khó, CI đỏ, chậm: `diagnosing-bugs`
- Cấu trúc mô-đun: `codebase-design`
- Thuật ngữ, từ điển, ADR: `domain-modeling`
- Làm rõ yêu cầu: `grilling`
- Thử logic hoặc giao diện trước khi chốt: `prototype`
- Giao diện, màu sắc, nội dung thư: `ui-ux-pro-max` (tra cứu trước khi chốt thiết kế)
- Nội dung PR: `pr`
- Rà soát: hai trục Standards và Spec, chạy ngay trong phiên chính

## Mã React

Chỉ dùng `useEffect` để đồng bộ với hệ thống ngoài React (mạng, socket, hẹn giờ, DOM, thư viện ngoài). Đọc API trình duyệt hoặc kho ngoài thì dùng `useSyncExternalStore`; Effect cần prop/state mới nhất mà không chạy lại thì dùng `useEffectEvent` (không gán `ref.current` trong lúc render); giá trị suy ra thì tính khi render; đặt lại state khi prop đổi thì đổi `key` hoặc đặt lại trong hàm xử lý sự kiện. Bảng đầy đủ ở [ADR-0011](docs/adr/0011-effect-chi-de-dong-bo-voi-he-thong-ngoai.md).

`pnpm lint` chạy thêm ESLint với các luật của `eslint-plugin-react-hooks` (bộ phân tích của React Compiler). Mã hiện không còn vi phạm nào: vi phạm mới thì sửa, không tắt luật hay ghi nhận để bỏ qua.

React Compiler bật ở chế độ `annotation` ([ADR-0012](docs/adr/0012-react-compiler-che-do-annotation.md)): chỉ hàm có `'use memo'` ở dòng đầu thân hàm được biên dịch, hiện là mô-đun màn Theo dõi. Đánh dấu thêm màn khác chỉ khi có số đo trước/sau; không đánh dấu trang làm bài, hay thành phần đọc đối tượng thay đổi bên trong (trình soạn TipTap). `src/lib/react-compiler.test.ts` kiểm mỗi chỉ thị đều được biên dịch.

## Hiệu năng

Phản hồi tức thời là yêu cầu hàng đầu của chủ dự án: chờ quá 2–3 giây là đã chậm, mục tiêu là cỡ mili giây. Khi viết hoặc chạy test, xem cả thời gian (không chỉ đúng/sai); thao tác hay yêu cầu nào quá khoảng 300 ms là đáng xem lại, quá 1 giây là lỗi. Ngân sách và số đo hiện có ở [docs/architecture.md](docs/architecture.md), mục "Ngân sách phản hồi".
