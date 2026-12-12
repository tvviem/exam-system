# PROTOTYPE G0 Ván chơi: cho điện thoại cùng Wi-Fi vào máy chủ thử đang chạy trong WSL (mạng NAT).
# Chạy bằng PowerShell "Run as administrator":
#   powershell -ExecutionPolicy Bypass -File "\\wsl.localhost\<distro>\home\<user>\...\mo-cong-wsl.ps1" [-Port 5173]
# Việc script làm: chuyển cổng Windows -> WSL (netsh portproxy) và mở tường lửa cho cổng đó, CHỈ với mạng Private.
# Xong buổi thử, chạy dong-cong-wsl.ps1 để gỡ cả hai.
param([int]$Port = 5173)

$ErrorActionPreference = 'Stop'
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Cần mở PowerShell bằng "Run as administrator".' -ForegroundColor Red; exit 1 }

$wslIp = ((wsl.exe hostname -I) -split '\s+' | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' } | Select-Object -First 1)
if (-not $wslIp) { Write-Host 'Không lấy được địa chỉ của WSL (WSL đã chạy chưa?).' -ForegroundColor Red; exit 1 }

netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=$Port 2>$null | Out-Null
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=$Port connectaddress=$wslIp connectport=$Port | Out-Null

$rule = "BLUni Van choi thu $Port"
Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $rule -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Private | Out-Null

$wifi = Get-NetConnectionProfile | Select-Object -First 1
Write-Host "Đã chuyển cổng $Port của Windows vào WSL $wslIp và mở tường lửa (mạng Private)." -ForegroundColor Green
if ($wifi -and $wifi.NetworkCategory -ne 'Private') {
  Write-Host "Lưu ý: mạng '$($wifi.Name)' đang là $($wifi.NetworkCategory). Điện thoại chỉ vào được khi mạng là Private" -ForegroundColor Yellow
  Write-Host "(Settings > Network & Internet > Wi-Fi > tên mạng > Private network)." -ForegroundColor Yellow
}
Write-Host 'Địa chỉ cho điện thoại:'
Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notmatch 'vEthernet|Loopback' -and $_.IPAddress -notlike '169.254.*' } |
  ForEach-Object { Write-Host "  http://$($_.IPAddress):$Port/van-choi-thu/choi" }
