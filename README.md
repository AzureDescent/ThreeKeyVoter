# ThreeKeyVoter · 三键投票器

课堂反馈系统。学生按键投票，ESP-NOW 网关通过 USB 串口把数据送到 Windows 教师端。页面显示三类票数、在线设备和最近 60 秒的滚动时间图。

## 开始演示

1. 给学生端和教师端供电，把网关标有 **USB** 的原生 USB 口接到电脑。网关、学生端和双键教师端使用同一份 [USB 配置盘固件](firmware/usb-config/README.md)，角色、编号和按键 GPIO 映射由各自的 `id.cfg` 决定。
2. 双击 `ThreeKeyVoter.exe`。程序自动打开浏览器，并通过串口心跳识别网关。看到「网关已连接」和正确的在线人数后即可投票。
3. 点击「开始反馈」或按下第一个学生端按键开启本轮。换题时切分时间图，整轮结束时点「结束反馈」。在「历史记录」中查看分段和导出 CSV，离场前保存导出文件。

| 时间图模式 | 换题方式 |
| --- | --- |
| 人工分段 | 老师点击「下一题」，各题的起止时间和票数分别记录。 |
| 智能分段 | 连续 15 秒无新票后，下一张票开启下一题。网关断线重连不会触发分段。 |

教师端在本机运行，运行时可离线。关掉 EXE 的控制台会结束本次运行，历史记录保留到程序退出。

## 批量配置 ESP32-S3

网关、学生端和双键教师端使用同一份固件，目标硬件为 ESP32-S3 N16R8。每块板首次需要通过 **UART** 口安装一次固件和分区表。随后通过原生 **USB** 口打开配置盘，就能改角色、编号、网关地址和按键 GPIO 映射，不需要为学生端和教师端分别编译固件。

1. 在 Windows 资源管理器打开板卡的新盘符，编辑根目录的 `id.cfg`。用 UTF-8 保存，文件名保留为 `id.cfg`。
2. 网关使用 [网关模板](firmware/usb-config/examples/gateway/id.cfg)，设置 `role=gateway`。学生端使用 [学生端模板](firmware/usb-config/examples/student/id.cfg)，设置 `role=student`，填写 `node_id` 和 `gateway_mac`。双键教师端使用 [教师端模板](firmware/usb-config/examples/teacher/id.cfg)，设置 `role=teacher` 和 `gateway_mac`。
3. 同一组学生板使用同一个网关地址，并分配不同的 `node_id`（1–8）。当前联调网关地址为 `F8:5B:1B:9A:61:F0`。更换网关时，可从新网关原始 `id.cfg` 的首行或启动日志读取它的 Wi-Fi STA MAC。
4. 保存并安全弹出配置盘，再按 RESET 或重新插拔 USB。板卡启动时校验并应用配置。

| 学生端接线 | 对应操作 | `id.cfg` 映射项（默认值） |
| --- | --- | --- |
| 模块 VCC → 3V3，GND → GND | 高电平有效按键模块 | `button_active=high` |
| OUT → GPIO16 | 理解 | `understand_gpio=16` |
| OUT → GPIO17 | 不确定 | `unsure_gpio=17` |
| OUT → GPIO18 | 未理解 | `not_understand_gpio=18` |
| 板载 WS2812（GPIO48） | 学生固件运行时绿灯约 1 Hz 闪烁 | — |

| 双键教师端接线 | 对应操作 | `id.cfg` 映射项（默认值） |
| --- | --- | --- |
| 绿键模块 OUT → GPIO16 | 开始本轮；投票中按下保留当前票数 | `green_gpio=16` |
| 红键模块 OUT → GPIO18 | 结束并保存本轮 | `red_gpio=18` |
| 模块 VCC → 3V3，GND → GND | 高电平有效按键模块 | `button_active=high` |

如果焊接时把按键接到了别的 GPIO，**不用改代码或重新编译**：在学生端或教师端的 `id.cfg` 中改对应映射项即可，例如教师板接反时写 `green_gpio=18`、`red_gpio=16`。同一块板的按键 GPIO 不能重复，具体规则和可用的 GPIO 范围见[配置盘说明](firmware/usb-config/README.md#按键-gpio-映射)。

### 构建与首次安装

使用 ESP-IDF 6.1。关闭占用目标串口的教师端或串口监视器，从仓库根目录执行。将 `COM42` 换成待安装板卡的 UART 串口。

```powershell
. "$env:IDF_PATH/export.ps1"
$repo = (Get-Location).Path
idf.py -C firmware/usb-config -B "$repo/build/usb-config" "-DSDKCONFIG=$repo/build/usb-config/sdkconfig" build
python -m serial.tools.list_ports -v
idf.py -C firmware/usb-config -B "$repo/build/usb-config" -p COM42 flash
```

首次启动只会自动格式化空白的 `tkv_config` 分区。复用有旧数据的板卡时，先核对旧分区表并备份该区域，再初始化配置分区。独立学生固件、独立网关固件及旧版 NVS 节点配置流程见[历史验收记录](docs/acceptance/demo-integration.md)。

## 构建 Windows 教师端

从仓库根目录执行。输出为 `dist/timeline-compact/ThreeKeyVoter.exe`。展示机只需复制这个 EXE。

```powershell
python -m venv .venv
. ./.venv/Scripts/Activate.ps1
python -m pip install -r backend/requirements.txt pyinstaller==6.21.0
./packaging/build_windows.ps1 -OutputDirectory dist/timeline-compact
```

没有硬件时，可以用录制数据演练页面操作。

```powershell
./dist/timeline-compact/ThreeKeyVoter.exe --replay backend/tests/sample-40s.jsonl
```

如果页面一直显示「请连接网关」，检查网关是否接在原生 USB 口，`id.cfg` 是否为 `role=gateway`，保存后是否已重启，并关闭占用网关串口的监视程序。如果网关在线但学生端离线，检查学生端供电、角色、节点号与网关 MAC。如果教师端按键没有反应，检查角色是否为 `role=teacher`、`gateway_mac` 是否为网关 MAC，以及 `green_gpio`/`red_gpio` 是否与实际焊接的 GPIO 一致。

## 当前实测

2026-12-10，两块 ESP32-S3 用同一构建通过实机联调。学生端枚举为配置盘及 COM45，网关枚举为配置盘及 COM46，重插后各自的 `id.cfg` 均保留。最新版 EXE 自动识别 COM46，显示 1 号学生端在线，三类各收到 1 票，时间图记录了三个事件。COM 号和盘符以当前 Windows 枚举结果为准。

交付前的剩余硬件验收项包括 3–4 台学生端同时投票、配置盘网关带票拔插、无效配置恢复及展示机试跑。

## 仓库入口

| 路径 | 用途 |
| --- | --- |
| [firmware/usb-config](firmware/usb-config/README.md) | 统一配置盘固件、配置模板、按键映射、首次安装与验证记录 |
| [firmware/student](firmware/student/) 与 [firmware/gateway](firmware/gateway/) | 学生按键采集和网关转发逻辑，也可分别构建 |
| [firmware/teacher](firmware/teacher/) | 独立双键教师固件（不使用配置盘时的备用方案） |
| [firmware/common](firmware/common/) | 两端共用 ESP-NOW 定义和角色/按键映射接口 |
| [backend](backend/) | 串口识别、计票、会话与 HTTP 接口 |
| [frontend](frontend/) | 教师端页面和滚动时间图 |
| [packaging](packaging/) | Windows 打包与应用入口 |

`main` 为稳定分支。改动先推送功能或联调分支，再通过拉取请求合并。
