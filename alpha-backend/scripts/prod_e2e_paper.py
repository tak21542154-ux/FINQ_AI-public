"""운영 E2E — 고객이 앱에서 밟는 길을 운영 서버에 그대로 밟는다. **실자금 0원.**

    체험 가입(데스크톱 첫 화면과 같은 `/api/auth/trial-signup`) → 로그인
    → 코인 모의 계좌 생성·시작 → 장 마감 뒤에도 엔진이 살아 있는가(e3e6183 운영 확인)
    → 시장가 매수·매도 체결 → 매매일지에 남았는가
    → 글로벌 선물 모의 계좌 → **숏(매도) 진입**·환매
    → 계좌 중지·삭제 → 고객 탈퇴(`DELETE /api/auth/me`) — QA 계정이 남지 않는다.

모든 계좌는 `is_mock=True` — 실거래소로 주문이 나가지 않는다(`unified_registry` 가
모의 코인을 `PaperCryptoBroker`, 모의 선물을 `PaperInstanceBroker` 로 보낸다).

실행: python scripts/prod_e2e_paper.py            (기본 https://api.krai.co.kr)
      E2E_BASE=http://127.0.0.1:8000 python scripts/prod_e2e_paper.py
종료 코드: 0 전부 통과 · 1 실패
"""
from __future__ import annotations

import os
import random
import string
import sys
import time

import httpx

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

BASE = os.getenv("E2E_BASE", "https://api.krai.co.kr").rstrip("/")
ENGINE_ALIVE_WAIT_SEC = int(os.getenv("E2E_ENGINE_WAIT", "20"))
results: list[tuple[str, bool, str]] = []


def record(step: str, ok: bool, detail: str = "") -> bool:
    print(("✅ PASS" if ok else "❌ FAIL"), "-", step, detail)
    results.append((step, ok, detail))
    return ok


def _short(resp: httpx.Response) -> str:
    try:
        body = resp.json()
    except Exception:  # noqa: BLE001
        return f"HTTP {resp.status_code} {resp.text[:160]}"
    detail = body.get("detail") if isinstance(body, dict) else None
    msg = body.get("message") if isinstance(body, dict) else None
    return f"HTTP {resp.status_code} {detail or msg or str(body)[:160]}"


def main() -> int:
    tag = "".join(random.choices(string.digits, k=6))
    username = f"qae2e{tag}"
    password = "Qa!" + "".join(random.choices(string.ascii_letters + string.digits, k=14))
    phone = f"010-9999-{tag[-4:]}"
    print(f"운영 E2E(모의) — {BASE} · QA 계정 {username}")

    c = httpx.Client(base_url=BASE, timeout=30)
    token = ""
    created: list[int] = []
    try:
        r = c.post("/api/auth/trial-signup", json={
            "full_name": "QA자동점검", "phone": phone, "username": username,
            "password": password, "email": f"{username}@finqai.test", "consent": True,
            "utm_source": "qa_e2e",
        })
        ok = r.status_code in (200, 201) and bool((r.json() or {}).get("access_token"))
        record("1.체험 가입", ok, "" if ok else _short(r))
        if not ok:
            return 1

        r = c.post("/api/auth/login", json={"username": username, "password": password})
        token = (r.json() or {}).get("access_token", "") if r.status_code == 200 else ""
        record("2.로그인", bool(token), "" if token else _short(r))
        if not token:
            return 1
        c.headers["Authorization"] = f"Bearer {token}"

        # ── 코인 모의 ────────────────────────────────────────────────────
        r = c.post("/api/instances", json={
            "name": "QA코인모의", "broker_type": "upbit", "asset_class": "crypto",
            "is_mock": True, "account_no": "", "api_key": "", "api_secret": "",
        })
        coin_id = (r.json() or {}).get("id") if r.status_code == 201 else None
        record("3.코인 모의 계좌 생성", bool(coin_id), f"#{coin_id}" if coin_id else _short(r))
        if not coin_id:
            return 1
        created.append(coin_id)

        r = c.post(f"/api/instances/{coin_id}/start")
        record("4.코인 계좌 시작", r.status_code == 200 and (r.json() or {}).get("status") == "started", _short(r))

        r = c.get("/api/instances/engine-window")
        w = r.json() if r.status_code == 200 else {}
        record("5.장 시간 경고가 코인 계좌에 안 뜬다", r.status_code == 200 and not w.get("note"),
               f"note={w.get('note')!r}")

        time.sleep(ENGINE_ALIVE_WAIT_SEC)
        r = c.get(f"/api/instances/{coin_id}")
        d = r.json() if r.status_code == 200 else {}
        rs = d.get("runtime_status")
        rs_state = rs.get("status") if isinstance(rs, dict) else rs
        running = d.get("status") == "running" and str(rs_state or "").lower() == "running"
        record(f"6.{ENGINE_ALIVE_WAIT_SEC}초 뒤에도 엔진 가동(장 마감 자동종료 없음)", running,
               f"status={d.get('status')} runtime={rs_state!r} stop_notice={d.get('stop_notice')!r}")

        r = c.post(f"/api/instances/{coin_id}/order", json={
            "side": "buy", "symbol": "BTC", "quantity": 0.0001, "order_type": "market"})
        b = r.json() if r.status_code == 200 else {}
        record("7.코인 시장가 매수 체결", bool(b.get("ok")) and float(b.get("filled") or 0) > 0,
               f"filled={b.get('filled')} @ {b.get('filled_price')}" if b.get("ok") else (b.get("message") or _short(r)))

        r = c.post(f"/api/instances/{coin_id}/order", json={
            "side": "sell", "symbol": "BTC", "quantity": 0.0001, "order_type": "market"})
        s = r.json() if r.status_code == 200 else {}
        record("8.코인 시장가 매도 체결", bool(s.get("ok")) and float(s.get("filled") or 0) > 0,
               f"filled={s.get('filled')} @ {s.get('filled_price')}" if s.get("ok") else (s.get("message") or _short(r)))

        time.sleep(2)
        r = c.get("/api/trade-logs", params={"limit": 50})
        logs = r.json() if r.status_code == 200 else {}
        items = logs.get("items", logs if isinstance(logs, list) else [])
        sides = {str(i.get("side", "")).lower() for i in items if "BTC" in str(i.get("symbol", "")).upper()}
        record("9.수동 주문이 매매일지에 남았다", r.status_code == 200 and {"buy", "sell"} <= sides,
               f"BTC 기록 {len([i for i in items if 'BTC' in str(i.get('symbol', '')).upper()])}건 sides={sorted(sides)}"
               if r.status_code == 200 else _short(r))

        # ── 글로벌 선물 모의 — 숏 ────────────────────────────────────────
        r = c.post("/api/instances", json={
            "name": "QA선물모의", "broker_type": "mock", "asset_class": "futures",
            "is_mock": True, "account_no": "", "api_key": "", "api_secret": "",
        })
        fut_id = (r.json() or {}).get("id") if r.status_code == 201 else None
        record("10.선물 모의 계좌 생성", bool(fut_id), f"#{fut_id}" if fut_id else _short(r))
        if fut_id:
            created.append(fut_id)
            c.post(f"/api/instances/{fut_id}/start")
            r = c.post(f"/api/instances/{fut_id}/order", json={
                "side": "sell", "symbol": "BTCUSDT", "quantity": 0.001, "order_type": "market"})
            o = r.json() if r.status_code == 200 else {}
            record("11.선물 숏(매도) 진입 체결", bool(o.get("ok")) and float(o.get("filled") or 0) > 0,
                   f"filled={o.get('filled')} @ {o.get('filled_price')}" if o.get("ok") else (o.get("message") or _short(r)))
            r = c.post(f"/api/instances/{fut_id}/order", json={
                "side": "buy", "symbol": "BTCUSDT", "quantity": 0.001, "order_type": "market"})
            o = r.json() if r.status_code == 200 else {}
            record("12.선물 숏 환매(매수) 체결", bool(o.get("ok")) and float(o.get("filled") or 0) > 0,
                   f"filled={o.get('filled')} @ {o.get('filled_price')}" if o.get("ok") else (o.get("message") or _short(r)))
    finally:
        if token:
            for iid in created:
                try:
                    c.post(f"/api/instances/{iid}/stop")
                    c.delete(f"/api/instances/{iid}")
                except Exception:  # noqa: BLE001
                    pass
            try:
                r = c.request("DELETE", "/api/auth/me", json={"password": password})
                record("13.QA 계정 탈퇴(정리)", r.status_code == 200, "" if r.status_code == 200 else _short(r))
                r2 = httpx.post(f"{BASE}/api/auth/login", json={"username": username, "password": password}, timeout=30)
                record("14.탈퇴 뒤 로그인 차단", r2.status_code in (400, 401, 403), f"HTTP {r2.status_code}")
            except Exception as e:  # noqa: BLE001
                record("13.QA 계정 탈퇴(정리)", False, f"{type(e).__name__}: {e} — ★{username} 수동 정리 필요★")
        c.close()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\nRESULT: {passed}/{len(results)} PASS")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
