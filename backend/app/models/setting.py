from sqlalchemy import String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.app_store import Base


class AppSetting(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[str] = mapped_column(Text)
