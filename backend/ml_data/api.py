"""Synthetic-only REST API; host mounts router with its server-side auth dependency."""
from functools import lru_cache
import os
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query
from pydantic import BaseModel, Field

from .analytics import Analytics, InsufficientHistory
from .storage import read_db


@lru_cache(maxsize=1)
def service():
    path=os.getenv("GRID_SENSE_ML_DB")
    return Analytics(read_db(path) if path else None)


class WhatIf(BaseModel):
    asset_id: str
    horizon: Literal["24h","7d","30d"]="24h"
    demand_pct: Annotated[float,Field(ge=-50,le=100)]=0
    temperature_delta_c: Annotated[float,Field(ge=-15,le=15)]=0
    unavailable_assets: list[str]=Field(default_factory=list,max_length=24)
    planned_shutdown_assets: list[str]=Field(default_factory=list,max_length=24)
    conflicting_capacity: bool=False


def create_router(authorize):
    """The integrated host MUST pass a trusted, server-side read permission dependency."""
    router=APIRouter(prefix="/api/ml",tags=["Synthetic ML"],dependencies=[Depends(authorize)])

    def invoke(fn,*args,**kwargs):
        try: return fn(*args,**kwargs)
        except KeyError as exc: raise HTTPException(404,"Unknown asset") from exc
        except InsufficientHistory as exc: raise HTTPException(422,str(exc)) from exc
        except ValueError as exc: raise HTTPException(422,str(exc)) from exc

    @router.get("/assets")
    def assets(): return {"assets":list(service().assets.values()),"counts":service().counts,"simulated":True}

    @router.get("/history/{asset_id}")
    def history(asset_id:str,hours:Annotated[int,Query(ge=1,le=8760)]=168):
        return invoke(service().observed_history,asset_id,hours)

    @router.get("/forecast/{asset_id}")
    def forecast(asset_id:str,horizon:Literal["24h","7d","30d"]="24h"):
        return invoke(service().forecast,asset_id,horizon)

    @router.get("/evaluation/{asset_id}")
    def evaluation(asset_id:str):
        return {"asset_id":asset_id,"evaluation":invoke(lambda: service().fitted(asset_id)[4]),"synthetic_holdout":True}

    @router.get("/risk/{asset_id}")
    def risk(asset_id:str,horizon:Literal["24h","7d","30d"]="24h"):
        return invoke(service().risk,asset_id,horizon)

    @router.get("/anomalies/{asset_id}")
    def anomalies(asset_id:str): return invoke(service().anomalies,asset_id)

    @router.get("/maintenance-priority")
    def priority(): return service().maintenance_priority()

    @router.get("/scenario/f12")
    def scenario(): return service().scenario()

    @router.post("/what-if")
    def what_if(request:WhatIf):
        params=request.model_dump()
        original=invoke(service().risk,request.asset_id,request.horizon)
        changed=invoke(service().risk,**params)
        return {"baseline":original,"scenario":changed,
                "peak_change_kva":round(changed["peak"]["predicted_kva"]-original["peak"]["predicted_kva"],3),
                "assumptions":params,"approval_required":True,"simulated":True,
                "missing_data":["No power-flow or switching model","No confirmed interruption or transfer capacity"],
                "operational_action_performed":False}
    return router


def synthetic_only():
    """Standalone localhost demo contains no personal or operational data."""


app=FastAPI(title="GridSense synthetic ML demo",version="1.0")
app.include_router(create_router(synthetic_only))
