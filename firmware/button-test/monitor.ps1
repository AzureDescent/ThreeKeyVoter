# 一键监听按键测试日志
# ---------------------------------------------------------------------------
# 作用：自动找到 ESP32-S3 的原生 USB 串口，激活 ESP-IDF 环境并打开 monitor。
# 用法：
#   1) 在 PowerShell 里执行：  .\firmware\button-test\monitor.ps1
#   2) 或者在本目录右键“使用 PowerShell 运行”
#   退出 monitor：Ctrl+]
# ---------------------------------------------------------------------------

$ErrorActionPreference = 'Stop'

# 1) 激活 ESP-IDF（需要 IDF_PATH 环境变量）
$idfExport = if ($env:IDF_PATH) { Join-Path $env:IDF_PATH 'export.ps1' } else { $null }
if (-not $idfExport -or -not (Test-Path $idfExport)) {
    throw "找不到 ESP-IDF：请先设置 IDF_PATH 环境变量（例如 D:\Dev\Espressif），再运行本脚本。"
}
. $idfExport | Out-Null

# 2) 自动找 ESP32-S3 原生 USB 串口（VID 303A / PID 1001）
$dev = Get-CimInstance Win32_PnPEntity |
    Where-Object { $_.DeviceID -match 'VID_303A&PID_1001' -and $_.Name -match '\((COM\d+)\)' } |
    Select-Object -First 1

if (-not $dev) {
    throw @'
没找到 ESP32-S3 的 USB 串口。请检查：
  1) USB 线是否插在板子标着 USB 的那个口（不是 UART 口）
  2) 换一根数据线（有的线只能充电，不能传数据）
  3) 设备管理器里是否有“USB 串行设备 (COMn)”
'@
}

$port = [regex]::Match($dev.Name, '\((COM\d+)\)').Groups[1].Value
Write-Host "监听 $port（Ctrl+] 退出）..."
Write-Host "现在按按键：应看到 KEY1(GPIO4) DOWN -> UP，以及每秒一次的 raw 快照。`n"

# 3) 打开 monitor
$env:PYTHONUTF8 = '1'
Set-Location $PSScriptRoot
idf.py -p $port monitor
