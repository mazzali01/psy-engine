from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import Patient
from app.schemas.payloads import PatientCreate, PatientResponse, PatientUpdate
from app.services.schedule_optimizer import check_schedule_conflict

router = APIRouter(prefix="/api/patients", tags=["Patients"])


@router.get("/", response_model=List[PatientResponse])
def list_patients(db: Session = Depends(get_db)):
    return db.query(Patient).order_by(Patient.id.desc()).all()


@router.post("/", response_model=PatientResponse, status_code=201)
def create_patient(payload: PatientCreate, db: Session = Depends(get_db)):
    conflict = check_schedule_conflict(
        db=db,
        day=payload.preferred_day,
        time_str=payload.preferred_time,
        frequency=payload.frequency,
    )
    if conflict:
        raise HTTPException(status_code=409, detail=conflict)

    patient = Patient(**payload.model_dump())
    db.add(patient)
    db.commit()
    db.refresh(patient)
    return patient


@router.patch("/{patient_id}", response_model=PatientResponse)
def update_patient(
    patient_id: int, payload: PatientUpdate, db: Session = Depends(get_db)
):
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Paciente não encontrado")

    updates = payload.model_dump(exclude_unset=True)
    target_day = updates.get("preferred_day", patient.preferred_day)
    target_time = updates.get("preferred_time", patient.preferred_time)
    target_active = updates.get("active", patient.active)

    if target_active:
        conflict = check_schedule_conflict(
            db=db,
            day=target_day,
            time_str=target_time,
            frequency=patient.frequency,
            exclude_patient_id=patient.id,
        )
        if conflict:
            raise HTTPException(status_code=409, detail=conflict)

    for field, value in updates.items():
        setattr(patient, field, value)

    db.commit()
    db.refresh(patient)
    return patient


@router.delete("/{patient_id}", status_code=204)
def delete_patient(patient_id: int, db: Session = Depends(get_db)):
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Paciente não encontrado")

    db.delete(patient)
    db.commit()