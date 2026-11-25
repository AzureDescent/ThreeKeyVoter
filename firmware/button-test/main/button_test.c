/*
 * 三键投票器 · 按键测试固件（临时用于硬件接线验证）
 * ============================================================================
 * 目标板：ESP32-S3 N16R8（16 MB Flash + 8 MB PSRAM，原生 USB-Serial/JTAG）
 *
 * 用途
 * ----
 * 只做一件事：读按键、消抖、打印事件，方便在焊线之后立刻确认
 * 「线接对了没有 / 模块是高电平还是低电平有效」。
 * 不涉及 ESP-NOW、不依赖网关，所以单板就能测。
 *
 * 接线（按键模块：按下时 OUT 输出高电平）
 * --------------------------------------
 *     模块 VCC  ──  开发板 3V3      （必须 3.3V，不能接 5V）
 *     模块 GND  ──  开发板 GND
 *     模块 OUT  ──  GPIO4           （只测一个键）
 *     扩展：另外两个键接 GPIO5 / GPIO6
 *
 * 未接按键的引脚靠芯片内部下拉保持低电平，不会误触发。
 *
 * 如果模块实际是「按下输出低电平」（裸按键接 GND 也是这种）
 * ------------------------------------------------------------
 *     把下面的 BUTTON_ACTIVE_LEVEL 改成 0 再重新编译一次即可，
 *     代码会自动改成「内部上拉 + 低电平有效」。
 *
 * 预期日志
 * --------
 *   I (...) button_test: KEY1(GPIO4) DOWN (total 1)     <- 按下
 *   I (...) button_test: KEY1(GPIO4) UP                 <- 松开
 *   I (...) button_test: raw: K1=0 K2=0 K3=0 | presses: 1/0/0   <- 每秒一次的电平快照
 * ============================================================================
 */

#include <stdbool.h>
#include <stdint.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "driver/gpio.h"
#include "esp_chip_info.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_system.h"
#include "esp_timer.h"

static const char *TAG = "button_test";

/* ===========================================================================
 * 配置区
 * ========================================================================= */

/* 测试几个键。只焊了一个就只接 KEY1，其余引脚不接也不会误触发。 */
#define KEY_COUNT            3

static const gpio_num_t KEY_GPIOS[KEY_COUNT] = {
    GPIO_NUM_4,
    GPIO_NUM_5,
    GPIO_NUM_6,
};

static const char *KEY_NAMES[KEY_COUNT] = {
    "KEY1(GPIO4)",
    "KEY2(GPIO5)",
    "KEY3(GPIO6)",
};

/* 按下时的电平：1 = 高电平有效（本模块）；0 = 低电平有效（裸按键接 GND） */
#define BUTTON_ACTIVE_LEVEL  1

/* 轮询间隔与消抖：连续 DEBOUNCE_SAMPLES 次采样一致才确认状态变化 */
#define POLL_INTERVAL_MS     10
#define DEBOUNCE_SAMPLES     2

/* 每秒打印一次原始电平快照，用来确认接线 */
#define STATUS_PERIOD_MS     1000

typedef struct {
    bool     stable;      /* 消抖后的状态：true = 按下 */
    bool     last_raw;    /* 上一次原始采样：true = 按下 */
    uint8_t  same_count;  /* 原始采样与上次一致的次数 */
    uint32_t press_count; /* 累计按下次数 */
} key_state_t;

static key_state_t s_keys[KEY_COUNT];

/* ===========================================================================
 * 按键
 * ========================================================================= */

static void keys_init(void)
{
    gpio_config_t cfg = {
        .pin_bit_mask = 0,
        .mode         = GPIO_MODE_INPUT,
        .pull_up_en   = (BUTTON_ACTIVE_LEVEL ? GPIO_PULLUP_DISABLE : GPIO_PULLUP_ENABLE),
        .pull_down_en = (BUTTON_ACTIVE_LEVEL ? GPIO_PULLDOWN_ENABLE : GPIO_PULLDOWN_DISABLE),
        .intr_type    = GPIO_INTR_DISABLE,
    };

    for (int i = 0; i < KEY_COUNT; i++) {
        cfg.pin_bit_mask |= (1ULL << KEY_GPIOS[i]);
    }

    ESP_ERROR_CHECK(gpio_config(&cfg));
}

/* 引脚原始电平（0/1），只用于打印诊断 */
static int key_level_raw(int idx)
{
    return gpio_get_level(KEY_GPIOS[idx]);
}

/* 是否处于「按下」状态（按 BUTTON_ACTIVE_LEVEL 换算） */
static bool key_pressed_raw(int idx)
{
    int level = key_level_raw(idx);
    return BUTTON_ACTIVE_LEVEL ? (level == 1) : (level == 0);
}

static void keys_init_state(void)
{
    for (int i = 0; i < KEY_COUNT; i++) {
        bool raw = key_pressed_raw(i);
        s_keys[i].last_raw   = raw;
        s_keys[i].stable     = raw;
        s_keys[i].same_count = DEBOUNCE_SAMPLES;
        if (raw) {
            ESP_LOGW(TAG, "%s already pressed at boot - check wiring", KEY_NAMES[i]);
        }
    }
}

/* ===========================================================================
 * 启动信息
 * ========================================================================= */

static void print_banner(void)
{
    esp_chip_info_t chip;
    esp_chip_info(&chip);

    uint8_t mac[6] = {0};
    esp_read_mac(mac, ESP_MAC_WIFI_STA);

    ESP_LOGI(TAG, "==================================================");
    ESP_LOGI(TAG, "ThreeKeyVoter button test");
    ESP_LOGI(TAG, "chip: ESP32-S3  cores=%d  rev=%d.%d",
             chip.cores, chip.revision / 100, chip.revision % 100);
    ESP_LOGI(TAG, "MAC : %02X:%02X:%02X:%02X:%02X:%02X",
             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    ESP_LOGI(TAG, "IDF : %s", esp_get_idf_version());
    ESP_LOGI(TAG, "active level: %s", BUTTON_ACTIVE_LEVEL ? "HIGH (module OUT goes high on press)"
                                                          : "LOW (button to GND)");
    ESP_LOGI(TAG, "wiring: VCC->3V3  GND->GND  OUT->GPIO4 (KEY1)");
    ESP_LOGI(TAG, "released -> raw 0 ; pressed -> raw 1");
    ESP_LOGI(TAG, "==================================================");
}

/* ===========================================================================
 * 主循环：10 ms 轮询 + 消抖 + 事件打印
 * ========================================================================= */

void app_main(void)
{
    print_banner();

    keys_init();
    keys_init_state();

    int64_t last_status_ms = esp_timer_get_time() / 1000;

    for (;;) {
        for (int i = 0; i < KEY_COUNT; i++) {
            bool raw = key_pressed_raw(i);

            if (raw != s_keys[i].last_raw) {
                s_keys[i].last_raw   = raw;
                s_keys[i].same_count = 0;
            } else if (s_keys[i].same_count < DEBOUNCE_SAMPLES) {
                s_keys[i].same_count++;
            }

            if (s_keys[i].same_count >= DEBOUNCE_SAMPLES && raw != s_keys[i].stable) {
                s_keys[i].stable = raw;

                if (raw) {
                    s_keys[i].press_count++;
                    ESP_LOGI(TAG, "%s DOWN (total %lu)",
                             KEY_NAMES[i], (unsigned long)s_keys[i].press_count);
                } else {
                    ESP_LOGI(TAG, "%s UP", KEY_NAMES[i]);
                }
            }
        }

        int64_t now_ms = esp_timer_get_time() / 1000;
        if (now_ms - last_status_ms >= STATUS_PERIOD_MS) {
            last_status_ms = now_ms;
            ESP_LOGI(TAG, "raw: K1=%d K2=%d K3=%d | presses: %lu/%lu/%lu",
                     key_level_raw(0), key_level_raw(1), key_level_raw(2),
                     (unsigned long)s_keys[0].press_count,
                     (unsigned long)s_keys[1].press_count,
                     (unsigned long)s_keys[2].press_count);
        }

        vTaskDelay(pdMS_TO_TICKS(POLL_INTERVAL_MS));
    }
}
