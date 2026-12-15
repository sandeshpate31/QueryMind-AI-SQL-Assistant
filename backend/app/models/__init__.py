from app.models.history import AIEvent, QueryHistory
from app.models.setting import AppSetting

TABLES = [QueryHistory.__table__, AIEvent.__table__, AppSetting.__table__]

__all__ = ["AIEvent", "AppSetting", "QueryHistory", "TABLES"]
