idf_component_register(
    SRCS "teacher_main.c" "../../student/main/student.c" "../../student/main/status_led.c"
    PRIV_REQUIRES common esp_wifi nvs_flash esp_driver_gpio esp_driver_rmt
)
target_compile_definitions(${COMPONENT_LIB} PRIVATE TKV_CUSTOM_ENTRY=1)
