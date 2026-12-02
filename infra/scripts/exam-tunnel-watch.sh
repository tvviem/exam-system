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
# Lịch sử máy ngừng (docs/plan/bo-canh-may-chu-thiet-ke.md mục 3.2, Q569-Q570): bộ canh không ghi được lúc máy tắt hay ngủ,
# nên mỗi lượt ghi "điểm sống" (giờ + boot_id); lượt đầu tiên sau một khoảng cách quá GAP_SECONDS dựng lại khoảng ngừng,
# hỏi nhật ký Windows (chỉ đọc, tối đa 20 giây) xem do tắt máy, ngủ hay mất điện, rồi thêm một dòng JSON vào
# history.jsonl (giữ vòng HISTORY_KEEP tệp, mỗi tệp tối đa HISTORY_MAX_BYTES). Cùng tệp ghi các đợt hỏng và quyết định khởi
# động lại. Sau khi thức dậy có GRACE_SECONDS ân hạn không khởi động lại (mạng và tra tên miền cần thời gian).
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

iso() { date -d "@$1" +%Y-%m-%dT%H:%M:%S%:z; } # giờ epoch -> ISO có múi giờ

jstr() { # chuỗi -> chuỗi JSON an toàn (escape \ và ", bỏ ký tự điều khiển)
  local v="$1"
  v="${v//\\/\\\\}"
  v="${v//\"/\\\"}"
  printf '%s' "$v" | tr -d '\000-\037'
}

history_add() { # một dòng JSON; giữ vòng theo HISTORY_MAX_BYTES, HISTORY_KEEP
  local f="$STATE_DIR/history.jsonl" max keep i
  max="$(setting HISTORY_MAX_BYTES 1048576)"
  keep="$(setting HISTORY_KEEP 12)"
  if [ -f "$f" ] && [ "$(stat -c %s "$f" 2>/dev/null || echo 0)" -ge "$max" ]; then
    rm -f "$f.$((keep - 1))"
    for ((i = keep - 2; i >= 1; i--)); do [ ! -f "$f.$i" ] || mv "$f.$i" "$f.$((i + 1))"; done
    mv "$f" "$f.1"
  fi
  printf '%s\n' "$1" >>"$f"
}

windows_events() { # từ, đến (epoch) -> các mã sự kiện nguồn của Windows quanh khoảng đó, cách nhau dấu cách
  local ps="${POWERSHELL:-/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe}"
  # Tiến trình systemd không có đường Windows trong PATH nên mặc định dùng đường dẫn đầy đủ.
  [ -x "$ps" ] || return 0
  timeout 20 "$ps" -NoProfile -NonInteractive -Command "\$s=[DateTimeOffset]::FromUnixTimeSeconds($(($1 - 300))).LocalDateTime; \$e=[DateTimeOffset]::FromUnixTimeSeconds($(($2 + 300))).LocalDateTime; Get-WinEvent -FilterHashtable @{LogName='System';ProviderName='Microsoft-Windows-Kernel-General','Microsoft-Windows-Kernel-Power','User32','EventLog';StartTime=\$s;EndTime=\$e;Id=12,13,41,42,107,506,507,1074,6008} -ErrorAction SilentlyContinue | ForEach-Object { \$_.Id }" 2>/dev/null |
    tr -d '\r' | sort -un | tr '\n' ' '
}

# Ghi điểm sống; nếu cách điểm cũ quá GAP_SECONDS thì dựng lại khoảng ngừng, đếm lại từ đầu và đặt gap-end (ân hạn).
check_gap() { # giờ hiện tại
  local now="$1" boot prev_epoch="" prev_boot="" gap minutes ids cause source ubuntu
  boot="$(cat "${TUNNEL_WATCH_BOOT_ID:-/proc/sys/kernel/random/boot_id}" 2>/dev/null || echo unknown)"
  [ ! -r "$STATE_DIR/heartbeat" ] || read -r prev_epoch prev_boot <"$STATE_DIR/heartbeat" || true
  printf '%s %s\n' "$now" "$boot" >"$STATE_DIR/heartbeat"
  [[ "$prev_epoch" =~ ^[0-9]+$ ]] || return 0
  gap=$((now - prev_epoch))
  [ "$gap" -gt "$(setting GAP_SECONDS 180)" ] || return 0
  minutes=$((gap / 60))
  ids=" $(windows_events "$prev_epoch" "$now") "
  cause=khong-ro
  source=diem-song
  if [ "$ids" != "  " ]; then
    source=windows
    case "$ids" in
      *" 41 "* | *" 6008 "*) cause=mat-dien ;;
      *" 13 "* | *" 1074 "*) cause=tat-may ;;
      *" 12 "*) cause=khoi-dong-lai ;;
      *" 506 "* | *" 42 "*) cause=ngu ;;
    esac
  fi
  if [ "$boot" != "$prev_boot" ]; then ubuntu=true; else ubuntu=false; fi
  history_add "$(printf '{"loai":"ngung","tu":"%s","den":"%s","phut":%d,"nguyen_nhan":"%s","nguon":"%s","ubuntu_khoi_dong_lai":%s}' \
    "$(iso "$prev_epoch")" "$(iso "$now")" "$minutes" "$cause" "$source" "$ubuntu")"
  echo "Máy ngừng khoảng $minutes phút ($cause, nguồn $source, Ubuntu khởi động lại: $ubuntu); đếm lại các lượt hỏng, ân hạn $(setting GRACE_SECONDS 180) giây."
  echo 0 >"$STATE_DIR/down"
  echo 0 >"$STATE_DIR/stuck"
  echo 0 >"$STATE_DIR/long"
  rm -f "$STATE_DIR/down-since" "$STATE_DIR/down-why"
  echo "$now" >"$STATE_DIR/gap-end"
}

report() { # "" hoặc /fail, nội dung. Báo hỏng không bao giờ làm hỏng việc canh.
  local url
  url="$(setting HC_SITE_URL "")"
  [ -n "$url" ] || return 0
  curl -fsS -m 10 --retry 2 --retry-delay 2 -o /dev/null --data-raw "$2" "$url$1" 2>/dev/null || true
}

cmd_run() {
  local public local_url ready_url service restart_after restart_long expected dns_host alert_after cooldown down stuck long skipped ready app dns state now last decision grace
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
  now="$(date +%s)"
  grace="$(setting GRACE_SECONDS 180)"
  check_gap "$now"

  if probe "$public"; then
    if [ "$(count down)" -ge "$alert_after" ]; then
      echo "Địa chỉ công khai đã trả ok trở lại sau $(count down) lượt hỏng."
      history_add "$(printf '{"loai":"hong","tu":"%s","den":"%s","so_luot":%d,"ly_do":"%s"}' \
        "$(iso "$(count down-since)")" "$(iso "$now")" "$(count down)" "$(jstr "$(cat "$STATE_DIR/down-why" 2>/dev/null)")")"
    fi
    rm -f "$STATE_DIR/down-since" "$STATE_DIR/down-why"
    echo 0 >"$STATE_DIR/down"
    echo 0 >"$STATE_DIR/stuck"
    echo 0 >"$STATE_DIR/long"
    report "" "ok"
    return 0
  fi

  down=$(($(count down) + 1))
  echo "$down" >"$STATE_DIR/down"
  if [ "$down" -eq 1 ]; then
    echo "$now" >"$STATE_DIR/down-since"
    printf '%s' "$WHY" >"$STATE_DIR/down-why"
  fi
  # curl không dùng -f: tunnel trả 503 kèm số kết nối 0 khi mất hết kết nối.
  ready="$(curl -sS -m 5 "$ready_url" 2>/dev/null | sed -n 's/.*"readyConnections":[[:space:]]*\([0-9]*\).*/\1/p')"
  if healthy "$local_url"; then app="khỏe"; else app="không khỏe"; fi
  if timeout 3 getent hosts "$dns_host" >/dev/null 2>&1; then dns="tốt"; else dns="lỗi"; fi
  [[ "$ready" =~ ^[0-9]+$ ]] || ready=0 # cloudflared không trả lời: coi như không còn kết nối nào
  # Phân loại (bảng ở đầu file). stuck: tunnel kẹt; long: tunnel đủ kết nối mà công khai vẫn hỏng.
  stuck=0
  long=0
  skipped=""
  decision=""
  if [ "$ready" -eq 0 ]; then
    stuck=$(($(count stuck) + 1))
    decision=tunnel-0-ket-noi
  elif [ "$dns" = lỗi ]; then
    skipped="tunnel còn $ready kết nối nhưng máy không tra được tên miền, nên lỗi không nằm ở tunnel"
  elif [ "$ready" -lt "$expected" ]; then
    stuck=$(($(count stuck) + 1))
    decision=tunnel-mat-ket-noi
  elif [ "$app" = khỏe ]; then
    long=$(($(count long) + 1))
    decision=530-keo-dai
  fi
  echo "$stuck" >"$STATE_DIR/stuck"
  echo "$long" >"$STATE_DIR/long"
  echo "Địa chỉ công khai không trả ok (lượt $down): $WHY. Ứng dụng trong máy: $app. Kết nối tunnel sẵn sàng: $ready. Tra tên miền trong máy: $dns."
  if [ -n "$skipped" ]; then
    echo "Không khởi động lại $service: $skipped."
    [ "$down" -ne "$restart_after" ] ||
      history_add "$(printf '{"loai":"bo-qua-khoi-dong-lai","luc":"%s","ly_do":"dns-trong-may","tunnel":%d,"hong_luot":%d}' "$(iso "$now")" "$ready" "$down")"
  fi

  if [ "$stuck" -ge "$restart_after" ] || [ "$long" -ge "$restart_long" ]; then
    last="$(count last-restart)"
    if [ $((now - $(count gap-end))) -lt "$grace" ]; then
      echo "Trong ân hạn $grace giây sau khi máy thức dậy: không khởi động lại $service."
    elif [ $((now - last)) -ge "$cooldown" ]; then
      state="$(systemctl is-active "$service" 2>/dev/null || true)"
      if [ "$state" = inactive ]; then
        echo "Dịch vụ $service đang được dừng có chủ ý: không tự bật."
      else
        echo "Khởi động lại $service (tunnel $ready kết nối, tra tên miền $dns, hỏng $down lượt)."
        echo "$now" >"$STATE_DIR/last-restart"
        history_add "$(printf '{"loai":"khoi-dong-lai","luc":"%s","quyet_dinh":"%s","tunnel":%d,"hong_luot":%d}' "$(iso "$now")" "$decision" "$ready" "$down")"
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
#GAP_SECONDS=180
#GRACE_SECONDS=180
#HISTORY_MAX_BYTES=1048576
#HISTORY_KEEP=12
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
  echo "Xem nhật ký: journalctl -u $UNIT -n 20; lịch sử máy ngừng: $STATE_DIR/history.jsonl"
  if [ -z "$ROOT" ]; then
    if [ -x "${POWERSHELL:-/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe}" ]; then
      echo "Đọc được nhật ký Windows: có (dùng để biết máy ngừng vì tắt, ngủ hay mất điện)."
    else
      echo "Đọc được nhật ký Windows: KHÔNG (không thấy powershell.exe); lịch sử chỉ ghi 'khong-ro'."
    fi
  fi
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
