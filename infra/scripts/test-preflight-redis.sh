#!/usr/bin/env bash
# Thử dòng "bộ nhớ Redis" của prod-preflight bằng podman GIẢ: không đụng pod nào, mất vài giây.
#   bash infra/scripts/test-preflight-redis.sh
set -uo pipefail
here="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cat >"$work/podman" <<'FAKE'
#!/usr/bin/env bash
# Chỉ trả lời hai câu hỏi về Redis; mọi lệnh khác coi như thất bại.
case "$*" in
  "exec drill-exam-redis redis-cli info memory")
    [ -n "${FAKE_USED:-}" ] || exit 1
    printf '# Memory\r\nused_memory:%s\r\nused_memory_human:x\r\n' "$FAKE_USED" ;;
  "inspect -f {{.HostConfig.Memory}} drill-exam-redis") echo "${FAKE_LIMIT:-268435456}" ;;
  *) exit 1 ;;
esac
FAKE
chmod +x "$work/podman"
mb() { echo $(($1 * 1048576)); }
fail=0
run() { # đã dùng (byte), trần (byte) -> dòng về Redis
  PODMAN="$work/podman" EXAM_STAGE=drill XDG_STATE_HOME="$work/state" EXAM_BACKUP_DIR="$work/backup" \
    FAKE_USED="$1" FAKE_LIMIT="$2" bash "$here/exam-backup.sh" preflight 2>&1 | grep -i 'redis' | grep -v 'api trong máy'
}
check() { # mô tả, ký hiệu mong đợi, đoạn chữ mong đợi, đã dùng, trần
  local got; got="$(run "$4" "$5")"
  if [[ "$got" == *"$2 "*"$3"* ]] && [ "$(printf '%s\n' "$got" | wc -l)" = 1 ]; then
    echo "ok   $1"
  else
    echo "LỖI $1: mong '$2 … $3', nhận '$got'"; fail=1
  fi
}
check "dùng ít: đạt" "✓" "3 MB / 256 MB" "$(mb 3)" "$(mb 256)"
check "ngay dưới ngưỡng cảnh báo: đạt" "✓" "127 MB / 256 MB" "$(mb 127)" "$(mb 256)"
check "từ 50 %: nên xem" "⚠" "128 MB / 256 MB" "$(mb 128)" "$(mb 256)"
check "từ 80 %: không đạt" "✗" "205 MB / 256 MB" "$(mb 205)" "$(mb 256)"
check "vượt trần (đang tráo đổi): không đạt" "✗" "270 MB / 256 MB" "$(mb 270)" "$(mb 256)"
check "không đọc được: không đạt" "✗" "không đọc được bộ nhớ Redis" "" "$(mb 256)"
check "container không đặt trần: chỉ để biết" "•" "3 MB (container không đặt trần)" "$(mb 3)" 0
exit $fail
