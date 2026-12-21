# 多教室管理系统
**Multi-Classroom Management System**

一个基于 Web 的多教室集中管理与数据同步系统，支持多个教室终端通过校园局域网向中央服务器发送数据，实现教室、设备及数据记录的统一管理与实时监控。

## 一、项目功能

- **系统总览：** 展示教室总数、在线教室、离线教室及设备数量。
- **教室管理：** 查看教室信息、设备数量及连接状态。
- **实时监控：** 实时接收和展示各教室上传的数据。
- **数据记录：** 查看、搜索和筛选历史数据记录。
- **数据导出：** 支持将数据记录导出为 CSV 文件。
- **设备管理：** 管理设备信息、设备状态及所属教室。
- **系统设置：** 配置系统名称、管理员信息及相关参数。
- **教室终端：** 支持教室终端自动向中央服务器发送数据。
- **实时数据统计：** 通过数据图表展示系统接收的数据变化。

## 二、技术架构

### 前端
- HTML5
- CSS3
- JavaScript

### 后端
- Python
- FastAPI
- SQLAlchemy
- SQLite
- WebSocket

## 三、项目目录

```text
MultiClassroomSystem/
│
├── frontend/
│   ├── html/
│   │   ├── index.html
│   │   ├── classrooms.html
│   │   ├── live-monitoring.html
│   │   ├── data-records.html
│   │   ├── device-management.html
│   │   ├── settings.html
│   │   └── classroom.html
│   │
│   ├── css/
│   │   └── style.css
│   │
│   └── js/
│       ├── api.js
│       ├── dashboard.js
│       ├── classrooms.js
│       ├── live-monitoring.js
│       ├── data-records.js
│       ├── device-management.js
│       └── settings.js
│
├── backend/
│   ├── main.py
│   ├── database.py
│   ├── models.py
│   └── requirements.txt
│
└── README.md
```

## 四、运行环境

- Python 3.10 或更高版本
- Node.js 非必需
- Visual Studio Code
- 现代浏览器

## 五、安装与运行

### 1. 克隆项目

```bash
git clone YOUR_REPOSITORY_URL
cd MultiClassroomSystem
```

### 2. 创建 Python 虚拟环境

```bash
cd backend
python3 -m venv venv
```

### 3. 激活虚拟环境

macOS / Linux：

```bash
source venv/bin/activate
```

Windows：

```bash
venv\Scripts\activate
```

### 4. 安装项目依赖

```bash
pip install -r requirements.txt
```

### 5. 启动后端服务器

```bash
python -m uvicorn main:app --reload
```

服务器默认运行地址：

```text
http://127.0.0.1:8000
```

API 接口文档：

```text
http://127.0.0.1:8000/docs
```

### 6. 启动前端页面

使用 Visual Studio Code 打开项目，通过 Live Server 运行：

```text
frontend/html/index.html
```

确保后端服务器正常运行后，再访问前端页面。

## 六、系统工作流程

1. 教室终端连接中央服务器。
2. 终端定期向服务器发送设备数据。
3. 后端接收并保存数据至 SQLite 数据库。
4. 服务器更新设备及教室的连接状态。
5. 前端通过 API 和 WebSocket 获取数据。
6. 管理员在系统总览及相关页面查看实时信息和历史记录。

## 七、项目目标

本项目旨在构建一个统一的多教室管理平台，实现多个教室终端的数据集中采集、实时同步和可视化管理，提高教室设备管理与数据监控的效率。

---

**Project: Multi-Classroom Management System**  
**Development Environment: Python / FastAPI / HTML / CSS / JavaScript**