#!/usr/bin/env bash
# Canh đường vào công khai của prod (docs/ops/trien-khai.md, mục "Canh đường vào công khai"). Chạy mỗi phút bằng root.
#
#   exam-tunnel-watch.sh run         Một lượt canh: gọi địa chỉ công khai, báo healthchecks, khởi động lại tunnel nếu kẹt
#   exam-tunnel-watch.sh install     Cài (hoặc cập nhật) vào /usr/local/sbin cùng timer systemd rồi bật; giữ cấu hình đã có
#   exam-tunnel-watch.sh uninstall   Tắt timer và gỡ; giữ file cấu hình
#
# Sinh ra sau sự cố 30/11/2026: cả 4 kết nối tunnel đứt giữa giờ thi, cloudflared không tự nối lại và không ai được báo.
#   - Địa chỉ công khai trả ok: báo "còn sống" cho healthchecks (nếu đã đặt HC_SITE_URL).
#   - Hỏng ALERT_AFTER lượt liền: báo /fail (healthchecks gửi thư).
#   - Khởi động lại cloudflared chỉ khi lỗi nằm ở tunnel (docs/plan/bo-canh-may-chu-thiet-ke.md mục 3.1, Q568), cách
#     nhau ít nhất COOLDOWN_SECONDS, và không chờ kết quả (--no-block) để lượt canh không bị systemd ngắt:
#       tunnel 0 kết nối (hoặc không hỏi được)        -> sau RESTART_AFTER lượt hỏng liền
#       tunnel 1..3 kết nối, máy tra được tên miền    -> sau RESTART_AFTER lượt
#       tunnel đủ kết nối, tên miền tốt, ứng dụng khỏe -> sau RESTART_LONG lượt (ca "530 kéo dài", 1/12/2026)
#       tunnel còn kết nối mà máy KHÔNG tra được tên miền (máy ngủ, mạng chập chờn, 2/12/2026) -> không khởi động lại
#     Dịch vụ đã được dừng có chủ ý thì không bật.
#
# Chạy bằng root nên timer dùng BẢN CHÉP ở /usr/local/sbin (chỉ root sửa được), không trỏ vào cây mã nguồn; sửa script
# trong repo xong phải chạy lại `install`. File cấu hình chỉ được ĐỌC từng dòng TÊN=giá trị, không được thực thi.
set -uo pipefail

ROOT="${TUNNEL_WATCH_ROOT:-}" # chỉ dùng khi thử: cài vào thư mục giả
CONF="${TUNNEL_WATCH_CONF:-$ROOT/etc/exam-tunnel-watch.conf}"
STATE_DIR="${TUNNEL_WATCH_STATE:-${STATE_DIRECTORY:-/var/lib/exam-tunnel-watch}}"
BIN="/usr/local/sbin/exam-tunnel-watch"
UNIT="exam-tunnel-watch"

setting() { # tên, mặc định
  local value=""
  [ ! -r "$CONF" ] || value="$(sed -n "s/^$1=//p" "$CONF" | tail -n 1 | tr -d '\r')"
  printf '%s' "${value:-$2}"
}

count() { # tên file đếm -> số hiện tại
  local n
  n="$(cat "$STATE_DIR/$1" 2>/dev/null || true)"
  [[ "$n" =~ ^[0-9]+$ ]] || n=0
  printf '%s' "$n"
}

healthy() { # địa chỉ gốc
  [[ "$(curl -fsS -m 8 "$1/api/health" 2>/dev/null || true)" == *'"status":"ok"'* ]]
}

# Như `healthy` nhưng khi không đạt thì đặt WHY để ghi nhật ký (30/11/2026: hai lượt hỏng lẻ không tra lại được).
WHY=""
probe() { # địa chỉ gốc
  local out stats body code lookup connect total error detail
  out="$(curl -s -m 8 -w '\n%{http_code}|%{time_namelookup}|%{time_connect}|%{time_total}|%{errormsg}' "$1/api/health" 2>/dev/null || true)"
  stats="${out##*$'\n'}"
  body="${out%$'\n'*}"
  IFS='|' read -r code lookup connect total error <<<"$stats"
  [[ "$code" != 2?? || "$body" != *'"status":"ok"'* ]] || return 0
  if [ -n "$error" ]; then
    detail="$error"
  else
    detail="mã HTTP $code"
    if [[ "$body" =~ error\ code:\ [0-9]+ ]]; then
      detail="$detail (${BASH_REMATCH[0]})"
    elif [[ "$code" == 2?? ]]; then
      detail="$detail nhưng trả lời không ok"
    fi
  fi
  WHY="$detail; tra tên ${lookup}s, nối ${connect}s, tổng ${total}s"
  return 1
}

report() { # "" hoặc /fail, nội dung. Báo hỏng không bao giờ làm hỏng việc canh.
  local url
  url="$(setting HC_SITE_URL "")"
  [ -n "$url" ] || return 0
  curl -fsS -m 10 --retry 2 --retry-delay 2 -o /dev/null --data-raw "$2" "$url$1" 2>/dev/null || true
}

cmd_run() {
  local public local_url ready_url service restart_after restart_long expected dns_host alert_after cooldown down stuck long skipped ready app dns state now last
  public="$(setting PUBLIC_URL https://exam.plotrackerbluni.site)"
  local_url="$(setting LOCAL_URL http://127.0.0.1:8180)"
  ready_url="$(setting READY_URL http://127.0.0.1:20241/ready)"
  service="$(setting SERVICE cloudflared)"
  restart_after="$(setting RESTART_AFTER 3)"
  restart_long="$(setting RESTART_LONG 10)"
  expected="$(setting EXPECTED_CONNECTIONS 4)"
  dns_host="$(setting DNS_HOST region1.v2.argotunnel.com)"
  alert_after="$(setting ALERT_AFTER 3)"
  cooldown="$(setting COOLDOWN_SECONDS 600)"
  mkdir -p "$STATE_DIR"

  if probe "$public"; then
    [ "$(count down)" -lt "$alert_after" ] || echo "Địa chỉ công khai đã trả ok trở lại sau $(count down) lượt hỏng."
    echo 0 >"$STATE_DIR/down"
    echo 0 >"$STATE_DIR/stuck"
    echo 0 >"$STATE_DIR/long"
    report "" "ok"
    return 0
  fi

  down=$(($(count down) + 1))
  echo "$down" >"$STATE_DIR/down"
  # curl không dùng -f: tunnel trả 503 kèm số kết nối 0 khi mất hết kết nối.
  ready="$(curl -sS -m 5 "$ready_url" 2>/dev/null | sed -n 's/.*"readyConnections":[[:space:]]*\([0-9]*\).*/\1/p')"
  if healthy "$local_url"; then app="khỏe"; else app="không khỏe"; fi
  if timeout 3 getent hosts "$dns_host" >/dev/null 2>&1; then dns="tốt"; else dns="lỗi"; fi
  [[ "$ready" =~ ^[0-9]+$ ]] || ready=0 # cloudflared không trả lời: coi như không còn kết nối nào
  # Phân loại (bảng ở đầu file). stuck: tunnel kẹt; long: tunnel đủ kết nối mà công khai vẫn hỏng.
  stuck=0
  long=0
  skipped=""
  if [ "$ready" -eq 0 ]; then
    stuck=$(($(count stuck) + 1))
  elif [ "$dns" = lỗi ]; then
    skipped="tunnel còn $ready kết nối nhưng máy không tra được tên miền, nên lỗi không nằm ở tunnel"
  elif [ "$ready" -lt "$expected" ]; then
    stuck=$(($(count stuck) + 1))
  elif [ "$app" = khỏe ]; then
    long=$(($(count long) + 1))
  fi
  echo "$stuck" >"$STATE_DIR/stuck"
  echo "$long" >"$STATE_DIR/long"
  echo "Địa chỉ công khai không trả ok (lượt $down): $WHY. Ứng dụng trong máy: $app. Kết nối tunnel sẵn sàng: $ready. Tra tên miền trong máy: $dns."
  [ -z "$skipped" ] || echo "Không khởi động lại $service: $skipped."

  if [ "$stuck" -ge "$restart_after" ] || [ "$long" -ge "$restart_long" ]; then
    now="$(date +%s)"
    last="$(count last-restart)"
    if [ $((now - last)) -ge "$cooldown" ]; then
      state="$(systemctl is-active "$service" 2>/dev/null || true)"
      if [ "$state" = inactive ]; then
        echo "Dịch vụ $service đang được dừng có chủ ý: không tự bật."
      else
        echo "Khởi động lại $service (tunnel $ready kết nối, tra tên miền $dns, hỏng $down lượt)."
        echo "$now" >"$STATE_DIR/last-restart"
        echo 0 >"$STATE_DIR/stuck"
        echo 0 >"$STATE_DIR/long"
        # Không chờ kết quả: lệnh từng treo hơn 80 giây và systemd ngắt cả lượt canh (2/12/2026).
        systemctl restart --no-block "$service" || echo "Khởi động lại $service không được."
      fi
    fi
  fi

  [ "$down" -lt "$alert_after" ] ||
    report /fail "không trả ok $down lượt ($WHY); ứng dụng trong máy $app; kết nối tunnel $ready; tra tên miền trong máy $dns"
  return 0
}

require_root() {
  [ -n "$ROOT" ] || [ "$(id -u)" = 0 ] || {
    echo "Cần quyền root: sudo bash $0 $1" >&2
    exit 1
  }
}

cmd_install() {
  require_root install
  local units="$ROOT/etc/systemd/system"
  mkdir -p "$ROOT/usr/local/sbin" "$units"
  install -m 755 "$(readlink -f "${BASH_SOURCE[0]}")" "$ROOT$BIN"
  if [ ! -e "$CONF" ]; then
    (umask 077 && cat >"$CONF" <<'CONF'
# Cấu hình canh đường vào công khai. Mỗi dòng TÊN=giá trị, không dấu nháy. Bỏ dấu # để đổi mặc định.
# Địa chỉ ping của việc theo dõi trên healthchecks.io (để trống thì chỉ tự phục hồi, không ai được báo):
#HC_SITE_URL=
#PUBLIC_URL=https://exam.plotrackerbluni.site
#LOCAL_URL=http://127.0.0.1:8180
#READY_URL=http://127.0.0.1:20241/ready
#SERVICE=cloudflared
#ALERT_AFTER=3
#RESTART_AFTER=3
#RESTART_LONG=10
#EXPECTED_CONNECTIONS=4
#DNS_HOST=region1.v2.argotunnel.com
#COOLDOWN_SECONDS=600
CONF
    )
  fi
  cat >"$units/$UNIT.service" <<SERVICE
[Unit]
Description=exam-system: canh đường vào công khai và tunnel

[Service]
Type=oneshot
ExecStart=$BIN run
StateDirectory=$UNIT
TimeoutStartSec=120
SERVICE
  cat >"$units/$UNIT.timer" <<TIMER
[Unit]
Description=exam-system: canh đường vào công khai mỗi phút

[Timer]
OnBootSec=2min
OnCalendar=minutely
AccuracySec=5s

[Install]
WantedBy=timers.target
TIMER
  systemctl daemon-reload
  systemctl enable --now "$UNIT.timer"
  echo "Đã cài $BIN và bật $UNIT.timer. Cấu hình: $CONF (đặt HC_SITE_URL để được báo qua thư)."
  echo "Xem nhật ký: journalctl -u $UNIT -n 20"
}

cmd_uninstall() {
  require_root uninstall
  systemctl disable --now "$UNIT.timer" || true
  rm -f "$ROOT$BIN" "$ROOT/etc/systemd/system/$UNIT.service" "$ROOT/etc/systemd/system/$UNIT.timer"
  systemctl daemon-reload
  echo "Đã gỡ. File cấu hình $CONF được giữ lại."
}

case "${1:-}" in
  run) cmd_run ;;
  install) cmd_install ;;
  uninstall) cmd_uninstall ;;
  *)
    sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//' >&2
    exit 2
    ;;
esac
