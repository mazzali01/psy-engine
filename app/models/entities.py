from sqlalchemy import Boolean, Column, Float, Integer, String
from app.core.database import Base


class Patient(Base):
    __tablename__ = "patients"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    modality = Column(String(20), nullable=False)       # "Online" ou "Presencial"
    frequency = Column(String(20), nullable=False)      # "Semanal" ou "Quinzenal"
    preferred_day = Column(String(20), nullable=False)  # "Segunda", "Terça", etc.
    preferred_time = Column(String(10), nullable=False) # Ex.: "14:00"
    session_fee = Column(Float, nullable=False)
    is_social_tier = Column(Boolean, default=False)
    active = Column(Boolean, default=True)