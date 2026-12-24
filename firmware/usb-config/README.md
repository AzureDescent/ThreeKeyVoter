# ESP32-S3 USB 配置盘

这份固件同时提供 USB 配置盘和 CDC 串口。**网关、学生端与双键教师端共用同一个应用**，启动时从盘根目录的 `id.cfg` 选择角色、编号、网关地址和按键 GPIO 映射。初次部署需要装入配置盘固件和分区表；之后换角色、改编号、改接线映射都只需改文件，不需要重新编译或单独烧录学生/教师固件。

## 在 Windows 上配置

1. 插开发板标有 **USB** 的原生 USB 口。板上的 **UART** 口是外置串口桥。
2. 在资源管理器打开新盘符，用[网关模板](examples/gateway/id.cfg)、[学生端模板](examples/student/id.cfg)或[教师端模板](examples/teacher/id.cfg)替换根目录的 `id.cfg`，也可以直接用记事本编辑。保存类型选择「所有文件」，文件名保留为 `id.cfg`，编码用 UTF-8，文件不超过 512 字节。
3. 安全弹出配置盘，再按 RESET 或重新插拔 USB。固件启动时校验文件并应用配置。无效或缺失的配置会让板子停在配置模式，仍可打开配置盘修改。

| 角色 | 必填项 | 说明 |
| --- | --- | --- |
| `role=gateway` | 无 | 网关；一个教室一块。 |
| `role=student` | `node_id`（1–8）、`gateway_mac` | 学生端；同一组学生板使用同一网关地址，节点号不能重复。 |
| `role=teacher` | `gateway_mac` | 双键教师端；绿键开始/保留本轮，红键结束本轮。 |

`gateway_mac` 是网关的 Wi-Fi STA MAC。当前联调网关为 `F8:5B:1B:9A:61:F0`，学生端和教师端模板都已填这个地址。换网关时，从新网关配置盘原始 `id.cfg` 的首行或启动日志读取它的 STA MAC。网关要使用支持控制事件的固件，PC 要使用支持相同事件的 EXE。

## 按键 GPIO 映射

按键默认接在学生端的 GPIO16/17/18（理解 / 不确定 / 未理解）和教师端的 GPIO16/18（绿键 / 红键）。如果焊接时把按键接到了别的引脚，**不用改代码或重新编译**，在对应板子的 `id.cfg` 里改映射即可：

| 角色 | 配置项 | 默认 GPIO | 对应按键/动作 |
| --- | --- | --- | --- |
| 学生端 | `understand_gpio` | 16 | 理解 |
| 学生端 | `unsure_gpio` | 17 | 不确定 |
| 学生端 | `not_understand_gpio` | 18 | 未理解 |
| 教师端 | `green_gpio` | 16 | 绿键：开启本轮；投票中按下保留当前票数并继续本轮 |
| 教师端 | `red_gpio` | 18 | 红键：结束并保存本轮；待开始/已结束时忽略 |
| 学生端、教师端 | `button_active` | `high` | 高电平有效按键模块填 `high`；裸按键按下接地填 `low` |

映射项都是可选的。没写的项沿用默认值，所以旧版 `id.cfg` 不需要改也能继续用。注意：

- 同一块板的各个按键必须使用不同的 GPIO。例如教师板接反时，要同时写 `green_gpio=18` 和 `red_gpio=16`，只写一个会和另一个默认值冲突。
- `green_gpio`、`red_gpio` 只能用于 `role=teacher`；`understand_gpio`、`unsure_gpio`、`not_understand_gpio` 只能用于 `role=student`；`button_active` 可用于学生端和教师端，网关不能使用。
- 按键 GPIO 可选：`1`、`2`、`4–18`、`21`、`33–42`、`47`。不要用 `0/3/45/46`（启动配置）、`19/20`（原生 USB）、`26–32`（SPI Flash）、`43/44`（日志串口）和 `48`（板载 RGB 灯）。`33–37` 只有在不使用 Octal PSRAM 的板卡上才安全；本固件未启用 PSRAM，学生端 2 实际使用 `35/37`，若你的板卡启用了 Octal PSRAM 请不要占用这些引脚。
- 改完保存、安全弹出并重启后，USB CDC/UART 启动日志会打印实际生效的映射，例如 `GREEN=GPIO18 START, RED=GPIO16 END` 或 `keys: UNDERSTAND=GPIO18 UNSURE=GPIO16 NOT_UNDERSTAND=GPIO17`。

教师板接反时的完整示例：

```ini
role=teacher
gateway_mac=F8:5B:1B:9A:61:F0
green_gpio=18
red_gpio=16
button_active=high
```

学生板按键整体接错时的示例：

```ini
role=student
node_id=3
gateway_mac=F8:5B:1B:9A:61:F0
understand_gpio=18
unsure_gpio=16
not_understand_gpio=17
button_active=high
```

## 教师端行为

| 当前状态 | 绿键（`green_gpio`） | 红键（`red_gpio`） |
| --- | --- | --- |
| 待开始 | 开启本轮 | 保持待开始 |
| 投票中 | 保留现有票数，继续本轮 | 结束并保存本轮 |
| 已结束 | 开启新一轮 | 保留已结束结果 |

教师板通过 ESP-NOW 发送控制帧，`node_id` 固定为 0，不计入学生票数。网关去重后，把 `start` 或 `end` 作为串口控制事件转发。EXE 使用和网页按钮相同的会话状态。

`firmware/teacher` 仍保留独立教师固件（按键固定为 GPIO16/18，网关地址由 `TKV_TEACHER_GATEWAY_MAC` 配置），仅用于不想使用配置盘的调试场景。要让教师板采用统一固件，按下面的步骤刷入 `firmware/usb-config`，再在配置盘写入 `role=teacher` 和上面的映射即可。

配置盘使用单独的 1 MiB FAT 分区。主机可写盘时，固件只使用重启前读取到内存的配置，避免与 Windows 同时访问文件系统。

## 构建和首次安装

使用 ESP-IDF 6.1，从仓库根目录构建。

```powershell
. "$env:IDF_PATH/export.ps1"
$repo = (Get-Location).Path
idf.py -C firmware/usb-config -B "$repo/build/usb-config" "-DSDKCONFIG=$repo/build/usb-config/sdkconfig" build
```

首次安装时，使用 UART 口和该端口对应的 COM 号刷入构建结果。应用安装成功后，普通配置操作走原生 USB 盘符。已有的独立 `firmware/student` 和 `firmware/gateway` 仍可按原流程构建与部署。

配置盘固件在初次启动时只会自动格式化空白的 `tkv_config` 分区。如果复用的板卡在该区域已有数据，先核对旧分区表并备份该区域，再初始化新配置分区。

解析逻辑可以用主机上的 C 编译器单独测试，不需要接板：

```powershell
./firmware/usb-config/tests/run_tests.ps1
```

## 上板验证

2026-12-10，原 COM42 学生板完成首次安装。改用原生 USB 后，Windows 同时枚举为 G: 配置盘和 COM45 串口。写入 1 号学生端配置并拔插后，`id.cfg` 读回一致，COM45 收到学生端心跳日志。

同日，原 COM41 网关安装同一构建。Windows 同时枚举为 G: 配置盘和 COM46 串口。网关盘写入 `role=gateway` 并拔插后，配置读回一致，紧凑版教师端 EXE 自动打开 COM46。1 号学生端通过 ESP-NOW 上线，三类按键分别在 EXE 计数和时间图中各增加 1 票。

2026-12-21，双键教师板通过 COM48 读取按键，网关地址为 `F8:5B:1B:9A:61:F0`，由新版 EXE 自动识别为 COM51。教师板配置盘写入异常后改用独立教师固件。实机按绿键开启第 1 轮，再按绿键保留该轮，按红键结束并写入历史。

同日的按键映射改动通过了主机解析测试（`tests/run_tests.ps1`）和统一固件、独立学生固件、独立教师固件三套编译。受控实机验证中，统一应用能在教师板上启动，但回读发现该板 `tkv_config` 的数据区虽已写入，末尾 20 KiB 的 wear-leveling 状态/配置区（绝对地址 `0x285000–0x289fff`）仍为旧卷内容，挂载时报 `No filesystem detected`，因此未能进入 `role=teacher` 流程；单独补写该元数据区也失败。已回滚到独立教师固件并确认其正常启动。`role=teacher` 与映射的实机按键验证需换一块配置盘正常的教师板进行。该板在解决或绕过 `tkv_config` 末尾写入异常前，不要重复整卷重刷或运行修复脚本。详见[交接文档](../../docs/handoff.md)。

无效配置的上板恢复流程仍待单独验收。
