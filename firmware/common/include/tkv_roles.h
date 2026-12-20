#pragma once

#include <stdint.h>
#include <stdbool.h>

/* Default key wiring of the current boards. Both student and teacher key
 * modules are active high; id.cfg can override the GPIOs and active level. */
#define TKV_DEFAULT_STUDENT_UNDERSTAND_GPIO     16
#define TKV_DEFAULT_STUDENT_UNSURE_GPIO         17
#define TKV_DEFAULT_STUDENT_NOT_UNDERSTAND_GPIO 18
#define TKV_DEFAULT_TEACHER_GREEN_GPIO          16
#define TKV_DEFAULT_TEACHER_RED_GPIO            18

typedef struct {
    uint8_t understand_gpio;
    uint8_t unsure_gpio;
    uint8_t not_understand_gpio;
    bool active_low;
} tkv_student_keys_t;

typedef struct {
    uint8_t green_gpio;
    uint8_t red_gpio;
    bool active_low;
} tkv_teacher_keys_t;

void tkv_run_student(uint8_t id, const uint8_t gateway_mac[6],
                     const tkv_student_keys_t *keys);
void tkv_run_teacher(const uint8_t gateway_mac[6],
                     const tkv_teacher_keys_t *keys);
void tkv_run_gateway(void);
