# ThreeKeyVoter · 三键投票器

课堂实时反馈系统。学生用三个按键表达「理解 / 不确定 / 未理解」，教师端大屏实时显示统计结果。

## 系统架构

```text
学生端 ESP32-S3 × N              网关 ESP32-S3              PC               教室大屏
┌────────────┐                 ┌────────────┐         ┌────────────┐    ┌────────────┐
│  3 个按键   │                 │  ESP-NOW   │         │   读串口    │    │   浏览器    │
│  3 个 LED   │───ESP-NOW──────▶│  接收并转发  │──USB───▶│   解析并    │─HTTP▶│   实时显示  │
│            │    （无线）      │            │  串口    │  WebSocket  │    │            │
└────────────┘                 └────────────┘         └────────────┘    └────────────┘
                                （插在电脑上的）
```

> **插在电脑上的是网关。** 学生端的三个按键节点不接电脑，靠 ESP-NOW 无线把投票发给网关。

数据流经四个环节，对应下面四个目录：

| 环节 | 技术 | 目录 |
| --- | --- | --- |
| 按键采集 | ESP32-S3 + GPIO | `firmware/student/` |
| 无线汇聚 + USB 转发 | ESP-NOW + USB Serial | `firmware/gateway/` |
| 解析与对外提供数据 | 待定 | `backend/` |
| 界面展示 | 待定 | `frontend/` |

## 分工

| 负责方向 | 主要内容 | 目录 |
| --- | --- | --- |
| 学生端固件 | 按键 / LED / Wi-Fi / ESP-NOW 发送 | `firmware/student/` |
| 网关固件 + 结构 | ESP-NOW 接收 / USB Serial 转发 / SolidWorks | `firmware/gateway/` |
| PC 后端 | 读串口 / 解析 / 对外提供数据 | `backend/` |
| 前端 / UI | 教师端页面 | `frontend/` |

## 仓库结构

```text
ThreeKeyVoter/
├── firmware/
│   ├── student/          ESP-IDF 工程 — 学生端三键投票器
│   └── gateway/          ESP-IDF 工程 — 网关（ESP-NOW → USB Serial）
├── backend/              PC 端程序 — 读串口、解析、对外提供数据
├── frontend/             教师端页面
├── structure/            外壳结构设计（尺寸清单 / 后续 CAD）
├── docs/
│   ├── protocol.md                通信协议 v0（草案，尚未冻结）
│   ├── protocol-v1-proposal.md    v1 提案（设备状态 / 心跳 / 版本号）
│   └── acceptance/                验收记录
├── project_task.md       任务书原文
├── .gitattributes
└── .gitignore
```

## 版本约定

| 项目 | 版本 | 说明 |
| --- | --- | --- |
| ESP-IDF | **v6.1** | 全队统一，不要各用各的 |
| 目标芯片 | `esp32s3`（ESP32-S3 N16R8） | 写在各工程的 `sdkconfig.defaults` 里，不用每次 set-target |

选 v6.1 的原因：它是当前最新稳定版，支持周期长；而且**内建 `idf.py mcp-server`（AI Agent 支持）只在 v6.0 及以上才存在**，v5.5 分支永远不会有（v5.5 是维护分支）。

## 当前状态（2026-11-26 实测）

| 项目 | 状态 |
| --- | --- |
| `firmware/student`（esp32s3）在 v6.1 下 `idf.py build` | ✅ 通过，0 警告 |
| `firmware/gateway`（esp32s3）在 v6.1 下 `idf.py build` | ✅ 通过，0 警告 |
| 学生端固件烧录到 ESP32-S3 N16R8 | ✅ 启动正常，按键 / ESP-NOW 心跳日志正常 |
| 网关端固件烧录到第二块 S3 | ⬜ 待有板子后验证 |
| 按键测试工程 `firmware/button-test` | ✅ 实机验证（高电平有效按键） |

两块板统一为 **ESP32-S3 N16R8**，协议 v1，按键「按下高电平、释放低电平」。

## 开发环境

### 1. 安装 ESP-IDF v6.1

如果你机器上还没有 ESP-IDF，二选一：

**方式 A：EIM（Espressif 官方安装器，推荐）**

```powershell
eim install -i v6.1
```

**方式 B：git（本仓库当前使用的方式）**

```powershell
git clone -b v6.1 --recursive https://github.com/espressif/esp-idf.git esp-idf-v6.1
cd esp-idf-v6.1
.\install.ps1 esp32s3        # 只装 ESP32-S3 需要的工具，省时间和磁盘
```

> 只装 `esp32s3` 一个 target 就够了，本项目只用 ESP32-S3。以后要用别的芯片，再跑一次 `install.ps1 <target>`。

> **国内网络必读**：安装器要从 GitHub 拉工具链，其中 `xtensa-esp-elf` 单个压缩包约 **400 MB**。直连经常下到一半断掉（本机实测在 505 MB 处失败）。先设镜像环境变量，走 Espressif 国内 CDN：
>
> ```powershell
> $env:IDF_GITHUB_ASSETS = 'dl.espressif.cn/github_assets'
> .\install.ps1 esp32s3
> ```
>
> 本机实测：换国内镜像后 **4.7 分钟**装完。装完记得在同一终端 `export.ps1` 后验证 `idf.py --version` 输出 `ESP-IDF v6.1`。

### 2. 每次开新终端都必须先做这件事 ⚠️

`idf.py` **不在系统 PATH 上**。每开一个新终端，都要先激活 ESP-IDF 环境：

```powershell
. "$env:IDF_PATH\export.ps1"
```

看到 `Done! You can now compile ESP-IDF projects.` 就说明成功了。

如果你的机器上 `IDF_PATH` 没有设置，用实际路径代替：

```powershell
. "D:\Dev\Espressif\export.ps1"
```

> **不要手动把 `idf.py` 加进系统环境变量。** `idf.py` 只是入口，它还需要 `IDF_PATH`、`IDF_TOOLS_PATH`、工具链 PATH（`xtensa-esp-elf`、cmake、ninja…）和正确的 Python 虚拟环境。只把 `idf.py` 加进 PATH，`idf.py build` 时照样会报找不到工具链。

### 3. 本机参考环境（仅为示例，队友请按自己机器修改）

| 项目 | 路径 / 值 |
| --- | --- |
| ESP-IDF 源码 | `D:\Dev\Espressif`（v6.1） |
| 工具链目录（`IDF_TOOLS_PATH`） | `D:\Dev\Espressif-Tool\Espressif` |
| 编译器 | GCC 15.2（`xtensa-esp-elf` esp-15.2.0；v6.0 起从 14.2 升级） |
| 默认 C 标准 | `gnu23` |

## AI Agent 支持（可选）

ESP-IDF v6.0 起内建了一个本地 MCP server，让 AI 编程助手能直接驱动构建和烧录。

**启用**（在 ESP-IDF 源码目录执行一次）：

```powershell
.\install.ps1 --enable-mcp
```

**启动**：

```powershell
idf.py -C <项目目录> mcp-server
```

它暴露 5 个工具：`build` / `set-target` / `flash` / `create-project` / `clean`。

> ⚠️ **它没有串口监视器（monitor）功能** —— 官方只做到构建和烧录，看串口输出还是要自己跑 `idf.py monitor`。

## 硬件

**ESP32-S3 N16R8** —— 学生端 / 网关端同型号（2026-11-26 实测，学生端板）：

| 项目 | 值 |
| --- | --- |
| 芯片 | ESP32-S3 (QFN56)，revision v0.2，双核 240 MHz |
| Flash | 16 MB |
| PSRAM | 8 MB（板载封装；当前固件未启用） |
| 晶振 | 40 MHz |
| USB | **USB-Serial/JTAG（原生 USB）**，板上另有一个 USB-UART 口 |
| BOOT 键 | GPIO0 |
| 实测 MAC（学生端样例） | `F8:5B:1B:9B:C9:E8`（每块板不同，以串口打印为准） |
| 本机串口 | 以设备管理器为准（本机曾枚举为 `COM41`） |
| 按键 | 按键模块，**按下输出高电平、释放输出低电平**，演示学生端接 GPIO16/17/18 |
| 板载 LED | **WS2812 RGB（GPIO48，RMT 驱动）**，学生端用作绿色 1 Hz 状态闪烁；旁边红色 PWR / 绿色 TX / 蓝色 RX 小灯是硬件直连指示灯，软件控制不了 |

两个工程的 `sdkconfig.defaults` 都将 UART0 配为主控制台，原生 USB Serial/JTAG 配为辅助输出。通过板上的 UART 或 USB 口都可以查看日志。已有本地 `sdkconfig` 的开发环境按[演示交付计划](docs/acceptance/demo-integration.md)新建构建配置。

## 编译 / 烧录 / 监视

```powershell
. "$env:IDF_PATH\export.ps1"     # 每个新终端都要先做一次

cd firmware\student
idf.py build
idf.py -p COM41 flash             # COM41 换成实际端口
./provision_student.ps1 -Port COM41 -NodeId 1
idf.py -p COM41 monitor           # 退出按 Ctrl+]
```

网关工程把 `student` 换成 `gateway`，并跳过节点配置。目标芯片已经写进各自的 `sdkconfig.defaults`（`esp32s3`），正常情况下不需要再 `set-target`。

> **烧录提示**：v6.1 起 `idf.py flash` 默认是「快速重刷」——只写变化的 flash 区域，写完会校验，校验失败才全量重写。平时开发这么用很快；但**换新板子、芯片被擦干净、或者烧录行为可疑时**，用 `idf.py -p COM41 flash -a monitor` 强制全量写入。

## 写代码时的两个 v6 注意事项

1. **驱动头文件不再自动包含 FreeRTOS 头。**
   只 `#include "driver/gpio.h"` 然后调用 `vTaskDelay()` 会编译失败。必须显式：

   ```c
   #include "freertos/FreeRTOS.h"
   #include "freertos/task.h"
   ```

   （`main/student.c`、`main/gateway.c` 骨架里已经写好了。）

2. **cJSON 已被移出 ESP-IDF**，变成了需要联网拉取的托管组件。
   本项目要拼的 JSON 非常简单，**直接用 `snprintf` 手拼就行，不要引入 cJSON**：

   ```c
   snprintf(buf, sizeof(buf), "{\"node_id\":%d,\"vote\":\"%s\",\"sequence\":%d}\n",
            node_id, vote_str, sequence);
   ```

3. 网上大量教程是 v4/v5 时代的。照抄时注意这两个常见坑：`ESP_IF_WIFI_STA` 宏在 v6 已删除（改用 `WIFI_IF_STA`）；ESP-NOW 的 `esp_wifi_config_espnow_rate` 已改为 `esp_now_set_peer_rate_config`。

## VS Code 智能感知 / 跳转（clangd）

本仓库已经配好，**clone 下来就能用**，不需要自己折腾 includePath：

| 文件 | 作用 |
| --- | --- |
| `firmware/student/.clangd`、`firmware/gateway/.clangd` | 告诉 clangd 用哪个编译数据库、目标是 Xtensa（ESP32-S3） |
| `.vscode/settings.json` | 关掉会和 clangd 抢活的引擎（C/C++ 扩展、CMake Tools 自动 configure） |
| `.vscode/extensions.json` | 推荐 clangd，不建议装 C/C++ 扩展 |

**前提**：该工程必须先 `idf.py build` 过一次 —— clangd 读的是 `build/compile_commands.json`。

**需要的扩展**：`llvm-vs-code-extensions.vscode-clangd`

**建议禁用或卸载**：

- `ms-vscode.cpptools` —— 它自带一套 IntelliSense，与 clangd 同时开启会互相覆盖，表现就是「跳转时好时坏、很神秘」
- `kylinideteam.cmake-intellisence` —— 第三套 CMake 智能感知，同样冲突
- CMake Tools 可以留着，但**不要让它 configure ESP-IDF 工程**（原因见下）

**改了 `.clangd` 不生效**：命令面板执行 `clangd: Restart language server`。

**为什么 CMake Tools 不能用**：ESP-IDF 的 `CMakeLists.txt` 依赖 `IDF_PATH` 和 `xtensa-esp-elf` 工具链在 PATH 上，而 VS Code 启动时并没有跑过 `export.ps1`，所以 configure 必然失败，还会留下假的配置干扰 IntelliSense。`.vscode/settings.json` 里已经关掉了自动 configure。

**出问题时的背景知识** —— ESP-IDF v6 把目标标志放进了 GCC response file `build/toolchain/cflags`：

```text
-mlongcalls
-fno-builtin-memcpy
-specs=.../picolibc.specs
```

这里面**没有 `--target`**。GCC 自己知道要编 Xtensa，但 clangd 是通用前端，缺 target 时按宿主机（x86）解析，整个翻译单元解析失败 —— 补全、跳转、诊断全废。所以 `.clangd` 里显式写了 `--target=xtensa-esp-elf`，并用 `Remove` 去掉 clangd 不认识的 GCC 专有参数（`-fno-shrink-wrap`、`-fstrict-volatile-bitfields` 等）。这**只影响 clangd 的解析，不影响实际编译**。

> ⚠️ Xtensa 支持取决于 clangd 版本：如果 VS Code 里仍大面积报红（典型是找不到 `stddef.h` / `stdint.h`），说明所用 clangd 缺少 Xtensa 资源头，可改用 ESP-IDF 自带 `esp-clang` 工具链里的 clangd，或暂时关闭 clangd。`.clangd` 已按 S3 更新，但不同机器上的 clangd 二进制需要各自验证。

> clangd 输出面板里若刷 `IncludeCleaner: Failed to get an entry for resolved path ...`，是交叉工具链下的已知噪声，不影响使用。

## Git 工作流

- `main` 是稳定分支，**不要直接往 `main` 推**
- 每个功能开一个分支：`feat/student-button-demo`、`fix/gateway-serial-crash`
- 完成后开 Pull Request，至少一人 review 再合并

```powershell
git checkout main
git pull
git checkout -b feat/your-feature
# ...写代码...
git add .
git commit -m "feat(student): 三按键输入 demo"
git push -u origin feat/your-feature
```

首次 clone：

```powershell
git clone https://github.com/AzureDescent/ThreeKeyVoter.git
cd ThreeKeyVoter
```

## 常见问题

**`idf.py` 不是内部或外部命令**
→ 忘了激活环境，回到上面执行 `export.ps1`。

**`idf.py monitor` 没有任何输出**
→ 先用 `python -m serial.tools.list_ports -v` 确认板卡对应的 COM 口。新固件可以从原生 USB 或板载 USB-UART 串口输出日志，旧本地构建可能仍只配置了其中一个端口。

**提示串口被占用 / 无法打开**
→ 关掉其它正在 `monitor` 的窗口。

**VS Code 的 ESP-IDF 插件报找不到工具链**
→ 插件里把 IDF 路径设为 `D:\Dev\Espressif`、工具路径设为 `D:\Dev\Espressif-Tool\Espressif`，版本选 v6.1。

**编译出现一堆 GCC 15 的新警告**
→ 正常。v6.0 把 GCC 从 14.2 升到 15.1，v6.1 实际是 15.2，新增了警告。能改就改；确认是误报时可用 `CONFIG_COMPILER_DISABLE_GCC15_WARNINGS` 整体压制。

**`export.ps1` 提示 "Found tools that are not used by active ESP-IDF version"**
→ 说明机器上还留着旧版工具链（本机就留有 v5.5 的 cmake / riscv32-esp-elf 等，约几 GB）。不影响使用，想清理可以跑：
>
> ```powershell
> python "$env:IDF_PATH\tools\idf_tools.py" uninstall
> ```

## 任务书

见 [project_task.md](project_task.md)。

Windows 演示的批量固件配置、EXE 打包与联调验收见 [演示交付计划](docs/acceptance/demo-integration.md)。

教师页的投票时间图滚动显示最近 60 秒的每秒票数。人工分段在换题时点「下一题」；智能分段在 15 秒没有新票、随后收到新票时开启下一题。分段记录显示每题起止时间和各类票数，结束本轮后可从历史中展开查看。
