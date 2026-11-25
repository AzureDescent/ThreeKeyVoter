# The following boilerplate has to be in your project's CMakeLists in this exact order
cmake_minimum_required(VERSION 3.16)

# 学生端 / 网关端共用的协议定义（firmware/common/include/tkv_protocol.h）
set(EXTRA_COMPONENT_DIRS "${CMAKE_CURRENT_LIST_DIR}/../common")

include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(gateway)
