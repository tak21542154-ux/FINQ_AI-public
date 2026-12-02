"""증권사 API 검증 엔드포인트 (어드민).

GET  /api/admin/brokers/kis/status        — 환경변수 + 토큰 발급 가능 여부
POST /api/admin/brokers/kis/test          — 실 API 호출 (잔고 조회) — 키 유효성 검증
POST /api/admin/brokers/kis/test-order    — 모의계좌(sandbox) 매수 테스트 (1주)

⚠ 모든 호출은 어드민 권한 필요. 실거래는 ScheduledStrategy 통해서만.
"""
from __future__ import annotations

import os
from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.deps import get_current_admin
from app.models.models import User

admin_router = APIRouter(prefix="/api/admin/brokers/kis", tags=["증권사 검증(어드민)"])
public_router = APIRouter(prefix="/api/brokers/kis", tags=["증권사 상태(공개)"])
instances_admin_router = APIRouter(
    prefix="/api/admin/brokers", tags=["증권사 인스턴스(어드민)"]
)


@instances_admin_router.get("/sessions", summary="활성 브로커 세션 목록 (어드민)")
def list_active_sessions(_: User = Depends(get_current_admin)):
    """현재 캐시된 모든 브로커 세션 — 토큰 만료 정보 포함."""
    from app.adapters.broker_registry import broker_registry
    from app.adapters.hantu_broker import HantuBroker

    sessions: list[dict] = []
    by_broker: dict[str, int] = {}
    for key, adapter in broker_registry._sessions.items():
        broker = key.split(":")[1] if ":" in key else "?"
        by_broker[broker] = by_broker.get(broker, 0) + 1
        info = {
            "key": key,
            "broker": broker,
            "connected": adapter.is_connected(),
        }
        if isinstance(adapter, HantuBroker):
            info.update(adapter.token_status())
        sessions.append(info)
    return {
        "total": len(sessions),
        "by_broker": by_broker,
        "sessions": sessions,
    }


@instances_admin_router.post(
    "/sessions/{user_id}/{broker_type}/{account_no}/refresh-token",
    summary="특정 세션 토큰 강제 재발급 (어드민)",
)
async def refresh_session_token(
    user_id: int, broker_type: str, account_no: str,
    _: User = Depends(get_current_admin),
):
    from app.adapters.broker_registry import broker_registry, _session_key
    from app.adapters.hantu_broker import HantuBroker
    key = _session_key(user_id, broker_type, account_no)
    adapter = broker_registry._sessions.get(key)
    if adapter is None:
        raise HTTPException(404, f"세션 미존재: {key}")
    if not isinstance(adapter, HantuBroker):
        raise HTTPException(400, "HantuBroker 가 아닌 세션 — 재발급 미지원")
    ok = await adapter._issue_token()
    if not ok:
        raise HTTPException(500, "토큰 재발급 실패")
    return {"refreshed": True, "token_status": adapter.token_status()}


@instances_admin_router.post("/kis-ws/start", summary="KIS WebSocket 시세 서비스 시작 (어드민)")
async def kis_ws_start(
    is_mock: bool = True,
    _: User = Depends(get_current_admin),
):
    from app.services.kis_websocket import init_kis_ws, get_kis_ws
    if get_kis_ws() is not None:
        svc = get_kis_ws()
        return {"already_running": True, "subscribed": list(svc.subscribed) if svc else []}
    ok = await init_kis_ws(is_mock=is_mock)
    return {"started": ok, "note": "approval_key 발급 + WS 연결 + 백그라운드 루프 시작"}


@instances_admin_router.post("/kis-ws/stop", summary="KIS WebSocket 시세 서비스 중지 (어드민)")
async def kis_ws_stop(_: User = Depends(get_current_admin)):
    from app.services.kis_websocket import shutdown_kis_ws
    await shutdown_kis_ws()
    return {"stopped": True}


@instances_admin_router.post("/kis-ws/subscribe/{symbol}",
                             summary="KIS WebSocket 종목 구독 (어드민)")
async def kis_ws_subscribe(symbol: str, _: User = Depends(get_current_admin)):
    from app.services.kis_websocket import get_kis_ws
    svc = get_kis_ws()
    if svc is None:
        raise HTTPException(400, "KIS WS 미시작 — /kis-ws/start 먼저 호출")
    ok = await svc.subscribe(symbol)
    return {"subscribed": ok, "all": list(svc.subscribed)}


@instances_admin_router.get("/kis-ws/status", summary="KIS WebSocket 상태 (어드민)")
def kis_ws_status(_: User = Depends(get_current_admin)):
    from app.services.kis_websocket import get_kis_ws
    svc = get_kis_ws()
    if svc is None:
        return {"running": False, "subscribed": []}
    return {
        "running": svc._running,
        "is_mock": svc.is_mock,
        "connected": svc._ws is not None,
        "subscribed": sorted(svc.subscribed),
        "listener_count": len(svc.listeners),
    }


@instances_admin_router.delete(
    "/sessions/{user_id}/{broker_type}/{account_no}",
    summary="특정 세션 강제 종료 (어드민)",
)
async def disconnect_session(
    user_id: int, broker_type: str, account_no: str,
    _: User = Depends(get_current_admin),
):
    from app.adapters.broker_registry import broker_registry, _session_key
    key = _session_key(user_id, broker_type, account_no)
    adapter = broker_registry._sessions.get(key)
    if adapter is None:
        raise HTTPException(404, f"세션 미존재: {key}")
    try:
        await adapter.disconnect()
    except Exception:
        pass
    broker_registry._sessions.pop(key, None)
    return {"disconnected": True, "key": key}


@instances_admin_router.get("/instances/{instance_id}/kis-status",
                            summary="특정 인스턴스의 KIS 연결 상태 (어드민)")
async def instance_kis_status(
    instance_id: int,
    _: User = Depends(get_current_admin),
):
    """인스턴스에 등록된 KIS 자격증명 + 현재 캐시된 연결 상태."""
    from app.db.database import SessionLocal
    from app.models.models import TradingInstance
    from app.services.instance_manager import _decrypt
    from app.adapters.broker_registry import broker_registry

    db = SessionLocal()
    try:
        inst = db.query(TradingInstance).filter(TradingInstance.id == instance_id).first()
        if not inst:
            raise HTTPException(404, "인스턴스 미존재")
        is_kis = (inst.broker_type or "").lower() in ("hantu", "kis", "koreainvestment", "korea")
        has_creds = bool(inst.api_key_enc and inst.api_secret_enc)
        adapter = None
        if is_kis and has_creds:
            adapter = broker_registry.get_adapter(
                user_id=inst.user_id,
                broker_type=inst.broker_type,
                account_no=inst.account_no or f"{inst.user_id}-default",
            )
        return {
            "instance_id": instance_id,
            "user_id": inst.user_id,
            "broker_type": inst.broker_type,
            "account_no_masked": (inst.account_no[:4] + "****" + inst.account_no[-2:]) if inst.account_no else None,
            "is_mock": inst.is_mock,
            "is_kis": is_kis,
            "credentials_stored": has_creds,
            "session_active": adapter is not None,
            "session_token_valid": adapter.is_connected() if adapter else False,
        }
    finally:
        db.close()


@public_router.get("/gate-status", summary="KIS 게이트 활성 여부 (공개)")
def kis_gate_status_public():
    """모바일/공개용 — 키 마스킹된 상태만 반환. 잔고 등 민감 정보 ✗."""
    env = _check_env()
    configured = env["KIS_APP_KEY"] and env["KIS_APP_SECRET"] and env["KIS_ACCOUNT_NO"]
    return {
        "configured": configured,
        "mode": "mock" if env["KIS_USE_MOCK"].lower() != "false" else "live",
        # 주문용과 별개로 **시세용**이 있는지 — 국내 실시간 시세·호가의 전제다.
        "quote": _quote_status(),
        "note": (
            "활성화 시 ScheduledStrategy 가 실 broker API 로 라우팅됩니다."
            if configured else "미설정 — 백엔드에서 어드민이 등록 필요."
        ),
    }


def _quote_status() -> dict:
    """시세 전용 자격증명 상태 — **값은 담지 않는다**, 있는지와 어느 이름인지만.

    ★왜 따로 있나★ 위 `_check_env` 는 주문용(KIS_APP_KEY + ACCOUNT_NO)을 본다.
    시세 조회는 계좌번호가 필요 없고 KIS_REAL_APP_KEY_A 같은 다른 이름으로도
    동작한다(폴백 체인). 그래서 주문용이 '미설정' 이어도 시세는 될 수 있고,
    반대도 된다. 국내 실시간 시세·10호가가 살아 있는지는 이쪽이 결정한다.

    운영에 무엇이 설정돼 있는지 밖에서 확인할 방법이 없어 배포 후 매번
    추측해야 했다 — 그 추측을 없앤다.
    """
    from app.adapters.hantu_broker import _quote_credentials

    key, secret, use_mock, label = _quote_credentials()
    ok = bool(key and secret)
    return {
        "configured": ok,
        # 값이 아니라 **어느 환경변수 이름이 쓰였는지**. 값은 절대 담지 않는다.
        "source": label or None,
        "domain": ("mock" if use_mock else "live") if ok else None,
        # ★«키가 있다» 와 «동작한다» 는 다른 말이다(§178)★ 종전에는 키가 있으면
        #   「국내 실시간 현재가·10호가가 동작합니다」라고 단정했다. 그런데 이 함수는
        #   키가 있는지만 볼 뿐 **한 번도 조회해 보지 않는다.**
        #   2026-09-17 09:04 장중 실측에서 실제로 어긋났다 — 이 진단은 「동작합니다」
        #   라고 했지만 폰 시세 탭의 호가는 비어 있었다(호가 라우트가 키움 브릿지에서만
        #   가져오고 있었고, 운영은 AWS 라 브릿지가 없다). 그 사이 나(레인)는 이
        #   문장을 근거로 「호가는 된다」고 보고까지 했다 — 진단이 거짓이면 그 위에
        #   쌓은 판단이 전부 틀어진다.
        "note": (
            "시세 전용 키가 설정돼 있습니다(현재가 조회에 쓰입니다). "
            "★호가가 실제로 오는지는 이 응답으로 알 수 없습니다★ — 키 유무만 본 것이고 "
            "조회해 본 것이 아닙니다. 호가는 `GET /api/market/orderbook/{code}` 의 "
            "`orderbook_source`·`orderbook_notice` 로 확인하세요."
            if ok else
            "미설정 — 국내 시세가 FDR 일봉(지연)으로만 오고 호가는 비어 있습니다. "
            "KIS_APP_KEY/KIS_APP_SECRET 또는 KIS_REAL_APP_KEY_A/_SECRET_A 설정 필요."
        ),
    }


def _check_env() -> dict:
    return {
        "KIS_APP_KEY": bool(os.getenv("KIS_APP_KEY")),
        "KIS_APP_SECRET": bool(os.getenv("KIS_APP_SECRET")),
        "KIS_ACCOUNT_NO": bool(os.getenv("KIS_ACCOUNT_NO")),
        "KIS_USE_MOCK": os.getenv("KIS_USE_MOCK", "true"),
    }


@admin_router.get("/status", summary="한투 KIS API 환경 상태")
def kis_status(_: User = Depends(get_current_admin)):
    env = _check_env()
    all_set = env["KIS_APP_KEY"] and env["KIS_APP_SECRET"] and env["KIS_ACCOUNT_NO"]
    return {
        "configured": all_set,
        "env": env,
        "quote": _quote_status(),
        "mode": "mock (모의투자)" if env["KIS_USE_MOCK"].lower() != "false" else "live (실전)",
        "note": (
            "환경변수 누락 시 .env 에 KIS_APP_KEY / KIS_APP_SECRET / KIS_ACCOUNT_NO 추가 후 재시작. "
            "발급: https://apiportal.koreainvestment.com/"
        ),
    }


@admin_router.post("/test", summary="한투 KIS — 토큰 발급 + 잔고 조회 (어드민)")
async def kis_test(_: User = Depends(get_current_admin)):
    """OAuth 토큰 발급 후 잔고 조회 호출 — 키 유효성 + 계좌번호 확인."""
    env = _check_env()
    if not (env["KIS_APP_KEY"] and env["KIS_APP_SECRET"] and env["KIS_ACCOUNT_NO"]):
        raise HTTPException(400, "환경변수 미설정 — /status 확인")

    use_mock = os.getenv("KIS_USE_MOCK", "true").lower() != "false"
    try:
        from app.adapters.hantu_broker import HantuBroker
    except ImportError as e:
        raise HTTPException(500, f"HantuBroker import 실패: {e}")

    broker = HantuBroker(is_mock=use_mock)
    try:
        ok = await broker.connect(
            os.getenv("KIS_APP_KEY", ""),
            os.getenv("KIS_APP_SECRET", ""),
            os.getenv("KIS_ACCOUNT_NO", ""),
        )
        if not ok:
            raise HTTPException(401, "토큰 발급 실패 — 키/시크릿 확인")

        balance = await broker.get_balance()
        return {
            "connected": True,
            "mode": "mock" if use_mock else "live",
            "balance": {
                "total_asset": balance.total_asset,
                "available_cash": balance.available_cash,
                "stock_value": balance.stock_value,
                "total_pnl": balance.total_pnl,
            },
            "note": "✓ KIS API 호출 성공. 실거래 ScheduledStrategy 사용자 사전 동의 후만 가능.",
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"KIS API 호출 실패: {e}")
    finally:
        try:
            await broker.disconnect()
        except Exception:
            pass


@admin_router.post("/test-order", summary="한투 KIS — 모의계좌 1주 매수 테스트 (어드민)")
async def kis_test_order(
    code: str = Query("005930", description="종목코드 (기본 삼성전자)"),
    qty: int = Query(1, ge=1, le=10),
    _: User = Depends(get_current_admin),
):
    """모의계좌(sandbox) 에서 시장가 매수 1주 시뮬 — 실전 모드는 차단."""
    env = _check_env()
    if env["KIS_USE_MOCK"].lower() == "false":
        raise HTTPException(
            403,
            "실전 모드에서 직접 주문 차단 — 실거래는 ScheduledStrategy 사용자 사전 동의 경로만 허용",
        )
    if not (env["KIS_APP_KEY"] and env["KIS_APP_SECRET"] and env["KIS_ACCOUNT_NO"]):
        raise HTTPException(400, "환경변수 미설정")

    from app.adapters.hantu_broker import HantuBroker
    broker = HantuBroker(is_mock=True)
    try:
        await broker.connect(
            os.getenv("KIS_APP_KEY", ""),
            os.getenv("KIS_APP_SECRET", ""),
            os.getenv("KIS_ACCOUNT_NO", ""),
        )
        result = await broker.buy(code=code, qty=qty, price=0, order_type="시장가")
        return {
            "success": result.success,
            "order_no": result.order_no,
            "filled_qty": result.filled_qty,
            "message": result.message,
            "note": "✓ 모의계좌 매수 시뮬. 실 계좌엔 영향 없음.",
        }
    except Exception as e:
        raise HTTPException(500, f"주문 호출 실패: {e}")
    finally:
        try:
            await broker.disconnect()
        except Exception:
            pass
