#!/usr/bin/env bash
# Thử bộ canh đường vào công khai (exam-tunnel-watch.sh) bằng curl và systemctl GIẢ: không cần root, mất vài giây.
#   bash infra/scripts/test-tunnel-watch.sh
set -uo pipefail
here="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
script="$here/exam-tunnel-watch.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
cat >"$work/bin/curl" <<'FAKE'
#!/usr/bin/env bash
# Trả lời theo biến: PUBLIC = ok|down|timeout|sick; LOCAL = ok|down; READY = số kết nối, rỗng là không hỏi được.
# Ghi lại mọi lần báo healthchecks. Có -w thì thêm dòng số đo như curl thật: mã|tra tên|nối|tổng|lỗi.
url="${*: -1}"
args=" $* "
answer() { # thân, mã HTTP, tổng giây, lỗi curl, mã thoát
  printf '%s' "$1"
  [[ "$args" != *" -w "* ]] || printf '\n%s|0.012000|0.051000|%s|%s' "$2" "$3" "$4"
  echo
  exit "${5:-0}"
}
ok='{"status":"ok","version":"x","postgres":"up","redis":"up"}'
case "$url" in
  https://exam.test/api/health)
    case "${PUBLIC:-ok}" in
      ok) answer "$ok" 200 0.250000 "" ;;
      down) answer "error code: 1033" 530 0.200000 "" ;;
      timeout) answer "" 000 8.001000 "Resolving timed out after 8001 milliseconds" 28 ;;
      sick) answer '{"status":"error","redis":"down"}' 200 0.300000 "" ;;
    esac ;;
  http://127.0.0.1:8180/api/health) [ "${LOCAL:-ok}" = ok ] && echo "$ok" || exit 7 ;;
  http://127.0.0.1:20241/ready) [ -n "${READY-4}" ] && echo "{\"status\":200,\"readyConnections\":${READY-4}}" || exit 7 ;;
  https://hc.test/*) echo "$url" >>"$FAKE_LOG.hc" ;;
  *) exit 7 ;;
esac
FAKE
cat >"$work/bin/systemctl" <<'FAKE'
#!/usr/bin/env bash
case "$1" in
  is-active) echo "${SERVICE_STATE:-active}" ;;
  *)
    echo "$*" >>"$FAKE_LOG.systemctl"
    # Khởi động lại mà chờ kết quả thì treo (như 2/12/2026, hơn 80 giây): HANG=giây.
    [[ " $* " == *" --no-block "* ]] || sleep "${HANG:-0}" ;;
esac
FAKE
# Tra tên miền trong máy: DNS = ok|down (down = hết giờ chờ như ngày 2/12/2026).
cat >"$work/bin/getent" <<'FAKE'
#!/usr/bin/env bash
[ "${DNS:-ok}" = ok ] && { echo "104.16.0.1  edge.test"; exit 0; }
exit 2
FAKE
# powershell.exe giả: in các mã sự kiện Windows trong PS_IDS (cách nhau bằng dấu cách), mỗi mã một dòng.
cat >"$work/bin/powershell" <<'FAKE'
#!/usr/bin/env bash
for id in ${PS_IDS:-}; do echo "$id"; done
FAKE
chmod +x "$work/bin/curl" "$work/bin/systemctl" "$work/bin/getent" "$work/bin/powershell"
echo boot-B >"$work/boot"
printf 'PUBLIC_URL=https://exam.test\nHC_SITE_URL=https://hc.test/abc\n' >"$work/conf"

fail=0
reset() { rm -rf "$work/state" "$work"/log.*; }
watch() { # biến=giá trị... : chạy một lượt canh
  env PATH="$work/bin:$PATH" FAKE_LOG="$work/log" TUNNEL_WATCH_CONF="$work/conf" TUNNEL_WATCH_STATE="$work/state" \
    TUNNEL_WATCH_BOOT_ID="$work/boot" POWERSHELL="$work/bin/powershell" "$@" timeout 8 bash "$script" run >>"$work/log.out" 2>&1
}
times() { local n="$1" i; shift; for i in $(seq "$n"); do watch "$@"; done; }
restarts() { cat "$work/log.systemctl" 2>/dev/null | grep -c '^restart --no-block cloudflared$' || true; }
pings() { sed 's#https://hc.test/abc##; s#^$#ok#' "$work/log.hc" 2>/dev/null | tr '\n' ' '; }
expect() { # mô tả, số lần khởi động lại, chuỗi báo healthchecks
  local got; got="$(restarts)|$(pings)"
  if [ "$got" = "$2|$3" ]; then echo "ok   $1"; else
    echo "LỖI $1: mong '$2|$3', nhận '$got'"; sed 's/^/     /' "$work/log.out" 2>/dev/null; fail=1
  fi
}

reset; times 3
expect "thông suốt: chỉ báo còn sống, không đụng tunnel" 0 "ok ok ok "

reset; times 2 PUBLIC=down
expect "hỏng 2 lượt: chưa làm gì (tránh báo giả)" 0 ""

reset; times 3 PUBLIC=down READY=0
expect "hỏng 3 lượt, tunnel 0 kết nối, ứng dụng khỏe: khởi động lại tunnel và báo hỏng" 1 "/fail "

reset; times 3 PUBLIC=down LOCAL=down READY=0
expect "không còn kết nối nào: khởi động lại dù ứng dụng cũng đang hỏng" 1 "/fail "

reset; times 4 PUBLIC=down LOCAL=down READY=4
expect "ứng dụng hỏng, tunnel còn kết nối: chỉ báo, không khởi động lại" 0 "/fail /fail "

reset; times 3 PUBLIC=down READY=
expect "cloudflared không trả lời mà trong máy khỏe: khởi động lại" 1 "/fail "

reset; times 8 PUBLIC=down READY=0
expect "vẫn hỏng sau khi khởi động lại: không lặp trong 10 phút" 1 "/fail /fail /fail /fail /fail /fail "

reset; times 3 PUBLIC=down READY=0
printf '%s\n' "$(($(date +%s) - 601))" >"$work/state/last-restart"
times 3 PUBLIC=down READY=0
expect "quá 10 phút vẫn hỏng: khởi động lại lần nữa" 2 "/fail /fail /fail /fail "

reset; times 2 PUBLIC=down; watch; times 2 PUBLIC=down
expect "thông lại giữa chừng thì đếm lại từ đầu" 0 "ok "

reset; times 4 PUBLIC=down READY=0 SERVICE_STATE=inactive
expect "người vận hành đã dừng dịch vụ: không tự bật lại" 0 "/fail /fail "

reset; times 3 PUBLIC=down READY= SERVICE_STATE=failed
expect "dịch vụ đã chết: bật lại" 1 "/fail "

reset; printf 'PUBLIC_URL=https://exam.test\n' >"$work/conf"; times 3 PUBLIC=down READY=0
expect "chưa đặt địa chỉ healthchecks: vẫn tự phục hồi" 1 ""

reasons() { # mô tả, các đoạn chữ phải có trong nhật ký của lượt vừa chạy
  local name="$1" want missing=""
  shift
  for want in "$@"; do grep -qF -- "$want" "$work/log.out" || missing="$missing [$want]"; done
  if [ -z "$missing" ]; then echo "ok   $name"; else
    echo "LỖI $name: nhật ký thiếu$missing"; sed 's/^/     /' "$work/log.out" 2>/dev/null; fail=1
  fi
}
reset; watch PUBLIC=down
reasons "ghi lý do: mã lỗi của Cloudflare và thời gian" "(lượt 1)" "mã HTTP 530 (error code: 1033)" "tra tên 0.012000s, nối 0.051000s, tổng 0.200000s"
reset; watch PUBLIC=timeout
reasons "ghi lý do: hết giờ chờ, lỗi của curl" "Resolving timed out after 8001 milliseconds" "tổng 8.001000s"
reset; watch PUBLIC=sick
reasons "ghi lý do: trả lời được nhưng ứng dụng báo không ok" "mã HTTP 200" 'trả lời không ok'
reset; watch
if [ ! -s "$work/log.out" ]; then echo "ok   lượt thông suốt không ghi gì"; else echo "LỖI lượt thông suốt có ghi"; cat "$work/log.out"; fail=1; fi


# Q568 (docs/plan/bo-canh-may-chu-thiet-ke.md mục 3.1): chỉ khởi động lại khi lỗi nằm ở tunnel.
printf 'PUBLIC_URL=https://exam.test\nHC_SITE_URL=https://hc.test/abc\n' >"$work/conf"
reset; times 5 PUBLIC=timeout READY=4 DNS=down
expect "đủ 4 kết nối mà máy tra tên miền lỗi (2/12/2026): không khởi động lại, vẫn báo hỏng" 0 "/fail /fail /fail "
reasons "ghi lý do không khởi động lại" "Tra tên miền trong máy: lỗi" "Không khởi động lại"

reset; times 9 PUBLIC=down READY=4
expect "đủ 4 kết nối, tên miền tốt, mới hỏng 9 lượt: chưa khởi động lại" 0 "/fail /fail /fail /fail /fail /fail /fail "

reset; times 10 PUBLIC=down READY=4
expect "đủ 4 kết nối, tên miền tốt, hỏng 10 lượt liền (530 kéo dài như 1/12): khởi động lại" 1 "/fail /fail /fail /fail /fail /fail /fail /fail "

reset; times 3 PUBLIC=down READY=2
expect "mất một phần kết nối (2/4), tên miền tốt: khởi động lại" 1 "/fail "

reset; times 3 PUBLIC=down READY=2 DNS=down
expect "mất một phần kết nối nhưng máy tra tên miền lỗi: không khởi động lại" 0 "/fail "

reset; times 3 PUBLIC=timeout READY=0 DNS=down
expect "tunnel 0 kết nối: khởi động lại dù máy tra tên miền lỗi" 1 "/fail "

reset; times 3 PUBLIC=down READY=0 HANG=15
expect "lệnh khởi động lại không chờ kết quả: lượt canh vẫn xong trong giây (không bị systemd ngắt)" 1 "/fail "

# W2 (mục 3.2): điểm sống, khoảng ngừng và lịch sử (docs/plan/bo-canh-may-chu-thiet-ke.md).
printf 'PUBLIC_URL=https://exam.test\nHC_SITE_URL=https://hc.test/abc\n' >"$work/conf"
hist() { cat "$work/state/history.jsonl" 2>/dev/null; }
beat() { # tuổi (giây) của điểm sống cũ, boot_id cũ
  mkdir -p "$work/state"
  printf '%s %s\n' "$(($(date +%s) - $1))" "$2" >"$work/state/heartbeat"
}
has() { # mô tả, các đoạn phải có trong history.jsonl
  local name="$1" want missing=""
  shift
  for want in "$@"; do hist | grep -qF -- "$want" || missing="$missing [$want]"; done
  if [ -z "$missing" ]; then echo "ok   $name"; else
    echo "LỖI $name: lịch sử thiếu$missing"; hist | sed 's/^/     /'; fail=1
  fi
}
lines() { # mô tả, số dòng mong đợi trong history.jsonl
  local got; got="$(hist | grep -c . || true)"
  if [ "$got" = "$2" ]; then echo "ok   $1"; else echo "LỖI $1: mong $2 dòng, có $got"; hist | sed 's/^/     /'; fail=1; fi
}

reset; watch
if [ -s "$work/state/heartbeat" ]; then lines "lượt đầu tiên: ghi điểm sống, chưa có khoảng ngừng" 0; else echo "LỖI không ghi điểm sống"; fail=1; fi

reset; beat 4680 boot-B; watch PS_IDS="506 507"
has "máy ngủ 78 phút (cùng lần khởi động, Windows ghi 506 507)" '"loai":"ngung"' '"phut":78' '"nguyen_nhan":"ngu"' '"nguon":"windows"' '"ubuntu_khoi_dong_lai":false'

reset; beat 18000 boot-A; watch PS_IDS="506 507 1074 13 12"
has "Ubuntu khởi động lại, Windows ghi tắt máy và mở máy" '"nguyen_nhan":"tat-may"' '"ubuntu_khoi_dong_lai":true' '"phut":300'

reset; beat 3600 boot-A; watch PS_IDS="41 12"
has "Windows ghi mất điện" '"nguyen_nhan":"mat-dien"'

reset; beat 3600 boot-A; watch PS_IDS="12"
has "chỉ có sự kiện mở máy" '"nguyen_nhan":"khoi-dong-lai"'

reset; beat 3600 boot-A; watch POWERSHELL=/khong/co
has "không gọi được powershell: khong-ro, nguồn là điểm sống, ghi Ubuntu khởi động lại" '"nguyen_nhan":"khong-ro"' '"nguon":"diem-song"' '"ubuntu_khoi_dong_lai":true'

reset; beat 3600 boot-B; watch POWERSHELL=/khong/co
has "cùng lần khởi động mà không rõ lý do: khong-ro, Ubuntu không khởi động lại" '"nguyen_nhan":"khong-ro"' '"ubuntu_khoi_dong_lai":false'

reset; beat 120 boot-B; watch PS_IDS="506"
lines "ngừng dưới 180 giây: không ghi" 0

reset; beat 4680 boot-B; watch PS_IDS="506 507"; beat 4680 boot-B; watch PS_IDS="506 507"
lines "mỗi khoảng ngừng một dòng (hai lần ngừng thì hai dòng)" 2
if hist | python3 -c 'import json,sys; [json.loads(l) for l in sys.stdin]' 2>/dev/null; then echo "ok   mọi dòng lịch sử là JSON hợp lệ"; else echo "LỖI lịch sử không phải JSON hợp lệ"; hist; fail=1; fi

# Sau khoảng ngừng: đếm lại từ đầu, và có ân hạn 3 phút trước khi khởi động lại
reset; mkdir -p "$work/state"; echo 2 >"$work/state/down"; echo 2 >"$work/state/stuck"; beat 4680 boot-B
watch PUBLIC=down READY=0 PS_IDS="506 507"
expect "sau khi máy thức dậy, lượt hỏng cũ không cộng dồn (không báo, không khởi động lại)" 0 ""

reset; beat 4680 boot-B; watch PUBLIC=down READY=0 PS_IDS="506 507"; times 4 PUBLIC=down READY=0
expect "trong 3 phút ân hạn sau khi thức dậy: không khởi động lại dù tunnel 0 kết nối" 0 "/fail /fail /fail "
reasons "ghi lý do ân hạn" "ân hạn"
echo $(($(date +%s) - 400)) >"$work/state/gap-end"; watch PUBLIC=down READY=0
expect "hết ân hạn mà tunnel vẫn 0 kết nối: khởi động lại" 1 "/fail /fail /fail /fail "

# Lịch sử của những lần hỏng và quyết định khởi động lại
reset; times 3 PUBLIC=down READY=0
has "khởi động lại được ghi kèm quyết định" '"loai":"khoi-dong-lai"' '"quyet_dinh":"tunnel-0-ket-noi"'

reset; times 5 PUBLIC=timeout READY=4 DNS=down
has "bỏ qua khởi động lại được ghi kèm lý do" '"loai":"bo-qua-khoi-dong-lai"' '"ly_do":"dns-trong-may"'
lines "chỉ ghi dòng bỏ qua một lần cho cả đợt hỏng" 1

reset; times 3 PUBLIC=timeout READY=4 DNS=down; watch
has "đợt hỏng 3 lượt rồi thông lại: ghi một dòng hong có giờ bắt đầu, kết thúc và lý do" '"loai":"hong"' '"tu":' '"den":' '"ly_do":"Resolving timed out'

reset; times 2 PUBLIC=down; watch
lines "hỏng lẻ 2 lượt rồi thông lại: không ghi" 0

# Giữ vòng: tối đa 12 tệp
printf 'PUBLIC_URL=https://exam.test\nHC_SITE_URL=https://hc.test/abc\nHISTORY_MAX_BYTES=300\n' >"$work/conf"
reset; for i in $(seq 40); do beat 4680 boot-B; watch PS_IDS="506 507"; done
n="$(ls "$work/state" | grep -c '^history\.jsonl')"
if [ "$n" -le 12 ] && [ -s "$work/state/history.jsonl" ] && [ "$n" -ge 3 ]; then echo "ok   giữ vòng: $n tệp (tối đa 12), tệp hiện tại còn ghi tiếp"; else echo "LỖI giữ vòng: $n tệp"; ls "$work/state"; fail=1; fi
printf 'PUBLIC_URL=https://exam.test\nHC_SITE_URL=https://hc.test/abc\n' >"$work/conf"

# Cài đặt vào thư mục giả
root="$work/root"
install() { env PATH="$work/bin:$PATH" FAKE_LOG="$work/log" TUNNEL_WATCH_ROOT="$root" bash "$script" install >"$work/log.out" 2>&1; }
reset; install
if [ -x "$root/usr/local/sbin/exam-tunnel-watch" ] && [ -f "$root/etc/systemd/system/exam-tunnel-watch.timer" ] &&
  grep -q "^ExecStart=/usr/local/sbin/exam-tunnel-watch run$" "$root/etc/systemd/system/exam-tunnel-watch.service" &&
  [ "$(stat -c %a "$root/etc/exam-tunnel-watch.conf")" = 600 ] &&
  grep -q '^enable --now exam-tunnel-watch.timer$' "$work/log.systemctl"; then
  echo "ok   cài đặt: chép script, dịch vụ, timer, cấu hình quyền 600 và bật timer"
else echo "LỖI cài đặt"; cat "$work/log.out"; fail=1; fi
echo 'HC_SITE_URL=https://hc.test/giu' >>"$root/etc/exam-tunnel-watch.conf"; install
if grep -q 'hc.test/giu' "$root/etc/exam-tunnel-watch.conf"; then echo "ok   cài lại: giữ cấu hình đã sửa"; else echo "LỖI cài lại ghi đè cấu hình"; fail=1; fi
exit $fail
