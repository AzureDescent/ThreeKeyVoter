#include "id_config.h"

#include <ctype.h>
#include <stdlib.h>
#include <string.h>

#include "tkv_protocol.h"

static char *trim(char *text)
{
    while (isspace((unsigned char)*text)) {
        text++;
    }
    char *end = text + strlen(text);
    while (end > text && isspace((unsigned char)end[-1])) {
        *--end = '\0';
    }
    return text;
}

static int hex_digit(char c)
{
    if (c >= '0' && c <= '9') {
        return c - '0';
    }
    c = (char)tolower((unsigned char)c);
    return c >= 'a' && c <= 'f' ? c - 'a' + 10 : -1;
}

static int parse_mac(const char *text, uint8_t mac[6])
{
    if (strlen(text) != 17) {
        return 0;
    }
    uint8_t nonzero = 0;
    for (int i = 0; i < 6; i++) {
        int hi = hex_digit(text[3 * i]);
        int lo = hex_digit(text[3 * i + 1]);
        if (hi < 0 || lo < 0 || (i < 5 && text[3 * i + 2] != ':')) {
            return 0;
        }
        mac[i] = (uint8_t)((hi << 4) | lo);
        nonzero |= mac[i];
    }
    return nonzero != 0 && (mac[0] & 1) == 0;
}

const char *tkv_parse_id_cfg(char *text, tkv_id_config_t *config)
{
    tkv_id_config_t parsed = {0};
    int has_gateway_mac = 0;
    bool has_button_active = false;
    if (strncmp(text, "\xEF\xBB\xBF", 3) == 0) {
        text += 3;
    }

    char *rest = NULL;
    for (char *line = strtok_r(text, "\n", &rest); line; line = strtok_r(NULL, "\n", &rest)) {
        char *comment = strchr(line, '#');
        if (comment) {
            *comment = '\0';
        }
        line = trim(line);
        if (!*line) {
            continue;
        }
        char *equals = strchr(line, '=');
        if (!equals) {
            return "Expected key=value";
        }
        *equals = '\0';
        const char *key = trim(line);
        const char *value = trim(equals + 1);
        if (strcmp(key, "role") == 0) {
            if (parsed.role != TKV_ROLE_NONE) {
                return "Duplicate role";
            }
            if (strcmp(value, "gateway") == 0) {
                parsed.role = TKV_ROLE_GATEWAY;
            } else if (strcmp(value, "student") == 0) {
                parsed.role = TKV_ROLE_STUDENT;
            } else if (strcmp(value, "teacher") == 0) {
                parsed.role = TKV_ROLE_TEACHER;
            } else {
                return "Set role to gateway, student or teacher";
            }
        } else if (strcmp(key, "node_id") == 0) {
            char *end;
            long id = strtol(value, &end, 10);
            if (parsed.node_id != 0 || *end || id < 1 || id > MAX_NODES) {
                return "Invalid or duplicate node_id";
            }
            parsed.node_id = (uint8_t)id;
        } else if (strcmp(key, "gateway_mac") == 0) {
            if (has_gateway_mac || !parse_mac(value, parsed.gateway_mac)) {
                return "Invalid or duplicate gateway_mac";
            }
            has_gateway_mac = 1;
        } else if (strcmp(key, "button_active") == 0) {
            if (has_button_active || (strcmp(value, "high") != 0 && strcmp(value, "low") != 0)) {
                return "Invalid or duplicate button_active";
            }
            has_button_active = true;
            parsed.button_active_low = strcmp(value, "low") == 0;
        } else {
            return "Unknown configuration key";
        }
    }
    if (parsed.role == TKV_ROLE_NONE) {
        return "Missing role";
    }
    if (parsed.role == TKV_ROLE_STUDENT && (!parsed.node_id || !has_gateway_mac)) {
        return "Student requires node_id and gateway_mac";
    }
    if (parsed.role == TKV_ROLE_TEACHER && !has_gateway_mac) {
        return "Teacher requires gateway_mac";
    }
    if (has_button_active && parsed.role != TKV_ROLE_TEACHER) {
        return "button_active is a teacher setting";
    }
    *config = parsed;
    return NULL;
}
