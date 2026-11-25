# button-test — ESP32-S3 按键测试固件

> **这是临时工程，只用于硬件接线验证。** 不影响 `firmware/student/` 和
> `firmware/gateway/`，也不会被烧到 C3 板子上（本工程目标芯片写死为 `esp32s3`）。

## 用途

焊好按键模块的线之后，烧这个固件，单板（不需要网关）就能确认：

1. 接线对不对（每秒打印一次三个引脚的电平快照）
2. 按键是高电平有效还是低电平有效（按下时 `raw` 从 0 变 1，还是从 1 变 0）
3. 按下 / 松开事件是否稳定（带 20 ms 消抖）

## 接线

| 按键模块 | ESP32-S3 N16R8 开发板 |
| --- | --- |
| VCC | **3V3**（不能接 5V） |
| GND | GND |
| OUT | **GPIO4**（只测一个键；扩展键接 GPIO5 / GPIO6） |

- 模块：按下时 OUT 输出高电平，松开保持低电平。
- 未接按键的引脚靠芯片**内部下拉**保持低电平，不会误触发，所以只焊一个键也没问题。

> 如果你手上的模块是「按下输出低电平」（或直接用裸按键接 GND），把
> `main/button_test.c` 里的 `BUTTON_ACTIVE_LEVEL` 改成 `0` 再编译即可。

## 编译 / 烧录 / 看日志

PowerShell（每个新终端都要先激活 ESP-IDF）：

```powershell
. "$env:IDF_PATH\export.ps1"        # 没设 IDF_PATH 就用 . .\export.ps1 的实际路径

cd firmware\button-test
idf.py set-target esp32s3           # 第一次才需要；之后直接 build
idf.py -p COM41 flash monitor       # COM41 换成当前枚举的端口
```

- 本工程使用板子的**原生 USB 口**（板上有两个 USB-C，选标着 `USB` 的那个），
  Windows 设备管理器里显示为「USB 串行设备 (COMn)」。
- `idf.py monitor` 退出：按 `Ctrl+]`。

## 预期日志

正常接线、只焊 KEY1（GPIO4）时：

```text
I (...) button_test: KEY1(GPIO4) DOWN (total 1)      <- 按下瞬间
I (...) button_test: KEY1(GPIO4) UP                  <- 松开瞬间
I (...) button_test: raw: K1=0 K2=0 K3=0 | presses: 1/0/0
```

- `raw: K1=0`：松开（模块把 OUT 拉低）
- `raw: K1=1`：按下
- `presses: 1/0/0`：三个键各自的累计按下次数

## 一键看日志（焊好、插上 USB 之后）

```powershell
.\firmware\button-test\monitor.ps1
```

脚本会自动找板子的 USB 串口、激活 ESP-IDF、打开 monitor；退出按 `Ctrl+]`。

## 排查

| 现象 | 原因 / 处理 |
| --- | --- |
| `raw: K1` 一直是 0，按下没反应 | OUT 没接到 GPIO4；模块没供电（3V3）；杜邦线断 |
| `raw: K1` 一直是 1 | GND 没接好；或 OUT 短路到 3V3 |
| 电平会翻转，但按下/松开事件反了 | 模块是低电平有效 → `BUTTON_ACTIVE_LEVEL` 改 0 |
| 按一下出现多次 DOWN | 接触抖动 → 把 `DEBOUNCE_SAMPLES` 调到 3 |
| monitor 一片空白 | 插了 UART 那个 USB 口；换另一个 USB-C 口；或端口号不对 |
| 编译报 `Unknown target` | 没激活 ESP-IDF，先跑 `export.ps1` |

## 注意

- 烧这个固件会覆盖板子上原有的 `student` 固件。测完要恢复，重新编译烧录
  `firmware/student/` 即可（注意仓库里 student 目前是 **esp32c3** 配置，烧 S3 前
  需要先改成 `esp32s3`）。
- 焊线时先拔掉 USB，避免带电焊接。
