/*
 * ThreeKeyVoter 通信协议 v1 —— 学生端 / 网关端共用定义
 * ============================================================================
 * 学生端（发送）与网关（接收）之间的 ESP-NOW 二进制包格式、协议版本、
 * 信道、投票枚举，**只在这里定义一次**，两边都 include 这个头文件。
 *
 * 以后改协议：只改本文件，然后两端都重新编译烧录。
 * 文档同步：docs/protocol-v1-proposal.md 第 3 节。
 *
 * 学生端 / 网关端都是 ESP32-S3 N16R8，IDF v6.1。
 * ============================================================================
 */

#pragma once

#include <stdint.h>

/* 协议版本：学生端 / 网关 / 文档三处必须一致 */
#define PROTOCOL_VERSION 1

/* ESP-NOW 固定信道：所有节点和网关必须一致，否则互相收不到 */
#define ESPNOW_CHANNEL 1

/* 单块网关同时支持的节点数上限（node_id 合法范围 1..MAX_NODES） */
#define MAX_NODES 8

/* 投票取值（ESP-NOW 包里的 vote 字段） */
#define VOTE_UNDERSTAND     0
#define VOTE_UNSURE         1
#define VOTE_NOT_UNDERSTAND 2
#define VOTE_HEARTBEAT      3

/* 教师端复用 v1 帧，节点 0 专用于控制，学生节点仍为 1..MAX_NODES。 */
#define TEACHER_NODE_ID     0
#define SESSION_START      4
#define SESSION_END        5

/*
 * 学生端或教师端发送给网关的二进制包。
 *
 * **必须带 __attribute__((packed))**：否则编译器会插入对齐填充，
 * 两端算出的 sizeof 不同、字段错位（表现为 node_id 读出天文数字）。
 */
typedef struct {
    uint8_t  ver;       /* 协议版本，当前 = PROTOCOL_VERSION */
    uint8_t  node_id;   /* 1..MAX_NODES 为学生，TEACHER_NODE_ID 为教师 */
    uint8_t  vote;      /* VOTE_* 或 SESSION_*，取决于节点角色 */
    uint32_t sequence;  /* 该节点自增序号，网关用它去重 */
} __attribute__((packed)) vote_packet_t;
