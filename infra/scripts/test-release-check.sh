#!/usr/bin/env bash
# Thử "sao lưu sau Công bố" (release-check) bằng podman GIẢ: không đụng pod nào, mất vài giây.
#   bash infra/scripts/test-release-check.sh
set -uo pipefail
here="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cat >"$work/podman" <<'FAKE'
#!/usr/bin/env bash
# PostgreSQL giả: FAKE_LATEST là giờ Công bố mới hơn mốc (rỗng = không có Công bố mới).
case "$*" in
  "pod exists drill-exam" | "exec drill-exam-postgres true") exit 0 ;;
  *"coalesce(max(at), now())"*) echo "2026-11-30 01:00:00+00" ;;
  *"SELECT max(at) FROM audit_logs"*) [ -z "${FAKE_LATEST:-}" ] || echo "$FAKE_LATEST" ;;
  *pg_dump*) printf 'dump-gia' ;;
  *"pg_restore --list"*) cat >/dev/null ;;
  "exec -i drill-exam-postgres sh -c psql -h"*) cat >/dev/null; printf 'attempts\t1\n' ;;
  "exec -i drill-exam-postgres"*) cat >/dev/null ;;
  *) exit 0 ;;
esac
FAKE
chmod +x "$work/podman"

MARK='2026-11-30 01:00:00+00'
NEW='2026-11-30 03:00:41.421+00'
state="$work/state/exam-drill"
fail=0
setup() { # mốc đã xử lý
  rm -rf "$work/state" "$work/backup"
  mkdir -p "$state"
  printf '%s\n' "$1" >"$state/release-last"
}
hold_lock() { # giữ khóa sao lưu `giây` ở nền, như việc đẩy file mỗi phút
  ( exec 9>"$state/backup.lock" && flock 9 && sleep "$1" ) &
  holder=$!
  sleep 0.3
}
run() { # Công bố mới (rỗng = không), [giây chờ khóa]
  PODMAN="$work/podman" EXAM_STAGE=drill XDG_STATE_HOME="$work/state" EXAM_BACKUP_DIR="$work/backup" \
    FAKE_LATEST="$1" EXAM_LOCK_WAIT_SECONDS="${2:-20}" bash "$here/exam-backup.sh" release-check >"$work/out" 2>&1
}
dumps() { find "$work/backup/daily" -name 'exam-*-publish.dump' 2>/dev/null | wc -l; }
mark() { cat "$state/release-last"; }
check() { # mô tả, điều kiện (lệnh)
  local name="$1"
  shift
  if "$@"; then echo "ok   $name"; else
    echo "LỖI $name"
    sed 's/^/     /' "$work/out"
    fail=1
  fi
}

setup "$MARK"
run "$NEW"
check "có Công bố mới: tạo bản sao lưu và nhớ mốc" test "$(dumps) $(mark)" = "1 $NEW"

setup "$MARK"
hold_lock 2
run "$NEW"
check "việc sao lưu khác đang giữ khóa: chờ rồi vẫn tạo bản sao lưu" test "$(dumps) $(mark)" = "1 $NEW"
wait "$holder"

setup "$MARK"
hold_lock 3
started=$SECONDS
run ""
waited=$((SECONDS - started))
check "không có Công bố mới: không chờ khóa, không làm gì" test "$((waited < 2)) $(dumps) $(mark)" = "1 0 $MARK"
wait "$holder"

setup "$MARK"
hold_lock 4
run "$NEW" 1
check "khóa bị giữ quá lâu: bỏ lượt, giữ mốc để lần sau làm lại" test "$(dumps) $(mark)" = "0 $MARK"
check "khóa bị giữ quá lâu: có ghi sổ là đã bỏ lượt" grep -q '"status":"skip"' "$state/backup-runs.jsonl"
wait "$holder"
exit $fail
