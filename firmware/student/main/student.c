/*
 * student.c 发射端 v1 协议，适配 ESP-IDF 6.1 / ESP32-S3
 * ============================================================================
 * 职责
 * ----
 *   1) 读三个按键（带消抖），按下时通过 ESP-NOW 把投票发给网关
 *   2) 每 HEARTBEAT_PERIOD_MS 发一次心跳包，让网关知道本节点在线
 *
 * 协议
 * ----
 *   包结构 / 版本号 / 信道 / 投票枚举统一定义在
 *   firmware/common/include/tkv_protocol.h（学生端与网关共用，改一处两端生效）。
 *   文档见 docs/protocol-v1-proposal.md。
 *
 * 硬件（ESP32-S3 N16R8）
 * ----------------------
 *   按键模块 VCC -> 3V3，GND -> GND，OUT -> GPIO16 / GPIO17 / GPIO18
 *   模块为「按下输出高电平、释放输出低电平」，所以固件用内部下拉 + 高电平有效。
 *   这是默认接线；配置盘固件会在启动时从 id.cfg 读取实际 GPIO 映射和有效电平。
 *
 * 烧录注意
 * --------
 *   独立学生固件通过 provision_student.ps1 配置 node_id，网关地址和按键映射取默认值。
 *   配置盘固件从 id.cfg 读取 node_id、网关地址、GPIO 映射和有效电平。
 * ============================================================================
 */

#include <stdio.h>
#include <string.h>
#include <stdbool.h>
#include <stdint.h>

#include <freertos/FreeRTOS.h>
#include <freertos/task.h>

#include <esp_err.h>
#include <esp_log.h>
#include <esp_random.h>
#include <esp_system.h>
#include <esp_wifi.h>
#include <esp_now.h>
#include <nvs.h>
#include <nvs_flash.h>
#include <driver/gpio.h>

#include "tkv_protocol.h"
#include "tkv_roles.h"
#include "status_led.h"

static const char *TAG = "student";

// ======================== 批次共用配置 ========================
#define HEARTBEAT_PERIOD_MS 2000

/* 按键轮询间隔与消抖：连续 KEY_DEBOUNCE_SAMPLES 次采样一致才确认状态变化 */
#define KEY_POLL_INTERVAL_MS 10
#define KEY_DEBOUNCE_SAMPLES 2

static uint8_t gw_mac[6];
// ===========================================================

typedef struct {
    gpio_num_t  gpio;
    const char *name;      /* 日志用：KEY1 */
    const char *vote_name; /* 日志用：UNDERSTAND */
    uint8_t     vote;      /* VOTE_* */
    bool        stable;    /* 消抖后的状态：true = 按下 */
    bool        last_raw;  /* 上一次原始采样：true = 按下 */
    uint8_t     same_count;
} key_t;

/* GPIO 由 tkv_run_student() / tkv_run_teacher() 在启动时按配置填入。 */
static key_t student_keys[] = {
    { .name = "KEY1", .vote = VOTE_UNDERSTAND,     .vote_name = "UNDERSTAND"     },
    { .name = "KEY2", .vote = VOTE_UNSURE,         .vote_name = "UNSURE"         },
    { .name = "KEY3", .vote = VOTE_NOT_UNDERSTAND, .vote_name = "NOT_UNDERSTAND" },
};

static key_t teacher_keys[] = {
    { .name = "GREEN", .vote = SESSION_START, .vote_name = "START" },
    { .name = "RED", .vote = SESSION_END, .vote_name = "END" },
};
static key_t *s_keys;
static size_t key_count;
static int active_level;

static uint32_t seq_cnt = 0;
static uint8_t node_id;
static esp_now_peer_info_t peer_info = {0};

#ifndef TKV_CUSTOM_ENTRY
static esp_err_t load_node_id(uint8_t *id)
{
    esp_err_t ret = nvs_flash_init_partition("student_cfg");
    if (ret != ESP_OK) {
        return ret;
    }

    nvs_handle_t config;
    ret = nvs_open_from_partition("student_cfg", "student", NVS_READONLY, &config);
    if (ret != ESP_OK) {
        return ret;
    }

    ret = nvs_get_u8(config, "node_id", id);
    nvs_close(config);
    if (ret == ESP_OK && (*id == 0 || *id > MAX_NODES)) {
        return ESP_ERR_INVALID_ARG;
    }
    return ret;
}
#endif

/* ===========================================================================
 * ESP-NOW 发送
 * ========================================================================= */

/* IDF 6.1 起发送回调是新原型，不能传 NULL */
static void esp_now_send_cb(const esp_now_send_info_t *tx_info, esp_now_send_status_t status)
{
    (void)tx_info;
    if (status != ESP_NOW_SEND_SUCCESS) {
        ESP_LOGW(TAG, "ESP-NOW delivery failed");
    }
}

static esp_err_t send_vote_pkt(uint8_t vote_type)
{
    vote_packet_t pkt;
    pkt.ver = PROTOCOL_VERSION;
    pkt.node_id = node_id;
    pkt.vote = vote_type;
    pkt.sequence = seq_cnt++;

    esp_err_t ret = esp_now_send(gw_mac, (uint8_t *)&pkt, sizeof(pkt));
    ESP_LOGI(TAG, "send vote=%u, seq=%lu, ret=%s",
             vote_type, (unsigned long)pkt.sequence, esp_err_to_name(ret));
    return ret;
}

/* ===========================================================================
 * 按键
 * ========================================================================= */

static void keys_init(void)
{
    gpio_config_t io_conf = {
        .pin_bit_mask = 0,
        .mode         = GPIO_MODE_INPUT,
        .pull_up_en   = (active_level ? GPIO_PULLUP_DISABLE : GPIO_PULLUP_ENABLE),
        .pull_down_en = (active_level ? GPIO_PULLDOWN_ENABLE : GPIO_PULLDOWN_DISABLE),
        .intr_type    = GPIO_INTR_DISABLE,
    };

    for (size_t i = 0; i < key_count; i++) {
        io_conf.pin_bit_mask |= (1ULL << s_keys[i].gpio);
    }

    ESP_ERROR_CHECK(gpio_config(&io_conf));
}

static bool key_pressed_raw(const key_t *key)
{
    int level = gpio_get_level(key->gpio);
    return level == active_level;
}

static void keys_init_state(void)
{
    for (size_t i = 0; i < key_count; i++) {
        bool raw = key_pressed_raw(&s_keys[i]);
        s_keys[i].last_raw   = raw;
        s_keys[i].stable     = raw;
        s_keys[i].same_count = KEY_DEBOUNCE_SAMPLES;
        if (raw) {
            ESP_LOGW(TAG, "%s 上电时已处于按下状态，请检查接线", s_keys[i].name);
        }
    }
}

/* 轮询所有按键；返回后 s_keys[i].stable 是消抖后的状态 */
static void keys_poll(void)
{
    for (size_t i = 0; i < key_count; i++) {
        key_t *key = &s_keys[i];
        bool raw = key_pressed_raw(key);

        if (raw != key->last_raw) {
            key->last_raw   = raw;
            key->same_count = 0;
        } else if (key->same_count < KEY_DEBOUNCE_SAMPLES) {
            key->same_count++;
        }

        if (key->same_count >= KEY_DEBOUNCE_SAMPLES && raw != key->stable) {
            key->stable = raw;
            if (raw) {
                ESP_LOGI(TAG, "%s pressed: %s", key->name, key->vote_name);
                send_vote_pkt(key->vote);
            }
        }
    }
}

/* ===========================================================================
 * 入口
 * ========================================================================= */

static void run_remote(uint8_t id, const uint8_t gateway_mac[6], key_t *keys,
                       size_t count, int level)
{
    node_id = id;
    s_keys = keys;
    key_count = count;
    active_level = level;
    memcpy(gw_mac, gateway_mac, sizeof(gw_mac));
    ESP_LOGI(TAG, "gateway MAC: %02X:%02X:%02X:%02X:%02X:%02X  channel %d",
             gw_mac[0], gw_mac[1], gw_mac[2], gw_mac[3], gw_mac[4], gw_mac[5],
             ESPNOW_CHANNEL);
    ESP_ERROR_CHECK(nvs_flash_init());

    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_start());
    if (id == TEACHER_NODE_ID) {
        seq_cnt = esp_random();
    }
    /* 显式设置信道：所有节点和网关必须一致，不要依赖默认值 */
    ESP_ERROR_CHECK(esp_wifi_set_channel(ESPNOW_CHANNEL, WIFI_SECOND_CHAN_NONE));

    ESP_ERROR_CHECK(esp_now_init());
    ESP_ERROR_CHECK(esp_now_register_send_cb(esp_now_send_cb));

    memset(&peer_info, 0, sizeof(peer_info));
    memcpy(peer_info.peer_addr, gw_mac, 6);
    peer_info.channel = ESPNOW_CHANNEL;
    peer_info.encrypt = false;
    ESP_ERROR_CHECK(esp_now_add_peer(&peer_info));

    keys_init();
    keys_init_state();

    /* 板载 WS2812：绿色 1 Hz 闪烁，表示固件在运行 */
    status_led_start_blink();

    const TickType_t heartbeat_period = pdMS_TO_TICKS(HEARTBEAT_PERIOD_MS);
    TickType_t last_heartbeat = xTaskGetTickCount() - heartbeat_period;
    for (;;) {
        TickType_t now = xTaskGetTickCount();
        if (id != TEACHER_NODE_ID && now - last_heartbeat >= heartbeat_period) {
            send_vote_pkt(VOTE_HEARTBEAT);
            last_heartbeat = now;
        }
        keys_poll();
        vTaskDelay(pdMS_TO_TICKS(KEY_POLL_INTERVAL_MS));
    }
}

void tkv_run_student(uint8_t id, const uint8_t gateway_mac[6],
                     const tkv_student_keys_t *keys)
{
    student_keys[0].gpio = (gpio_num_t)keys->understand_gpio;
    student_keys[1].gpio = (gpio_num_t)keys->unsure_gpio;
    student_keys[2].gpio = (gpio_num_t)keys->not_understand_gpio;
    ESP_LOGI(TAG, "ThreeKeyVoter Student Node ID=%u (IDF %s)", id, esp_get_idf_version());
    ESP_LOGI(TAG, "keys: UNDERSTAND=GPIO%d UNSURE=GPIO%d NOT_UNDERSTAND=GPIO%d, active level=%s",
             keys->understand_gpio, keys->unsure_gpio, keys->not_understand_gpio,
             keys->active_low ? "LOW" : "HIGH");
    run_remote(id, gateway_mac, student_keys, sizeof(student_keys) / sizeof(student_keys[0]),
               keys->active_low ? 0 : 1);
}

void tkv_run_teacher(const uint8_t gateway_mac[6],
                     const tkv_teacher_keys_t *keys)
{
    TAG = "teacher";
    teacher_keys[0].gpio = (gpio_num_t)keys->green_gpio;
    teacher_keys[1].gpio = (gpio_num_t)keys->red_gpio;
    ESP_LOGI(TAG, "GREEN=GPIO%d START, RED=GPIO%d END, active level=%s",
             keys->green_gpio, keys->red_gpio, keys->active_low ? "LOW" : "HIGH");
    run_remote(TEACHER_NODE_ID, gateway_mac, teacher_keys,
               sizeof(teacher_keys) / sizeof(teacher_keys[0]), keys->active_low ? 0 : 1);
}

#ifndef TKV_CUSTOM_ENTRY
void app_main(void)
{
    static const uint8_t default_gateway_mac[6] = {0xF8, 0x5B, 0x1B, 0x9A, 0x61, 0xF0};
    static const tkv_student_keys_t default_keys = {
        .understand_gpio = TKV_DEFAULT_STUDENT_UNDERSTAND_GPIO,
        .unsure_gpio = TKV_DEFAULT_STUDENT_UNSURE_GPIO,
        .not_understand_gpio = TKV_DEFAULT_STUDENT_NOT_UNDERSTAND_GPIO,
        .active_low = false,
    };
    uint8_t id;
    esp_err_t config_result = load_node_id(&id);
    if (config_result != ESP_OK) {
        ESP_LOGE(TAG, "Configure node_id (1..%u) with provision_student.ps1: %s",
                 MAX_NODES, esp_err_to_name(config_result));
        return;
    }
    tkv_run_student(id, default_gateway_mac, &default_keys);
}
#endif
