#include <assert.h>
#include <stdio.h>
#include <string.h>

#include "id_config.h"

static void expect_invalid(const char *content)
{
    char input[TKV_ID_CFG_MAX_BYTES + 1];
    tkv_id_config_t config = {.role = TKV_ROLE_NONE};
    assert(strlen(content) < sizeof(input));
    strcpy(input, content);
    assert(tkv_parse_id_cfg(input, &config) != NULL);
    assert(config.role == TKV_ROLE_NONE);
}

int main(void)
{
    tkv_id_config_t config;
    char gateway[] = "role=gateway\r\n";
    assert(tkv_parse_id_cfg(gateway, &config) == NULL);
    assert(config.role == TKV_ROLE_GATEWAY);
    assert(!config.student_keys.active_low && !config.teacher_keys.active_low);
    assert(config.student_keys.understand_gpio == 16);
    assert(config.student_keys.unsure_gpio == 17);
    assert(config.student_keys.not_understand_gpio == 18);
    assert(config.teacher_keys.green_gpio == 16);
    assert(config.teacher_keys.red_gpio == 18);

    char student[] = "\xEF\xBB\xBF# Student\r\n role = student\r\n"
                     "node_id = 8 # last node\r\ngateway_mac=f8:5b:1b:9B:C9:E8\r\n";
    const uint8_t mac[] = {0xf8, 0x5b, 0x1b, 0x9b, 0xc9, 0xe8};
    assert(tkv_parse_id_cfg(student, &config) == NULL);
    assert(config.role == TKV_ROLE_STUDENT && config.node_id == 8);
    assert(memcmp(config.gateway_mac, mac, sizeof(mac)) == 0);
    assert(config.student_keys.understand_gpio == 16);
    assert(config.student_keys.unsure_gpio == 17);
    assert(config.student_keys.not_understand_gpio == 18);
    assert(!config.student_keys.active_low);

    /* Rewired student keys: UNDERSTAND on GPIO18, UNSURE on GPIO16, NOT_UNDERSTAND on GPIO17. */
    char student_mapped[] = "role=student\r\nnode_id=2\r\ngateway_mac=f8:5b:1b:9b:c9:e8\r\n"
                            "understand_gpio=18\r\nunsure_gpio=16\r\nnot_understand_gpio=17\r\n"
                            "button_active=low\r\n";
    assert(tkv_parse_id_cfg(student_mapped, &config) == NULL);
    assert(config.role == TKV_ROLE_STUDENT && config.node_id == 2);
    assert(config.student_keys.understand_gpio == 18);
    assert(config.student_keys.unsure_gpio == 16);
    assert(config.student_keys.not_understand_gpio == 17);
    assert(config.student_keys.active_low);

    /* Student board 2: green/yellow/red keys are wired to GPIO35/37/39. */
    char student_board2[] = "role=student\r\nnode_id=2\r\ngateway_mac=f8:5b:1b:9a:61:f0\r\n"
                            "understand_gpio=35\r\nunsure_gpio=37\r\nnot_understand_gpio=39\r\n";
    assert(tkv_parse_id_cfg(student_board2, &config) == NULL);
    assert(config.student_keys.understand_gpio == 35);
    assert(config.student_keys.unsure_gpio == 37);
    assert(config.student_keys.not_understand_gpio == 39);
    assert(!config.student_keys.active_low);

    /* GPIO33-37 are usable when Octal PSRAM is not enabled. */
    for (int gpio = 33; gpio <= 37; gpio++) {
        char gpio_case[128];
        snprintf(gpio_case, sizeof(gpio_case),
                 "role=student\nnode_id=1\ngateway_mac=f8:5b:1b:9b:c9:e8\nunderstand_gpio=%d\n", gpio);
        assert(tkv_parse_id_cfg(gpio_case, &config) == NULL);
        assert(config.student_keys.understand_gpio == gpio);
    }

    char teacher[] = "role=teacher\r\ngateway_mac=f8:5b:1b:9b:c9:e8\r\nbutton_active=low\r\n";
    assert(tkv_parse_id_cfg(teacher, &config) == NULL);
    assert(config.role == TKV_ROLE_TEACHER && config.teacher_keys.active_low);
    assert(config.teacher_keys.green_gpio == 16 && config.teacher_keys.red_gpio == 18);
    assert(config.node_id == 0);

    /* Swapped teacher keys: physical green wired to GPIO18, red wired to GPIO16. */
    char teacher_swapped[] = "role=teacher\r\ngateway_mac=f8:5b:1b:9b:c9:e8\r\n"
                             "green_gpio=18\r\nred_gpio=16\r\n";
    assert(tkv_parse_id_cfg(teacher_swapped, &config) == NULL);
    assert(config.teacher_keys.green_gpio == 18 && config.teacher_keys.red_gpio == 16);
    assert(!config.teacher_keys.active_low);

    /* Explicit default mapping and a non-standard free GPIO are accepted. */
    char teacher_moved[] = "role=teacher\r\ngateway_mac=f8:5b:1b:9b:c9:e8\r\n"
                           "green_gpio=21\r\nred_gpio=47\r\n";
    assert(tkv_parse_id_cfg(teacher_moved, &config) == NULL);
    assert(config.teacher_keys.green_gpio == 21 && config.teacher_keys.red_gpio == 47);

    expect_invalid("role=teacher\nbutton_active=low");
    expect_invalid("role=teacher\ngateway_mac=f8:5b:1b:9b:c9:e8\nbutton_active=invalid");
    expect_invalid("role=unconfigured");
    expect_invalid("role=student\nnode_id=1");
    expect_invalid("role=gateway\nrole=student");
    expect_invalid("role=student\nnode_id=0\ngateway_mac=f8:5b:1b:9b:c9:e8");
    expect_invalid("role=student\nnode_id=9\ngateway_mac=f8:5b:1b:9b:c9:e8");
    expect_invalid("role=student\nnode_id=1\ngateway_mac=ff:ff:ff:ff:ff:ff");
    expect_invalid("role=student\nnode_id=2\ngateway_mac=f8:5b:1b:9b:c9");
    expect_invalid("role=gateway\nunknown=yes");

    /* Mapping validation: role mismatch, duplicates, reserved GPIOs, aliasing. */
    expect_invalid("role=student\nnode_id=1\ngateway_mac=f8:5b:1b:9b:c9:e8\ngreen_gpio=16");
    expect_invalid("role=teacher\ngateway_mac=f8:5b:1b:9b:c9:e8\nunderstand_gpio=16");
    expect_invalid("role=gateway\ngreen_gpio=16");
    expect_invalid("role=gateway\nbutton_active=high");
    expect_invalid("role=teacher\ngateway_mac=f8:5b:1b:9b:c9:e8\ngreen_gpio=18");
    expect_invalid("role=teacher\ngateway_mac=f8:5b:1b:9b:c9:e8\ngreen_gpio=16\ngreen_gpio=18");
    expect_invalid("role=student\nnode_id=1\ngateway_mac=f8:5b:1b:9b:c9:e8\n"
                   "understand_gpio=16\nunsure_gpio=16");
    expect_invalid("role=student\nnode_id=1\ngateway_mac=f8:5b:1b:9b:c9:e8\nunderstand_gpio=19");
    expect_invalid("role=student\nnode_id=1\ngateway_mac=f8:5b:1b:9b:c9:e8\nunderstand_gpio=26");
    expect_invalid("role=student\nnode_id=1\ngateway_mac=f8:5b:1b:9b:c9:e8\nunderstand_gpio=32");
    expect_invalid("role=student\nnode_id=1\ngateway_mac=f8:5b:1b:9b:c9:e8\nunderstand_gpio=43");
    expect_invalid("role=student\nnode_id=1\ngateway_mac=f8:5b:1b:9b:c9:e8\nunderstand_gpio=48");
    expect_invalid("role=student\nnode_id=1\ngateway_mac=f8:5b:1b:9b:c9:e8\nunderstand_gpio=GPIO16");
    expect_invalid("role=student\nnode_id=1\ngateway_mac=f8:5b:1b:9b:c9:e8\nunderstand_gpio=16x");
    expect_invalid("role=teacher\ngateway_mac=f8:5b:1b:9b:c9:e8\ngreen_gpio=-1");
    expect_invalid("role=teacher\ngateway_mac=f8:5b:1b:9b:c9:e8\ngreen_gpio=0");
    puts("id.cfg parser passed");
    return 0;
}
