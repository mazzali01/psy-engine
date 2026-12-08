from typing import List
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import Patient
from app.services.schedule_optimizer import optimize_weekly_schedule

router = APIRouter(prefix="/api/schedule", tags=["Schedule Optimizer"])


class SlotAssignment(BaseModel):
    patient_id: int
    new_day: str
    new_time: str


@router.post("/optimize")
def run_optimization(db: Session = Depends(get_db)):
    patients = db.query(Patient).filter(Patient.active.is_(True)).all()
    return optimize_weekly_schedule(patients)


@router.post("/apply")
def apply_optimization(assignments: List[SlotAssignment], db: Session = Depends(get_db)):
    for item in assignments:
        patient = db.query(Patient).filter(Patient.id == item.patient_id).first()
        if patient:
            patient.preferred_day = item.new_day
            patient.preferred_time = item.new_time
    db.commit()
    return {"updated": len(assignments)}