#!/usr/bin/env bash
# Kiểm cách nginx.conf đặt X-Forwarded-For (Q224, Q235) và các tiêu đề bảo vệ: chạy nginx thật trước một máy chủ giả in lại header.
# Cần podman (hoặc đặt CONTAINER_RUNTIME=docker) và mạng để kéo image nginx. Chạy: bash infra/containers/test-nginx-xff.sh. CI chạy bài này.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
runner="${CONTAINER_RUNTIME:-podman}"
work="$(mktemp -d)"
trap 'kill "$echo_pid" 2>/dev/null || true; "$runner" rm -f nginx-xff-test >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

sed 's/listen 80;/listen 8099;/' "$here/nginx.conf" >"$work/default.conf"
mkdir -p "$work/html/assets"
echo '<!doctype html><title>thu</title>' >"$work/html/index.html"
echo 'x' >"$work/html/assets/a.js"
chmod -R a+rX "$work"
cat >"$work/echo.cjs" <<'JS'
// Đọc hết thân yêu cầu rồi mới trả lời, như api thật.
require('http').createServer((q, r) => q.resume().on('end', () => r.end(q.headers['x-forwarded-for'] || ''))).listen(3000, '127.0.0.1');
JS
node "$work/echo.cjs" &
echo_pid=$!
"$runner" run -d --name nginx-xff-test --network host \
  -v "$work/default.conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$here/upstream.conf:/etc/exam-nginx/upstream.conf:ro" \
  -v "$here/security-headers.conf:/etc/exam-nginx/security-headers.conf:ro" \
  -v "$work/html:/usr/share/nginx/html:ro" docker.io/library/nginx:1.29-alpine >/dev/null
sleep 3

fail=0
check() { # mô tả, mong đợi, các đối số curl
  local name="$1" want="$2"; shift 2
  local got; got="$(curl -s "$@" http://127.0.0.1:8099/api/x)"
  if [ "$got" = "$want" ]; then echo "ok   $name"; else echo "LỖI $name: mong $want, nhận '$got'"; fail=1; fi
}
check "XFF khách tự gửi bị bỏ" "127.0.0.1" -H 'X-Forwarded-For: 6.6.6.6'
check "CF-Connecting-IP IPv4 được dùng" "203.0.113.7" -H 'CF-Connecting-IP: 203.0.113.7' -H 'X-Forwarded-For: 6.6.6.6'
check "CF-Connecting-IP IPv6 được dùng" "2001:db8::1" -H 'CF-Connecting-IP: 2001:db8::1'
check "CF-Connecting-IP rác bị bỏ" "127.0.0.1" -H 'CF-Connecting-IP: khong-phai-ip'
check "CF-Connecting-IP dạng danh sách bị bỏ" "127.0.0.1" -H 'CF-Connecting-IP: 1.2.3.4, 5.6.7.8'

header() { # đường dẫn, tên tiêu đề -> các giá trị
  curl -s -D - -o /dev/null "http://127.0.0.1:8099$1" | tr -d '\r' | { grep -i "^$2:" || true; } | sed 's/^[^:]*: *//'
}
for path in / /login /assets/a.js /api/x /khong-co /assets/khong-co.js; do
  for want in 'Strict-Transport-Security|max-age=2592000' 'X-Content-Type-Options|nosniff' 'X-Frame-Options|DENY' \
    'Referrer-Policy|no-referrer' 'Permissions-Policy|camera=()' "Content-Security-Policy|default-src 'self'" \
    "Content-Security-Policy|frame-ancestors 'none'" "Content-Security-Policy|script-src 'self' 'nonce-"; do
    name="${want%%|*}" value="${want#*|}"
    count="$(header "$path" "$name" | wc -l)"
    if [ "$count" = 1 ] && header "$path" "$name" | grep -qF -- "$value"; then :; else
      echo "LỖI $path: $name phải xuất hiện đúng một lần và chứa \"$value\" (thấy $count dòng)"; fail=1
    fi
  done
done
# Cỡ tải lên: app nhận tệp Excel 2 MB và hình 5 MB, nginx phải cho qua (kèm phần bọc multipart); lớn hơn thì chặn ngay.
upload() { head -c "$1" /dev/zero | curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/octet-stream' -H 'Expect:' --data-binary @- "http://127.0.0.1:8099$2"; }
for size in 2097152 5242880; do
  got="$(upload "$size" /api/x)"
  if [ "$got" = 200 ]; then echo "ok   tải $((size / 1048576)) MB tới api"; else echo "LỖI tải $((size / 1048576)) MB bị chặn: $got"; fail=1; fi
done
got="$(upload 7340032 /api/x)"
if [ "$got" = 413 ]; then echo "ok   tải 7 MB bị từ chối"; else echo "LỖI tải 7 MB phải nhận 413, nhận $got"; fail=1; fi
got="$(upload 2097152 /login)"
if [ "$got" = 413 ]; then echo "ok   ngoài /api vẫn giữ trần 1 MB"; else echo "LỖI ngoài /api phải giữ trần 1 MB, nhận $got"; fail=1; fi
first="$(header / Content-Security-Policy | grep -o "nonce-[0-9a-f]*" || true)"
second="$(header / Content-Security-Policy | grep -o "nonce-[0-9a-f]*" || true)"
if [ -n "$first" ] && [ "$first" != "$second" ]; then echo "ok   mỗi phản hồi một nonce khác"; else echo "LỖI nonce không đổi theo phản hồi"; fail=1; fi
if header / Server | grep -q '/'; then echo "LỖI Server còn lộ phiên bản nginx"; fail=1; else echo "ok   không lộ phiên bản nginx"; fi
if header /assets/a.js Cache-Control | grep -q immutable; then echo "ok   /assets vẫn lưu đệm lâu"; else echo "LỖI mất Cache-Control của /assets"; fail=1; fi
[ "$fail" = 0 ] && echo "ok   tiêu đề bảo vệ đủ ở mọi đường dẫn"
exit $fail
