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
  *) echo "$*" >>"$FAKE_LOG.systemctl" ;;
esac
FAKE
chmod +x "$work/bin/curl" "$work/bin/systemctl"
printf 'PUBLIC_URL=https://exam.test\nHC_SITE_URL=https://hc.test/abc\n' >"$work/conf"

fail=0
reset() { rm -rf "$work/state" "$work"/log.*; }
watch() { # biến=giá trị... : chạy một lượt canh
  env PATH="$work/bin:$PATH" FAKE_LOG="$work/log" TUNNEL_WATCH_CONF="$work/conf" TUNNEL_WATCH_STATE="$work/state" \
    "$@" bash "$script" run >>"$work/log.out" 2>&1
}
times() { local n="$1" i; shift; for i in $(seq "$n"); do watch "$@"; done; }
restarts() { cat "$work/log.systemctl" 2>/dev/null | grep -c '^restart cloudflared$' || true; }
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

reset; times 3 PUBLIC=down
expect "hỏng 3 lượt mà trong máy khỏe: khởi động lại tunnel và báo hỏng" 1 "/fail "

reset; times 3 PUBLIC=down LOCAL=down READY=0
expect "không còn kết nối nào: khởi động lại dù ứng dụng cũng đang hỏng" 1 "/fail "

reset; times 4 PUBLIC=down LOCAL=down READY=4
expect "ứng dụng hỏng, tunnel còn kết nối: chỉ báo, không khởi động lại" 0 "/fail /fail "

reset; times 3 PUBLIC=down READY=
expect "cloudflared không trả lời mà trong máy khỏe: khởi động lại" 1 "/fail "

reset; times 8 PUBLIC=down
expect "vẫn hỏng sau khi khởi động lại: không lặp trong 10 phút" 1 "/fail /fail /fail /fail /fail /fail "

reset; times 3 PUBLIC=down
printf '%s\n' "$(($(date +%s) - 601))" >"$work/state/last-restart"
times 3 PUBLIC=down
expect "quá 10 phút vẫn hỏng: khởi động lại lần nữa" 2 "/fail /fail /fail /fail "

reset; times 2 PUBLIC=down; watch; times 2 PUBLIC=down
expect "thông lại giữa chừng thì đếm lại từ đầu" 0 "ok "

reset; times 4 PUBLIC=down SERVICE_STATE=inactive
expect "người vận hành đã dừng dịch vụ: không tự bật lại" 0 "/fail /fail "

reset; times 3 PUBLIC=down SERVICE_STATE=failed
expect "dịch vụ đã chết: bật lại" 1 "/fail "

reset; printf 'PUBLIC_URL=https://exam.test\n' >"$work/conf"; times 3 PUBLIC=down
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
