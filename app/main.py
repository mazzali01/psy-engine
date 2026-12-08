from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.routes_patients import router as patients_router
from app.core.database import Base, engine

Base.metadata.create_all(bind=engine)

app = FastAPI(title="PsyEngine // Clinical Schedule & Pricing", version="0.1.0")

app.include_router(patients_router)


@app.get("/api/health")
def health_check():
    return {"status": "online", "database": "sqlite"}


app.mount("/", StaticFiles(directory="static", html=True), name="static")