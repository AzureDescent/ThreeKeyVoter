# ThreeKeyVoter 交接

更新时间 2026-12-21，上海时间。双键教师板、网关和 Windows 教师端已经完成实机联调。学生端和教师端现共用 `firmware/usb-config` 统一固件，按键 GPIO 映射可在各自配置盘的 `id.cfg` 中调整。

## 现场设备

| 设备 | 已确认的配置 | 本机端口 |
| --- | --- | --- |
| 双键教师板 | ESP32-S3，MAC `14:C1:9F:3B:C1:18`。当前运行独立教师固件。GPIO16 绿键开始，GPIO18 红键结束，与学生按键模块一样高电平有效。 | UART `COM48` |
| 本轮网关 | ESP32-S3，STA MAC `F8:5B:1B:9A:61:F0`，运行统一配置盘固件，`id.cfg` 为 `role=gateway`。 | 初装 UART `COM49`，演示用原生 USB CDC `COM51` |
| 上一轮的 1 号学生板 | MAC `8C:45:98:8B:ED:A8`，之前实测使用 `role=student`、`node_id=1`，目标网关为 `F8:5B:1B:9B:C9:E8`。 | 原生 USB 曾枚举为 `COM45` |
| 学生端 2（2026-12-24） | ESP32-S3，MAC `8C:45:98:8A:CF:B4`。已首次安装新版统一配置盘固件，`role=student`、`node_id=2`、`gateway_mac=F8:5B:1B:9A:61:F0`；绿/黄/红键 = GPIO35/37/39，高电平有效。 | UART `COM3`（以当前枚举为准）或原生 USB 配置盘 + CDC |

本机串口号会随 Windows 枚举变化。要让 1 号学生板加入本轮网关，在其配置盘的 `id.cfg` 中将 `gateway_mac` 改为 `F8:5B:1B:9A:61:F0`，保存、安全弹出并重启。

## 统一固件与按键映射

网关、学生端和双键教师端共用 `firmware/usb-config` 的同一个 `tkv_usb_config.bin`；换角色、节点号、网关地址和按键 GPIO 只需要改各自配置盘根目录的 `id.cfg`，不再需要分别编译学生固件和教师固件。`firmware/teacher` 的独立教师固件仍保留，用于不使用配置盘的调试场景（按键固定 GPIO16/18，不能用 `id.cfg` 改映射）。

`id.cfg` 的按键映射项（省略时使用默认值，旧配置不需要修改）：

| 角色 | 配置项 | 默认 GPIO | 对应动作 |
| --- | --- | --- | --- |
| 学生端 | `understand_gpio` | 16 | 理解 |
| 学生端 | `unsure_gpio` | 17 | 不确定 |
| 学生端 | `not_understand_gpio` | 18 | 未理解 |
| 教师端 | `green_gpio` | 16 | 绿键：开始本轮；投票中保留票数并继续 |
| 教师端 | `red_gpio` | 18 | 红键：结束并保存本轮 |
| 学生端、教师端 | `button_active` | `high` | 高电平模块用 `high`；裸按键接地用 `low` |

教师板接反（绿键焊到 GPIO18、红键焊到 GPIO16）时的 `id.cfg`：

```ini
role=teacher
gateway_mac=F8:5B:1B:9A:61:F0
green_gpio=18
red_gpio=16
button_active=high
```

解析规则：同一块板的按键 GPIO 必须互不相同；`green_gpio`/`red_gpio` 只用于教师端，三个学生映射项只用于学生端，`button_active` 可用于学生端和教师端（网关不能使用）。可用 GPIO 为 `1、2、4–18、21、33–42、47`，避开启动配置、原生 USB、SPI Flash、UART 日志和板载灯引脚；`33–37` 仅在不使用 Octal PSRAM 的板卡上安全（本固件未启用 PSRAM，学生端 2 实际用 `35/37`）。保存后安全弹出并重启，启动日志会打印生效的映射，例如 `GREEN=GPIO18 START, RED=GPIO16 END` 或 `keys: UNDERSTAND=GPIO35 UNSURE=GPIO37 NOT_UNDERSTAND=GPIO39`。完整说明见[配置盘说明](../firmware/usb-config/README.md)。

教师板当前已回滚到独立教师固件，**按当前决定保持现状、不再尝试把这块板切到统一固件**：教师板只作为黑盒使用，只要绿/红键控制和 ESP-NOW 控制帧功能正常即可，配置盘写入故障不阻塞教学使用。2026-12-21 的受控实机验证发现：回读 `tkv_config`（0x18a000–0x289fff）后，数据区 0x0–0xFAFFF 与 `teacher.bin` 完全一致，但末尾 0xFB000–0xFFFFF 的 wear-leveling 状态/配置区仍是旧卷内容（CRC `0xe6b9ae9f`、device `0x04cd199b`，而不是 `teacher.bin` 的 `0xea62e2f6`、`0xbc370171`）。因此该板上的配置卷并不一致：只刷统一应用后能启动，但挂载报 `No filesystem detected`，停在配置模式；随后单独补写 `0x285000` 起的 20 KiB WL 元数据也失败。详见下方“受控实机验证记录”。

## 已验证的行为

- 新版 Windows EXE 自动识别 COM51。教师板通过 ESP-NOW 发控制帧，网关转成串口 `control` 事件，PC 更新与网页按钮共用的会话状态。教师控制帧不计入学生票数。
- 实机按「绿、绿、红」，依次开启第 1 轮、保留当前轮、结束并保存。历史新增一条记录。本轮测试没有学生入票，结果为 0 票。
- EXE 的独立回放验证了开始、入票、重复按绿键保留票数、红键结束及历史记录。后端回归测试和 `id.cfg` 解析测试通过。
- 2026-12-21 的按键映射改动：解析测试覆盖默认值、教师/学生重映射、角色错配、重复/别名/保留 GPIO 和 `button_active`，通过；统一固件、独立学生固件和独立教师固件均编译通过。受控实机验证中，统一应用在教师板上能启动，但该板配置盘无法挂载，已回滚独立教师固件；映射的实机按键动作尚未验证。

### 受控实机验证记录（2026-12-21）

- 备份目录 `build/live-keymap-20261221-064526/`：引导程序、分区表、原独立教师应用（MD5 `3235D9337E466DC244F9D47DF4F2433D`）、原 `tkv_config`（MD5 `F67E7A7733613076B14C0C90E0D8146A`）及从 `teacher.bin` 提取的 `state-from-teacher.bin`；所有回读均通过 MD5 校验。
- `tkv_config` 数据区 0x0–0xFAFFF 与 `build/teacher-control-config/teacher.bin` 字节一致；末尾 20 KiB 的 WL 状态/配置区仍为旧卷。`teacher.bin` 的 WL 状态 CRC 有效，且同格式的 `gateway.bin` 已在网关上工作。
- 只刷统一 app（0x10000，`build/teacher-control-fw/tkv_usb_config.bin`，MD5 `244EEF32B0911787213600D0B516C7A5`）后，UART 日志为 `usb_config: Mounting configuration volume` → `vfs_fat_spiflash: f_mount failed with error: "No filesystem detected"` → `Configuration only: Cannot mount configuration volume`，未进入 `teacher:` 流程，板子停在配置盘/CDC 模式。
- 单独补写 WL 元数据：用 esptool 写 `0x285000` 起的 20 KiB（`no_compress=True`，115200 baud），写至 16/20 KiB 后报 `No more data to read from the serial port`；重连回读 MD5 仍为 `E9498BBE557146B040722A9DC2844CD5`（旧状态），写入未生效。
- 已回滚独立教师应用（MD5 与备份 `3235D933...` 一致），UART 启动日志确认 `tkv_teacher`、`GREEN=GPIO16 START, RED=GPIO18 END, active level=HIGH`、网关 `F8:5B:1B:9A:61:F0`；教师板恢复为交接前的独立教师固件状态，网关/EXE 未改动。
- 结论：统一固件的 `role=teacher` 与 `id.cfg` 映射尚未在该板上实机走通，直接原因是该板 `tkv_config` 末尾 WL 元数据区写入异常导致配置卷无法挂载；需换一块配置盘正常的教师板，或先用只读配置路径/更小配置分区/NVS 等方案绕过该板写入路径（尚未实现）。

## 构建与复测

从仓库根目录构建。固件使用 ESP-IDF 6.1，Windows 打包使用已安装项目依赖和 PyInstaller 的 Python 环境。

```powershell
. "$env:IDF_PATH/export.ps1"
$repo = (Get-Location).Path
idf.py -C firmware/teacher -B "$repo/build/teacher-uart" "-DSDKCONFIG=$repo/build/teacher-uart/sdkconfig" build
idf.py -C firmware/usb-config -B "$repo/build/teacher-control-fw" "-DSDKCONFIG=$repo/build/teacher-control-fw/sdkconfig" build
./firmware/usb-config/tests/run_tests.ps1
```

在 PC 的 Python 环境中执行以下命令打包。

```powershell
./packaging/build_windows.ps1 -OutputDirectory dist/teacher-control
```

- 已测试的 EXE 在 `dist/teacher-control/ThreeKeyVoter.exe`。独立教师应用在 `build/teacher-uart/tkv_teacher.bin`，统一配置盘应用在 `build/teacher-control-fw/tkv_usb_config.bin`。这些是本机构建产物。首次安装需要相应工程的引导程序和分区表，操作见[配置盘说明](../firmware/usb-config/README.md)。
- 复测时教师板接 UART，网关接原生 USB。启动新版 EXE 后等待显示网关在线，按绿、绿、红，确认轮次和历史记录。接入已改好 MAC 的学生板后，可在两次绿键之间投一票，核对真实票数和时间图。
- 本机实测记录位于 `build/teacher-pair-test.log`、`build/teacher-pair-uart.log` 和 `build/teacher-pair-result.json`；本次统一固件受控验证的记录位于 `build/live-keymap-20261221-064526/`、`build/live-keymap-uart.log`、`build/rollback-uart.log` 以及 `build/live_keymap_*.py`。烧写备份目录为 `build/before-teacher-control-*` 和 `build/live-keymap-*`。当前演示服务启动时使用 `http://127.0.0.1:63792/`，重开时应以 EXE 输出的地址为准。

## 后续待测

- 教师板 `tkv_config` 末尾的 wear-leveling 状态/配置区（绝对地址 `0x285000–0x289fff`）写入异常已由回读和补写实验确认：数据区可正常写入，末尾元数据停留在旧卷，导致配置卷无法挂载。**当前决定：该板继续使用独立教师固件，作为黑盒使用，不再在它上面尝试统一固件或修复配置盘。** 如果以后确实要把某块教师板切到统一固件，应优先换配置盘正常的板子验证 `role=teacher` 与映射；或实现只读配置路径（不经过 USB MSC 写盘）、更小配置分区、NVS 等绕过方案（均尚未实现）。不要在该板上重复整卷 1 MiB 写入或 `0x285000` 修复。
- 在实机上验证 `green_gpio`/`red_gpio` 与 `understand_gpio`/`unsure_gpio`/`not_understand_gpio` 映射：用接错线的板子修改 `id.cfg` 后，核对启动日志和按键动作。本次因教师板配置盘无法挂载而未能完成；学生端映射的实机验证可在接入学生板后进行。
- 注意：独立教师固件的按键固定为 GPIO16（绿）/GPIO18（红）。如果某块教师板绿/红键焊错且仍使用独立固件，`id.cfg` 不会生效；需要重焊、改用配置盘正常的统一固件，或给独立教师固件加编译期 GPIO 配置（尚未实现）。
- 多学生端并发和展示机试跑仍待验收。
