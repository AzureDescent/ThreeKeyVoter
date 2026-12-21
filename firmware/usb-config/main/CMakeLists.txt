idf_component_register(
    SRCS "usb_config.c" "id_config.c"
         "../../student/main/student.c" "../../student/main/status_led.c"
         "../../gateway/main/gateway.c"
    INCLUDE_DIRS "."
    PRIV_REQUIRES common esp_partition fatfs wear_levelling nvs_flash
                  esp_wifi esp_event esp_netif esp_timer esp_driver_gpio esp_driver_rmt
)
target_compile_definitions(${COMPONENT_LIB} PRIVATE TKV_CUSTOM_ENTRY=1)
