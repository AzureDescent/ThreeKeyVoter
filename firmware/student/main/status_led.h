/*
 * status_led.h —— 板载 WS2812 RGB 状态灯
 * ============================================================================
 * 硬件：YD-ESP32-S3（ESP32-S3 DevKitC-1 兼容板）
 *   板载 WS2812 RGB 灯珠的数据脚接 GPIO48（丝印 RGB）。
 *   旁边红色 PWR / 绿色 TX / 蓝色 RX 小灯是硬件直连指示灯，软件控制不了。
 *
 * 用法：
 *   status_led_start_blink();   // 启动绿色 1 Hz 闪烁（自己创建任务）
 * ============================================================================
 */

#pragma once

#include <stdbool.h>

/* 板载 WS2812 数据脚（YD-ESP32-S3 / ESP32-S3-DevKitC-1 为 GPIO48） */
#define STATUS_LED_GPIO        48

/* 绿色亮度 0~255。0x30 左右足够醒目又不刺眼 */
#define STATUS_LED_GREEN_LEVEL 0x30

/* 闪烁节奏：亮 STATUS_LED_ON_MS，灭 STATUS_LED_OFF_MS */
#define STATUS_LED_ON_MS       500
#define STATUS_LED_OFF_MS      500

/* 初始化 RMT 通道并先熄灭（清掉上电时的随机颜色） */
void status_led_init(void);

/* 点亮/熄灭绿色 */
void status_led_set(bool on);

/* 初始化并创建闪烁任务（内部调用 status_led_init） */
void status_led_start_blink(void);
