# ThreeKeyVoter 交接

更新时间 2026-12-21，上海时间。双键教师板、网关和 Windows 教师端已经完成实机联调。

## 现场设备

| 设备 | 已确认的配置 | 本机端口 |
| --- | --- | --- |
| 双键教师板 | ESP32-S3，MAC `14:C1:9F:3B:C1:18`。当前运行独立教师固件。GPIO16 绿键开始，GPIO18 红键结束，与学生按键模块一样高电平有效。 | UART `COM48` |
| 本轮网关 | ESP32-S3，STA MAC `F8:5B:1B:9A:61:F0`，运行统一配置盘固件，`id.cfg` 为 `role=gateway`。 | 初装 UART `COM49`，演示用原生 USB CDC `COM51` |
| 上一轮的 1 号学生板 | MAC `8C:45:98:8B:ED:A8`，之前实测使用 `role=student`、`node_id=1`，目标网关为 `F8:5B:1B:9B:C9:E8`。 | 原生 USB 曾枚举为 `COM45` |

本机串口号会随 Windows 枚举变化。要让 1 号学生板加入本轮网关，在其配置盘的 `id.cfg` 中将 `gateway_mac` 改为 `F8:5B:1B:9A:61:F0`，保存、安全弹出并重启。

## 已验证的行为

- 新版 Windows EXE 自动识别 COM51。教师板通过 ESP-NOW 发控制帧，网关转成串口 `control` 事件，PC 更新与网页按钮共用的会话状态。教师控制帧不计入学生票数。
- 实机按「绿、绿、红」，依次开启第 1 轮、保留当前轮、结束并保存。历史新增一条记录。本轮测试没有学生入票，结果为 0 票。
- EXE 的独立回放验证了开始、入票、重复按绿键保留票数、红键结束及历史记录。后端回归测试和 `id.cfg` 解析测试通过。

## 构建与复测

从仓库根目录构建。固件使用 ESP-IDF 6.1，Windows 打包使用已安装项目依赖和 PyInstaller 的 Python 环境。

```powershell
. "$env:IDF_PATH/export.ps1"
$repo = (Get-Location).Path
idf.py -C firmware/teacher -B "$repo/build/teacher-uart" "-DSDKCONFIG=$repo/build/teacher-uart/sdkconfig" build
idf.py -C firmware/usb-config -B "$repo/build/teacher-control-fw" "-DSDKCONFIG=$repo/build/teacher-control-fw/sdkconfig" build
```

在 PC 的 Python 环境中执行以下命令打包。

```powershell
./packaging/build_windows.ps1 -OutputDirectory dist/teacher-control
```

- 已测试的 EXE 在 `dist/teacher-control/ThreeKeyVoter.exe`。独立教师应用在 `build/teacher-uart/tkv_teacher.bin`，统一配置盘应用在 `build/teacher-control-fw/tkv_usb_config.bin`。这些是本机构建产物。首次安装需要相应工程的引导程序和分区表，操作见[配置盘说明](../firmware/usb-config/README.md)。
- 复测时教师板接 UART，网关接原生 USB。启动新版 EXE 后等待显示网关在线，按绿、绿、红，确认轮次和历史记录。接入已改好 MAC 的学生板后，可在两次绿键之间投一票，核对真实票数和时间图。
- 本机实测记录位于 `build/teacher-pair-test.log`、`build/teacher-pair-uart.log` 和 `build/teacher-pair-result.json`。烧写备份目录为 `build/before-teacher-control-*`。当前演示服务启动时使用 `http://127.0.0.1:63792/`，重开时应以 EXE 输出的地址为准。

## 后续待测

教师板写配置盘时在高地址扇区反复出现串口中断，原因尚未确认。该板改用独立教师固件完成实测，网关继续使用统一配置盘固件。下次优先验证同一套教师板、网关和学生板的完整投票流程，再决定是否在另一块教师板上复现配置盘问题。多学生端并发和展示机试跑仍待验收。
