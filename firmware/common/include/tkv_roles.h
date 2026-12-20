#pragma once

#include <stdint.h>
#include <stdbool.h>

void tkv_run_student(uint8_t id, const uint8_t gateway_mac[6]);
void tkv_run_teacher(const uint8_t gateway_mac[6], bool active_low);
void tkv_run_gateway(void);
