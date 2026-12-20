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

    char student[] = "\xEF\xBB\xBF# Student\r\n role = student\r\n"
                     "node_id = 8 # last node\r\ngateway_mac=f8:5b:1b:9B:C9:E8\r\n";
    const uint8_t mac[] = {0xf8, 0x5b, 0x1b, 0x9b, 0xc9, 0xe8};
    assert(tkv_parse_id_cfg(student, &config) == NULL);
    assert(config.role == TKV_ROLE_STUDENT && config.node_id == 8);
    assert(memcmp(config.gateway_mac, mac, sizeof(mac)) == 0);

    char teacher[] = "role=teacher\r\ngateway_mac=f8:5b:1b:9b:c9:e8\r\nbutton_active=low\r\n";
    assert(tkv_parse_id_cfg(teacher, &config) == NULL);
    assert(config.role == TKV_ROLE_TEACHER && config.button_active_low && config.node_id == 0);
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
    puts("id.cfg parser passed");
}
