
from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Text
from sqlalchemy.sql import func
from database import Base


class Classroom(Base):
    __tablename__ = "classrooms"

    id = Column(Integer, primary_key=True, index=True)
    classroom_code = Column(String, unique=True, nullable=False)
    name = Column(String, nullable=False)
    location = Column(String, nullable=True)
    status = Column(String, default="offline")


class Device(Base):
    __tablename__ = "devices"

    id = Column(Integer, primary_key=True, index=True)
    device_code = Column(String, unique=True, nullable=False)
    name = Column(String, nullable=False)
    classroom_id = Column(Integer, ForeignKey("classrooms.id"))
    status = Column(String, default="offline")

    # 设备最后一次发送数据的时间
    last_seen_at = Column(DateTime(timezone=True), nullable=True)


class DataRecord(Base):
    __tablename__ = "data_records"

    id = Column(Integer, primary_key=True, index=True)
    device_id = Column(Integer, ForeignKey("devices.id"))

    # 通用数据字段
    data_type = Column(String, nullable=True)
    data_content = Column(Text, nullable=True)

    # 旧字段暂时保留
    temperature = Column(Float, nullable=True)
    humidity = Column(Float, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())


class SystemSetting(Base):
    __tablename__ = "system_settings"

    id = Column(Integer, primary_key=True, index=True)

    system_name = Column(String, default="多教室管理系统")
    admin_name = Column(String, default="系统管理员")
    language = Column(String, default="zh-CN")
    time_zone = Column(String, default="Asia/Shanghai")

    server_address = Column(String, default="127.0.0.1")
    server_port = Column(Integer, default=8000)
    connection_mode = Column(String, default="lan")

    auto_sync = Column(Integer, default=1)
    connection_alert = Column(Integer, default=1)
    auto_save = Column(Integer, default=1)
