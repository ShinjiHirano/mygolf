"""手元の PC で使う管理者向けサーバー。dist/ の配信と、修正依頼・提案の受け渡しをする。

依頼と提案は private-courses/inbox/ に 1 件 1 ファイルの JSON で残す（Git には入らない）。
認証はないので、必ず 127.0.0.1 で起動する。
"""

import json
import os
import re
import secrets
import subprocess
from datetime import datetime
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(__file__).resolve().parent.parent
INBOX = Path(os.environ.get("FAIRWAY_INBOX", ROOT / "private-courses" / "inbox"))
VALIDATOR = Path(__file__).resolve().parent / "validate.js"

app = FastAPI(title="Fairway Atelier local API")


@app.middleware("http")
async def guard(request: Request, call_next):
    # 他の Web サイトのページから書き込まれないように、書き込みは同じ画面からの JSON だけにする。
    if request.method not in ("GET", "HEAD"):
        origin = request.headers.get("origin")
        if origin and origin != f"http://{request.headers.get('host')}":
            return JSONResponse({"detail": "別のサイトからは書き込めません。"}, status_code=403)
        if not request.headers.get("content-type", "").startswith("application/json"):
            return JSONResponse({"detail": "Content-Type は application/json です。"}, status_code=415)
    response = await call_next(request)
    # 直した画面が、古いキャッシュのまま動かないようにする。
    response.headers["Cache-Control"] = "no-cache"
    return response


app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


class Point(BaseModel):
    id: str = Field(max_length=80)


class EditRequest(BaseModel):
    courseTitle: str = Field(min_length=1, max_length=80)
    holeNumber: int = Field(ge=1, le=36)
    route: list[Point] = Field(max_length=100)
    markers: list[Point] = Field(default=[], max_length=100)
    text: str = Field(min_length=1, max_length=100_000)


class Status(BaseModel):
    state: Literal["applied", "failed"]
    message: str = Field(default="", max_length=2000)


def now() -> str:
    return datetime.now().astimezone().isoformat(timespec="milliseconds")


def path_of(request_id: str) -> Path:
    if not re.fullmatch(r"\d{8}-\d{6}-h\d{2}-[0-9a-f]{6}", request_id):
        raise HTTPException(404, "依頼が見つかりません。")
    return INBOX / f"{request_id}.json"


def load(request_id: str) -> dict:
    try:
        return json.loads(path_of(request_id).read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise HTTPException(404, "依頼が見つかりません。") from None


def save(record: dict) -> None:
    INBOX.mkdir(parents=True, exist_ok=True)
    target = path_of(record["id"])
    temporary = target.with_suffix(".tmp")
    temporary.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(target)


def records() -> list[dict]:
    found = []
    for path in INBOX.glob("*.json"):
        try:
            found.append(json.loads(path.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            continue
    return sorted(found, key=lambda record: record["createdAt"], reverse=True)


@app.get("/api/health")
def health():
    return {"ok": True}


@app.post("/api/requests", status_code=201)
def create_request(body: EditRequest):
    request_id = f"{datetime.now():%Y%m%d-%H%M%S}-h{body.holeNumber:02d}-{secrets.token_hex(3)}"
    record = {"id": request_id, "createdAt": now(), "state": "pending", "message": "", "result": None, **body.model_dump()}
    save(record)
    return {"id": request_id}


@app.get("/api/requests")
def list_requests():
    keys = ("id", "createdAt", "courseTitle", "holeNumber", "state", "message")
    return {"requests": [{key: record[key] for key in keys} for record in records()]}


@app.get("/api/requests/latest")
def latest_request(course: str, hole: int):
    match = next((r for r in records() if r["courseTitle"] == course and r["holeNumber"] == hole), None)
    return {"request": match}


@app.get("/api/requests/{request_id}")
def get_request(request_id: str):
    return load(request_id)


@app.put("/api/requests/{request_id}/result")
def put_result(request_id: str, result: dict):
    record = load(request_id)
    checked = subprocess.run(
        ["node", str(VALIDATOR)],
        input=json.dumps({"result": result, "route": record["route"], "markers": record["markers"]}),
        capture_output=True, text=True, timeout=20,
    )
    if checked.returncode != 0:
        raise HTTPException(422, checked.stdout or "検査できませんでした。")
    record.update(result=result, state="answered", message="", answeredAt=now())
    save(record)
    return {"ok": True}


@app.post("/api/requests/{request_id}/status")
def set_status(request_id: str, body: Status):
    record = load(request_id)
    record.update(state=body.state, message=body.message, updatedAt=now())
    save(record)
    return {"ok": True}


app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="dist")
