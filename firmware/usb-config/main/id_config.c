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

/* A key may only use a GPIO that is free on this board.
 * Excluded: 0/3/45/46 (strapping), 19/20 (native USB), 22-25 (absent),
 * 26-32 (SPI flash), 43/44 (UART console) and 48 (status LED).
 * 33-37 are only safe when the board does not use Octal PSRAM. This
 * firmware leaves PSRAM disabled; student board 2 uses GPIO35/37, so
 * 33-37 are accepted here (do not use them on a board with Octal PSRAM). */
static bool is_free_key_gpio(int gpio)
{
    return (gpio >= 1 && gpio <= 18 && gpio != 3) ||
           gpio == 21 || (gpio >= 33 && gpio <= 42) || gpio == 47;
}

static bool parse_gpio(const char *text, uint8_t *gpio)
{
    char *end;
    if (*text == '\0') {
        return false;
    }
    long value = strtol(text, &end, 10);
    if (*end != '\0' || value < 0 || value > 48 || !is_free_key_gpio((int)value)) {
        return false;
    }
    *gpio = (uint8_t)value;
    return true;
}

const char *tkv_parse_id_cfg(char *text, tkv_id_config_t *config)
{
    tkv_id_config_t parsed = {
        .role = TKV_ROLE_NONE,
        .node_id = 0,
        .gateway_mac = {0},
        .student_keys = {
            .understand_gpio = TKV_DEFAULT_STUDENT_UNDERSTAND_GPIO,
            .unsure_gpio = TKV_DEFAULT_STUDENT_UNSURE_GPIO,
            .not_understand_gpio = TKV_DEFAULT_STUDENT_NOT_UNDERSTAND_GPIO,
            .active_low = false,
        },
        .teacher_keys = {
            .green_gpio = TKV_DEFAULT_TEACHER_GREEN_GPIO,
            .red_gpio = TKV_DEFAULT_TEACHER_RED_GPIO,
            .active_low = false,
        },
    };
    int has_gateway_mac = 0;
    bool has_button_active = false;
    bool has_green_gpio = false;
    bool has_red_gpio = false;
    bool has_understand_gpio = false;
    bool has_unsure_gpio = false;
    bool has_not_understand_gpio = false;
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
            bool low = strcmp(value, "low") == 0;
            parsed.student_keys.active_low = low;
            parsed.teacher_keys.active_low = low;
        } else if (strcmp(key, "green_gpio") == 0) {
            if (has_green_gpio || !parse_gpio(value, &parsed.teacher_keys.green_gpio)) {
                return "Invalid or duplicate green_gpio";
            }
            has_green_gpio = true;
        } else if (strcmp(key, "red_gpio") == 0) {
            if (has_red_gpio || !parse_gpio(value, &parsed.teacher_keys.red_gpio)) {
                return "Invalid or duplicate red_gpio";
            }
            has_red_gpio = true;
        } else if (strcmp(key, "understand_gpio") == 0) {
            if (has_understand_gpio || !parse_gpio(value, &parsed.student_keys.understand_gpio)) {
                return "Invalid or duplicate understand_gpio";
            }
            has_understand_gpio = true;
        } else if (strcmp(key, "unsure_gpio") == 0) {
            if (has_unsure_gpio || !parse_gpio(value, &parsed.student_keys.unsure_gpio)) {
                return "Invalid or duplicate unsure_gpio";
            }
            has_unsure_gpio = true;
        } else if (strcmp(key, "not_understand_gpio") == 0) {
            if (has_not_understand_gpio ||
                !parse_gpio(value, &parsed.student_keys.not_understand_gpio)) {
                return "Invalid or duplicate not_understand_gpio";
            }
            has_not_understand_gpio = true;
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
    if (has_button_active && parsed.role == TKV_ROLE_GATEWAY) {
        return "button_active is a student or teacher setting";
    }
    if ((has_green_gpio || has_red_gpio) && parsed.role != TKV_ROLE_TEACHER) {
        return "green_gpio and red_gpio are teacher settings";
    }
    if ((has_understand_gpio || has_unsure_gpio || has_not_understand_gpio) &&
        parsed.role != TKV_ROLE_STUDENT) {
        return "understand_gpio, unsure_gpio and not_understand_gpio are student settings";
    }
    if (parsed.role == TKV_ROLE_TEACHER &&
        parsed.teacher_keys.green_gpio == parsed.teacher_keys.red_gpio) {
        return "Teacher key GPIOs must be distinct";
    }
    if (parsed.role == TKV_ROLE_STUDENT &&
        (parsed.student_keys.understand_gpio == parsed.student_keys.unsure_gpio ||
         parsed.student_keys.understand_gpio == parsed.student_keys.not_understand_gpio ||
         parsed.student_keys.unsure_gpio == parsed.student_keys.not_understand_gpio)) {
        return "Student key GPIOs must be distinct";
    }
    *config = parsed;
    return NULL;
}
