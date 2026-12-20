#include <stdio.h>
#include <string.h>

#include "esp_log.h"
#include "sdkconfig.h"
#include "tkv_roles.h"

void app_main(void)
{
    static const char *setting = CONFIG_TKV_TEACHER_GATEWAY_MAC;
    unsigned int octets[6];
    int end = 0;
    if (strlen(setting) != 17 ||
        sscanf(setting, "%2x:%2x:%2x:%2x:%2x:%2x%n",
               &octets[0], &octets[1], &octets[2], &octets[3], &octets[4], &octets[5], &end) != 6 ||
        end != 17) {
        ESP_LOGE("teacher", "Invalid gateway Wi-Fi STA MAC in sdkconfig");
        return;
    }
    uint8_t gateway_mac[6];
    for (size_t i = 0; i < sizeof(gateway_mac); i++) {
        gateway_mac[i] = (uint8_t)octets[i];
    }
    static const tkv_teacher_keys_t default_keys = {
        .green_gpio = TKV_DEFAULT_TEACHER_GREEN_GPIO,
        .red_gpio = TKV_DEFAULT_TEACHER_RED_GPIO,
        .active_low = false,
    };
    tkv_run_teacher(gateway_mac, &default_keys);
}
