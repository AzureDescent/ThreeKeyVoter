#include <errno.h>
#include <stdbool.h>
#include <stdio.h>
#include <string.h>

#include "esp_check.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_partition.h"
#include "esp_vfs_fat.h"
#include "tinyusb.h"
#include "tinyusb_cdc_acm.h"
#include "tinyusb_console.h"
#include "tinyusb_default_config.h"
#include "tinyusb_msc.h"

#include "id_config.h"
#include "tkv_roles.h"

#define VOLUME_PATH "/cfg"
#define CONFIG_PATH VOLUME_PATH "/id.cfg"
#define PARTITION_NAME "tkv_config"

static const char *TAG = "usb_config";
static char device_serial[13];
static const char *usb_strings[] = {
    (const char[]){0x09, 0x04},
    "ThreeKeyVoter", "ThreeKeyVoter Setup", device_serial,
    "ThreeKeyVoter Serial", "ThreeKeyVoter Config",
};
static const char *default_cfg =
    "# Set role to gateway, student or teacher, then safely eject and restart.\r\n"
    "# Student and teacher need gateway_mac. Student also needs node_id (1-8).\r\n"
    "# Optional key mapping: teacher green_gpio/red_gpio, student\r\n"
    "# understand_gpio/unsure_gpio/not_understand_gpio; button_active=high|low.\r\n"
    "role=unconfigured\r\n"
    "# node_id=1\r\n"
    "# gateway_mac=F8:5B:1B:9A:61:F0\r\n";

static bool partition_is_blank(const esp_partition_t *partition)
{
    uint32_t words[128];
    for (size_t offset = 0; offset < partition->size; offset += sizeof(words)) {
        if (esp_partition_read(partition, offset, words, sizeof(words)) != ESP_OK) {
            return false;
        }
        for (size_t i = 0; i < sizeof(words) / sizeof(words[0]); i++) {
            if (words[i] != UINT32_MAX) {
                return false;
            }
        }
    }
    return true;
}

static const char *read_configuration(tkv_id_config_t *config, const uint8_t mac[6])
{
    FILE *file = fopen(CONFIG_PATH, "rb");
    if (!file) {
        if (errno != ENOENT) {
            return "Cannot open id.cfg";
        }
        file = fopen(CONFIG_PATH, "wb");
        if (!file) {
            return "Cannot create id.cfg";
        }
        int result = fprintf(file, "# Device STA MAC: %02X:%02X:%02X:%02X:%02X:%02X\r\n%s",
                             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5], default_cfg);
        int close_result = fclose(file);
        return result < 0 || close_result != 0 ? "Cannot save id.cfg" : "Edit the new id.cfg to choose a role";
    }

    char text[TKV_ID_CFG_MAX_BYTES + 1];
    size_t length = fread(text, 1, sizeof(text), file);
    bool read_error = ferror(file) != 0;
    fclose(file);
    if (read_error || length >= sizeof(text) || memchr(text, '\0', length)) {
        return "id.cfg must be a plain text file of at most 512 bytes";
    }
    text[length] = '\0';
    return tkv_parse_id_cfg(text, config);
}

void app_main(void)
{
    const esp_partition_t *partition = esp_partition_find_first(
        ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_FAT, PARTITION_NAME);
    if (!partition) {
        ESP_LOGE(TAG, "Configuration partition is missing");
        return;
    }
    uint8_t mac[6];
    ESP_ERROR_CHECK(esp_read_mac(mac, ESP_MAC_WIFI_STA));
    snprintf(device_serial, sizeof(device_serial), "%02X%02X%02X%02X%02X%02X",
             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);

    const esp_vfs_fat_mount_config_t fat_cfg = {
        .max_files = 2,
        .format_if_mount_failed = partition_is_blank(partition),
    };
    tkv_id_config_t config = {0};
    wl_handle_t local = WL_INVALID_HANDLE;
    const char *config_error = "Cannot mount configuration volume";
    ESP_LOGI(TAG, "Mounting configuration volume");
    if (esp_vfs_fat_spiflash_mount_rw_wl(VOLUME_PATH, PARTITION_NAME, &fat_cfg, &local) == ESP_OK) {
        config_error = read_configuration(&config, mac);
        ESP_ERROR_CHECK(esp_vfs_fat_spiflash_unmount_rw_wl(VOLUME_PATH, local));
    }

    /* Drop the local FAT mount before exposing these sectors to the USB host. */
    ESP_LOGI(TAG, "Starting USB configuration disk and CDC");
    wl_handle_t disk = WL_INVALID_HANDLE;
    ESP_ERROR_CHECK(wl_mount(partition, &disk));
    const tinyusb_msc_storage_config_t storage_cfg = {
        .mount_point = TINYUSB_MSC_STORAGE_MOUNT_USB,
        .medium.wl_handle = disk,
        .fat_fs = {
            .base_path = VOLUME_PATH,
            .do_not_format = true,
        },
    };
    tinyusb_msc_storage_handle_t storage = NULL;
    ESP_ERROR_CHECK(tinyusb_msc_new_storage_spiflash(&storage_cfg, &storage));
    tinyusb_config_t usb = TINYUSB_DEFAULT_CONFIG();
    usb.descriptor.string = usb_strings;
    usb.descriptor.string_count = sizeof(usb_strings) / sizeof(usb_strings[0]);
    ESP_ERROR_CHECK(tinyusb_driver_install(&usb));
    const tinyusb_config_cdcacm_t cdc = {.cdc_port = TINYUSB_CDC_ACM_0};
    ESP_ERROR_CHECK(tinyusb_cdcacm_init(&cdc));

    /* Print to the USB-UART port also, for boards being set up for the first time. */
    ESP_LOGI(TAG, "Wi-Fi STA MAC: %02X:%02X:%02X:%02X:%02X:%02X",
             mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    if (config_error) {
        ESP_LOGW(TAG, "Configuration only: %s", config_error);
    }

    if (config.role != TKV_ROLE_TEACHER) {
        ESP_ERROR_CHECK(tinyusb_console_init(TINYUSB_CDC_ACM_0));
    }
    if (config_error) {
        ESP_LOGW(TAG, "Configuration only: %s", config_error);
        return;
    }
    if (config.role == TKV_ROLE_GATEWAY) {
        tkv_run_gateway();
    } else if (config.role == TKV_ROLE_TEACHER) {
        tkv_run_teacher(config.gateway_mac, &config.teacher_keys);
    } else {
        tkv_run_student(config.node_id, config.gateway_mac, &config.student_keys);
    }
}
