# Triển khai và vận hành pod `prod-exam`

Tài liệu cho người vận hành hệ thống trên máy WSL Ubuntu (ADR-0006). Thiết kế và các quyết định ở [docs/plan/slice-6.md](../plan/slice-6.md). Khi chuyển sang VPS hoặc máy chủ tại nhà: [chuyen-len-vps.md](./chuyen-len-vps.md). Mọi lệnh chạy ở thư mục gốc của repo, qua `make -C infra …`; logic nằm ở [`infra/scripts/exam-ctl.sh`](../../infra/scripts/exam-ctl.sh).

> **Phạm vi hiện tại (PR 6a đến 6e):** dựng lần đầu, đưa bản mới lên bằng tay hoặc bằng workflow GitHub bấm tay (có sao lưu trước, kiểm sau, tự lùi), một hoặc hai bản api, dừng/bật, khôi phục Quản trị viên, tự dựng lại khi mở WSL, và **công cụ sao lưu và khôi phục** ([khoi-phuc.md](./khoi-phuc.md)): bản dump hằng đêm, lưu liên tục WAL, đẩy sang ổ D: và R2 mã hóa, thử khôi phục hằng tháng, báo ngoài máy. **Sao lưu đã bật thật từ 9/11/2026** (nhật ký: [khoi-phuc.md mục 4.9](./khoi-phuc.md)), có màn hình "Sao lưu dữ liệu" và chuông trong ứng dụng (6d). **Trước mỗi Phiên thi thật:** chạy `make -C infra prod-preflight` và làm theo [checklist-phien-thi.md](./checklist-phien-thi.md) (6e). Thử hai bản api trên pod thử: `make -C infra scale-drill-test`.
>
> **Quy mô dự kiến giai đoạn đầu (chủ dự án, 9/11/2026):** chạy thật trên WSL Ubuntu của laptop cho tiết kiệm nhất, phục vụ **dưới 100 sinh viên dự thi cùng lúc**. Số đo ở [hieu-nang.md](../hieu-nang.md) cho thấy **một bản api và một worker đủ** cho 100 người (đạt mọi ngưỡng, 0 lỗi), nên giữ mặc định một bản api; chỉ bật hai bản (`prod-scale N=2`) từ khoảng 300 người trở lên. Việc sao lưu chạy ở mức ưu tiên thấp để không làm chậm phòng thi trên cùng máy.

## 1. Có gì trong pod

| Thành phần | Container | Ghi chú |
|---|---|---|
| web | `prod-exam-web` | nginx, cổng duy nhất mở ra máy: `127.0.0.1:8180`; chia tải giữa các bản api |
| api | `prod-exam-api` (và `prod-exam-api-2` khi chạy hai bản) | NestJS, chỉ nghe trong pod (`:3000`, `:3001`) |
| worker | `prod-exam-worker` | cùng ảnh với api |
| PostgreSQL 17 | `prod-exam-postgres` | `127.0.0.1:5436`; volume `exam_pgdata` |
| Redis 7 | `prod-exam-redis` | dữ liệu tạm, không cần sao lưu |

| Thứ | Ở đâu |
|---|---|
| Bí mật | `~/exam-prod-secrets/postgres.env`, `api.env` (quyền `600`); **không** nằm trong repo |
| Ảnh minh họa | volume `exam_media` |
| Nhật ký thao tác của bạn | `~/.local/state/exam-prod/operations.log` (mỗi lần up, scale, stop, ép khẩn cấp, khôi phục Quản trị viên) |
| Danh sách api cho nginx | `~/.local/state/exam-prod/upstream.conf` (do `prod-scale` quản lý, đừng sửa tay) |
| Dịch vụ systemd | `~/.config/systemd/user/exam-prod.service` |
| Sao lưu (PR 6c) | bản sao ở `~/exam-prod-backups/` (`daily`, `weekly`, `monthly`, `base`, `wal`, `media`, `khoa`, `truoc-deploy-*`); cấu hình riêng của máy `~/exam-prod-secrets/backup.env`; sổ kết quả `~/.local/state/exam-prod/backup-runs.jsonl`; timer `exam-backup-*` trong `~/.config/systemd/user/`. Chi tiết: [khoi-phuc.md](./khoi-phuc.md) |

Địa chỉ công khai: `https://exam.plotrackerbluni.site` (Q338). Ảnh `ghcr.io/tvviem/exam-api` và `exam-web` đã công khai, không cần đăng nhập để tải.

## 2. Dựng lần đầu

Điều kiện: Podman (đã có 4.9), systemd bật trong WSL và `Linger=yes` (`loginctl show-user $USER | grep Linger`), `curl`, `openssl`.

**Bước 1: chọn bản (TAG).** TAG là **mã commit đầy đủ (40 ký tự)** của một lần build xanh trên `main`:

```bash
git fetch origin && git rev-parse origin/main
# kiểm ảnh đã có chưa (không in gì và thoát 0 là có):
podman manifest inspect ghcr.io/tvviem/exam-api:<TAG> >/dev/null && echo "có ảnh api"
podman manifest inspect ghcr.io/tvviem/exam-web:<TAG> >/dev/null && echo "có ảnh web"
```

Chưa có ảnh: đợi job "Image api" và "Image web" của lần push `main` đó xong (tab Actions).

**Bước 2: dựng.**

```bash
make -C infra prod-bootstrap TAG=<TAG>
```

Lệnh hỏi họ tên và mật khẩu Quản trị viên đầu tiên (tên đăng nhập `quantri`; mật khẩu từ 10 ký tự, nhập hai lần, không lưu ở đâu). Rồi nó **in các khóa vừa sinh đúng một lần**: `POSTGRES_PASSWORD` (chỉ một khóa; từ PR 7d-3 không còn `SLIP_ENCRYPTION_KEY`). **Chép ngay vào trình quản lý mật khẩu dùng chung và bản giấy niêm phong** (Q327), sau đó nhấn Enter. Mất `POSTGRES_PASSWORD` thì còn đọc được từ `~/exam-prod-secrets/postgres.env` nếu máy còn.

Lệnh tự làm: tạo `~/exam-prod-secrets/` (`700`), sinh khóa (chạy lại **không ghi đè** khóa đã có), tạo volume và pod, dựng PostgreSQL và Redis, chạy migration, dựng api, worker, web, tạo Quản trị viên và cài dịch vụ systemd. Xong thì in `Xong. Hệ thống chạy ở http://127.0.0.1:8180`.

**Bước 3: kiểm tra trong máy.**

```bash
make -C infra prod-status
curl -s http://127.0.0.1:8180/api/health
```

Mong đợi: pod `Running`, 5 container `Up`, `/api/health` trả `{"status":"ok",…}`.

**Bước 4: cho hệ thống ra Internet (tunnel Cloudflare, dùng chung tunnel với plo-tracker; Q339).** Các lệnh `sudo` do bạn chạy. **Lúc khởi động lại `cloudflared`, `demo.plotrackerbluni.site` bị ngắt vài giây**, nên chọn lúc plo-tracker ít người dùng.

```bash
sudo cp /etc/cloudflared/config.yml /etc/cloudflared/config.yml.bak     # để quay lui
sudo nano /etc/cloudflared/config.yml
```

Thêm dòng `protocol: http2` ở **cấp ngoài cùng** của file (cùng cấp với `tunnel:`), và quy tắc dưới đây **trước** dòng `- service: http_status:404`:

```yaml
protocol: http2
```

```yaml
  - hostname: exam.plotrackerbluni.site
    service: http://127.0.0.1:8180
```

```bash
cloudflared tunnel ingress validate                 # phải báo OK
cloudflared tunnel route dns <tên-hoặc-ID-tunnel> exam.plotrackerbluni.site   # tạo bản ghi DNS (ID có ở dòng `tunnel:` của config.yml)
sudo systemctl restart cloudflared
sudo systemctl status cloudflared --no-pager        # phải là active (running)
curl -s https://exam.plotrackerbluni.site/api/health
```

Quay lui nếu lỗi: `sudo cp /etc/cloudflared/config.yml.bak /etc/cloudflared/config.yml && sudo systemctl restart cloudflared`.

**Vì sao đặt `protocol: http2`.** Mặc định cloudflared nối bằng QUIC (đi bằng UDP). Ngày 30/11/2026 cả 4 kết nối QUIC đứt cùng lúc giữa giờ thi, cloudflared không tự chuyển sang TCP và trang không vào được khoảng 10 phút trong khi hệ thống trong máy vẫn khỏe. `http2` đi bằng TCP (diễn biến đầy đủ: [su-co.md](./su-co.md)). Giữ dòng này; đổi lại chỉ khi mạng của máy đã đổi và tự kiểm của cloudflared (`journalctl -u cloudflared -b | grep precheck`) báo UDP đạt ổn định. Trang demo dùng chung tunnel nên cũng đi theo cấu hình này.

**Bước 4b: bật bộ canh đường vào công khai** (một lần; sau khi sửa script trong repo thì chạy lại):

```bash
sudo bash infra/scripts/exam-tunnel-watch.sh install
```

Mỗi phút bộ canh gọi địa chỉ công khai:

| Tình huống | Bộ canh làm gì |
|---|---|
| Trả ok | báo "còn sống" cho healthchecks (nếu đã đặt địa chỉ) |
| Hỏng 3 phút liền | báo lỗi cho healthchecks, healthchecks gửi thư |
| Hỏng 3 phút liền, **và** tunnel còn 0 kết nối (hoặc không hỏi được) | khởi động lại `cloudflared`; không lặp lại trong 10 phút |
| Hỏng 3 phút liền, tunnel còn 1 đến 3 kết nối, máy tra được tên miền Cloudflare | khởi động lại `cloudflared` |
| Hỏng 10 phút liền, tunnel đủ 4 kết nối, máy tra được tên miền, ứng dụng khỏe (ca "530 kéo dài") | khởi động lại `cloudflared` |
| Tunnel còn kết nối **mà máy không tra được tên miền** (máy ngủ, mạng chập chờn) | **không** khởi động lại (khởi động lại lúc đó cũng không lên); chỉ báo thư. Ghi dòng "Không khởi động lại" vào nhật ký |
| Máy vừa thức dậy sau một khoảng ngừng quá 3 phút | đếm lại các lượt hỏng; **3 phút ân hạn** không khởi động lại; ghi một dòng vào lịch sử (bên dưới) |
| `cloudflared` đã được dừng có chủ ý (`systemctl stop`) | không tự bật |

**Lịch sử máy ngừng** (thiết kế: [bo-canh-may-chu-thiet-ke.md](../plan/bo-canh-may-chu-thiet-ke.md)). Bộ canh không ghi được lúc máy tắt hay ngủ, nên mỗi lượt nó ghi một "điểm sống" (giờ và `boot_id`); khi một lượt đến muộn quá 3 phút thì dựng lại khoảng ngừng và hỏi nhật ký Windows (chỉ đọc) xem do đâu. Kết quả nằm ở `/var/lib/exam-tunnel-watch/history.jsonl` (mỗi dòng một sự kiện, giữ vòng 12 tệp 1 MB), **chỉ trên máy, không đưa vào repo**:

| `loai` | Khi nào | Trường chính |
|---|---|---|
| `ngung` | máy tắt, ngủ, mất điện hoặc Ubuntu khởi động lại | `tu`, `den`, `phut`, `nguyen_nhan` (`tat-may`, `ngu`, `mat-dien`, `khoi-dong-lai`, `khong-ro`), `nguon` (`windows` hoặc `diem-song`), `ubuntu_khoi_dong_lai` |
| `hong` | một đợt địa chỉ công khai hỏng từ 3 lượt trở lên rồi thông lại | `tu`, `den`, `so_luot`, `ly_do` |
| `khoi-dong-lai` | bộ canh khởi động lại `cloudflared` | `luc`, `quyet_dinh`, `tunnel`, `hong_luot` |
| `bo-qua-khoi-dong-lai` | tunnel còn kết nối mà máy không tra được tên miền | `luc`, `ly_do`, `tunnel`, `hong_luot` |

Xem nhanh: `sudo tail -n 20 /var/lib/exam-tunnel-watch/history.jsonl`. Nhật ký Windows lấy bằng `powershell.exe` (đường dẫn đầy đủ vì dịch vụ `systemd` không có đường Windows trong `PATH`); `sudo bash infra/scripts/exam-tunnel-watch.sh install` báo có đọc được hay không. Lệnh `make prod-history` (Phiên thi nằm trong khoảng ngừng) làm ở bước W3.

**Đặt thư báo (healthchecks.io):** tạo một việc theo dõi tên `exam-site`, chép địa chỉ ping, rồi `sudo nano /etc/exam-tunnel-watch.conf` và thêm dòng `HC_SITE_URL=<địa chỉ ping>` (không cần khởi động lại). Chu kỳ theo loại máy: xem [khoi-phuc.md mục 3.3](./khoi-phuc.md).

Kiểm: `systemctl list-timers exam-tunnel-watch.timer`; nhật ký: `journalctl -u exam-tunnel-watch -n 20` (lượt thông suốt không ghi dòng nào của script; lượt hỏng ghi lý do: lỗi của curl như hết giờ tra tên, hoặc mã HTTP và mã lỗi của Cloudflare, kèm thời gian tra tên, nối và tổng; xem riêng: `journalctl -u exam-tunnel-watch --since yesterday | grep lượt`). Tắt tạm khi bảo trì đường vào: `sudo systemctl stop exam-tunnel-watch.timer`; gỡ: `sudo bash infra/scripts/exam-tunnel-watch.sh uninstall`.

**Tùy chỉnh** trong `/etc/exam-tunnel-watch.conf` (mỗi dòng `TÊN=giá trị`, có hiệu lực từ lượt kế tiếp):

| Tên | Mặc định | Ý nghĩa |
|---|---|---|
| `HC_SITE_URL` | (trống) | địa chỉ ping healthchecks; trống thì chỉ tự phục hồi, không ai được báo |
| `PUBLIC_URL`, `LOCAL_URL` | tên miền prod, `http://127.0.0.1:8180` | địa chỉ gọi từ ngoài và trong máy |
| `READY_URL`, `SERVICE` | `http://127.0.0.1:20241/ready`, `cloudflared` | nơi hỏi số kết nối và tên dịch vụ đường hầm |
| `ALERT_AFTER` | 3 | số lượt hỏng liền thì báo |
| `RESTART_AFTER` | 3 | số lượt hỏng liền thì khởi động lại; tăng lên 5 nếu thấy nhiều lượt hỏng lẻ, đổi lại đứt thật thì ngừng lâu hơn |
| `RESTART_LONG` | 10 | số lượt hỏng liền thì khởi động lại khi tunnel đủ kết nối, tên miền tốt, ứng dụng khỏe |
| `EXPECTED_CONNECTIONS` | 4 | số kết nối tunnel coi là "đủ" |
| `DNS_HOST` | `region1.v2.argotunnel.com` | tên dùng để thử máy tra được tên miền Cloudflare không (giới hạn 3 giây, chỉ thử khi đường vào đang hỏng) |
| `COOLDOWN_SECONDS` | 600 | khoảng cách tối thiểu giữa hai lần khởi động lại |
| `GAP_SECONDS` | 180 | lượt canh đến muộn hơn số giây này thì coi là máy đã ngừng |
| `GRACE_SECONDS` | 180 | ân hạn không khởi động lại sau khi máy thức dậy |
| `HISTORY_MAX_BYTES`, `HISTORY_KEEP` | 1048576, 12 | kích thước mỗi tệp lịch sử và số tệp giữ vòng |

**Thử bộ canh** (sau khi cài lần đầu, hoặc sau khi đổi cấu hình; **chỉ khi không có Phiên thi**: đường hầm khởi động lại làm trang thi và trang dùng chung ngắt vài giây). Cho bộ canh gọi một địa chỉ không tồn tại để nó tưởng trang hỏng:

```bash
make -C infra prod-active-sessions        # phải không có Phiên thi
sudo sh -c 'printf "PUBLIC_URL=https://thu-bo-canh.invalid\nRESTART_LONG=3\n" >> /etc/exam-tunnel-watch.conf'   # tunnel đủ kết nối nên phải hạ RESTART_LONG mới khởi động lại sau 3 phút
# đợi 4 phút
sudo sed -i '/thu-bo-canh/d;/^RESTART_LONG=3$/d' /etc/exam-tunnel-watch.conf      # BẮT BUỘC gỡ cả hai dòng, nếu không nó khởi động lại mỗi 10 phút
journalctl -u exam-tunnel-watch --since '10 min ago' | grep -E 'lượt|Khởi động lại|trở lại'
```

Đạt khi: nhật ký có 3 lượt hỏng rồi một dòng khởi động lại `cloudflared`; có thư báo `exam-site` hỏng; sau khi gỡ dòng thử, nhật ký ghi trang trả ok trở lại và có thư đã thông. Thử kiểu này không chứng minh khởi động lại chữa được một lần đứt thật.

Nếu Cloudflare chặn: trong mục Security của tên miền, **tắt Bot Fight Mode và Under Attack Mode trong giờ thi** và không đặt giới hạn tần suất theo IP cho `/api/*` (hàng trăm người cùng một IP của trường dễ bị coi là bot).

**Bước 5: đăng nhập và tạo Quản trị viên thứ hai.** Vào `https://exam.plotrackerbluni.site`, đăng nhập `quantri`, đổi mật khẩu (hệ thống buộc). Nên tạo thêm **một Quản trị viên thứ hai** (mục Người dùng, "Tạo Quản trị viên") làm người dự phòng khi quên mật khẩu (Q326).

## 3. Dùng hằng ngày

| Việc | Lệnh |
|---|---|
| Xem tình trạng (pod, container, `/api/health`, số bản api, Phiên thi) | `make -C infra prod-status` |
| Xem log | `make -C infra prod-logs C=api` (`api-2`, `worker`, `web`, `postgres`, `redis`) |
| Có Phiên thi đang diễn ra hoặc sắp bắt đầu không | `make -C infra prod-active-sessions` |
| Dừng pod (giữ dữ liệu) | `make -C infra prod-stop` |
| Bật lại pod | `make -C infra prod-start` |
| Xóa pod và container (**giữ volume dữ liệu**) | `make -C infra prod-down` rồi `prod-up` để dựng lại |
| Tình trạng sao lưu (bản mới nhất, dãy WAL, hàng chờ đẩy, timer) | `make -C infra prod-backup-status` |
| Bật lưu liên tục WAL (dựng lại **chỉ** PostgreSQL, từ chối nếu có Phiên thi) | `make -C infra prod-enable-archiving` |

Mọi việc sao lưu và khôi phục (cài đặt lần đầu, các lệnh chạy tay, khôi phục theo từng kịch bản, báo động): **[khoi-phuc.md](./khoi-phuc.md)**. Hai điểm liên quan đến deploy: (1) container PostgreSQL chỉ bị dựng lại bởi `prod-enable-archiving`/`prod-disable-archiving` và khi `prod-down` rồi dựng lại; `prod-up` và workflow deploy **không** đụng nó, nên các tham số lưu liên tục được giữ qua mọi lần deploy; (2) sau khi merge thay đổi script sao lưu, chạy `make -C infra prod-backup-install` để cập nhật bản chép mà timer dùng.

### Phiên thi và chốt chặn (Q332)

`prod-up`, `prod-stop`, `prod-down` và `prod-scale N=1` **từ chối chạy** nếu có Phiên thi chưa hủy đang diễn ra, sắp bắt đầu trong 60 phút, hoặc có Lượt làm bài đang làm dở. Thay hệ thống giữa giờ thi làm Người dự thi mất kết nối vài giây.

Chỉ ép khi thật sự khẩn cấp (ví dụ lỗi bảo mật nghiêm trọng cần vá ngay) và nhớ báo cho người đang thi:

```bash
FORCE_REASON="vá lỗi bảo mật CVE-…" make -C infra prod-up TAG=<TAG>
```

Lý do được ghi vào `operations.log`.

### Một hay hai bản api (Q335)

Mặc định một bản. **Từ 300 người dự thi trở lên cùng lúc thì bật hai bản** (ca đo 500 người cùng mở kết quả một khoảnh khắc chậm hơn 1 giây khi chỉ một bản; xem [docs/hieu-nang.md](../hieu-nang.md)). Mỗi bản thêm khoảng 0,5 GB bộ nhớ.

```bash
make -C infra prod-scale N=2     # trước buổi thi lớn, lúc chưa có Phiên thi
make -C infra prod-scale N=1     # sau khi xong (bị chốt chặn nếu còn Phiên thi)
```

### Đưa bản mới lên (tay, Q331)

```bash
make -C infra prod-up TAG=<TAG>
```

Lệnh tải ảnh, chạy migration, thay api (rồi api thứ hai nếu có), worker, web, đợi `/api/health`, ghi bản đang chạy vào `~/.local/state/exam-prod/tag`. Api thay lần lượt, đợi từng bản sẵn sàng nên không có khoảng hở; riêng web (một container giữ cổng) mất khoảng 1 giây không kết nối được lúc thay. Lỗi thì in log và thoát khác 0. **Quay lui** là chạy lại với TAG cũ (migration chỉ thêm theo kiểu expand, nên bản cũ vẫn chạy trên cơ sở dữ liệu mới). `prod-up` chỉ làm phần thay bản; **đủ quy trình** (sao lưu trước, kiểm sau, tự lùi, ghi `audit_logs`, dọn ảnh cũ) là `prod-deploy` hoặc workflow GitHub ở mục bên dưới.

### Deploy bằng GitHub (cách dùng hằng ngày, PR 6b)

Workflow `Deploy (bấm tay)` ([`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml)) chạy trên máy WSL này (runner `wsl-exam`), gọi `exam-ctl.sh deploy`. Đây là cách nên dùng: có đủ chốt chặn và để lại dấu vết.

**Điều kiện (làm một lần, đã xong nếu theo mục 2):**
- Pod `prod-exam` đã `prod-bootstrap`.
- **WSL đang mở** và runner `wsl-exam` đang chạy. Kiểm: GitHub → repo → Settings → Actions → Runners: `wsl-exam` phải là **Idle** (xanh). Kiểm trong máy: `systemctl status actions.runner.tvviem-exam-system.wsl-exam.service` thấy `active (running)`. Runner tắt khi tắt WSL, nên deploy chỉ làm được lúc bạn đang mở Ubuntu.
- Environment `production` đã có (người duyệt là bạn, chỉ cho nhánh `main`), và chính sách duyệt PR từ fork là `all_external_contributors`. Kiểm bằng:
  ```bash
  gh api repos/tvviem/exam-system/environments/production --jq '{rules:[.protection_rules[]|.type],policy:.deployment_branch_policy}'
  gh api repos/tvviem/exam-system/actions/permissions/fork-pr-contributor-approval
  ```
  Kết quả đúng: có `required_reviewers` và `branch_policy`; `approval_policy` là `all_external_contributors`.

**Các bước mỗi lần deploy:**

1. **Chờ CI của commit cần deploy xanh đủ.** Ảnh chỉ được đẩy lên GHCR khi kiểm tra và integration xanh, và chỉ ở lần chạy sau khi merge vào `main`. Vừa merge xong thì đợi vài phút cho job "Image api" và "Image web" của lần chạy trên `main` xanh.
2. Vào GitHub → tab **Actions** → chọn **Deploy (bấm tay)** ở cột trái → **Run workflow**.
3. Ô **Branch** để `main`. Ô **Mã commit** để **trống** (= commit mới nhất của `main`). Ô **lý do ép** để **trống** (chỉ điền khi khẩn cấp, xem bên dưới). Bấm **Run workflow** màu xanh.
4. Lần chạy hiện trạng thái vàng "Waiting" kèm **Review deployments**. Mở lần chạy, bấm **Review deployments**, tick `production`, bấm **Approve and deploy**. (Bước này có chủ đích: để bạn xem lại trước khi chạy lệnh thật trên máy.)
5. Theo dõi log. Bình thường mất khoảng 30–60 giây. Xong thì mở **Summary** của lần chạy để đọc tóm tắt (bảng dưới).
6. Kiểm bằng trình duyệt: mở địa chỉ hệ thống, đăng nhập Quản trị viên, vào **Nhật ký** (Nhật ký thao tác): có dòng **Đưa bản mới lên** với bản cũ → bản mới, người bấm và đường dẫn lần chạy.
7. Kiểm "người giám sát" của container còn sống (nên làm sau mỗi deploy qua GitHub; giải thích ở mục "Lỗi thường gặp", dòng 502 + `Stopping`):
   ```bash
   for c in api worker web; do p=$(podman inspect -f '{{.State.ConmonPid}}' prod-exam-$c); echo "$c conmon=$p $(ps -p $p -o comm= || echo CHẾT)"; done
   ```
   Cả ba dòng phải ra `conmon`. Có dòng `CHẾT` thì lần deploy kế tiếp sẽ kẹt: chạy khôi phục ở mục "Lỗi thường gặp" ngay lúc không có Phiên thi.

**Đã thử qua runner thật (8–9/11/2026):** deploy bản mới → lùi bản bằng mã cũ → deploy lại, cả ba lần đạt và conmon sống sau mỗi lần (chi tiết ở `docs/plan/slice-6.md`, mục PR 6b.1).

**Đọc tóm tắt (Summary):**

| Dòng | Ý nghĩa | Cần làm |
|---|---|---|
| ✅ Chốt chặn Phiên thi | Không có Phiên thi đang diễn ra hay sắp bắt đầu (trong 60 phút) | không |
| ⚠️ Chốt chặn Phiên thi: ép | Bạn đã điền lý do ép | đảm bảo thật sự cần |
| ✅ Sao lưu trước deploy | Đã chụp `pg_dump` vào `~/exam-prod-backups/truoc-deploy-…dump` và kiểm đọc được | giữ nguyên |
| ✅ Kiểm trong máy | `/api/health` ok, PostgreSQL và Redis up, `version` đúng bằng bản vừa chọn | không |
| ✅ / ⚠️ Địa chỉ công khai | ✅ người dự thi vào được bằng tên miền; ⚠️ chưa vào được (thường do tunnel Cloudflare), **không phải lỗi của bản mới** | ⚠️: xem mục 2 (tunnel) và bảng lỗi bên dưới |
| ✅ Đã ghi `audit_logs` | Có dòng lịch sử trong cơ sở dữ liệu | không |
| ❌ Bản mới lỗi … ✅ Đã **lùi về bản …** | Bản mới không lên, workflow đã **tự lùi một lần** về bản trước; lần chạy báo đỏ để bạn không bỏ sót | đọc log cuối trong Summary, sửa lỗi rồi deploy lại bản mới |
| 🛑 Lùi … cũng lỗi | Cả hai bản đều không lên: hệ thống có thể đang ngừng | xem bảng lỗi bên dưới |

**Lùi bản (rollback) có chủ đích:**
1. Tìm mã của bản tốt trước đó: trong **Summary** của lần chạy trước, dòng "Tag đang chạy trước đó"; hoặc trên máy `cat ~/.local/state/exam-prod/deployed-tags` (mỗi dòng một bản, dòng cuối là bản đang chạy).
2. **Run workflow** như trên nhưng điền mã đó vào ô **Mã commit** (7–40 ký tự `0-9a-f`; mã rút gọn được). Workflow từ chối nếu mã không thuộc `main` hoặc ảnh không còn.
3. Chỉ lùi **mã** ứng dụng, không lùi dữ liệu. Migration chỉ thêm (kiểu expand) nên bản cũ vẫn chạy trên cơ sở dữ liệu mới. Ảnh của 3 bản gần nhất được giữ sẵn trên máy nên lùi rất nhanh; bản cũ hơn sẽ được tải lại từ GHCR.

**Ép khi khẩn cấp:** điền **lý do ép** (một dòng) khi có lỗi nghiêm trọng cần sửa ngay mà đang có Phiên thi, hoặc sao lưu trước deploy hỏng nhưng bắt buộc phải deploy. Lý do được ghi vào Summary, `operations.log` và `audit_logs`. Deploy lúc có Phiên thi làm thí sinh gián đoạn vài giây đến khoảng 25 giây (Socket.IO tự nối lại, bài đã lưu không mất); chỉ dùng khi lợi hơn hại.

**Chạy từ terminal (khi GitHub hoặc runner không dùng được):**
```bash
make -C infra prod-deploy TAG=<mã commit đầy đủ>        # đủ quy trình như workflow
FORCE_REASON="lý do" make -C infra prod-deploy TAG=...   # ép khẩn cấp
```
Tóm tắt ghi ở `~/.local/state/exam-prod/last-deploy-summary.md`, log lỗi ở `last-failure.log`.

**Sao lưu trước deploy:** file `~/exam-prod-backups/truoc-deploy-<ngày-giờ>-<bản cũ>.dump` (định dạng `pg_dump -Fc`), mỗi lần deploy một file, giữ 10 file mới nhất. Chỉ chống được lỗi phần mềm/migration, **không** chống hỏng ổ đĩa; sao lưu định kỳ và ngoài máy là phần của [khoi-phuc.md](./khoi-phuc.md). Khôi phục từ file này: `bash infra/scripts/exam-backup.sh restore-dump ~/exam-prod-backups/truoc-deploy-….dump` (khoi-phuc.md mục 5.2).

**Quy ước cho người sửa script (Q349):** workflow luôn dùng `infra/scripts/exam-ctl.sh` của commit `main` lúc bấm, kể cả khi lùi ảnh về bản cũ. Vì vậy script vận hành chỉ được gọi những lệnh mà **ảnh cũ cũng có** (hiện: `node dist/db/migrate.js`, `node dist/cli/main.js bootstrap-admin|recover-admin`). Cần lệnh mới trong ảnh thì phát hành lệnh đó trước một lần rồi mới dùng trong script, hoặc script dò xem có lệnh rồi mới gọi. Mỗi lần sửa script, chạy thử `prod-deploy` trên pod `drill` (mục 7) với một ảnh cũ.

**Ba lớp bảo vệ máy (vì repo công khai và runner chạy lệnh thật trên máy này):** (1) workflow chỉ có sự kiện bấm tay, `ci.yml` không dùng runner `wsl-exam`; (2) PR từ người ngoài phải chờ bạn duyệt mới chạy CI; (3) mỗi lần deploy cần bạn bấm Approve, và Environment chỉ nhận lần chạy từ nhánh `main`. Giải thích và lý do ở [docs/plan/slice-6.md](../plan/slice-6.md), Q342–Q343. Đừng nới các lớp này; nếu thêm người cộng tác, bật `prevent_self_review` cho Environment.

## 4. Mở WSL thì hệ thống tự dựng lại (Q334)

Mở Ubuntu thì WSL khởi động systemd và mọi thứ cần cho hệ thống tự chạy, không phải gõ lệnh:

| Thành phần | Dịch vụ | Kiểm |
|---|---|---|
| Pod ứng dụng | `exam-prod.service` (systemd người dùng, `prod-bootstrap` cài; cần `Linger=yes`) | `systemctl --user status exam-prod.service` phải `active (exited)` |
| Đường hầm | `cloudflared.service` (hệ thống) | `curl -s http://127.0.0.1:20241/ready` |
| Lịch sao lưu | `exam-backup-*.timer` (người dùng, sau `prod-backup-enable`) | `systemctl --user list-timers 'exam-backup-*'` |
| Bộ canh đường vào | `exam-tunnel-watch.timer` (hệ thống, sau `install` ở mục 2) | `systemctl is-active exam-tunnel-watch.timer` |

Tắt WSL thì dịch vụ dừng pod êm (PostgreSQL tắt sạch); mọi thành phần trên cùng ngừng, **kể cả bộ canh**, nên không có gì trong máy báo được.

**Ubuntu phải đang chạy thì trang mới vào được:**
- **Không** trông vào việc Windows tự mở WSL: Windows khởi động lại (mất điện, cập nhật) thì hệ thống ngừng đến khi bạn mở Ubuntu.
- **Giữ ít nhất một cửa sổ Ubuntu mở** cho chắc. *Chưa kiểm chứng* rằng đóng hết cửa sổ thì WSL tự dừng: lần ngừng 16:28–21:14 ngày 30/11/2026 từng được ghi là do thoát hết phiên Ubuntu, nhưng nhật ký Windows cho thấy đó là **tắt máy** ([su-co.md](./su-co.md)). Điều chắc chắn: **tắt máy từ menu Start, mất điện và máy tự ngủ (nhất là khi chạy pin)** đều làm trang ngừng.
- Tắt chế độ ngủ khi cắm sạc (đóng nắp cũng có thể là ngủ) và đặt giờ hoạt động cho Windows Update.

**Sau khi mở lại:** đợi 1–2 phút rồi chạy `make -C infra prod-preflight`; phải đạt hết, gồm các dòng đường hầm và "bộ canh tunnel đang bật". Trang lên chậm quá 3 phút có thể sinh một thư báo hỏng rồi một thư đã thông; đó là bình thường.

**Trước khi tắt máy, tắt WSL hoặc chạy `wsl --shutdown`:** chạy `make -C infra prod-active-sessions` và xem lịch Phiên thi; không tắt khi đang hoặc sắp có Phiên thi.

## 5. Quên mật khẩu Quản trị viên

**Người ra đề và Người dự thi** quên mật khẩu: dùng **"Quên mật khẩu?"** ở màn đăng nhập, hoặc Quản trị viên tạo **Liên kết hỗ trợ**; xem [tai-khoan-va-mat-khau.md](./tai-khoan-va-mat-khau.md) mục 3. **Quản trị viên** quên mật khẩu và không nhận được thư, mà không còn Quản trị viên nào vào được: người có quyền vào máy khôi phục:

```bash
make -C infra prod-recover-admin ADMIN=quantri
```

Lệnh mở Khóa đăng nhập, gỡ khóa tạm, in **một lần** mật khẩu tạm (hạn 7 ngày, buộc đổi khi đăng nhập), thu hồi mọi phiên đăng nhập và ghi nhật ký (`cli.recover-admin`). Có Quản trị viên thứ hai thì chính người đó tạo **Liên kết hỗ trợ** trong giao diện cũng được.

## 6. Xóa toàn bộ dữ liệu thật và dựng lại từ đầu (làm tay, không có lệnh make)

Chỉ làm khi chắc chắn không cần dữ liệu nữa (ví dụ xóa dữ liệu thử sau khi triển khai bản đầu để tạo lại Quản trị viên). **Không hoàn tác.** Không có lệnh make nào xóa volume (chính sách của dự án).

**Chỉ `prod-down` rồi xóa volume là không đủ khi sao lưu đã bật.** Diễn tập trên pod `drill-exam` và lần reset prod thật (18/11/2026) cho thấy ba lỗi:

| Làm thiếu | Hậu quả |
|---|---|
| Quên xóa cờ `~/.local/state/exam-prod/archiving` và thư mục sao lưu cũ | PostgreSQL mới chạy lưu liên tục ngay từ đầu, WAL mới trùng tên WAL cũ nhưng khác nội dung. `pg-archive-wal.sh` từ chối ghi đè nên `archive_command` lỗi liên tục, `pg_wal` đầy dần và có thể làm đầy đĩa |
| Dọn thư mục WSL nhưng quên sổ đẩy, ổ D: và R2 | **Lỗi âm thầm.** `rclone copy --ignore-existing` bỏ qua WAL trùng tên nên WAL mới không lên R2 và ổ D:, `push` không in gì. Hệ thống tưởng đã sao lưu nhưng CSDL mới không có bản nào ngoài máy |
| Quên dọn sổ mã băm khóa bí mật `~/.local/state/exam-prod/secrets-hashes.txt` | **Lỗi âm thầm, lộ ra ở lần reset prod thật (bài diễn tập không bắt được).** `api.env` và `postgres.env` được giữ nguyên nên mã băm không đổi, `sync_secrets` không lưu lại, và `khoa/` của chuỗi mới (ổ D:, `v2/khoa/` trên R2) **rỗng**. Mọi bản mã hóa khóa bí mật chỉ còn ở chuỗi cũ; khôi phục sang máy khác bằng `fetch-r2` dừng ở bước 1/5 với lỗi "R2 không có đủ api.env và postgres.env". Hai thư mục `weekly/` và `monthly/` vắng ở ổ D: ngay sau reset thì **bình thường** (chỉ có bản đêm Chủ nhật và mùng 1) |

Cách tránh: dọn dấu vết sao lưu cũ và cho R2 một tiền tố mới `v2/`. Bản sao lưu cũ **đổi tên chứ không xóa** để còn lối lui; xóa hẳn sau (mục "Dọn dữ liệu sao lưu cũ" bên dưới).

**Giữ nguyên:** `~/exam-prod-secrets/api.env` và `postgres.env` (khóa, cấu hình SMTP; `prod-bootstrap` không sinh lại khi file đã có), khóa gpg, timer systemd. **Mất:** mọi tài khoản, phiên đăng nhập (Redis không có volume nên người dùng phải đăng nhập lại), đề thi, kết quả.

**Trước khi bắt đầu:** không được có Phiên thi, và phải tạo trước **5 quy tắc vòng đời mới trên R2** (Cloudflare, Object lifecycle rules) cho tiền tố mới, cùng số ngày với 5 quy tắc cũ ([khoi-phuc.md mục 4.2](./khoi-phuc.md)): `v2/daily/` 7 ngày, `v2/weekly/` 28 ngày, `v2/monthly/` 180 ngày, `v2/wal/` 7 ngày, `v2/base/` 15 ngày. Quy tắc cũ (`daily/`, `wal/`...) **không** áp dụng cho `v2/`; thiếu quy tắc mới thì `v2/` phình mãi và vượt giới hạn 10 GB.

```bash
# 1. Không có Phiên thi (lệnh thoát khác 0 nếu có)
make -C infra prod-active-sessions

# 2. Bản dump cuối cùng; chép ra chỗ riêng nếu muốn giữ
make -C infra prod-backup-dump

# 3. Tắt timer sao lưu để chúng không chạy giữa chừng
make -C infra prod-backup-disable

# 4. Xóa pod và volume
make -C infra prod-down
podman volume rm exam_pgdata exam_media

# 5. Dọn dấu vết sao lưu của CSDL cũ (đổi tên, không xóa; hậu tố là ngày làm)
mv ~/exam-prod-backups ~/exam-prod-backups-cu-20261118
mv /mnt/d/exam-prod-backups /mnt/d/exam-prod-backups-cu-20261118
mv ~/.local/state/exam-prod/push-ledger ~/.local/state/exam-prod/push-ledger-cu
mv ~/.local/state/exam-prod/secrets-hashes.txt ~/.local/state/exam-prod/secrets-hashes-cu.txt
rm ~/.local/state/exam-prod/archiving
# ...và thêm một dòng vào ~/exam-prod-secrets/backup.env để R2 dùng tiền tố mới
# (các lệnh sao lưu, timer và fetch-r2 đều đọc file này nên tự theo):
#   EXAM_R2_REMOTE=exam_r2:exam-backup/v2

# 6. Dựng lại và tạo Quản trị viên mới (hỏi họ tên và mật khẩu từ 10 ký tự;
#    tên đăng nhập mặc định quantri, đổi bằng EXAM_ADMIN_USERNAME=<tên>)
make -C infra prod-bootstrap TAG=<mã commit đang chạy>

# 7. Kiểm R2 ghi và đọc được ở tiền tố mới (check ghi selftest/ok.txt dưới v2/)
make -C infra prod-backup-check   # dòng "lưu liên tục WAL chưa bật" ở bước này là bình thường

# 8. Bật lại sao lưu theo thứ tự
make -C infra prod-enable-archiving
make -C infra prod-backup-dump
make -C infra prod-backup-basebackup ARGS=--force
make -C infra prod-backup-push
make -C infra prod-backup-status      # phải thấy: Sức khỏe archive ổn, Dãy WAL liền nhau, Chờ đẩy 0 / 0
ls ~/exam-prod-backups/khoa /mnt/d/exam-prod-backups/khoa   # mỗi nơi PHẢI có api.env-….gpg và postgres.env-….gpg
make -C infra prod-backup-enable

# 9. Kiểm trước khi dùng thật (sẽ cảnh báo thiếu Quản trị viên thứ hai cho đến khi tạo thêm)
make -C infra prod-preflight
```

**Lưu ý:** `prod-backup-check` in từng dòng ✓ ✗ và đòi lưu liên tục đã bật, nên chạy trước `prod-enable-archiving` thì dòng đó đỏ; chỉ cần dòng "R2 ghi và đọc được" đạt, rồi `prod-backup-enable` ở bước 8 tự chạy lại `check` đầy đủ. Cách ghi `exam_r2:<bucket>/v2` (đường dẫn con trong bucket) đã được diễn tập trên R2 **giả** (thư mục), **chưa** thử trên R2 thật: bước 7 là lần thử đầu. Các lệnh `rclone lsf exam_r2:$R2_BUCKET/wal` trong [khoi-phuc.md](./khoi-phuc.md) từ nay đổi thành `exam_r2:$R2_BUCKET/v2/wal`. Nếu có bản chép `backup.env` ở Bitwarden hoặc `~/dr-input/backup.env` (diễn tập khôi phục), cập nhật cả dòng `EXAM_R2_REMOTE` ở đó.

### Dọn dữ liệu sao lưu cũ

Chỉ xóa khi chuỗi sao lưu mới đã chạy ít nhất một bản đêm và `prod-backup-restore-test` đạt (lúc đó dữ liệu cũ không còn là chỗ lui duy nhất).

| Nơi | Xóa gì | Tự hết hạn? |
|---|---|---|
| R2, `wal/`, `base/`, `daily/`, `weekly/`, `monthly/` (tiền tố cũ, không có `v2/`) | toàn bộ | có (7, 15, 7, 28, 180 ngày theo quy tắc cũ); xóa tay được cho gọn |
| R2, `khoa/` (bản mã hóa của `api.env` và `postgres.env`) | toàn bộ, **sau khi** `v2/khoa/` có đủ cả `api.env-….gpg` và `postgres.env-….gpg` (xem bằng `rclone lsf exam_r2:$R2_BUCKET/v2/khoa`) và đã giải mã thử được một bản | **không bao giờ**: phải xóa tay |
| Ổ D: | `/mnt/d/exam-prod-backups-cu-20261118` | không |
| WSL | `~/exam-prod-backups-cu-20261118` (gồm các bản `truoc-deploy-*.dump`) và `~/.local/state/exam-prod/push-ledger-cu`, `secrets-hashes-cu.txt` | không |

Liệt kê R2 trước khi xóa (nạp `backup.env` và biến `RCLONE_CONFIG_EXAM_R2_*` như ở [khoi-phuc.md mục 4.8](./khoi-phuc.md)), kiểm kỹ rồi mới `rclone purge` từng thư mục cũ. **Không** xóa `v2/`:

```bash
rclone lsf -R --files-only exam_r2:$R2_BUCKET | grep -v '^v2/'
rclone purge exam_r2:$R2_BUCKET/wal    # lặp lại cho base, daily, weekly, monthly, khoa
```

Khóa API R2 hiện **có** quyền xóa ([khoi-phuc.md mục 4.9.3](./khoi-phuc.md)).

## 7. Thử trên pod tạm (`drill-exam`)

Muốn thử script hoặc ảnh mà không đụng dữ liệu thật, thêm `EXAM_STAGE=drill`: pod `drill-exam`, web `127.0.0.1:8190`, PostgreSQL `127.0.0.1:5437`, volume `drill_exam_*`, bí mật ở `~/exam-drill-secrets/`, không cài dịch vụ systemd (trừ khi đặt `EXAM_INSTALL_SERVICE=1`). Đặt `EXAM_ADMIN_FULL_NAME` và `EXAM_ADMIN_PASSWORD` để khỏi bị hỏi. Ảnh tự build dùng `API_IMAGE=…` và `WEB_IMAGE=…`.

```bash
EXAM_STAGE=drill EXAM_ADMIN_FULL_NAME="Thử" EXAM_ADMIN_PASSWORD="mat-khau-thu-10" \
  make -C infra prod-bootstrap TAG=<TAG>
# …thử…
EXAM_STAGE=drill make -C infra prod-down
podman volume rm drill_exam_pgdata drill_exam_media && rm -rf ~/exam-drill-secrets ~/.local/state/exam-drill ~/exam-drill-backups
```

Thử quy trình deploy đủ bước (không đụng dữ liệu thật): `EXAM_STAGE=drill make -C infra prod-deploy TAG=<TAG>`. Muốn thử ca bản mới lỗi thì dựng một ảnh cố tình hỏng (ví dụ `FROM <ảnh api tốt>` rồi `CMD ["node","-e","process.exit(1)"]`), gắn tên cùng kho với ảnh tốt (`localhost/exam-api:bad` và `localhost/exam-api:good`) và chạy `API_IMAGE=… WEB_IMAGE=… EXAM_STAGE=drill make -C infra prod-deploy`: workflow phải báo đỏ và tự lùi về bản trước. Thư mục sao lưu của pod thử là `~/exam-drill-backups`.

## 8. Lỗi thường gặp

| Triệu chứng | Nguyên nhân và cách xử lý |
|---|---|
| `Thiếu TAG` | Đưa `TAG=<mã commit đầy đủ>` vào lệnh |
| Tải ảnh lỗi `manifest unknown` | Ảnh của commit đó chưa build xong (hoặc commit không nằm trên `main`); đợi job "Image api/web" trong Actions |
| `Từ chối … vì có Phiên thi` | Đúng thiết kế (Q332); đợi hết giờ hoặc ép khẩn cấp theo mục 3 |
| `/api/health` không trả lời sau 60 giây | Xem log in ra; `make -C infra prod-logs C=api` và `C=postgres` |
| `/_media/` (ảnh) trả 403 | api ghi file `0600` bằng uid 1000, nginx phải chạy cùng uid (ảnh web đã cấu hình `user node`); kiểm bản web đang chạy là bản mới |
| `prod-bootstrap` lỗi giữa chừng | Lần dựng đầu chưa có dữ liệu thật nên làm lại được: `make -C infra prod-down`, `podman volume rm exam_pgdata exam_media`, chạy lại `prod-bootstrap` (các file bí mật cũ được giữ, **không** sinh lại). Đã có dữ liệu thật thì **không** xóa volume |
| Mở WSL mà hệ thống không lên | `systemctl --user status exam-prod.service`; chạy tay `make -C infra prod-start` |
| Redis tự khởi động lại, bộ nhớ gần 256 MB | `make -C infra prod-preflight` báo dòng **bộ nhớ Redis**; xem thêm `podman exec prod-exam-redis redis-cli dbsize` và `info memory`. Bản dựng trước 29/11/2026 giữ mãi bản ghi của job theo lịch; đưa bản mới lên là worker tự dọn. `used_memory_human` bình thường chỉ vài chục MB |
| Hết chỗ đĩa | `podman system df`; log container giới hạn 10 MB mỗi cái |
| Workflow deploy kẹt ở "Waiting" mãi | Chưa bấm **Review deployments → Approve**; hoặc runner `wsl-exam` đang offline (WSL tắt): mở Ubuntu rồi `systemctl status actions.runner.tvviem-exam-system.wsl-exam.service` |
| Workflow báo "Chưa có ảnh …" | CI của commit đó chưa xong hoặc đỏ; chờ job "Image api/web" trên `main` xanh rồi bấm lại |
| Workflow báo "Commit … không nằm trong nhánh main" | Chỉ deploy được commit của `main`; dán mã đúng hoặc để trống ô mã |
| "Không sao lưu được trước deploy nên dừng" | Hệ thống đang chạy chưa bị đụng. Kiểm chỗ đĩa (`df -h ~`, `du -sh ~/exam-prod-backups`) và `make -C infra prod-status`; xử lý xong thì bấm lại. Khẩn cấp thì điền lý do ép |
| Summary ⚠️ "Địa chỉ công khai chưa trả lời" | Hệ thống trong máy chạy tốt; lỗi nằm ở đường ra ngoài: kiểm tunnel (`systemctl status cloudflared`, `/etc/cloudflared/config.yml` có host `exam.…`), rồi `curl -fsS https://<tên miền>/api/health` |
| Trang công khai không vào được (mã 530 hoặc 1033) trong khi `curl -s http://127.0.0.1:8180/api/health` vẫn ok | Đường hầm đứt. Xem số kết nối: `curl -s http://127.0.0.1:20241/ready`; nhật ký: `journalctl -u cloudflared -n 50`. Khởi động lại: `sudo systemctl restart cloudflared` (bộ canh ở mục 2 tự làm sau 3 phút). Vẫn lỗi: kiểm mạng của máy, dòng `protocol: http2` trong `/etc/cloudflared/config.yml`, đổi sang đường mạng khác (dây mạng hoặc 4G) rồi khởi động lại |
| Summary 🛑 "Lùi … cũng lỗi" | `make -C infra prod-status`, `prod-logs C=api`, `C=postgres`. Thường do PostgreSQL hoặc Redis chết: `podman pod restart prod-exam`. Dữ liệu còn nguyên; bản sao lưu trước deploy nằm ở `~/exam-prod-backups` |
| Trang trả 502, `prod-status` thấy container ở trạng thái `Stopping` (hoặc `podman rm` báo `container state improper`) | Container mất người giám sát (`conmon` chết). Khôi phục: `podman rm -f -t 5 prod-exam-api prod-exam-worker prod-exam-web` (không đụng PostgreSQL, Redis và volume), rồi `make -C infra prod-up TAG=<bản tốt>` (tag đang chạy xem ở `cat ~/.local/state/exam-prod/tag`). Nguyên nhân đã sửa ở PR 6b.1 (runner GitHub giết `conmon`), xem `docs/plan/slice-6.md` |
| `prod-backup-status` ghi CHƯA/LỖI, hoặc nhận thư "im lặng" từ healthchecks | Xem [khoi-phuc.md mục 3](./khoi-phuc.md): timer có chạy không (`systemctl --user list-timers 'exam-backup-*'`), `journalctl --user -u exam-backup-nightly.service -n 50`, sổ `backup-runs.jsonl` |
| Workflow đỏ ở bước "Chuẩn bị Podman" | Không thấy pod `prod-exam`: chưa bootstrap hoặc runner chạy bằng người dùng khác `tvviem` |
