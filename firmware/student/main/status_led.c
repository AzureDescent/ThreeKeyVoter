/*
 * status_led.c —— 板载 WS2812 RGB 状态灯（用 RMT 驱动）
 * ============================================================================
 * 为什么用 RMT：WS2812 对时序要求很严（T0H≈0.3us、T1H≈0.9us，±150ns），
 * 普通 GPIO 软件延时在有中断/多任务时会抖，容易花屏。RMT 是硬件波形发生器，
 * 用 byte encoder 把每个 bit 编码成两个电平段即可，稳定且不占 CPU。
 *
 * 颜色顺序是 GRB（不是 RGB）：先发 G，再 R，最后 B。
 * ============================================================================
 */

#include <stdbool.h>
#include <stdint.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "driver/rmt_encoder.h"
#include "driver/rmt_tx.h"
#include "esp_log.h"

#include "status_led.h"

static const char *TAG = "status_led";

/* 10 MHz 分辨率 -> 1 tick = 0.1 us */
#define WS2812_RESOLUTION_HZ (10 * 1000 * 1000)
/* WS2812B 时序：bit0 = 高 0.3us + 低 0.9us；bit1 = 高 0.9us + 低 0.3us */
#define WS2812_T0H_TICKS     3
#define WS2812_T0L_TICKS     9
#define WS2812_T1H_TICKS     9
#define WS2812_T1L_TICKS     3

static rmt_channel_handle_t s_chan = NULL;
static rmt_encoder_handle_t s_encoder = NULL;

/* 发送一帧 GRB（3 字节），等硬件发完再返回 */
static void ws2812_send(const uint8_t grb[3])
{
    rmt_transmit_config_t tx_cfg = {
        .loop_count = 0,
    };

    ESP_ERROR_CHECK(rmt_transmit(s_chan, s_encoder, grb, 3, &tx_cfg));
    ESP_ERROR_CHECK(rmt_tx_wait_all_done(s_chan, 100));
}

void status_led_set(bool on)
{
    /* 顺序是 G R B；绿色 = 只有 G 有值 */
    static const uint8_t frame_green[3] = { STATUS_LED_GREEN_LEVEL, 0, 0 };
    static const uint8_t frame_off[3]   = { 0, 0, 0 };

    if (s_chan == NULL) {
        return;
    }
    ws2812_send(on ? frame_green : frame_off);
}

void status_led_init(void)
{
    rmt_tx_channel_config_t chan_cfg = {
        .gpio_num           = STATUS_LED_GPIO,
        .clk_src            = RMT_CLK_SRC_DEFAULT,
        .resolution_hz      = WS2812_RESOLUTION_HZ,
        .mem_block_symbols  = 64,
        .trans_queue_depth  = 4,
    };
    ESP_ERROR_CHECK(rmt_new_tx_channel(&chan_cfg, &s_chan));

    rmt_bytes_encoder_config_t encoder_cfg = {
        .bit0 = {
            .level0    = 1,
            .duration0 = WS2812_T0H_TICKS,
            .level1    = 0,
            .duration1 = WS2812_T0L_TICKS,
        },
        .bit1 = {
            .level0    = 1,
            .duration0 = WS2812_T1H_TICKS,
            .level1    = 0,
            .duration1 = WS2812_T1L_TICKS,
        },
        .flags.msb_first = 1,
    };
    ESP_ERROR_CHECK(rmt_new_bytes_encoder(&encoder_cfg, &s_encoder));
    ESP_ERROR_CHECK(rmt_enable(s_chan));

    /* 上电时 WS2812 数据脚悬空，可能显示随机颜色；先发一帧全灭 */
    status_led_set(false);
}

static void blink_task(void *arg)
{
    (void)arg;
    for (;;) {
        status_led_set(true);
        vTaskDelay(pdMS_TO_TICKS(STATUS_LED_ON_MS));
        status_led_set(false);
        vTaskDelay(pdMS_TO_TICKS(STATUS_LED_OFF_MS));
    }
}

void status_led_start_blink(void)
{
    status_led_init();
    ESP_LOGI(TAG, "WS2812 status LED: GPIO%d, green blink %d ms on / %d ms off",
             STATUS_LED_GPIO, STATUS_LED_ON_MS, STATUS_LED_OFF_MS);

    BaseType_t ok = xTaskCreate(blink_task, "status_led", 3072, NULL, 4, NULL);
    if (ok != pdPASS) {
        ESP_LOGE(TAG, "status led task create failed");
    }
}
