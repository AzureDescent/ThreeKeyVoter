#pragma once

#include <stdint.h>

#define TKV_ID_CFG_MAX_BYTES 512

typedef enum {
    TKV_ROLE_NONE,
    TKV_ROLE_STUDENT,
    TKV_ROLE_GATEWAY,
} tkv_role_t;

typedef struct {
    tkv_role_t role;
    uint8_t node_id;
    uint8_t gateway_mac[6];
} tkv_id_config_t;

/* Parses a mutable, NUL-terminated UTF-8 file. Returns NULL on success. */
const char *tkv_parse_id_cfg(char *text, tkv_id_config_t *config);
