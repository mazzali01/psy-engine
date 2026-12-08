from typing import Dict, List, Optional, Tuple
import pulp
from sqlalchemy.orm import Session

from app.models.entities import Patient

SESSION_DURATION_MINUTES = 50
CLINIC_DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"]
STANDARD_HOURS = ["09:00", "10:00", "11:00", "14:00", "15:00", "16:00", "17:00", "18:00"]


def time_to_minutes(time_str: str) -> int:
    hours, minutes = map(int, time_str.split(":"))
    return hours * 60 + minutes


def weekly_load(frequency: str) -> float:
    return 1.0 if frequency == "Semanal" else 0.5


def intervals_overlap(time_a: str, time_b: str) -> bool:
    start_a = time_to_minutes(time_a)
    start_b = time_to_minutes(time_b)
    return abs(start_a - start_b) < SESSION_DURATION_MINUTES


def check_schedule_conflict(
    db: Session,
    day: str,
    time_str: str,
    frequency: str,
    exclude_patient_id: Optional[int] = None,
) -> Optional[str]:
    query = db.query(Patient).filter(
        Patient.active.is_(True),
        Patient.preferred_day == day,
    )
    if exclude_patient_id is not None:
        query = query.filter(Patient.id != exclude_patient_id)

    same_day_patients = query.all()
    overlapping = [
        p for p in same_day_patients if intervals_overlap(p.preferred_time, time_str)
    ]

    if not overlapping:
        return None

    current_load = sum(weekly_load(p.frequency) for p in overlapping)
    new_load = weekly_load(frequency)

    if current_load + new_load > 1.0:
        names = ", ".join(f"{p.name} ({p.preferred_time} - {p.frequency})" for p in overlapping)
        return f"Conflito na {day}: horário colide com {names}."

    return None


def optimize_weekly_schedule(patients: List[Patient]) -> Dict:
    active_patients = [p for p in patients if p.active]
    if not active_patients:
        return {"status": "empty", "moved_count": 0, "assignments": []}

    all_hours = sorted(
        list(set(STANDARD_HOURS + [p.preferred_time for p in active_patients]))
    )

    prob = pulp.LpProblem("PsyEngine_Schedule_Optimizer", pulp.LpMaximize)

    decision_vars: Dict[Tuple[int, str, str], pulp.LpVariable] = {}
    objective_terms = []
    patient_vars: Dict[int, List[pulp.LpVariable]] = {p.id: [] for p in active_patients}

    for p in active_patients:
        for day in CLINIC_DAYS:
            for hour in all_hours:
                var = pulp.LpVariable(f"x_p{p.id}_{day}_{hour.replace(':', '')}", cat="Binary")
                decision_vars[(p.id, day, hour)] = var
                patient_vars[p.id].append(var)

                if day == p.preferred_day and hour == p.preferred_time:
                    score = 100
                elif day == p.preferred_day:
                    score = 75
                elif hour == p.preferred_time:
                    score = 45
                else:
                    score = 20

                if "14:00" <= hour <= "17:00":
                    score += 8

                objective_terms.append(score * var)

    prob += pulp.lpSum(objective_terms), "Maximize_Preference_And_Compactness"

    for p in active_patients:
        prob += (
            pulp.lpSum(patient_vars[p.id]) <= 1,
            f"Single_Slot_Patient_{p.id}",
        )

    for day in CLINIC_DAYS:
        for ref_hour in all_hours:
            overlapping_terms = []
            for p in active_patients:
                weight = weekly_load(p.frequency)
                for cand_hour in all_hours:
                    if intervals_overlap(ref_hour, cand_hour):
                        overlapping_terms.append(weight * decision_vars[(p.id, day, cand_hour)])

            prob += (
                pulp.lpSum(overlapping_terms) <= 1.0,
                f"Capacity_{day}_{ref_hour.replace(':', '')}",
            )

    prob.solve(pulp.PULP_CBC_CMD(msg=False))

    assignments = []
    moved_count = 0

    for p in active_patients:
        chosen_day = p.preferred_day
        chosen_time = p.preferred_time
        for day in CLINIC_DAYS:
            for hour in all_hours:
                if pulp.value(decision_vars[(p.id, day, hour)]) == 1:
                    chosen_day = day
                    chosen_time = hour

        changed = (chosen_day != p.preferred_day) or (chosen_time != p.preferred_time)
        if changed:
            moved_count += 1

        assignments.append(
            {
                "patient_id": p.id,
                "name": p.name,
                "modality": p.modality,
                "frequency": p.frequency,
                "old_day": p.preferred_day,
                "old_time": p.preferred_time,
                "new_day": chosen_day,
                "new_time": chosen_time,
                "changed": changed,
            }
        )

    return {
        "status": pulp.LpStatus[prob.status],
        "moved_count": moved_count,
        "assignments": assignments,
    }