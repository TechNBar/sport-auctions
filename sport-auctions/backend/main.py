import os
import time
import socketio
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel
from typing import Optional

sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")
app = FastAPI(title="Sport Auctions Live Auction API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
socket_app = socketio.ASGIApp(sio, app)

MONGODB_URI = os.getenv("MONGODB_URI", "")
db = None
if MONGODB_URI:
    client = AsyncIOMotorClient(MONGODB_URI)
    db = client["sport_auctions_db"]

SPORT_PRESETS = {
    "cricket": {"name": "Cricket", "roles": ["Batsman", "Bowler", "All-Rounder", "Wicketkeeper"], "min_squad": 11, "max_squad": 15},
    "kabaddi": {"name": "Kabaddi", "roles": ["Raider", "Left Corner", "Right Cover", "All-Rounder"], "min_squad": 7, "max_squad": 12},
    "football": {"name": "Football", "roles": ["Striker", "Midfielder", "Defender", "Goalkeeper"], "min_squad": 11, "max_squad": 16},
    "volleyball": {"name": "Volleyball", "roles": ["Spiker", "Setter", "Libero", "Blocker"], "min_squad": 6, "max_squad": 12},
    "badminton": {"name": "Badminton", "roles": ["Singles Specialist", "Doubles Specialist", "Mixed Doubles"], "min_squad": 4, "max_squad": 8},
}

LIVE_STATE = {
    "tournament_id": "sport-auctions-2026",
    "title": "Sport Auctions",
    "sport": "cricket",
    "base_price": 1000,
    "teams": [
        {"id": "T1", "name": "Royal Strikers", "pin": "1111", "purse": 50000, "players": []},
        {"id": "T2", "name": "Thunder Titans", "pin": "2222", "purse": 50000, "players": []},
        {"id": "T3", "name": "Metro Warriors", "pin": "3333", "purse": 50000, "players": []},
        {"id": "T4", "name": "Apex Challengers", "pin": "4444", "purse": 50000, "players": []},
    ],
    "players": [
        {"id": "P1", "name": "Rohit Sharma", "role": "Batsman", "base_price": 2000, "photo": "https://api.dicebear.com/7.x/avataaars/svg?seed=Rohit", "status": "pending"},
        {"id": "P2", "name": "Pardeep Narwal", "role": "Raider", "base_price": 1500, "photo": "https://api.dicebear.com/7.x/avataaars/svg?seed=Pardeep", "status": "pending"},
        {"id": "P3", "name": "Sunil Chhetri", "role": "Striker", "base_price": 2000, "photo": "https://api.dicebear.com/7.x/avataaars/svg?seed=Sunil", "status": "pending"},
    ],
    "registrations": [],
    "current_player": None,
    "current_bid": 0,
    "leading_team_id": None,
    "leading_team_name": None,
    "last_action": None,
}

async def persist_state():
    if db is not None:
        await db.tournaments.update_one(
            {"tournament_id": LIVE_STATE["tournament_id"]},
            {"$set": LIVE_STATE},
            upsert=True,
        )

def get_max_allowed_bid(team: dict) -> int:
    preset = SPORT_PRESETS.get(LIVE_STATE["sport"], SPORT_PRESETS["cricket"])
    remaining_slots = max(0, preset["min_squad"] - len(team["players"]) - 1)
    return max(0, team["purse"] - (remaining_slots * LIVE_STATE["base_price"]))

@app.get("/")
async def health():
    return {"status": "online", "app": "Sport Auctions"}

@app.get("/api/state")
async def get_state():
    return {"state": LIVE_STATE, "presets": SPORT_PRESETS}

class SportSwitch(BaseModel):
    sport: str

@app.post("/api/configure-sport")
async def configure_sport(payload: SportSwitch):
    if payload.sport not in SPORT_PRESETS:
        raise HTTPException(status_code=400, detail="Unsupported sport")
    LIVE_STATE["sport"] = payload.sport
    await persist_state()
    await sio.emit("state_update", LIVE_STATE)
    return {"ok": True}

class SelfRegistration(BaseModel):
    name: str
    mobile: str
    sport: str
    role: str
    base_price: int = 1000
    utr: Optional[str] = "FREE-ENTRY"
    photo: Optional[str] = None

@app.post("/api/register-player")
async def register_player(reg: SelfRegistration):
    pass_id = f"PASS-{int(time.time()) % 10000}"
    record = {
        "reg_id": pass_id,
        "name": reg.name,
        "mobile": reg.mobile,
        "sport": reg.sport,
        "role": reg.role,
        "base_price": reg.base_price,
        "utr": reg.utr or "FREE-ENTRY",
        "photo": reg.photo or f"https://api.dicebear.com/7.x/avataaars/svg?seed={reg.name}",
        "status": "pending_approval",
    }
    LIVE_STATE["registrations"].insert(0, record)
    await persist_state()
    await sio.emit("state_update", LIVE_STATE)
    return record

@app.post("/api/approve-registration/{reg_id}")
async def approve_registration(reg_id: str):
    reg = next((r for r in LIVE_STATE["registrations"] if r["reg_id"] == reg_id), None)
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    reg["status"] = "approved"
    new_player = {
        "id": f"P{int(time.time() * 1000) % 100000}",
        "name": reg["name"],
        "role": reg["role"],
        "base_price": reg["base_price"],
        "photo": reg["photo"],
        "status": "pending",
    }
    LIVE_STATE["players"].insert(0, new_player)
    await persist_state()
    await sio.emit("state_update", LIVE_STATE)
    return {"ok": True, "player": new_player}

@sio.event
async def connect(sid, environ):
    await sio.emit("state_update", LIVE_STATE, to=sid)

@sio.event
async def nominate_player(sid, data):
    player = next((p for p in LIVE_STATE["players"] if p["id"] == data.get("player_id")), None)
    if not player:
        return
    LIVE_STATE["current_player"] = player
    LIVE_STATE["current_bid"] = player["base_price"]
    LIVE_STATE["leading_team_id"] = None
    LIVE_STATE["leading_team_name"] = None
    LIVE_STATE["last_action"] = None
    await sio.emit("state_update", LIVE_STATE)

@sio.event
async def place_bid(sid, data):
    team = next((t for t in LIVE_STATE["teams"] if t["id"] == data.get("team_id")), None)
    if not team or not LIVE_STATE["current_player"] or LIVE_STATE["last_action"]:
        return
    increment = int(data.get("increment", 500))
    next_bid = LIVE_STATE["current_bid"] if LIVE_STATE["leading_team_id"] is None else LIVE_STATE["current_bid"] + increment
    if next_bid > get_max_allowed_bid(team):
        await sio.emit("bid_error", {"message": f"{team['name']} exceeds purse guardrail!"}, to=sid)
        return
    LIVE_STATE["current_bid"] = next_bid
    LIVE_STATE["leading_team_id"] = team["id"]
    LIVE_STATE["leading_team_name"] = team["name"]
    await sio.emit("state_update", LIVE_STATE)

@sio.event
async def hammer_decision(sid, data):
    decision = data.get("decision")
    player = LIVE_STATE["current_player"]
    if not player:
        return
    if decision == "SOLD" and LIVE_STATE["leading_team_id"]:
        team = next(t for t in LIVE_STATE["teams"] if t["id"] == LIVE_STATE["leading_team_id"])
        team["purse"] -= LIVE_STATE["current_bid"]
        team["players"].append({**player, "sold_price": LIVE_STATE["current_bid"]})
        for p in LIVE_STATE["players"]:
            if p["id"] == player["id"]:
                p["status"] = "sold"
                p["sold_to"] = team["name"]
                p["sold_price"] = LIVE_STATE["current_bid"]
        LIVE_STATE["last_action"] = "SOLD"
    else:
        for p in LIVE_STATE["players"]:
            if p["id"] == player["id"]:
                p["status"] = "unsold"
        LIVE_STATE["last_action"] = "UNSOLD"
    await persist_state()
    await sio.emit("state_update", LIVE_STATE)