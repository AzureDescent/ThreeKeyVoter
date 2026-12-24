from fastapi import WebSocket, WebSocketDisconnect
from fastapi import FastAPI, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional

from database import Base, engine, get_db, SessionLocal
from models import Classroom, Device, DataRecord, SystemSetting
from fastapi.middleware.cors import CORSMiddleware
import json
from pydantic import BaseModel
from typing import Optional, Any
from datetime import datetime, timezone, timedelta
from contextlib import asynccontextmanager
import asyncio

# Create database tables
Base.metadata.create_all(bind=engine)
def initialize_database():
    db = SessionLocal()

    try:
        # 创建默认教室
        classroom = db.query(Classroom).filter(
            Classroom.classroom_code == "CLS-101"
        ).first()

        if not classroom:
            classroom = Classroom(
                classroom_code="CLS-101",
                name="101 教室",
                location="教学楼",
                status="offline"
            )
            db.add(classroom)
            db.commit()
            db.refresh(classroom)

        # 创建默认设备
        device = db.query(Device).filter(
            Device.device_code == "ENV-101-A"
        ).first()

        if not device:
            device = Device(
                device_code="ENV-101-A",
                name="101教室数据采集设备",
                classroom_id=classroom.id,
                status="offline"
            )
            db.add(device)
            db.commit()

    except Exception as error:
        db.rollback()
        print("Database initialization error:", error)

    finally:
        db.close()

@asynccontextmanager
async def lifespan(app: FastAPI):
    initialize_database()

    status_task = asyncio.create_task(check_device_status())

    yield

    status_task.cancel()

    try:
        await status_task
    except asyncio.CancelledError:
        pass


app = FastAPI(
    title="Multi-Classroom Management System",
    description="Central server for classroom data synchronization",
    version="1.0.0",
    lifespan=lifespan
)

async def check_device_status():
    while True:
        db = next(get_db())

        try:
            now = datetime.now(timezone.utc)
            devices = db.query(Device).all()

            for device in devices:
                if device.last_seen_at is None:
                    device.status = "offline"
                    continue

                last_seen = device.last_seen_at

                if last_seen.tzinfo is None:
                    last_seen = last_seen.replace(tzinfo=timezone.utc)

                if now - last_seen > timedelta(seconds=30):
                    device.status = "offline"
                else:
                    device.status = "online"

            # 根据设备状态自动更新教室状态
            classrooms = db.query(Classroom).all()

            for classroom in classrooms:
                classroom_devices = [
                    device for device in devices
                    if device.classroom_id == classroom.id
                ]

                if any(device.status == "online" for device in classroom_devices):
                    classroom.status = "online"
                else:
                    classroom.status = "offline"

            db.commit()

        except Exception as error:
            db.rollback()
            print("Device status check error:", error)

        finally:
            db.close()

        await asyncio.sleep(5)


# WebSocket Connection Manager
class ConnectionManager:
    def __init__(self):
        self.active_connections = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict):
        for connection in self.active_connections.copy():
            try:
                await connection.send_json(message)
            except Exception:
                self.disconnect(connection)


manager = ConnectionManager()


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)

    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
class SettingsUpdate(BaseModel):
    system_name: str
    admin_name: str
    language: str
    time_zone: str

    server_address: str
    server_port: int
    connection_mode: str

    auto_sync: bool
    connection_alert: bool
    auto_save: bool

# Request models
class ClassroomCreate(BaseModel):
    classroom_code: str
    name: str
    location: Optional[str] = None


class DeviceCreate(BaseModel):
    device_code: str
    name: str
    classroom_id: int


class DataCreate(BaseModel):
    device_code: str
    data_type: str
    data_content: dict[str, Any]


# Server status
@app.get("/")
def home():
    return {
        "message": "Multi-Classroom Server is running"
    }


@app.get("/health")
def health():
    return {
        "status": "online",
        "database": "connected"
    }


# Classrooms
@app.get("/classrooms")
def get_classrooms(db: Session = Depends(get_db)):
    return db.query(Classroom).all()


@app.post("/classrooms")
def create_classroom(
    data: ClassroomCreate,
    db: Session = Depends(get_db)
):
    existing = db.query(Classroom).filter(
        Classroom.classroom_code == data.classroom_code
    ).first()

    if existing:
        raise HTTPException(
            status_code=400,
            detail="Classroom code already exists"
        )

    classroom = Classroom(**data.model_dump())
    db.add(classroom)
    db.commit()
    db.refresh(classroom)

    return classroom


# Devices
@app.get("/devices")
def get_devices(db: Session = Depends(get_db)):
    return db.query(Device).all()


@app.post("/devices")
def create_device(
    data: DeviceCreate,
    db: Session = Depends(get_db)
):
    classroom = db.query(Classroom).filter(
        Classroom.id == data.classroom_id
    ).first()

    if not classroom:
        raise HTTPException(
            status_code=404,
            detail="Classroom not found"
        )

    existing = db.query(Device).filter(
        Device.device_code == data.device_code
    ).first()

    if existing:
        raise HTTPException(
            status_code=400,
            detail="Device code already exists"
        )

    device = Device(**data.model_dump())
    db.add(device)
    db.commit()
    db.refresh(device)

    return device



# Receive general device data


@app.post("/data")
async def receive_data(
    data: DataCreate,
    db: Session = Depends(get_db)
):
    device = db.query(Device).filter(
        Device.device_code == data.device_code
    ).first()

    if not device:
        raise HTTPException(
            status_code=404,
            detail="Device not found"
        )

    # 更新设备状态和最后在线时间
    device.status = "online"
    device.last_seen_at = datetime.now(timezone.utc)

    record = DataRecord(
        device_id=device.id,
        data_type=data.data_type,
        data_content=json.dumps(
            data.data_content,
            ensure_ascii=False
        )
    )

    classroom = db.query(Classroom).filter(
        Classroom.id == device.classroom_id
    ).first()

    if classroom:
        classroom.status = "online"

    db.add(record)
    db.commit()
    db.refresh(record)

    await manager.broadcast({
        "event": "new_data",
        "id": record.id,
        "device_id": device.id,
        "device_code": device.device_code,
        "classroom_id": device.classroom_id,
        "data_type": record.data_type,
        "data_content": data.data_content,
        "created_at": str(record.created_at)
    })

    return {
        "message": "Data received successfully",
        "record_id": record.id,
        "device_code": device.device_code,
        "data_type": record.data_type
    }


@app.get("/data")
def get_data(db: Session = Depends(get_db)):
    records = db.query(DataRecord).order_by(
        DataRecord.id.desc()
    ).all()

    return [
        {
            "id": record.id,
            "device_id": record.device_id,
            "data_type": record.data_type,
            "data_content": (
                json.loads(record.data_content)
                if record.data_content else {}
            ),
            "created_at": record.created_at
        }
        for record in records
    ]

# System Settings

@app.get("/settings")
def get_settings(db: Session = Depends(get_db)):
    settings = db.query(SystemSetting).first()

    if not settings:
        settings = SystemSetting()
        db.add(settings)
        db.commit()
        db.refresh(settings)

    return {
        "system_name": settings.system_name,
        "admin_name": settings.admin_name,
        "language": settings.language,
        "time_zone": settings.time_zone,
        "server_address": settings.server_address,
        "server_port": settings.server_port,
        "connection_mode": settings.connection_mode,
        "auto_sync": bool(settings.auto_sync),
        "connection_alert": bool(settings.connection_alert),
        "auto_save": bool(settings.auto_save)
    }


@app.put("/settings")
def update_settings(
    data: SettingsUpdate,
    db: Session = Depends(get_db)
):
    settings = db.query(SystemSetting).first()

    if not settings:
        settings = SystemSetting()
        db.add(settings)

    settings.system_name = data.system_name
    settings.admin_name = data.admin_name
    settings.language = data.language
    settings.time_zone = data.time_zone

    settings.server_address = data.server_address
    settings.server_port = data.server_port
    settings.connection_mode = data.connection_mode

    settings.auto_sync = int(data.auto_sync)
    settings.connection_alert = int(data.connection_alert)
    settings.auto_save = int(data.auto_save)

    db.commit()
    db.refresh(settings)

    return {
        "message": "Settings saved successfully"
    }
