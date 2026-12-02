"""KIS (한국투자증권) Open API 기반 실시간 시세/호가 Bridge.

기존 bridge_server.py 가 키움 OpenAPI+ (32-bit Python + OCX) 기반인 반면,
이 모듈은 KIS Open API 의 WebSocket 으로 실시간 데이터를 받아
**같은 출력 포맷**으로 ws://localhost:5001 에 broadcast 한다.

따라서 알파시스템 EXE / 웹 트레이딩 / 어드민이 아무런 코드 변경 없이
이 bridge에 연결하면 진짜 한국 주식 호가창이 실시간으로 변동한다.

사전 준비:
  1. https://apiportal.koreainvestment.com/ 에서 회원가입 (5분)
  2. 마이페이지 → API 신청 → APP_KEY / APP_SECRET 발급
  3. 모의투자(--mock) 또는 실전 계정 둘 다 동일하게 동작

사용법:
  set KIS_APP_KEY=...
  set KIS_APP_SECRET=...
  python kis_realtime_bridge.py --codes 005930,000660,035720
  python kis_realtime_bridge.py --codes 005930 --mock        # 모의투자
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
from typing import Any, Dict, List, Optional, Set

# Windows cp949 콘솔에서 Unicode 박스문자 UnicodeEncodeError 회피
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

import httpx
import websockets


# ─── 설정 ────────────────────────────────────────────────────────────────────

REAL_REST = "https://openapi.koreainvestment.com:9443"
MOCK_REST = "https://openapivts.koreainvestment.com:29443"
REAL_WS   = "ws://ops.koreainvestment.com:21000"
MOCK_WS   = "ws://ops.koreainvestment.com:31000"

WS_BRIDGE_PORT = 5001  # 알파시스템 EXE 가 연결하는 포트


# ─── 출력 포맷 헬퍼 ──────────────────────────────────────────────────────────

_quote_cache: Dict[str, Dict[str, Any]] = {}
_orderbook_cache: Dict[str, Dict[str, Any]] = {}
_clients: Set[Any] = set()


def ts() -> str:
    return time.strftime("%H:%M:%S")


async def broadcast(payload: dict) -> None:
    """알파시스템 EXE/웹에 동일 포맷으로 push."""
    msg = json.dumps(payload, ensure_ascii=False)
    dead = []
    for ws in list(_clients):
        try:
            await ws.send(msg)
        except Exception:
            dead.append(ws)
    for ws in dead:
        _clients.discard(ws)


# ─── KIS REST: approval_key 발급 ─────────────────────────────────────────────

async def fetch_approval_key(rest_url: str, app_key: str, app_secret: str) -> str:
    """WebSocket 접속용 approval_key 발급."""
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.post(
            f"{rest_url}/oauth2/Approval",
            json={
                "grant_type": "client_credentials",
                "appkey": app_key,
                "secretkey": app_secret,
            },
            headers={"content-type": "application/json; charset=utf-8"},
        )
        resp.raise_for_status()
        data = resp.json()
        key = data.get("approval_key", "")
        if not key:
            raise RuntimeError(f"approval_key 발급 실패: {data}")
        return key


# ─── KIS WebSocket 메시지 처리 ──────────────────────────────────────────────

def _parse_int(s: str, default: int = 0) -> int:
    try:
        return int(float(s.strip()))
    except Exception:
        return default


def _parse_float(s: str, default: float = 0.0) -> float:
    try:
        return float(s.strip())
    except Exception:
        return default


def parse_quote_message(body: str) -> Optional[Dict[str, Any]]:
    """H0STCNT0 — 실시간 체결가.

    KIS 응답: 0|H0STCNT0|001|MKSC_SHRN_ISCD^STCK_CNTG_HOUR^STCK_PRPR^...
    body 는 ^ 로 구분된 필드 문자열.
    """
    fields = body.split("^")
    if len(fields) < 14:
        return None
    return {
        "code": fields[0],                       # 종목코드
        "name": "",                              # KIS 실시간엔 종목명 없음 (별도 조회)
        "price": _parse_int(fields[2]),          # 현재가
        "change": _parse_int(fields[4]),         # 전일대비
        "changeRate": _parse_float(fields[5]),   # 전일대비율
        "volume": _parse_int(fields[13]),        # 누적거래량
        "open": _parse_int(fields[7]),           # 시가
        "high": _parse_int(fields[8]),           # 고가
        "low": _parse_int(fields[9]),            # 저가
        "base": _parse_int(fields[2]) - _parse_int(fields[4]),  # 기준가 = 현재가 - 전일대비
    }


def parse_orderbook_message(body: str) -> Optional[Dict[str, Any]]:
    """H0STASP0 — 실시간 호가.

    필드 구조:
      0: mksc_shrn_iscd (종목코드)
      1: bsop_hour
      2: hour_cls_code
      3-12: askp1-10 (매도호가)
      13-22: bidp1-10 (매수호가)
      23-32: askp_rsqn1-10 (매도호가잔량)
      33-42: bidp_rsqn1-10 (매수호가잔량)
      ...
    """
    fields = body.split("^")
    if len(fields) < 43:
        return None
    code = fields[0]
    asks = []
    bids = []
    for i in range(10):
        ap = _parse_int(fields[3 + i])
        bp = _parse_int(fields[13 + i])
        av = _parse_int(fields[23 + i])
        bv = _parse_int(fields[33 + i])
        if ap > 0:
            asks.append({"price": ap, "volume": av})
        if bp > 0:
            bids.append({"price": bp, "volume": bv})
    return {
        "code": code,
        "asks": asks,
        "bids": bids,
        "currentPrice": bids[0]["price"] if bids else (asks[0]["price"] if asks else 0),
    }


# ─── KIS WebSocket 메인 루프 ─────────────────────────────────────────────────

async def kis_subscribe(ws, approval_key: str, tr_id: str, tr_key: str) -> None:
    """KIS 실시간 구독 메시지 송신."""
    msg = {
        "header": {
            "approval_key": approval_key,
            "custtype": "P",
            "tr_type": "1",
            "content-type": "utf-8",
        },
        "body": {"input": {"tr_id": tr_id, "tr_key": tr_key}},
    }
    await ws.send(json.dumps(msg, ensure_ascii=False))


async def run_kis_upstream(
    ws_url: str,
    approval_key: str,
    codes: List[str],
    log_each: bool = False,
) -> None:
    """KIS WebSocket 으로 실시간 시세/호가 수신 → 로컬 broadcast."""
    while True:
        try:
            print(f"[{ts()}] 🔌 KIS WS 연결 시도: {ws_url}")
            async with websockets.connect(ws_url, ping_interval=20, ping_timeout=20) as upstream:
                # 종목별로 시세 + 호가 구독
                for code in codes:
                    await kis_subscribe(upstream, approval_key, "H0STCNT0", code)
                    await kis_subscribe(upstream, approval_key, "H0STASP0", code)
                print(f"[{ts()}] ✅ KIS 구독: {len(codes)} 종목 — {','.join(codes)}")

                async for raw in upstream:
                    # KIS 메시지는 두 종류:
                    # 1. JSON 응답 (구독 확인, ping, error)
                    # 2. Pipe-delimited 실시간 데이터: "0|H0STCNT0|001|..."
                    if isinstance(raw, bytes):
                        raw = raw.decode("utf-8", errors="replace")

                    if raw.startswith("0|") or raw.startswith("1|"):
                        # 실시간 데이터
                        parts = raw.split("|", 3)
                        if len(parts) < 4:
                            continue
                        # parts[0] = "0"/"1" (압축 여부), parts[1] = tr_id, parts[2] = data_count, parts[3] = body
                        tr_id = parts[1]
                        # 다중 레코드는 ^^ 구분이 없고 하나로 옴 (체결은 1개씩, 호가는 1개씩)
                        body = parts[3]

                        if tr_id == "H0STCNT0":
                            quote = parse_quote_message(body)
                            if quote and quote["price"] > 0:
                                code = quote["code"]
                                _quote_cache[code] = quote
                                await broadcast({"type": "quote", "code": code, "data": quote})
                                if log_each:
                                    print(f"[{ts()}] 📈 {code} {quote['price']:,}원 ({quote['changeRate']:+.2f}%)")

                        elif tr_id == "H0STASP0":
                            ob = parse_orderbook_message(body)
                            if ob:
                                code = ob["code"]
                                ob_data = {
                                    "ok": True,
                                    "asks": ob["asks"],
                                    "bids": ob["bids"],
                                    "currentPrice": ob["currentPrice"],
                                }
                                _orderbook_cache[code] = ob_data
                                await broadcast({"type": "orderbook", "code": code, "data": ob_data})
                                if log_each:
                                    top_ask = ob["asks"][0] if ob["asks"] else None
                                    top_bid = ob["bids"][0] if ob["bids"] else None
                                    print(f"[{ts()}] 📊 {code} ask1={top_ask} bid1={top_bid}")
                    else:
                        # JSON 응답
                        try:
                            j = json.loads(raw)
                            header = j.get("header", {})
                            body = j.get("body", {})
                            tr_id = header.get("tr_id", "")
                            rt_cd = body.get("rt_cd", "")
                            msg1 = body.get("msg1", "")
                            if rt_cd == "0":
                                print(f"[{ts()}] [KIS] {tr_id}: {msg1}")
                            elif rt_cd:
                                print(f"[{ts()}] ⚠️  [KIS] {tr_id} rt_cd={rt_cd} {msg1}")
                        except Exception:
                            pass
        except Exception as exc:
            print(f"[{ts()}] ❌ KIS upstream 끊김 ({type(exc).__name__}: {exc}) — 5초 후 재연결")
            await asyncio.sleep(5)


# ─── 로컬 WebSocket 서버 (포트 5001) ─────────────────────────────────────────

async def local_handler(websocket, path: str = "/"):
    """알파시스템 EXE / 웹 트레이딩이 연결하는 로컬 WS 서버 핸들러."""
    _clients.add(websocket)
    print(f"[{ts()}] 🔌 client connect: {websocket.remote_address} (총 {len(_clients)}명)")

    # 연결 즉시 캐시 스냅샷 전송
    try:
        snapshot = {
            "type": "snapshot",
            "quotes": _quote_cache,
            "orderbooks": list(_orderbook_cache.keys()),
        }
        await websocket.send(json.dumps(snapshot, ensure_ascii=False))

        async for raw in websocket:
            try:
                msg = json.loads(raw)
                action = msg.get("action")
                if action == "ping":
                    await websocket.send(json.dumps({"type": "pong"}))
                elif action == "subscribe":
                    code = msg.get("code", "")
                    if code:
                        # 캐시된 최신 데이터 즉시 전송
                        if code in _quote_cache:
                            await websocket.send(json.dumps(
                                {"type": "quote", "code": code, "data": _quote_cache[code]},
                                ensure_ascii=False,
                            ))
                        if code in _orderbook_cache:
                            await websocket.send(json.dumps(
                                {"type": "orderbook", "code": code, "data": _orderbook_cache[code]},
                                ensure_ascii=False,
                            ))
                        await websocket.send(json.dumps({"type": "subscribed", "code": code}))
            except Exception:
                pass
    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        _clients.discard(websocket)
        print(f"[{ts()}] 🔌 client disconnect (남은 {len(_clients)}명)")


async def run_local_ws_server(port: int) -> None:
    async with websockets.serve(local_handler, "127.0.0.1", port):
        print(f"[{ts()}] 🟢 알파시스템 bridge: ws://127.0.0.1:{port}")
        await asyncio.Future()


# ─── 메인 ───────────────────────────────────────────────────────────────────

async def main_async(args) -> None:
    rest_url = MOCK_REST if args.mock else REAL_REST
    ws_url = MOCK_WS if args.mock else REAL_WS

    app_key = args.app_key or os.getenv("KIS_APP_KEY", "")
    app_secret = args.app_secret or os.getenv("KIS_APP_SECRET", "")

    if not app_key or not app_secret:
        print("❌ APP_KEY / APP_SECRET 미설정")
        print("   환경변수 KIS_APP_KEY / KIS_APP_SECRET 또는")
        print("   --app-key=... --app-secret=... 옵션을 사용하세요.")
        print("")
        print("   API 키 발급: https://apiportal.koreainvestment.com/")
        sys.exit(1)

    codes = [c.strip() for c in args.codes.split(",") if c.strip()]
    if not codes:
        print("❌ --codes 종목코드 1개 이상 필요 (예: --codes 005930,000660)")
        sys.exit(1)

    print("═" * 50)
    print("  α Alpha System — KIS Realtime Bridge")
    print(f"  모드: {'모의투자' if args.mock else '실전투자'}")
    print(f"  종목: {', '.join(codes)}")
    print(f"  로컬 WS: ws://127.0.0.1:{args.port}")
    print("═" * 50)

    print(f"[{ts()}] approval_key 발급 중...")
    try:
        approval_key = await fetch_approval_key(rest_url, app_key, app_secret)
    except Exception as exc:
        print(f"❌ approval_key 실패: {exc}")
        sys.exit(2)
    print(f"[{ts()}] ✅ approval_key 발급 OK")

    # 두 코루틴 병행: 로컬 WS 서버 + KIS upstream
    await asyncio.gather(
        run_local_ws_server(args.port),
        run_kis_upstream(ws_url, approval_key, codes, log_each=args.verbose),
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="KIS 실시간 데이터 → 알파시스템 bridge")
    parser.add_argument("--app-key", default="", help="KIS APP_KEY (또는 KIS_APP_KEY 환경변수)")
    parser.add_argument("--app-secret", default="", help="KIS APP_SECRET")
    parser.add_argument("--codes", default="005930,000660,035720,373220",
                        help="실시간 구독 종목코드 콤마 구분 (기본: 삼성전자, SK하이닉스, 카카오, LG에너지솔루션)")
    parser.add_argument("--mock", action="store_true", help="모의투자 사용 (기본: 실전)")
    parser.add_argument("--port", type=int, default=WS_BRIDGE_PORT, help="로컬 WS 포트 (기본 5001)")
    parser.add_argument("--verbose", action="store_true", help="각 데이터 한 줄씩 출력")
    args = parser.parse_args()

    try:
        asyncio.run(main_async(args))
    except KeyboardInterrupt:
        print("\n🛑 종료")


if __name__ == "__main__":
    main()
