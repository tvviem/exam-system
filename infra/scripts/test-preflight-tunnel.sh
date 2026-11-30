#!/usr/bin/env bash
# Thử các dòng "tunnel" của prod-preflight bằng curl, journalctl, systemctl và podman GIẢ: không đụng gì thật.
#   bash infra/scripts/test-preflight-tunnel.sh
set -uo pipefail
here="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
printf '#!/usr/bin/env bash\nexit 1\n' >"$work/bin/podman"
cat >"$work/bin/curl" <<'FAKE'
#!/usr/bin/env bash
case "${*: -1}" in
  http://127.0.0.1:20241/ready) [ -n "${READY-4}" ] && echo "{\"status\":200,\"readyConnections\":${READY-4}}" || exit 7 ;;
  *) exit 7 ;;
esac
FAKE
cat >"$work/bin/journalctl" <<'FAKE'
#!/usr/bin/env bash
# Hai lần tự kiểm: lần cũ (run_id=cu) mọi thứ hỏng; lần mới nhất theo UDP, TCP (pass|fail).
[ -n "${UDP-pass}" ] || exit 0
line() { echo "2026-11-30T01:34:32Z INF precheck component=\"$1\" details=\"x\" run_id=$3 status=$2 target=region1.v2.argotunnel.com"; }
line "UDP Connectivity" fail cu; line "TCP Connectivity" fail cu
echo "2026-11-30T01:34:32Z INF precheck complete hard_fail=false run_id=cu suggested_protocol=http2"
line "UDP Connectivity" "${UDP-pass}" moi; line "TCP Connectivity" "${TCP-pass}" moi
echo "2026-11-30T08:17:55Z INF precheck complete hard_fail=false run_id=moi suggested_protocol=http2"
FAKE
cat >"$work/bin/systemctl" <<'FAKE'
#!/usr/bin/env bash
if [ "$*" = "is-active exam-tunnel-watch.timer" ]; then echo "${WATCH-active}"; else exit 1; fi
FAKE
chmod +x "$work/bin/"*
fail=0
config() { printf 'tunnel: t\n%s\ningress:\n  - service: http_status:404\n' "$1" >"$work/config.yml"; }
run() { # biến=giá trị... -> các dòng về tunnel
  env PATH="$work/bin:$PATH" PODMAN="$work/bin/podman" EXAM_STAGE=drill XDG_STATE_HOME="$work/state" EXAM_BACKUP_DIR="$work/backup" \
    PREFLIGHT_TUNNEL=1 PREFLIGHT_TUNNEL_CONFIG="$work/config.yml" "$@" bash "$here/exam-backup.sh" preflight 2>&1 | grep -i 'tunnel'
}
check() { # mô tả, ký hiệu, đoạn chữ, biến=giá trị...
  local name="$1" mark="$2" text="$3" got
  shift 3
  got="$(run "$@" | grep -F -- "$text")"
  if [[ "$got" == *"$mark "* ]]; then echo "ok   $name"; else
    echo "LỖI $name: mong '$mark … $text', nhận:"; run "$@" | sed 's/^/     /'; fail=1
  fi
}
config 'protocol: http2'
check "http2: đạt" "✓" "giao thức http2"
check "đủ 4 kết nối: đạt" "✓" "4/4 kết nối"
check "thiếu kết nối: nên xem" "⚠" "2/4 kết nối" READY=2
check "không còn kết nối: không đạt" "✗" "0/4 kết nối" READY=0
check "không hỏi được: nên xem" "⚠" "không hỏi được số kết nối" READY=
check "http2, UDP hỏng: chỉ để biết" "•" "UDP không thông" UDP=fail
check "http2, TCP hỏng ở lần tự kiểm mới nhất: nên xem" "⚠" "TCP không thông" TCP=fail
check "lần tự kiểm cũ hỏng, lần mới đạt: đạt" "✓" "tự kiểm gần nhất của tunnel đạt"
check "không có dòng tự kiểm: chỉ để biết" "•" "không thấy kết quả tự kiểm" UDP=
check "bộ canh đang bật: đạt" "✓" "bộ canh tunnel đang bật"
check "bộ canh chưa bật: nên xem" "⚠" "chưa bật bộ canh tunnel" WATCH=inactive
config ''
check "không đặt giao thức (QUIC): nên xem" "⚠" "protocol: http2"
check "QUIC mà UDP hỏng: không đạt" "✗" "UDP không thông" UDP=fail
config 'protocol: quic'
check "đặt quic: nên xem" "⚠" "giao thức quic"
if [ -z "$(run PREFLIGHT_TUNNEL=0)" ]; then echo "ok   không phải prod: bỏ qua"; else echo "LỖI vẫn kiểm tunnel"; fail=1; fi
exit $fail
