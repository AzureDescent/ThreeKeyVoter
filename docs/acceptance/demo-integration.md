# ThreeKeyVoter Windows 演示交付计划

目标是让操作员接上网关后，双击 `ThreeKeyVoter.exe` 打开本机浏览器，页面自动识别网关并显示在线学生端。现场准备 1 台真实网关和 3–4 台 ESP32-S3 N16R8 学生端。

## 交付步骤与验收

| 顺序 | 工作 | 通过条件 |
| --- | --- | --- |
| 1 | 单学生端联调 | 核对设备 MAC、分配节点号，重启后串口报告配置的节点号。待机每约 2 秒发送心跳。GPIO4/5/6 分别接高电平有效的三个键。短按、按住、释放再按，检查每次有效按下只生成一次对应的投票日志。板载 WS2812 绿灯约 1 Hz 闪烁。 |
| 2 | 网关与单板无线联调 | 确认网关为真实 ESP-NOW 接收模式，核对 Wi-Fi STA MAC 与信道 1。PC 能从网关收到该学生端的在线状态及三类投票，空闲心跳不计票。 |
| 3 | 3–4 台批量验收 | 写入节点号 1–3 或 1–4，共用同一份学生固件。先让各板上线再启动 PC，页面应从网关心跳恢复当前在线人数。各板按三个键各一次，总数应为 9 或 12，每类应为 3 或 4。拔掉一台，约 5–7 秒后在线数减少，重新上电后恢复。重刷应用后复查节点号。 |
| 4 | Windows EXE 现场验收 | 在展示机复制单个 EXE。先插网关再双击，确认浏览器自动打开、网关状态转为已连接。再测先开 EXE 后插网关、拔插网关、网关和学生端同时通过 USB 连接。测试结束投票、历史和 CSV 导出，关闭 EXE 控制台后串口释放。 |
| 5 | 冻结演示产物 | 保存源代码提交号、EXE 和两个固件构建产物及 SHA-256。记录展示机、网关 MAC、学生节点号和板卡 MAC，并留一轮实测结果。 |

演示沿用现有计票规则。每次有效按下累加一票，首票可自动开始，结束后投票不再计入本轮。历史保留到程序退出，现场离场前导出 CSV。

## 构建与刷写固件

从仓库根目录运行，先激活 ESP-IDF 6.1。用独立 `sdkconfig` 目录可以避开旧本地配置。本批学生端共用 `firmware/student/main/student.c` 中的网关地址，当前预设为 `F8:5B:1B:9A:61:F0`。网关地址不符时，在确认实机 STA MAC 后统一改一次并重建学生固件。

```powershell
. "$env:IDF_PATH/export.ps1"
$repo = (Get-Location).Path
idf.py -C firmware/student -B "$repo/build/demo-student" "-DSDKCONFIG=$repo/build/demo-student/sdkconfig" build
idf.py -C firmware/gateway -B "$repo/build/demo-gateway" "-DSDKCONFIG=$repo/build/demo-gateway/sdkconfig" build
```

真实网关构建需确认 `build/demo-gateway/sdkconfig` 中的 `CONFIG_GATEWAY_SELF_MOCK` 未启用。以下 COM 号为示例，刷写前用 `python -m serial.tools.list_ports -v` 确认，并退出占用串口的监视器或 EXE。

```powershell
idf.py -C firmware/gateway -B "$repo/build/demo-gateway" -p COM43 flash monitor
```

烧录每块学生板后，用同一个脚本写入各自的节点号。网关 MAC、按键引脚和应用二进制在同一批次内一致。节点号存在独立分区，常规 `flash` 后保留，整片擦除后需重新配置。未配置的学生固件会在串口明确报错并停止发送。

```powershell
idf.py -C firmware/student -B "$repo/build/demo-student" -p COM42 flash
./firmware/student/provision_student.ps1 -Port COM42 -NodeId 1
idf.py -C firmware/student -B "$repo/build/demo-student" -p COM42 monitor
```

| 节点 | 板卡 STA MAC | KEY1 / KEY2 / KEY3 | 重启后编号 | 通过 |
| --- | --- | --- | --- | --- |
| 1 | 8C:45:98:8B:ED:A8 | 待录入 | 已读到 1 | 部分通过 |
| 2 | 待录入 | 待录入 | 待录入 | 待验收 |
| 3 | 待录入 | 待录入 | 待录入 | 待验收 |
| 4（可选） | 待录入 | 待录入 | 待录入 | 待验收 |

## 打包与演示

```powershell
python -m venv .venv
. ./.venv/Scripts/Activate.ps1
python -m pip install -r backend/requirements.txt pyinstaller==6.21.0
./packaging/build_windows.ps1
```

打包输出为 `dist/ThreeKeyVoter.exe`。展示机使用默认浏览器，运行时可离线。程序保留一个控制台显示启动地址和串口错误，关闭控制台即可退出。若页面显示未连接，确认网关已被 Windows 枚举，并关闭串口监视器。自动模式在 Espressif 原生 USB 和 CH343 串口中按网关的 JSON 心跳识别设备。

离线演练可运行 `./dist/ThreeKeyVoter.exe --replay backend/tests/sample-40s.jsonl`。回放验收覆盖页面和计票接口。正式验收必须记录真网关插拔、学生端按键与页面数据变化。

## 2026-12-10 联调记录

- 构建基线为远端 `main` 的 `06cdd9a` 加 `codex/demo-integration` 工作区改动。ESP-IDF 6.1 的学生与网关目标均完成构建，网关使用真实 ESP-NOW 模式。
- Windows x64 单文件 EXE 从 `dist` 启动通过，观察到自动打开的浏览器页面。回放验证了页面、JS、CSS、投票状态、历史和 CSV。COM42 临时运行真实网关固件时，EXE 自动识别网关心跳并报告在线；刷回学生固件后，EXE 正确显示网关离线。
- COM42 已刷回学生固件，并写入节点号 1。复位启动报告 1 号节点，45 秒内记录 23 次心跳发送请求，采样期间未收到按键日志。当前没有匹配预设 MAC 的网关响应，ESP-NOW 发送回调报告投递失败。日志保存在 `build/student-COM42-integration.log`。
- 实际无线联调等待独立网关接入。网关重连、三至四台同时在线、按键到大屏及展示机试跑列为交付前的实机验收。

| 构建输出 | SHA-256 |
| --- | --- |
| `dist/ThreeKeyVoter.exe` | `2f66ff62e0bcf7d174faa22939fb7fc78cab65f671595c866518879ac7c6ef66` |
| `build/demo-student/student.bin` | `2511aebfc7ab3d0b981e7c173a9def52691f2fb4589ee900405b7bd98fca3e73` |
| `build/demo-gateway/gateway.bin` | `6e45b706b731daa6a5889c31f7fa03eadd434cb318cbbbb66c0765d73dced7e4` |
