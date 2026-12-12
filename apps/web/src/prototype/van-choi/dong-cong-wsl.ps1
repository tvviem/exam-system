# PROTOTYPE G0 Ván chơi: gỡ chuyển cổng và luật tường lửa do mo-cong-wsl.ps1 tạo. Chạy bằng PowerShell quản trị.
param([int]$Port = 5173)

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Cần mở PowerShell bằng "Run as administrator".' -ForegroundColor Red; exit 1 }

netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=$Port 2>$null | Out-Null
Get-NetFirewallRule -DisplayName "BLUni Van choi thu $Port" -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Write-Host "Đã gỡ chuyển cổng và luật tường lửa của cổng $Port." -ForegroundColor Green
