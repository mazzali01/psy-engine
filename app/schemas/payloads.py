from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class PatientCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    modality: str
    frequency: str
    preferred_day: str
    preferred_time: str
    session_fee: float = Field(..., ge=0)
    is_social_tier: bool = False


class PatientUpdate(BaseModel):
    session_fee: Optional[float] = Field(None, ge=0)
    preferred_day: Optional[str] = None
    preferred_time: Optional[str] = None
    active: Optional[bool] = None


class PatientResponse(PatientCreate):
    id: int
    active: bool

    model_config = ConfigDict(from_attributes=True)