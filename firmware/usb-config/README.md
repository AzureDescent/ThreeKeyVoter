# ESP32-S3 USB 配置盘

这份固件同时提供 USB 配置盘和 CDC 串口。网关与学生端使用同一应用，启动时从盘根目录的 `id.cfg` 选择角色。初次部署需要装入配置盘固件和分区表。之后编号、角色和网关地址通过文件修改。

## 在 Windows 上配置

1. 插开发板标有 **USB** 的原生 USB 口。板上的 **UART** 口是外置串口桥。
2. 在资源管理器打开新盘符，用[网关模板](examples/gateway/id.cfg)或[学生端模板](examples/student/id.cfg)替换根目录的 `id.cfg`。也可以用记事本直接编辑现有文件。保存类型选择「所有文件」，文件名为 `id.cfg`，编码用 UTF-8。
3. 安全弹出配置盘，再按 RESET 或重新插拔 USB。固件启动时校验文件并应用配置。无效或缺失的配置会让板子停在配置模式，仍可打开配置盘修改。

网关只需设置 `role=gateway`。学生端设置 `role=student`，另填唯一的 `node_id`（1–8）和对应网关的 Wi-Fi STA MAC。学生模板的 MAC 是现有联调网关的地址。换用其他网关时，可以从该板原始 `id.cfg` 的首行或启动日志中读取地址。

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

## 上板验证

2026-12-10，原 COM42 学生板完成首次安装。改用原生 USB 后，Windows 同时枚举为 G: 配置盘和 COM45 串口。写入 1 号学生端配置并拔插后，`id.cfg` 读回一致，COM45 收到学生端心跳日志。

同日，原 COM41 网关安装同一构建。Windows 同时枚举为 G: 配置盘和 COM46 串口。网关盘写入 `role=gateway` 并拔插后，配置读回一致，紧凑版教师端 EXE 自动打开 COM46。1 号学生端通过 ESP-NOW 上线，三类按键分别在 EXE 计数和时间图中各增加 1 票。

无效配置的上板恢复流程仍待单独验收。
