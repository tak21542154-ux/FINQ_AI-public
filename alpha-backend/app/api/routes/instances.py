"""
멀티 인스턴스 API 라우터

GET    /api/instances              - 내 인스턴스 목록
POST   /api/instances              - 새 인스턴스 생성
GET    /api/instances/dashboard    - 통합 대시보드
GET    /api/instances/{id}         - 인스턴스 상세
PUT    /api/instances/{id}         - 인스턴스 수정
DELETE /api/instances/{id}         - 인스턴스 삭제
POST   /api/instances/{id}/start   - 시작
POST   /api/instances/{id}/stop    - 중지
POST   /api/instances/{id}/pause   - 일시정지
"""
import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.services.kis_account_no import (  # noqa: E402
    is_kis_openapi, kis_account_no_error, normalize_kis_account_no,
)
from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import (
    TradingInstance as TradingInstanceModel,
    InstanceStrategy as InstanceStrategyModel,
    ScheduledStrategy as ScheduledStrategyModel,
    User,
)
from app.services.broker_mock_result import (
    order_result_fill_price,
    order_result_filled_qty,
    order_result_not_sent,
)
from app.services.order_error_text import order_error_message
# ★자산군 이름은 «한 벌» 에게 묻는다★ 고객이 읽는 거절 사유에 내부 id
#   (`crypto`·`kr_options`…)를 그대로 적지 않기 위한 것이다 — PC·폰
#   `assetClassLabel.ts` 와 같은 일곱 글자다. 표를 여기 또 적으면 갈린다.
from app.services.asset_class_label import asset_class_label
from app.engine.scheduler import STOP_BUTTON
from app.services.instance_manager import (
    DELETE_STOP_FAILED_REASON,
    DELETE_STOP_UNKNOWN_REASON,
    SNIPER_FAIL_AT_KEY,
    SNIPER_FAIL_REASON_KEY,
    START_FAIL_AT_KEY,
    START_FAIL_AUTO_KEY,
    START_FAIL_REASON_KEY,
    STOP_FAIL_AT_KEY,
    STOP_FAIL_REASON_KEY,
    SYSTEM_STOP_AT_KEY,
    SYSTEM_STOP_CANCELLED_KEY,
    SYSTEM_STOP_ENDED_AT_KEY,
    SYSTEM_STOP_FROM_KEY,
    SYSTEM_STOP_PAUSED_KEY,
    SYSTEM_STOP_REASON_KEY,
    instance_manager,
    instance_stop_notice,
)

from app.engine.scheduler import market_closed_pre_start_note

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/instances", tags=["멀티 인스턴스"])


# ── `config` 는 고객 칸과 서버 칸이 «한 딕셔너리» 를 나눠 쓴다 ─────────────────
# Why (2026-09-11 실측 · 조각 ㋐-4′ᵇ²ᵇ²): `PUT /api/instances/{id}` 는
# `if data.config is not None: inst.config = data.config` **한 줄**이었다. 부분
# 병합이 아니라 **통째 치환**이다. 그런데 이 컬럼에는 고객이 적은 값만 있는 게
# 아니라 **서버가 사실로 남긴 경고** 가 같이 산다:
#   · `system_stopped_*`      — 서버가 대신 멈췄다는 정정 기록
#   · `start_failed_*`        — 켜다 실패(자동 시작이면 고객은 누른 적조차 없다)
#   · `stop_failed_*`         — [정지] 했는데 엔진이 안 끊겼다(주문이 나갔을 수 있다)
#   · `sniper_stop_failed_*`  — 계좌는 멈췄는데 **코인 봇이 실계좌에서 계속 돈다**
#   · `mock_state`            — 모의투자 잔고·보유·스냅샷(고객의 연습 기록 그 자체)
# 즉 이름 하나 바꾸면서 `config` 를 같이 보내면 ⑴ 실계좌에서 봇이 도는 중이라는
# **경고가 소리 없이 사라지고**(§178 가짜 성공 — `account_no` 가 빈 문자열로 덮이던
# 조각 ㋿¹²⁵ 와 같은 꼴), ⑵ 모의투자 기록이 통째로 날아간다.
# 반대 방향도 같이 막는다 — 고객이 `sniper_stop_failed_at` 을 **적어 보내** 있지도
# 않은 경고를 만들거나, `mock_state` 로 모의 잔고를 지어낼 수 있으면 안 된다.
#
# 그래서 이 라우트의 `config` 는 이렇게 다룬다:
#   ① **병합** 한다(치환이 아니다). 안 보낸 키는 지워지지 않는다 — 데스크톱이
#      `backend.ts` 주석에 적어 둔 «부분 갱신» 계약을 `config` 만 어기고 있었다.
#   ② 값이 `null` 인 키는 **지운다**(RFC 7386 식) — 병합만 하면 고객이 자기가 적은
#      키를 영영 못 지운다.
#   ③ 아래 서버 칸은 **말없이 무시하지 않고 400 으로 거절** 한다. 조용히 건너뛰면
#      고객은 반영된 줄 알고, 서버는 안 바꾼 상태다(자산군 검사와 같은 원칙).
MOCK_STATE_KEY = "mock_state"

SERVER_OWNED_CONFIG_KEYS = frozenset({
    SYSTEM_STOP_AT_KEY,
    SYSTEM_STOP_FROM_KEY,
    SYSTEM_STOP_PAUSED_KEY,
    SYSTEM_STOP_REASON_KEY,
    SYSTEM_STOP_CANCELLED_KEY,
    SYSTEM_STOP_ENDED_AT_KEY,
    START_FAIL_AT_KEY,
    START_FAIL_REASON_KEY,
    START_FAIL_AUTO_KEY,
    STOP_FAIL_AT_KEY,
    STOP_FAIL_REASON_KEY,
    SNIPER_FAIL_AT_KEY,
    SNIPER_FAIL_REASON_KEY,
    MOCK_STATE_KEY,
})

ASSET_CLASS_RUNNING_DETAIL = (
    "가동중인 계좌는 자산군을 바꿀 수 없습니다(현재 {current} → {wanted}). "
    f"{STOP_BUTTON} 한 뒤 바꿔 주세요. 도는 매매 엔진은 시작할 때 정한 자산군으로 "
    "증권사·거래소에 붙어 있어, 지금 바꾸면 화면만 바뀌고 주문은 옛 자산군으로 나갑니다."
)

CONFIG_SERVER_OWNED_DETAIL = (
    "다음 항목은 서버가 기록하는 값이라 수정할 수 없습니다: {keys}. "
    "매매 엔진이 남긴 정지·실패 기록과 모의투자 잔고이며, 지우거나 만들어 넣으면 "
    "화면의 경고가 사실과 달라집니다."
)


def _merge_instance_config(
    current: Optional[Dict[str, Any]], patch: Dict[str, Any]
) -> Dict[str, Any]:
    """저장된 `config` 위에 고객이 보낸 것만 얹는다. `None` 인 키는 지운다.

    ★서버 칸이 들어오면 부르기 전에 거절한다★ 여기서는 걸러 내지 않는다 —
    조용히 버리면 고객은 바꿨다고 믿는다.
    """
    merged = dict(current or {})
    for key, value in patch.items():
        if value is None:
            merged.pop(key, None)
        else:
            merged[key] = value
    return merged


# ── Pydantic 스키마 ────────────────────────────────────────────────────────

class InstanceCreateRequest(BaseModel):
    name: str
    broker_type: str          # kiwoom / hantu / upbit / bithumb / binance / mock / etc
    account_no: str
    api_key: str = ""
    api_secret: str = ""
    is_mock: bool = True
    asset_class: Optional[str] = None  # v9: stock | crypto | futures (미지정시 broker_type 으로 추론)
    # v15 (2026-05-20) — 연결 방식. 국내주식만 ocx 선택 가능, 해외/코인은 openapi 강제
    connection_type: str = "openapi"   # "openapi" | "ocx"
    config: Optional[Dict[str, Any]] = None


class InstanceUpdateRequest(BaseModel):
    name: Optional[str] = None
    asset_class: Optional[str] = None
    config: Optional[Dict[str, Any]] = None
    api_key: Optional[str] = None
    api_secret: Optional[str] = None
    auto_start: Optional[bool] = None  # v16 — 자동 시작 토글
    # 2026-09-04 조각 ㋿¹²⁵ — 데스크톱이 브리지에서 읽어 낸 **실제 로그인 계좌번호**를
    # 여기로 남긴다. 계좌 추가 화면(`InstanceAddModal`)이 계좌번호를 아예 받지 않아
    # (회장님 지시로 입력칸 제거) 인스턴스는 `account_no=""` 로 만들어지고, 그래서
    # 주문 등록 확인창을 비롯한 고객 화면 여섯 곳이 「등록 계좌: 키움증권 (-)」 였다.
    # ★빈 값으로 지우지 않는다★ 아래 핸들러는 공백을 털어 **비지 않았을 때만** 대입한다.
    account_no: Optional[str] = None


class InstanceStrategyAssignRequest(BaseModel):
    strategy_id: int
    params: Optional[Dict[str, Any]] = None


class InstanceResponse(BaseModel):
    id: int
    name: str
    broker_type: str
    account_no: str
    is_mock: bool
    status: str
    config: Optional[Dict[str, Any]]
    created_at: Optional[str]
    runtime_status: Optional[str] = None
    # 서버가 '가동중' 을 '중지' 로 정정했을 때만 채워지는 한 줄. 없으면 빈 문자열.
    stop_notice: str = ""
    strategies: List[Dict[str, Any]] = []

    class Config:
        from_attributes = True


def _to_response(inst: TradingInstanceModel) -> dict:
    rt_status = instance_manager.get_runtime_status(inst.id)
    strategies = []
    for is_ in (inst.instance_strategies or []):
        strategies.append({
            "id": is_.id,
            "strategy_id": is_.strategy_id,
            "params": is_.params,
            "status": is_.status,
        })
    return {
        "id": inst.id,
        "name": inst.name,
        "broker_type": inst.broker_type,
        "asset_class": getattr(inst, "asset_class", None) or "stock",
        "connection_type": getattr(inst, "connection_type", None) or "openapi",
        "auto_start": bool(getattr(inst, "auto_start", False)),
        "account_no": inst.account_no,
        "is_mock": inst.is_mock,
        "status": inst.status,
        "config": inst.config,
        "created_at": inst.created_at.isoformat() if inst.created_at else None,
        "runtime_status": rt_status,
        # ★문구를 라우터에서 만들지 않는다★ 정정을 한 곳(instance_manager)이
        # 같은 한 벌로 말한다 — 안 그러면 배선이 늘 때마다 문장이 갈린다.
        # (서버 재시작 정정 + 시작 실패 — 둘 다 "내가 멈춘 게 아닌데" 에 답한다)
        # ★증권사가 키를 거절한 계좌도 이 한 줄로 말한다 (2026-10-04)★
        #   [시작] 토스트는 그 순간뿐이다 — 앱을 새로 열어 목록만 보는 고객에게
        #   그 사실이 닿는 자리가 0곳이었다. 문장은 여기서 짓지 않는다
        #   (`instance_manager.get_runtime_auth_note` — [시작] 과 같은 한 벌).
        #   위 넷 중 하나라도 있으면 그 문장이 그대로 이긴다(종전 0글자 바뀜).
        "stop_notice": instance_stop_notice(
            inst, instance_manager.get_runtime_auth_note(inst.id)
        ),
        "strategies": strategies,
    }


# ── 자산군 조합 게이트 (생성·수정이 같은 한 벌로 말한다) ──────────────────

# 인스턴스가 가질 수 있는 자산군. 여기 없는 값은 라우팅이 모르는 값이다.
# (2026-07 — us_stock/spot + kr_futures/kr_options 국내 선물옵션까지 허용)
VALID_ASSET_CLASSES = (
    "stock", "us_stock", "crypto", "spot", "futures", "kr_futures", "kr_options",
)


def _assert_asset_class_allowed(
    broker_type: str, asset_class: str, connection_type: str
) -> None:
    """(broker_type, asset_class, connection_type) 조합에 «닿을 곳» 이 있는지 본다.

    ★생성(POST)과 수정(PUT)이 반드시 같은 규칙으로 말해야 한다 (2026-09-10 · ㋐-4′ᵇ²ᵇ)★
      종전에는 이 검사가 `POST /api/instances` 안에만 인라인으로 있었고
      `PUT /api/instances/{id}` 는 `asset_class` 를 **검사 없이** 대입했다.
      그래서 생성이 거절하는 조합을 수정으로 만들 수 있었다 — 예를 들어
      국내주식 OCX 계좌를 만든 뒤 `asset_class` 만 `"crypto"` 로 바꾸면
      「OCX 연결은 국내주식만 가능합니다」 를 통과한 계좌가 생겼다.
      문구도 여기 한 곳에서만 짓는다 — 두 경로가 다른 이유를 대면 §178 위반이다.

    ★`broker_type` 은 여기서 보지 않아도 되는 이유★
      `InstanceUpdateRequest` 에 `broker_type` 필드가 **0건**이라 수정으로는
      증권사를 바꿀 수 없다(실측 2026-09-10). 따라서 `STOCK_NO_ENDPOINT`
      (삼성·미래에셋)는 생성에서만 걸면 충분하다. 여기에 더하면 **이미
      만들어져 있는** 그 계좌들이 이름조차 못 고치게 된다 — 몇 건인지
      모르는 채로 고객의 계좌를 잠그지 않는다(BACKLOG ㋐-4′ᵇ²ᵃ).
    """
    from app.adapters.unified_registry import UnifiedRegistry
    from app.services.order_adapter_reason import broker_display_name

    ct = (connection_type or "openapi").lower()
    ac = asset_class or "stock"
    bt = (broker_type or "").lower()

    if ct == "ocx" and ac != "stock":
        raise HTTPException(
            status_code=400,
            detail=(
                f"OCX 연결은 국내주식만 가능합니다. {asset_class_label(ac)} 자산군은 "
                f"OpenAPI 만 지원."
            ),
        )
    # ★어댑터 없는 해외주식 (2026-09-10)★
    #   이전엔 broker_type="ibkr"/"schwab"/"tdameritrade" 를 검사 없이 받아
    #   계좌가 생겼고, 라우팅이 그 키를 Alpaca 로 보냈다
    #   (UnifiedRegistry.US_STOCK_NO_ADAPTER 주석 참고).
    #   지금은 키를 받기 전에 여기서 이유를 밝히고 거절한다.
    if ac == "us_stock" and bt in UnifiedRegistry.US_STOCK_NO_ADAPTER:
        raise HTTPException(
            status_code=400,
            detail=(
                f"{broker_display_name(broker_type)} 계좌는 만들 수 없습니다 — "
                f"아직 연동되지 않은 해외 증권사입니다. 현재 해외주식은 Alpaca 또는 "
                f"한국투자증권(해외주식) 으로 연결할 수 있습니다."
            ),
        )


# ── 엔드포인트 ─────────────────────────────────────────────────────────────

@router.get("", summary="내 인스턴스 목록")
def list_instances(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    instances = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.user_id == current_user.id
    ).order_by(TradingInstanceModel.created_at.desc()).all()
    # 백엔드 재시작으로 런타임이 사라진 인스턴스를 '가동중' 이라고 말하지 않는다.
    instance_manager.reconcile_dead_runtimes(db, instances)
    return [_to_response(i) for i in instances]


@router.post("", summary="새 인스턴스 생성", status_code=status.HTTP_201_CREATED)
def create_instance(
    data: InstanceCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        # v15 — connection_type 검증: 국내주식 외 자산군은 ocx 거부
        ct = (data.connection_type or "openapi").lower()
        if ct not in ("openapi", "ocx"):
            raise HTTPException(status_code=400, detail=f"connection_type 은 'openapi' 또는 'ocx'.")
        # ★두 방식이 모두 벽인 국내주식 증권사는 계좌를 만들지 못하게 막는다 (2026-09-10)★
        #   삼성증권·미래에셋 — 앱키(OpenAPI) 주소는 이름 조회 실패이고, 남은
        #   HTS 로그인(OCX) 은 키움 OpenAPI+ 컨트롤 한 벌로만 열린다
        #   (UnifiedRegistry.STOCK_NO_ENDPOINT 주석에 실측 근거).
        #   PC·폰 화면은 이미 막았지만 옛 버전 앱과 API 직접 호출이 남아 있었다.
        #   ★asset_class 로 걸지 않는다★ 별칭 "miraeasset" 은 STOCK_BROKERS 에 없어
        #   asset_class_for 가 "unknown" 을 돌려준다 — broker_type 으로 직접 본다.
        #   ★아래 자산군 검사보다 «먼저» 건다★ 그렇지 않으면 그 별칭이 OCX 검사에
        #   먼저 걸려 고객이 「unknown 자산군은 OpenAPI 만 지원」 이라는 엉뚱한
        #   이유를 읽는다 — 막히는 것은 같아도 사유가 거짓이 된다(§178).
        from app.adapters.unified_registry import UnifiedRegistry as _UR
        # ★사유 넷이 «같은 이름표» 를 쓴다★ 주문이 막힐 때 쓰는 그 한 벌을 그대로
        #   읽는다(`order_adapter_reason.broker_display_name`) — 여기에 표를 다시
        #   적으면 이름이 또 갈린다(2026-10-01).
        from app.services.order_adapter_reason import (
            broker_display_name as _display_broker,
        )
        _bt_stock = (data.broker_type or "").lower()
        if _bt_stock in _UR.STOCK_NO_ENDPOINT:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"{_display_broker(data.broker_type)} 계좌는 만들 수 없습니다 — "
                    f"아직 연동되지 않았습니다. 앱키(OpenAPI) 는 증권사 접속 주소가 "
                    f"실재하지 않아 막혀 있고, 남은 HTS 로그인(OCX) 은 키움 OpenAPI+ 에만 붙습니다"
                    f"(어느 증권사를 고르셨는지가 그 경로에는 전달되지 않습니다). "
                    f"국내주식은 키움증권 등 다른 증권사로 연결할 수 있습니다."
                ),
            )

        # 자산군 결정 (자동 추론 또는 명시값)
        ac = data.asset_class
        if not ac:
            try:
                from app.adapters.unified_registry import UnifiedRegistry
                ac = UnifiedRegistry.asset_class_for(data.broker_type)
            except Exception:
                ac = "stock"
        # ★붙을 어댑터가 «아예 없는» 증권사도 키를 받기 전에 막는다 (2026-09-13 · BACKLOG ㋐-2ᵃ⁵)★
        #   위 두 게이트(STOCK_NO_ENDPOINT · US_STOCK_NO_ADAPTER)는 «표에 이름은 있는데»
        #   닿을 곳이 없는 자리를 막는다. 그런데 **표 어디에도 이름이 없는** id 는
        #   그대로 201 로 만들어졌다 — 유안타증권(`yuanta`)·KB증권(`kb`)·넥스트레이드(`nxt`).
        #   ★실측(2026-09-13) — 추측 0건★
        #     · `broker_registry.BROKER_MAP` · `STOCK_BROKERS` · `BRIDGE_OCX_BROKERS` ·
        #       `US_STOCK_BROKERS` 전부 0건 → `create_adapter('yuanta')` 는 ValueError 다.
        #     · 백엔드는 이미 그 사실을 **안다** — `adapter_missing()` 이 이 셋에 True 를
        #       돌려줘 어드민은 「매매 안 됨」, 시작은 `NO_ADAPTER_NOTE` 로 실패를 말한다.
        #       **만드는 자리만 아무 말이 없었다.**
        #     · PC·폰 화면은 2026-09-06 에 막았다(`brokerSupport.ts`). 그러나 그것은
        #       데스크톱 **1.0.35** 이고 배포된 것은 **1.0.34**(2026-08-24)다 —
        #       지금 고객이 쓰는 앱에는 유안타·KB 가 **고를 수 있는 채로 떠 있다.**
        #   ★판정을 새로 만들지 않는다★ 이름을 여기 하드코딩하면 어댑터가 생기는 날
        #   거짓말이 된다. 실행 경로·어드민이 보는 그 판정(`adapter_missing`)을 그대로 읽는다.
        #   ★사유를 뭉뚱그리지 않는다(§178)★ `nxt` 는 「아직 연동 안 된 증권사」가 아니라
        #   **거래소**다(`app/core/venues.py` VENUES). 「연동되면 열립니다」라고 말하면
        #   영영 오지 않을 것을 기다리게 한다 — 화면(`brokerSupport.ts`)이 이미 갈라 말하는
        #   그대로 두 문장으로 갈라 적는다.
        #   ★`_assert_asset_class_allowed` «앞»에 세운다★ 뒤에 두면 connection_type="ocx"
        #   일 때 OCX 검사가 먼저 걸려 고객이 「unknown 자산군은 OpenAPI 만 지원」 이라는
        #   엉뚱한 이유를 읽는다(실측 — 테스트로 재현했다). 막히는 것은 같아도 사유가
        #   거짓이 된다(§178). 위 STOCK_NO_ENDPOINT 게이트가 같은 이유로 앞에 서 있다.
        #   ★해외주식 셋(ibkr·schwab·td)은 비켜 준다★ `_assert_asset_class_allowed` 가
        #   그 셋 전용 문구를 갖고 있다 — 국내 전용인 「HTS 로그인(OCX)」 을 해외주식
        #   고객에게 읽히면 없는 방식을 두고 「그것도 안 됩니다」 라고 말하는 셈이다.
        from app.services.instance_admin_view import adapter_missing as _adapter_missing
        from app.core.venues import VENUES as _VENUES
        if (_bt_stock not in _UR.US_STOCK_NO_ADAPTER
                and _adapter_missing(data.broker_type, ac) is True):
            if _bt_stock in _VENUES:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"{_display_broker(data.broker_type)} 계좌는 만들 수 없습니다 — "
                        f"증권사가 아니라 대체거래소(ATS)입니다. "
                        f"계좌를 여는 곳이 아니라 주문이 체결되는 곳이라, 이 이름으로는 "
                        f"붙을 증권사가 없습니다. 키움증권·한국투자증권처럼 "
                        f"실제로 계좌가 있는 증권사로 등록해 주세요."
                    ),
                )
            raise HTTPException(
                status_code=400,
                detail=(
                    f"{_display_broker(data.broker_type)} 계좌는 만들 수 없습니다 — "
                    f"아직 연동되지 않았습니다. 등록해도 인스턴스가 시작되지 않고, 시세·잔고 조회와 주문이 "
                    f"한 건도 되지 않습니다. 앱키(OpenAPI)와 HTS 로그인(OCX) 두 방식 모두 "
                    f"해당됩니다. 키움증권 등 연동된 증권사로 등록해 주세요."
                ),
            )
        # ★수정(PUT)과 같은 한 벌로 본다★ 이 검사가 여기에만 있으면 수정 경로로
        #   돌아갈 수 있다(2026-09-10 · ㋐-4′ᵇ²ᵇ). `_assert_asset_class_allowed` 참고.
        _assert_asset_class_allowed(data.broker_type, ac, ct)
        # ★KIS 계좌번호 한 벌(2026-10-28)★ 숫자 10자리로 정규화·검증 — 빈 값을
        #   `{uid}-default` 로 메워 엉뚱한 계좌로 주문이 나가던 자리. 키 없는 로컬
        #   모의(연결 표시만)는 빈 값을 허용하되, 실전이거나 키를 넣었으면 필수.
        account_no = data.account_no or ""
        if is_kis_openapi(data.broker_type, ct):
            account_no = normalize_kis_account_no(account_no)
            _err = kis_account_no_error(
                account_no, required=(not data.is_mock) or bool(data.api_key))
            if _err:
                raise HTTPException(status_code=422, detail=_err)
        inst = instance_manager.create_instance(
            db=db,
            user_id=current_user.id,
            name=data.name,
            broker_type=data.broker_type,
            account_no=account_no,
            api_key=data.api_key,
            api_secret=data.api_secret,
            is_mock=data.is_mock,
            config=data.config or {},
            asset_class=data.asset_class,
            connection_type=ct,
        )
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    # v11: 온보딩 broker_added 기록 (첫 인스턴스 생성 시)
    try:
        from app.services.onboarding_service import record_step
        record_step(
            db,
            current_user.id,
            "broker_added",
            feature=data.broker_type,
            metadata={"asset_class": data.asset_class, "is_mock": data.is_mock},
        )
    except Exception:
        pass

    return _to_response(inst)


@router.get("/dashboard", summary="통합 대시보드 (전체 인스턴스 자산/수익 합산)")
async def get_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await instance_manager.get_dashboard(db, current_user.id)


@router.get("/fills/recent", summary="내 인스턴스 최근 체결 내역 (READ-ONLY)")
def get_recent_fills(
    since: Optional[str] = None,
    limit: int = 50,
    include_bot: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """서버 엔진(ScheduledStrategy)이 체결한 실제 매수/매도 체결을 since 이후로 반환.

    READ-ONLY: 주문/체결을 절대 생성하지 않는다. 이미 DB에 기록된
    ScheduledStrategy 의 진입(entry)·청산(exit) 체결 컬럼만 읽어서
    시각순으로 합쳐 반환한다. 프론트 체결 토스트(FillToast)가 폴링해
    '새 체결'만 우측 하단에 띄우는 용도.

    각 체결: {ts, symbol, symbol_name, asset_class, qty, price, side,
              instance_id, instance_name, is_mock, fill_id}
      - asset_class: 'stock'|'us_stock'|'crypto'|'spot'|'futures'|'kr_futures'|'kr_options'
        (화면이 수량 단위·가격 통화를 고르는 근거 — 없으면 코인 체결도 주 로 찍힌다)
      - side: 'buy'(매수) | 'sell'(매도)
      - is_mock: 그 계좌가 모의투자인지 (True/False). **모르면 None** —
        계좌를 못 찾았을 때 False(=실계좌)로 적으면 «실제로 돈이 나갔다» 는
        말이 된다. 보유 목록(`/api/account/holdings`)이 `is_mock` 을 함께 내는
        것과 같은 규약이다.
      - fill_id: 중복 방지용 고유 키 (예: 'entry-123' / 'exit-123')

    include_bot=True 이면 코인 봇(WILD_SNIPER)이 끝낸 사이클도 함께 반환한다
    (`sniper_bot_trades` — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ²). 기본값은 False 라 이 라우트를
    **이미 쓰던 곳**(체결 토스트 `FillToast`)은 한 줄도 달라지지 않는다.
      - fill_id 는 `bot-entry-…` / `bot-exit-…` 로 접두어가 갈린다 — 예약매매
        체결과 봇 체결의 id 가 겹쳐 «같은 체결» 로 뭉치지 않게 한다.
      - 봇 행은 **청산될 때 한 번에** 쓰인다(`wild_sniper._persist_trade`). 그래서
        진입 줄의 `ts`(entry_at)는 실제 진입 시각이지만 그 줄이 DB 에 생긴 것은
        청산 시각이다 — `since` 로 새 체결만 받는 곳에서 진입 줄이 뒤늦게 한 번에
        들어올 수 있다. 시각을 지어내지 않으려고 그대로 둔다(§178).
      - 봇은 롱만 잡는다(`_log_csv("close_filled", side="sell")` 한 곳뿐) —
        그래서 진입은 'buy', 청산은 'sell' 이다. 방향을 넘겨짚은 것이 아니다.

    since 파라미터(ISO8601)가 있으면 그 시각 '이후' 체결만 반환.
    가짜 금지 — 실제 체결 시각(entry_filled_at/exit_filled_at)이 있는 것만 포함.
    """
    # since 파싱 (ISO8601). 실패하면 무시(전체 최근분 반환).
    since_dt: Optional[datetime] = None
    if since:
        try:
            s = since.strip().replace("Z", "+00:00")
            since_dt = datetime.fromisoformat(s)
        except Exception:
            since_dt = None

    # 사용자 인스턴스 id → 이름 매핑 (체결에 인스턴스명 부여)
    insts = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.user_id == current_user.id
    ).all()
    name_by_id = {i.id: i.name for i in insts}
    # 체결이 «어느 계좌» 의 것인지 — 이름만으로는 실계좌와 모의계좌를 가를 수 없다.
    # 이름이 비슷한 두 계좌를 함께 쓰는 고객에게는 이름이 «돈이 나갔는가» 를
    # 말해 주지 못한다. 모르는 계좌는 None 으로 둔다(§178 — False 는 실계좌 단정).
    mock_by_id = {
        i.id: (None if i.is_mock is None else bool(i.is_mock)) for i in insts
    }
    # 봇 체결에는 자산군 컬럼이 없다(`SniperBotTrade`) — 그 계좌의 것을 쓴다.
    # 없으면 빈 문자열 그대로 둔다(화면이 심볼로 가른다 — `fillAssetClass`).
    ac_by_id = {i.id: (getattr(i, "asset_class", None) or "") for i in insts}

    # 본인 전략만 — entry 또는 exit 체결이 있는 것 (최근 등록순으로 넉넉히 조회)
    rows = db.query(ScheduledStrategyModel).filter(
        ScheduledStrategyModel.user_id == current_user.id,
    ).order_by(ScheduledStrategyModel.created_at.desc()).limit(500).all()

    def _aware(dt: Optional[datetime]) -> Optional[datetime]:
        """naive datetime 은 UTC 로 간주해 비교 가능하게 만든다."""
        if dt is None:
            return None
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)

    fills: List[Dict[str, Any]] = []
    for s in rows:
        inst_name = name_by_id.get(s.instance_id, "")
        inst_is_mock = mock_by_id.get(s.instance_id)
        # 진입 = 매수 체결
        entry_at = _aware(s.entry_filled_at)
        if entry_at and (s.entry_fill_qty or 0) > 0 and (s.entry_fill_price or 0) > 0:
            if since_dt is None or entry_at > since_dt:
                fills.append({
                    "fill_id": f"entry-{s.id}",
                    "ts": entry_at.isoformat(),
                    "symbol": s.symbol,
                    "symbol_name": s.symbol_name or "",
                    # 자산군 — 화면이 수량 단위(주/개/계약)와 가격 통화(원/$/pt)를
                    # 고르는 유일한 근거다. 없으면 토스트가 코인 체결에도 '주' 를 붙인다.
                    "asset_class": s.asset_class or "",
                    "qty": float(s.entry_fill_qty or 0),
                    "price": float(s.entry_fill_price or 0),
                    "side": "buy",
                    "instance_id": s.instance_id,
                    "instance_name": inst_name,
                    "is_mock": inst_is_mock,
                })
        # 청산 = 매도 체결
        exit_at = _aware(s.exit_filled_at)
        if exit_at and (s.exit_fill_price or 0) > 0:
            if since_dt is None or exit_at > since_dt:
                fills.append({
                    "fill_id": f"exit-{s.id}",
                    "ts": exit_at.isoformat(),
                    "symbol": s.symbol,
                    "symbol_name": s.symbol_name or "",
                    "asset_class": s.asset_class or "",
                    # ★이 회에 «실제로 판» 수량★ 엔진이 조각마다 더해 적는다
                    #   (`exit_fill_qty`). 분할매도·계단매도는 `entry_fill_qty` 가
                    #   0 까지 깎여 내려가 그 칸으로는 수량이 「—」 로만 떴다.
                    #   ★옛 행은 NULL 이다★ 그 회는 종전 규약(청산 수량 = 진입 수량)
                    #   그대로 적는다 — 없는 값을 지어내지 않는다(§178).
                    "qty": float(s.exit_fill_qty if s.exit_fill_qty is not None
                                 else (s.entry_fill_qty or 0)),
                    "price": float(s.exit_fill_price or 0),
                    "side": "sell",
                    "instance_id": s.instance_id,
                    "instance_name": inst_name,
                    "is_mock": inst_is_mock,
                })

    # ── 코인 봇(WILD_SNIPER) 사이클 — 부른 쪽이 달라고 한 회에만 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ²)
    #   ★없는 값을 만들지 않는다(§178)★ 시각·수량·가격이 «잰 값» 인 줄만 담는다.
    #   행은 청산 때 한 번에 쓰이므로 진입가 0 인 행(이상치)은 진입 줄을 안 낸다.
    if include_bot and name_by_id:
        from app.models.models import SniperBotTrade

        bot_rows = db.query(SniperBotTrade).filter(
            SniperBotTrade.instance_id.in_(list(name_by_id.keys())),
        ).order_by(SniperBotTrade.id.desc()).limit(500).all()
        for t in bot_rows:
            qty = float(t.qty or 0)
            if qty <= 0:
                continue
            inst_name = name_by_id.get(t.instance_id, "")
            inst_is_mock = mock_by_id.get(t.instance_id)
            inst_ac = ac_by_id.get(t.instance_id, "")
            b_entry_at = _aware(t.entry_at)
            if b_entry_at and float(t.entry_price or 0) > 0:
                if since_dt is None or b_entry_at > since_dt:
                    fills.append({
                        "fill_id": f"bot-entry-{t.id}",
                        "ts": b_entry_at.isoformat(),
                        "symbol": t.symbol or "",
                        "symbol_name": "",
                        "asset_class": inst_ac,
                        "qty": qty,
                        "price": float(t.entry_price or 0),
                        "side": "buy",
                        "instance_id": t.instance_id,
                        "instance_name": inst_name,
                        "is_mock": inst_is_mock,
                    })
            b_exit_at = _aware(t.exit_at)
            if b_exit_at and float(t.exit_price or 0) > 0:
                if since_dt is None or b_exit_at > since_dt:
                    fills.append({
                        "fill_id": f"bot-exit-{t.id}",
                        "ts": b_exit_at.isoformat(),
                        "symbol": t.symbol or "",
                        "symbol_name": "",
                        "asset_class": inst_ac,
                        "qty": qty,
                        "price": float(t.exit_price or 0),
                        "side": "sell",
                        "instance_id": t.instance_id,
                        "instance_name": inst_name,
                        "is_mock": inst_is_mock,
                    })

    # 시각 오름차순 정렬(오래된 것 먼저) 후 limit 적용은 최신 위주로
    fills.sort(key=lambda f: f["ts"])
    if limit and len(fills) > limit:
        fills = fills[-limit:]

    return {
        "fills": fills,
        "count": len(fills),
        "server_time": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/sync-cache", summary="instance_sync_engine 캐시된 잔고 (지연 없이 조회)")
def get_sync_cache(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """v9: instance_sync_engine 의 캐시 결과를 그대로 반환.

    실제 broker API 호출 없이 1~3초 전 sync 된 데이터를 즉시 응답 — 대시보드 가속화.
    """
    from app.services.instance_sync_engine import get_all_cached
    cache = get_all_cached()

    # 사용자 소유 인스턴스만 필터
    own_ids = {
        inst.id for inst in db.query(TradingInstanceModel).filter(
            TradingInstanceModel.user_id == current_user.id
        ).all()
    }
    filtered = {iid: snap for iid, snap in cache.items() if iid in own_ids}
    total_asset = sum(s.get("asset", 0) or 0 for s in filtered.values())
    return {
        "instances": filtered,
        "total_asset": total_asset,
        "count": len(filtered),
    }


@router.get("/engine-window", summary="지금 [시작] 을 누르면 곧 끝나는 시간대인가")
def get_engine_window(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """화면이 **누르기 전에** 상시로 걸어 둘 한 줄. 할 말이 없으면 `note` 가 `null`.

    ★왜 필요한가(2026-09-17 · BACKLOG P00 ①-1ᵇ)★ 지난 조각들은 «누른 뒤» 에만
    말했다(`d90f34567`·`c96ff6273`). 그래서 켜졌다 꺼지는 일 자체는 그대로 한 번
    났고, 예약매매가 있으면 그 한 번에 함께 멈췄다 — 고객의 실손해다. 누르기 전에
    말해야 그 한 번이 없어진다.

    ★판정을 화면으로 옮기지 않는다★ 요일·시각 계산은 스케줄러 한 벌
    (`market_closed_pre_start_note`)이고 화면은 받은 문장을 그리기만 한다. PC 가
    제 시계로 다시 재면 시간표 상수가 바뀔 때 화면만 낡고, 고객 PC 시계가 틀어져
    있으면 서버와 다른 말을 한다.

    ★2026-11-05 · 토니 승인 — 코인·해외코인(crypto/spot/futures) 계좌에는 더 이상
    사실이 아니다★ 그 자산군은 24시간 상시가동으로 바뀌어 엔진이 곧 끝나지 않는다
    (BACKLOG ①-1ᶜ 가 가리키던 그 동작은 이제 그 셋에만 고쳐졌다). 그래서 **로그인한
    사용자의 인스턴스를 DB 에서 조회**해 — 전부 24시간 자산군이면 이 경고를 숨기고
    (`note=None`), 국내주식 등이 하나라도 있으면 그 계좌엔 여전히 사실이라 종전대로
    보여준다. 인스턴스가 0개면 종전 동작 그대로(프론트가 이미 길이로 숨긴다).
    `us_stock`·`kr_futures`·`kr_options` 는 오늘 승인 범위 밖이라 그대로 경고가 선다.
    """
    closed = market_closed_pre_start_note()
    state = (closed or {}).get("state")
    note = (closed or {}).get("note")
    if closed is not None:
        from app.engine.scheduler import ALWAYS_OPEN_ASSET_CLASSES
        rows = db.query(TradingInstanceModel.asset_class).filter(
            TradingInstanceModel.user_id == current_user.id
        ).all()
        classes = [(row[0] or "stock").lower() for row in rows]
        if classes and all(c in ALWAYS_OPEN_ASSET_CLASSES for c in classes):
            state = None
            note = None
    return {"state": state, "note": note}


@router.get("/{instance_id}", summary="인스턴스 상세")
def get_instance(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(status_code=404, detail="인스턴스를 찾을 수 없습니다.")
    instance_manager.reconcile_dead_runtimes(db, [inst])
    return _to_response(inst)


@router.put("/{instance_id}", summary="인스턴스 수정")
def update_instance(
    instance_id: int,
    data: InstanceUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(status_code=404, detail="인스턴스를 찾을 수 없습니다.")

    if data.name is not None:
        inst.name = data.name
    # 2026-07: us_stock/spot + kr_futures/kr_options(국내 선물옵션) 수정 허용
    if data.asset_class is not None:
        # ★말없이 무시하지 않는다 (2026-09-10 · §178)★ 종전에는 모르는 값이 오면
        #   조용히 건너뛰고 200 과 «옛 자산군» 을 돌려줬다 — 고객(과 앱)은 바뀐 줄
        #   알고 있는데 서버는 안 바꾼 상태다. 모르면 모른다고 말한다.
        if data.asset_class not in VALID_ASSET_CLASSES:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"'{data.asset_class}' 는 지원하지 않는 자산군입니다. "
                    f"({', '.join(VALID_ASSET_CLASSES)} 중 하나)"
                ),
            )
        # ★생성과 같은 게이트를 여기서도 건다 (2026-09-10 · ㋐-4′ᵇ²ᵇ)★
        #   여기가 비어 있어서 생성이 거절하는 조합을 수정으로 만들 수 있었다.
        #   증권사(`broker_type`)와 연결 방식(`connection_type`)은 수정으로 바꿀 수
        #   없으므로 **저장된 값** 을 그대로 놓고 새 자산군만 갈아 끼워 본다.
        _assert_asset_class_allowed(
            inst.broker_type, data.asset_class, inst.connection_type
        )
        # ★도는 엔진에는 이 값이 «안 닿는다» — 그래서 돌 때는 거절한다 (2026-09-11 · ㋐-4′ᵇ²ᵇ¹)★
        #   실측: `RuntimeInstance` 는 시작할 때 자산군을 **한 번 베껴 두고**
        #   (`instance_manager.py:1750` → `_explicit_asset_class`) 그 값으로 어댑터를
        #   붙인 뒤(`_init_broker`), **DB 를 다시 읽는 자리가 0건**이다. 그래서 도는
        #   중에 이 컬럼만 갈면 세 가지가 서로 다른 말을 하게 된다:
        #     · 화면(`_to_response`)      — **새** 자산군
        #     · 도는 엔진(`rt.broker`)    — **옛** 자산군으로 붙인 어댑터
        #     · 수동 주문 경로            — `inst.asset_class`(새 값)로 갈래를 고른 뒤
        #       **옛** 어댑터(`rt.broker`)에 그 갈래의 메서드를 부른다
        #       (`instances.py` 주문 라우트 — 여기는 실자금 주문 경로라 안 건드린다)
        #   즉 고객은 「바꿨다」 는 200 을 받고, 주문은 바뀌지 않은 길로 나간다(§178).
        #   ★새 규칙을 만들지 않았다★ 「DB 가 running 이어도 실제로 도는지 따로 본다」 는
        #   `start_instance`·`reconcile_dead_runtimes` 가 이미 쓰는 판정 그대로다 —
        #   백엔드가 재시작해 DB 만 'running' 으로 남은 계좌까지 잠그면 고객이 자산군을
        #   영영 못 고친다.
        #   ★같은 값이면 막지 않는다★ 앱이 현재 값을 그대로 실어 보내는 갈래가 있고,
        #   그때는 갈릴 것이 없다. 막아야 할 것은 «바뀌는» 경우뿐이다.
        if (data.asset_class != (inst.asset_class or "")
                and instance_manager.is_runtime_alive(instance_id)):
            raise HTTPException(
                status_code=409,
                detail=ASSET_CLASS_RUNNING_DETAIL.format(
                    current=asset_class_label(inst.asset_class or "stock"),
                    wanted=asset_class_label(data.asset_class),
                ),
            )
        inst.asset_class = data.asset_class
    if data.config is not None:
        # ★통째 치환이 아니라 병합이다 (2026-09-11 · 조각 ㋐-4′ᵇ²ᵇ²)★ 위 주석 참조.
        blocked = sorted(SERVER_OWNED_CONFIG_KEYS & set(data.config))
        if blocked:
            raise HTTPException(
                status_code=400,
                detail=CONFIG_SERVER_OWNED_DETAIL.format(keys=", ".join(blocked)),
            )
        inst.config = _merge_instance_config(inst.config, data.config)
        # JSON 컬럼은 새 객체를 대입해도 세션이 못 알아채는 갈래가 있다 —
        # 다른 기록 자리(`_mark_*`)와 같이 명시한다.
        from sqlalchemy.orm.attributes import flag_modified
        flag_modified(inst, "config")
    if data.api_key is not None and data.api_key:
        from app.services.instance_manager import _encrypt
        inst.api_key_enc = _encrypt(data.api_key)
    if data.api_secret is not None and data.api_secret:
        inst.api_secret_enc = _encrypt(data.api_secret)
    if data.auto_start is not None:
        inst.auto_start = bool(data.auto_start)
    # 조각 ㋿¹²⁵ — 빈 문자열/공백은 '모른다' 이지 '지워라' 가 아니다(§178).
    # 이미 적힌 번호를 빈 값으로 덮으면 확인창이 다시 `(-)` 로 돌아간다.
    if data.account_no is not None and data.account_no.strip():
        _acct = data.account_no.strip()
        if is_kis_openapi(inst.broker_type, getattr(inst, "connection_type", "openapi")):
            _acct = normalize_kis_account_no(_acct)
            _err = kis_account_no_error(_acct, required=True)
            if _err:
                raise HTTPException(status_code=422, detail=_err)
        inst.account_no = _acct

    db.commit()
    db.refresh(inst)
    return _to_response(inst)


@router.delete("/{instance_id}", summary="인스턴스 삭제", status_code=status.HTTP_204_NO_CONTENT)
async def delete_instance(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(status_code=404, detail="인스턴스를 찾을 수 없습니다.")

    # 실행 중이면 먼저 중지
    # ★멈추지 못한 계좌는 지우지 않는다★ (2026-09-09) 예전에는 `stop_instance` 의
    #   결과를 **보지 않고** 그대로 행을 지웠다. 그런데 이 함수는 못 멈춰도 예외를
    #   던지지 않는다 — 엔진 task 가 5초 안에 안 끊겼거나 코인 봇(WILD_SNIPER)이
    #   아직 도는 갈래에서 `status:'stop_failed'` 를 **값으로** 낸다. 그대로 지우면
    #   ⑴ 실계좌에서는 계속 주문이 나가는데 화면은 「삭제됨」이라고 하고(§178),
    #   ⑵ 정지 실패 표시(`instance_stop_notice`)를 담아 둘 행이 사라져 경고할 자리가
    #   없어지며, ⑶ `stop_instance` 는 소유 확인을 하므로 행이 없으면 고객이 [정지]
    #   를 다시 눌러도 닿지 못한다 — **앱에서 멈출 방법이 영영 사라진다.**
    if inst.status == "running":
        try:
            stop_result = await instance_manager.stop_instance(db, instance_id, current_user.id)
        except Exception as e:
            # 멈췄다는 증거가 없다 — 모르면 지우지 않는다(§178).
            logger.error("[instances] #%s 삭제 전 정지 실패: %s", instance_id, e)
            raise HTTPException(status_code=409, detail=DELETE_STOP_UNKNOWN_REASON)
        if (stop_result or {}).get("status") == "stop_failed":
            # 무엇이 아직 도는지는 `stop_instance` 가 이미 골라 둔 사유를 그대로 쓴다
            # — 라우터가 문구를 새로 짓지 않는다.
            reason = str((stop_result or {}).get("reason") or "").strip()
            detail = f"{DELETE_STOP_FAILED_REASON} {reason}".strip()
            raise HTTPException(status_code=409, detail=detail)

    db.delete(inst)
    db.commit()

    # ★지운 인스턴스가 sync 엔진에 남긴 것도 함께 지운다★ (2026-09-05 조각 ㋿¹⁸¹)
    #   `stop_instance` 를 거치지 않는 갈래가 있다(이미 stopped 였거나 위 stop 이
    #   예외로 삼켜진 경우). 캐시는 인스턴스 id 로 담기므로 지워 두지 않으면
    #   프로세스가 살아 있는 동안 계속 남는다.
    from app.services.instance_sync_engine import forget_instance
    forget_instance(instance_id)


@router.post("/{instance_id}/start", summary="인스턴스 시작")
async def start_instance(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        result = await instance_manager.start_instance(db, instance_id, current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return result


@router.post("/{instance_id}/stop", summary="인스턴스 중지")
async def stop_instance(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        result = await instance_manager.stop_instance(db, instance_id, current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return result


def _instance_has_keys(inst) -> Optional[bool]:
    """이 인스턴스에 «미체결 칸이 쓸» API 키가 있는가 — 모르면 `None`.

    ★`GET /{id}/open-orders` 와 «같은 값» 을 본다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ)★
    그 라우트는 `_decrypt(api_key_enc)` 와 `_decrypt(api_secret_enc)` 가 **둘 다
    비어 있지 않을 때만** 묻고, 아니면 `no_keys` 사유를 낸다. 주문이 실패한 회에
    「그 칸에서 확인하세요」라고 보내려면 그 칸이 정말 답하는지를 같은 잣대로 봐야
    한다 — 암호문이 남아 있어도 복호화가 실패하면 `_decrypt` 가 `""` 를 주므로
    (`instance_manager._decrypt` 는 예외를 삼킨다) 컬럼 유무만 보면 어긋난다.

    ★값을 «쓰지» 않는다★ 참·거짓 한 값만 낸다. 평문은 이 함수 밖으로 나가지 않고
    로그에도 남기지 않는다.

    ★모르는 회를 `False` 로 적지 않는다(§178)★ 복호화 자체가 터지면 `None` 이다 —
    부르는 쪽은 그 회에 종전 문구를 그대로 쓴다.
    """
    try:
        from app.services.instance_manager import _decrypt

        return bool(
            _decrypt(getattr(inst, "api_key_enc", "") or "")
            and _decrypt(getattr(inst, "api_secret_enc", "") or "")
        )
    except Exception:  # noqa: BLE001
        return None


def _live_crypto_order_message(result, inst, broker) -> str:
    """어댑터가 낸 사유 — **실계좌 코인**이면 꼬리만 실계좌 꼴로 갈아 끼운다.

    ★왜 라우트에 있나(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹)★ 국내 코인 어댑터 셋
    (`upbit`·`bithumb`·`coinone`)의 `_place_order` 는 주문 POST 예외를 **삼키고**
    `CryptoOrderResult(success=False, message=order_submit_failure_message(e))` 를
    돌려준다. 그 값은 **HTTP 200 + `ok:false`** 로 나가므로 아래 `except` 갈래를
    한 번도 지나지 않고, 그래서 돈이 나가는 코인 실계좌만 종전 꼬리
    (`ORDER_ERROR_TAIL` — 「미체결 목록과 체결내역을 반드시 확인해 주세요」)를 받았다.
    그 두 장부는 실계좌에서 구조적으로 0건이다 — 빈 목록 둘을 보고 「안 나갔구나」로
    읽고 같은 주문을 한 번 더 내면 **실자금 이중 체결**이다.
    어댑터 안에는 계좌(자산군·모의 여부·키)가 없다. 그 셋을 쥔 곳이 이 라우트다.

    ★꼬리를 문 회에만 키를 본다★ `_instance_has_keys` 는 복호화를 두 번 하므로,
    성공한 주문·거절이 확실한 4xx 회(꼬리가 애초에 없다)에는 한 번도 안 부른다.
    ★칸이 답하지 못하는 실계좌에는 «없다» 고 적는다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵞ)★
    판정이 거짓이어도 그 계좌가 **실계좌라고 확인된** 회(`is_mock is False`)면 꼬리를
    `LIVE_NO_LEDGER_ORDER_ERROR_TAIL` 로 간다 — 예외가 라우트까지 올라온 회를
    `order_error_message` 가 가르는 규칙과 **같은 한 벌**이다.
    ★모르는 회는 종전 그대로다(§178)★ `is_mock` 이 `None`·참이면 원문 한 글자도
    안 바뀐다.
    """
    from app.services.instance_open_orders import live_crypto_open_orders_panel_answers
    from app.services.order_error_text import (
        ORDER_ERROR_TAIL, with_live_no_ledger_order_error_tail,
        with_live_order_error_tail,
    )

    message = getattr(result, "message", "") or ""
    if not isinstance(message, str) or ORDER_ERROR_TAIL not in message:
        return message if isinstance(message, str) else ""
    if not live_crypto_open_orders_panel_answers(
        getattr(inst, "asset_class", None),
        getattr(inst, "is_mock", None),
        _instance_has_keys(inst),
        broker,
    ):
        # ★칸이 답하지 «못하는» 실계좌도 0건인 장부 둘로 가고 있었다
        #   (2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵞ)★
        #   같은 계좌라도 예외가 **라우트까지 올라온** 회는 아래 `except` 가
        #   `order_error_message(..., is_mock=False)` 로 「앱 안에는 없다」고 적는데
        #   (`LIVE_NO_LEDGER_ORDER_ERROR_TAIL`), 어댑터가 예외를 **삼킨** 이 회만
        #   종전 꼬리(「미체결 목록과 체결내역을 반드시 확인해 주세요」) 그대로였다.
        #   그 두 장부는 실계좌에서 구조적으로 0건이라 빈 목록 둘을 보고 「안
        #   나갔구나」로 읽고 한 번 더 내면 **실자금 이중 체결**이다.
        #   여기 드는 회는 키가 없거나(칸이 `no_keys` 사유만 낸다) 키를 못 읽은
        #   실계좌 코인이다 — 그 칸으로 보내도 또 빈 칸이다.
        # ★`None`(모름)은 종전 그대로다(§178)★ 모의였다면 「계좌 → 체결」 에
        #   **정말로** 뜨는 회가 있다 — 모르는데 「안 남습니다」는 없는 사실이다.
        if getattr(inst, "is_mock", None) is False:
            return with_live_no_ledger_order_error_tail(message)
        return message
    return with_live_order_error_tail(message, getattr(inst, "asset_class", None))


def _result_message(result) -> Optional[str]:
    if isinstance(result, dict):
        return str(result.get("message") or result.get("reason") or result.get("status") or "") or None
    return str(getattr(result, "message", "") or "") or None


async def _journal_manual_order(inst, user_id: int, ac: str, symbol: str, side: str,
                                qty, price, order_type: str, *, event: str,
                                order_id=None, filled_qty=None, filled_price=None,
                                message: Optional[str] = None) -> None:
    """고객이 앱에서 직접 낸 주문을 매매일지(`TradeLog`, source='manual')에 남긴다.

    ★왜(2026-11-06 운영 E2E 실측)★ 데스크톱 `placeInstanceOrder`·폰 `client.ts` 의 수동
    주문은 전부 이 라우트로 오는데, 매매일지는 `/api/orders`(주문 엔진) 경로에서만
    쓰였다 — 앱에서 낸 주문이 체결돼도 「매매일지」 에 한 줄도 없었다.
    `record_trade` 는 동기 DB 라 이벤트 루프에서 부르지 않는다(2026-10-27 서버 멎음 사고의
    원인이 비동기 라우트 안의 동기 DB 대기였다). 기록 실패가 주문 응답을 깨지 않는다.
    """
    from app.services.trade_log_service import record_trade
    try:
        await asyncio.to_thread(
            record_trade,
            user_id=user_id, event=event, source="manual", symbol=symbol, side=side,
            qty=float(qty) if qty is not None else None,
            price=float(price) if price else None,
            filled_qty=filled_qty, filled_price=filled_price,
            order_no=str(order_id) if order_id else None,
            broker=getattr(inst, "broker_type", None),
            account_no=getattr(inst, "account_no", None),
            is_mock=bool(getattr(inst, "is_mock", False)),
            instance_id=getattr(inst, "id", None),
            asset_class=ac, status=event, message=message,
            meta={"order_type": order_type},
        )
    except Exception:  # noqa: BLE001
        logger.warning("[instances] 수동 주문 매매일지 기록 실패 — 주문 응답은 그대로", exc_info=True)


@router.post("/{instance_id}/order", summary="인스턴스 주문 (자산군 자동 디스패치)")
async def place_order_on_instance(
    instance_id: int,
    body: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """v9: 인스턴스 ID + 자산군 자동 라우팅으로 주문 제출.

    body: { side: "buy"|"sell", symbol: "005930"|"BTC", quantity: number,
            price?: number, order_type?: "limit"|"market" }
    """
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(status_code=404, detail="인스턴스를 찾을 수 없습니다.")

    side = (body.get("side") or "").lower()
    if side not in ("buy", "sell"):
        raise HTTPException(400, "side: buy | sell")
    symbol = (body.get("symbol") or "").strip()
    if not symbol:
        raise HTTPException(400, "symbol 필수")
    qty = float(body.get("quantity") or 0)
    if qty <= 0:
        raise HTTPException(400, "quantity > 0")
    order_type = (body.get("order_type") or "limit").lower()
    price = float(body.get("price") or 0)
    if order_type == "limit" and price <= 0:
        raise HTTPException(400, "지정가는 price 필요")

    # ★플랫폼 전역 킬스위치(2026-10-18 · 토니 승인 "진행해")★ 세 주문 진입점 중
    #   하나 — 수동 주문 라우트. 막혀 있으면 주문을 만들지 않는다(§178).
    from app.services.platform_halt import is_halted_for

    inst_ac_for_halt = getattr(inst, "asset_class", None) or "stock"
    halted, halt_note = is_halted_for(db, inst_ac_for_halt, side)
    if halted:
        raise HTTPException(503, halt_note)

    # ★실자금 문지기(WO-L1, 2026-10-28)★ 라이선스 유효 · 등급 한도 · 5초 중복 — 예약매매
    #   엔진과 같은 기준표. 모의(is_mock)는 통과, 매도는 한도·라이선스 미적용(중복만).
    from app.services.real_order_gate import RealOrderBlocked, check_real_order
    try:
        check_real_order(
            db, user_id=current_user.id, is_mock=bool(inst.is_mock), side=side,
            amount_krw=(qty * price) if (order_type == "limit" and price > 0) else None,
            dup_key=("inst", current_user.id, instance_id, symbol, side, order_type, qty, price),
            label="인스턴스 주문",
        )
    except RealOrderBlocked as blocked:
        raise HTTPException(blocked.status_code, blocked.detail)

    # 런타임 인스턴스 조회 — 없으면 임시 broker 생성
    rt = instance_manager._runtime.get(instance_id)
    broker = rt.broker if rt else None
    if broker is None:
        # 신규 broker 생성 (start_instance 안된 인스턴스)
        # v10.6: sync 실패 시 async get_or_connect 로 fallback (키움/한투/Alpaca 자동 연결)
        from app.adapters.unified_registry import UnifiedRegistry
        from app.services.instance_manager import _decrypt
        api_key = _decrypt(inst.api_key_enc) if inst.api_key_enc else None
        api_secret = _decrypt(inst.api_secret_enc) if inst.api_secret_enc else None
        connection_type = getattr(inst, "connection_type", None) or "openapi"
        # 명시 자산군 전달 — kis/hantu 가 주식/선물옵션을 공유하므로 asset_class 로 라우팅.
        inst_ac = getattr(inst, "asset_class", None) or "stock"
        broker = UnifiedRegistry.get_adapter(
            user_id=current_user.id,
            broker_type=inst.broker_type,
            account_no=inst.account_no,
            is_mock=inst.is_mock,
            api_key=api_key,
            api_secret=api_secret,
            connection_type=connection_type,
            asset_class=inst_ac,
            # ★모의 어댑터는 인스턴스별로 따로다(2026-09-07)★ 계좌번호가 빈 인스턴스
            #   둘이 하나의 MockBroker 를 나눠 쓰면 이 화면이 남의 잔고를 보여 준다.
            instance_id=inst.id,
        )
        if broker is None:
            # async 경로 — 자격증명으로 신규 연결 시도
            broker = await UnifiedRegistry.get_adapter_async(
                user_id=current_user.id,
                broker_type=inst.broker_type,
                account_no=inst.account_no,
                is_mock=inst.is_mock,
                api_key=api_key,
                api_secret=api_secret,
                connection_type=connection_type,
                asset_class=inst_ac,
                instance_id=inst.id,
            )
        if broker is None:
            # ★사유를 갈라 말한다 (2026-09-19 · BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ⁴²¹)★
            #   종전에는 갈래를 안 보고 늘 「API 키/Secret 확인 필요」 라고 했다.
            #   그 문장은 고객 화면에 그대로 뜬다(PC `backendOrderFailText` ⓐ ·
            #   폰 `client.ts` 가 `detail` 을 그대로 던진다). 어댑터가 없는 증권사
            #   (삼성·미래에셋·대신·NH·IBKR…)에서는 **거짓**이라 고객이 앱키를
            #   다시 발급받게 만들었다. 표는 `UnifiedRegistry` 것을 그대로 읽는다.
            from app.services.order_adapter_reason import adapter_unavailable_reason
            reason = adapter_unavailable_reason(
                broker_type=inst.broker_type,
                asset_class=inst_ac,
                is_mock=bool(inst.is_mock),
            )
            logger.error(
                "[instances] 주문 어댑터 없음 inst=%s broker=%s ac=%s is_mock=%s → %s",
                inst.id, inst.broker_type, inst_ac, inst.is_mock, reason.code,
            )
            raise HTTPException(500, reason.message)

    ac = getattr(inst, "asset_class", None) or "stock"
    from app.services.instance_open_orders import adapter_sandbox_state

    try:
        if ac in ("stock", "us_stock"):
            # 증권사 / 해외주식 — buy/sell 호출
            method = "buy" if side == "buy" else "sell"
            fn = getattr(broker, method, None)
            if not fn:
                raise HTTPException(500, "broker buy/sell 메서드 없음")
            result = await fn(symbol, int(qty), price, order_type)
        elif ac in ("kr_futures", "kr_options"):
            # 국내 선물옵션(KIS) — ⚠️ 실주문 미검증 스캐폴딩.
            #   선물옵션은 증거금·승수·만기·양방향(매도 신규 숏)이 주식과 다르다.
            #   어댑터의 _LIVE_ORDER_ENABLED=False 로 실제 KIS 주문 POST 가 차단되며,
            #   여기서는 buy/sell 배선만 한다(가짜 체결 금지 · §178).
            method = "buy" if side == "buy" else "sell"
            fn = getattr(broker, method, None)
            if not fn:
                raise HTTPException(500, "선물옵션 broker buy/sell 메서드 없음")
            result = await fn(symbol, int(qty), price, order_type)
        elif ac == "crypto":
            market = symbol if symbol.startswith("KRW-") else f"KRW-{symbol.upper()}"
            if side == "buy":
                result = (await broker.buy_market(market, qty)
                          if order_type == "market" else
                          await broker.buy_limit(market, price, qty))
            else:
                result = (await broker.sell_market(market, qty)
                          if order_type == "market" else
                          await broker.sell_limit(market, price, qty))
        elif ac in ("spot", "futures"):
            # CCXT — create_order 표준 시그니처 (현물/선물 통일)
            create_fn = getattr(broker, "create_order", None) or getattr(broker, "buy", None)
            if create_fn is None:
                raise HTTPException(500, "ccxt 어댑터 create_order 없음")
            result = await create_fn(symbol, side, qty, price, order_type)
        else:
            raise HTTPException(400, f"unsupported asset_class={ac}")

        # v10.8: mock 모드면 broker state 를 instance.config['mock_state'] 에 영속화
        if inst.is_mock and hasattr(broker, "dump_state"):
            try:
                state = broker.dump_state()
                if state:
                    new_config = dict(inst.config or {})
                    new_config["mock_state"] = state
                    inst.config = new_config
                    from sqlalchemy.orm.attributes import flag_modified
                    flag_modified(inst, "config")
                    db.commit()
            except Exception:
                db.rollback()

        # 주문 성공 판정 — dict(CCXT)는 id 존재, 객체는 success 속성(기본 False, 성공 가정 금지)
        if isinstance(result, dict):
            order_ok = bool(result.get("id") or result.get("order_no") or result.get("uuid"))
            order_id = result.get("id") or result.get("order_no") or result.get("uuid")
        else:
            order_ok = bool(getattr(result, "success", False))
            order_id = getattr(result, "order_no", None) or getattr(result, "order_id", None)

        # ★밖으로 나가지 않은 회는 알리지 않는다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵈ″)★
        # `alpaca_broker._place:161~166` 은 API 키가 없으면 POST 를 **하지 않고**
        # `success=True` · `message="[mock] …"` · `filled_qty=0` 을 준다. 그래서 위
        # `order_ok` 는 `True` 가 되고, 아래 갈래가 「주문 접수」 텔레그램을 보냈다 —
        # 증권사에는 접수도 체결도 없는데(§178). 화면은 직전 회차가 막았지만
        # (`orderAcceptedText.ts`) **기록은 화면보다 오래 남는다.**
        # 판정은 데스크톱과 같은 표식 한 벌을 본다(`broker_mock_result`).
        order_not_sent = order_result_not_sent(result)
        if order_not_sent:
            logger.warning(
                "[Instance #%s] 주문이 전송되지 않아 매매 알림을 보내지 않음 "
                "(연동 키 없이 흉내만 낸 결과) — %s %s %s",
                instance_id, ac, side, symbol,
            )

        # 사용자 텔레그램 알림 (chat_id 미등록 silent skip)
        # ★§178★ `order_ok` 는 **주문 접수** 성공이지 체결이 아니다. 과거에는 접수만
        # 되어도 "🟢 매수 체결" 을 보내, 끝내 체결되지 않을 지정가 주문에도 체결
        # 통지가 나갔다(KIS 해외주식 어댑터는 `filled_qty=0` = '접수 — 체결은 별도
        # 확인' 을 명시적으로 반환한다). 실제 체결 수량이 보고된 경우에만 '체결',
        # 그 외에는 '접수' 로 정직하게 구분한다.
        if order_ok and not order_not_sent:
            try:
                from app.services.trade_telegram_notifier import (
                    notify_trade_accepted,
                    notify_trade_execution,
                )

                # ★판정을 한 벌로 둔다★ 아래 응답의 `filled` 와 **같은 함수**다 —
                #   따로 세면 텔레그램은 「체결」 이라 하고 화면은 「미체결」 이라 한다.
                _filled = order_result_filled_qty(result) or 0

                if _filled > 0:
                    # ★단가도 «잰 값» 만 적는다(2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²)★
                    #   여태 이 자리는 어댑터가 낸 단가가 없으면 **요청가**(`price`)
                    #   를 그대로 옮겨 적었다. 시장가 주문은 `price` 가 0 이라
                    #   (`float(body.get("price") or 0)`) 그 회의 체결 통지가
                    #   「가격 0원 · 금액 0원」 으로 나갔다 — 인메모리 모의 현물
                    #   시장가가 바로 그 회다. 이제 어댑터가 재서 보낸 단가를
                    #   먼저 보고, 없을 때만 **양수인** 요청가로 갈음하며, 둘 다
                    #   없으면 「체결단가 미확인」 으로 알린다(§178).
                    _fill_px = order_result_fill_price(result)
                    if _fill_px is None and price and price > 0:
                        _fill_px = float(price)
                    # ★수량을 자르지 않는다★ `int(0.003)` = 0 이라, 실제로 체결된
                    #   코인·글로벌 주문이 "수량 0주 / 금액 0원" 으로 통지됐다.
                    #   자산군을 함께 넘겨 통화(원/달러)와 단위(주/개)를 맞춘다.
                    notify_trade_execution(
                        user_id=current_user.id,
                        side=side,
                        stock_name=symbol,
                        stock_code=symbol,
                        qty=_filled,
                        price=_fill_px,
                        asset_class=ac,
                    )
                else:
                    notify_trade_accepted(
                        user_id=current_user.id,
                        side=side,
                        stock_name=symbol,
                        stock_code=symbol,
                        qty=float(qty),
                        price=price,
                        asset_class=ac,
                    )
            except Exception:
                pass  # 알림 실패가 주문 실패로 이어지지 않게 silent

        # ★이 주문을 «어디가» 받았는지 한 값으로 적어 보낸다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ)★
        # ★먼저 세고 적는다 — 소스로 셌다(2026-09-18). 추측 0건.★
        #   모의 현물·선물(`spot`/`futures`)은 키가 있고 거래소가 sandbox 를 지원하면
        #   **testnet 으로 실제 주문이 나가고**, 미지원이면 인메모리로 강등된다
        #   (`ccxt_adapter.py:95~115` · `spot_ccxt_adapter.py:70~104`). 두 회는 고객이
        #   할 일이 **정반대**다 — 전자는 「주문 → 정정/취소」 칸에서 그 주문을 볼 수
        #   있고, 후자는 그 칸이 사유 문장으로 답한다(라우트 `:1519` 의 문).
        #   그런데 폰은 접수 시점에 어느 쪽인지 알 길이 없어, 둘 다에게 «둘 중
        #   하나일 수 있다» 는 애매한 말을 해 왔다. 주문을 **방금 받은 그 어댑터**가
        #   여기 손에 있으므로, 한 번 더 묻지 않고(저사양 기기 폴링 규약) 그 값을
        #   그대로 실어 보낸다.
        # ★모르는 회를 `false` 로 적지 않는다(§178)★ KIS·업비트·MockBroker 처럼 그
        #   속성이 없는 어댑터는 `null` 이다 — 앱은 그 회에 종전 문장 그대로 쓴다.
        _filled_qty = order_result_filled_qty(result)
        if order_not_sent:
            _ev = "fail"
        elif not order_ok:
            _ev = "reject"
        elif _filled_qty and _filled_qty > 0:
            _ev = "fill" if _filled_qty + 1e-12 >= float(qty) else "partial_fill"
        else:
            _ev = "submit"
        await _journal_manual_order(
            inst, current_user.id, ac, symbol, side, qty, price, order_type,
            event=_ev, order_id=order_id, filled_qty=_filled_qty,
            filled_price=order_result_fill_price(result),
            message=None if order_ok and not order_not_sent else _result_message(result),
        )
        return {
            "ok": order_ok,
            "order_id": order_id,
            "instance_id": instance_id,
            "asset_class": ac,
            "side": side,
            "symbol": symbol,
            "quantity": qty,
            "price": price,
            "order_type": order_type,
            # ★실계좌 코인의 «모른다» 는 여기로만 나간다 — 꼬리를 갈아 끼운다
            #   (2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹)★
            #   국내 코인 어댑터 셋은 주문 POST 예외를 **삼키고** `ok:false + message`
            #   로 답해 아래 `except` 갈래를 한 번도 안 지난다. 그래서 실계좌 코인만
            #   종전 꼬리(「미체결 목록과 체결내역을 반드시 확인해 주세요」)를 받았는데,
            #   그 두 장부는 실계좌에서 구조적으로 0건이다(`live_order_error_tail`
            #   머리말의 실측) — 빈 목록 둘을 보고 「안 나갔구나」로 읽고 한 번 더 내면
            #   **실자금 이중 체결**이다.
            "message": _live_crypto_order_message(result, inst, broker),
            "sandbox": adapter_sandbox_state(broker),
            # ★이 주문이 «벌써 체결됐는가» 를 한 값으로 적어 보낸다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹)★
            # ★먼저 세고 적는다 — 어댑터 소스로 셌다(2026-09-18). 추측 0건.★
            #   거래소에 닿지 못해 **제품 안 인메모리 엔진**으로 강등된 모의 현물은
            #   `status:"closed"` · `filled: amount` 로 답한다 — 그 주문은 접수 즉시
            #   체결이라 «걸려 있는 주문» 이 아니다. 그런데 앱·PC 는 그 회에도
            #   「접수됐는지 확인할 곳이 없습니다」 라고만 적어, 고객은 빈 미체결 칸을
            #   보고 「안 나갔나」 로 읽었다. 같은 자리의 모의 선물은 `status:"open"`
            #   이고 `filled` 키가 아예 없다 — 자산군이 아니라 **이 한 수**가 가른다.
            # ★모르는 회를 0 으로 적지 않는다(§178)★ 키가 없는 어댑터는 `null` 이다.
            "filled": order_result_filled_qty(result),
            # ★«얼마에» 체결됐는지도 한 값으로 적어 보낸다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²)★
            #   `price` 는 «요청한» 값이라 시장가 회에는 0 이다 — 체결단가가 아니다.
            #   어댑터가 재서 보낸 수만 싣고, 못 잰 회는 `null` 이다(0 이 아니다).
            "filled_price": order_result_fill_price(result),
        }
    except HTTPException:
        raise
    except Exception as e:  # noqa: BLE001
        # ★예외 원문을 고객 화면에 싣지 않는다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ)★
        # 데스크톱 `apiErrorText` 는 `detail` 을 **그대로** 화면에 싣는다. 여기에
        # `{e}` 를 넣으면 고객이 영어 예외 원문을 읽고(HTTP 클라이언트 예외는
        # 요청 URL 이 통째로 들어가기도 한다), 무엇보다 **주문이 나갔는지 안 나갔는지**
        # 를 한 마디도 못 듣는다 — 타임아웃은 보낸 뒤 답만 못 받은 것이라 이미
        # 접수돼 있을 수 있는데도 「실패」로 읽고 같은 주문을 다시 낸다(중복 체결).
        # 원문은 **서버 로그에** 그대로 남긴다.
        logger.exception(
            "[Instance #%s] 주문 실행 예외 — %s %s %s",
            instance_id, ac, side, symbol,
        )
        await _journal_manual_order(
            inst, current_user.id, ac, symbol, side, qty, price, order_type,
            event="fail", message=f"주문 처리 중 서버 오류({type(e).__name__}) — 접수 여부 확인 필요",
        )
        # ★모의 계좌에 「증권사·거래소로 나갔는지」라고 말하지 않는다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴²ⓐ)★
        # 이 라우트는 실계좌와 모의투자가 **같이** 지난다. 여태 두 갈래가 같은 꼬리를
        # 받아, 모의 주문이 예외로 끝난 고객이 증권사 앱을 뒤지다 아무것도 없으니
        # 「안 나갔구나」로 읽고 같은 주문을 다시 냈다. `is_mock` 은 여기 손에 있다.
        # (None = 모름은 실계좌 꼴 그대로 둔다 — `order_error_message` 의 규칙.)
        # ★«확인해 보라» 고 보낼 곳이 정말 있는 회에는 그곳을 짚는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ)★
        # 모의 꼬리는 여태 「체결·미체결 내역과 잔고를」 확인하라고 했는데, 그
        # 「미체결」 은 모의 계좌에서 **언제나 0건**이다. 그 목록을 보고 「안 나갔구나」
        # 로 읽고 같은 주문을 한 번 더 내는 것이 이 꼬리가 막으려던 실패다. 자산군·
        # 증권사·상태가 여기 손에 있으니 **정말로 뜨는 회**만 「계좌 → 체결」 을 짚는다
        # (판정은 `instance_open_orders` 한 벌 — 폰이 이미 쓰는 것과 같은 규칙).
        # ★가리킬 곳이 «아예 없는» 회에는 없다고 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹)★
        # 멎어 있는 제품 안 가상엔진 계좌의 주문은 임시 broker 를 타(위 「런타임
        # 인스턴스 조회」) 「계좌 → 체결」 합산에도, `Order` 장부(「미체결」)에도
        # 안 남는다 — 종전 꼬리는 그 둘을 확인하라고 보냈다. 판정도 폰과 한 벌이다.
        # ★KIS 모의투자는 «증권사에 진짜로 걸려 있다»(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ)★
        # 모의 해외주식·한투 모의 국내주식은 제품 안 가상엔진이 아니라 **실제 KIS
        # 모의투자 서버**로 나간다. 그래서 위 두 판정이 모두 거짓이고 여태 종전 꼬리
        # (「체결·미체결 내역과 잔고를 … 확인해 주세요」)를 받았는데, 그 두 장부는 이
        # 계좌에서 **언제나 0건**이다 — 주문은 증권사에 걸려 있는데 고객은 빈 목록 둘을
        # 보고 「안 나갔구나」로 읽었다. 걸린 주문이 실재하는 곳은 아래 `open-orders`
        # 라우트가 증권사에 직접 묻는 칸 하나뿐이라 그곳을 짚는다. 그 칸이 답하지 못하는
        # 연결(키움 OCX 브리지·Alpaca 모의)은 판정이 가른다 — `connection_type` 까지 본다.
        # ★실계좌도 «0건인 장부 둘» 로 보내고 있었다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′)★
        # 위 셋은 전부 **모의** 갈래를 가른 것이다. 정작 돈이 나가는 실계좌는 종전
        # 꼬리(`ORDER_ERROR_TAIL` — 「미체결 목록과 체결내역을 반드시 확인해 주세요」)
        # 그대로였는데, 그 두 장부는 실계좌에서 **구조적으로 언제나 0건**이다
        # (`Order` 행을 만드는 곳은 `routes/order.py` 한 곳뿐이고 앱은 그 라우트를
        # 안 부른다 · 「계좌 → 체결」 합산은 `orders` 목록을 가진 어댑터만 훑는데 그것은
        # `mock_broker.py` 하나다). 빈 목록 둘을 보고 「안 나갔구나」로 읽고 같은 주문을
        # 한 번 더 내면 **실자금 이중 체결**이다 — 이 꼬리가 막으려던 바로 그 실패다.
        # ★실계좌 «현물·선물» 도 같은 자리로 데려온다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ)★
        # 앞 조각은 증권사 표로 가를 수 있는 국내·해외주식만 갈랐다. 글로벌 거래소
        # (`spot`·`futures`)는 어댑터를 짓는 길이 `UnifiedRegistry` → `ccxt` 라 그 표로
        # 못 가르고, 그래서 **여태 종전 꼬리**(`ORDER_ERROR_TAIL` — 「미체결 목록과
        # 체결내역을 반드시 확인해 주세요」)를 받았다. 그 두 장부는 실계좌에서
        # 구조적으로 0건이다(`LIVE_ORDER_ERROR_TAIL` 머리말의 실측). 그런데 이 갈래는
        # 하필 라우트 `except` 가 **실제로 닿는** 자리다 — 두 ccxt 어댑터의
        # `create_order` 는 예외를 되던지므로(국내 코인 어댑터 셋처럼 삼키지 않는다)
        # 타임아웃·거래소 오류가 그대로 여기 올라온다.
        # ★주문을 방금 받은 어댑터가 손에 있다★ 그 객체의 `_mock` 이 「ccxt 가 서 있고
        # 키가 있다」를 스스로 말하므로 거래소 id 표를 새로 짓지 않는다(판정은
        # `instance_open_orders.live_ccxt_open_orders_panel_answers` 한 벌).
        # ★키는 «있다» 를 확인한 회에만 짚는다★ 키가 없으면 그 칸은 `no_keys` 사유
        # 문장만 낸다 — 거기로 보내면 또 빈 칸이다. 국내·해외주식 갈래에도 같은 문이
        # 있으므로(`has_keys`) 같은 값을 넘긴다. 모르는 회(`None`)는 종전 그대로다.
        from app.services.instance_open_orders import (
            kis_paper_open_orders_panel_answers,
            live_ccxt_open_orders_panel_answers,
            live_open_orders_panel_answers,
            paper_ccxt_no_ledger,
            paper_engine_executed_tab_shows,
            paper_engine_stopped_has_no_ledger,
        )

        _has_keys = _instance_has_keys(inst)
        raise HTTPException(
            500,
            order_error_message(
                e,
                is_mock=inst.is_mock,
                # ★HTS(OCX) 연결의 모의 국내주식도 «제품 안 엔진» 이다(2026-09-19 ·
                #   조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵝ)★ 그 계좌는 브리지에 한 번도 닿지 않고
                #   `KiwoomBridgeBroker._mock`(=`MockBroker`)이 받으므로 주문이 앱
                #   「계좌 → 체결」 에 **정말로 뜬다**. 연결 방식을 안 넘기던 여태는
                #   `is_paper_instance` 가 거짓이라 이 회가 `MOCK_ORDER_ERROR_TAIL`
                #   (「체결·미체결 내역과 잔고를 … 확인해 주세요」)을 받았는데, 그
                #   「미체결」 은 이 계좌에서 0건이다 — 폰이 «답한» 회에 말하는 것과
                #   갈려 있었다.
                executed_tab=paper_engine_executed_tab_shows(
                    inst.asset_class, inst.broker_type, inst.is_mock, inst.status,
                    getattr(inst, "connection_type", None),
                ),
                stopped_no_ledger=paper_engine_stopped_has_no_ledger(
                    inst.asset_class, inst.broker_type, inst.is_mock, inst.status,
                    getattr(inst, "connection_type", None),
                ),
                kis_paper_panel=kis_paper_open_orders_panel_answers(
                    inst.asset_class, inst.broker_type, inst.is_mock,
                    getattr(inst, "connection_type", None),
                ),
                # ★모의 «현물·선물» 은 「계좌 → 체결」 에 영영 0건이다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵇ)★
                # 위 셋이 모두 거짓인 모의 계좌가 하나 남아 있었다 — 그 회가 받던 꼬리는
                # `MOCK_ORDER_ERROR_TAIL`(「체결·미체결 내역과 잔고를 … 확인해 주세요」)인데
                # 그 두 장부는 이 계좌에서 언제나 0건이라, 고객이 찾아가 빈 목록 둘을 보고
                # 「안 나갔구나」로 읽고 같은 주문을 한 번 더 냈다.
                paper_ccxt_panel=paper_ccxt_no_ledger(
                    inst.asset_class, inst.broker_type, inst.is_mock,
                ),
                live_open_orders_panel=(
                    live_open_orders_panel_answers(
                        inst.asset_class, inst.broker_type, inst.is_mock,
                        getattr(inst, "connection_type", None), _has_keys,
                    )
                    or live_ccxt_open_orders_panel_answers(
                        inst.asset_class, inst.is_mock, _has_keys, broker,
                    )
                ),
                # ★짚을 칸의 «이름» 도 자산군에 맞춘다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ²)★
                # 화면은 그 칸을 국내·해외주식이면 「증권사 미체결 주문」, 그 밖(코인·
                # 현물·선물)이면 「거래소 미체결 주문」 으로 그린다(`openOrdersVenueLabel`
                # — 폰·PC 한 벌). 꼬리가 이름을 글자로 박고 있어, 앞 조각이 데려온 글로벌
                # 거래소 실계좌 고객은 **화면에 없는 칸 이름**을 찾아야 했다.
                # ★라우트의 `ac`(빈 값을 `stock` 으로 읽은 값)가 아니라 `inst.asset_class`
                # 를 넘긴다★ 화면의 라벨은 빈 값을 「거래소」로 읽으므로 그쪽과 맞춘다.
                asset_class=inst.asset_class,
            ),
        )


@router.get("/{instance_id}/mock-snapshots", summary="모의투자 잔고 시계열 (v10.9)")
def get_mock_snapshots(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """매매 시점별 잔고 스냅샷 — broker._mock.snapshots 또는 DB 영속 state.

    각 항목: {ts, total_asset, balance, stock_value, pnl}
    """
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(404, "인스턴스를 찾을 수 없습니다.")

    # 1) 런타임 broker._mock.snapshots 우선
    rt = instance_manager._runtime.get(instance_id)
    snaps = None
    if rt and rt.broker:
        mock = getattr(rt.broker, "_mock", None) or rt.broker
        snaps = getattr(mock, "snapshots", None)

    # 2) 없으면 DB persist state
    if not snaps:
        cfg = inst.config or {}
        ms = cfg.get("mock_state") or {}
        snaps = ms.get("snapshots") or []

    return {"instance_id": instance_id, "snapshots": snaps}


@router.get("/{instance_id}/crypto-balance", summary="코인 인스턴스 매매가능 잔고 (READ-ONLY)")
async def get_instance_crypto_balance(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """코인 인스턴스의 연결 키로 잔고 조회 → 매매가능(available) KRW 반환.

    READ-ONLY: 주문/체결 없음. 인스턴스 저장 키(api_key_enc)를 복호화해
    coinone/upbit/bithumb 어댑터 get_balance() 만 호출한다.
    별도 ExchangeCredential 이 아니라 '연결된 인스턴스 키'를 소스로 사용.
    미연결/실패 시 available_krw=None (프론트에서 '—' 표시).
    """
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(404, "인스턴스를 찾을 수 없습니다.")

    ac = getattr(inst, "asset_class", None) or "stock"
    # ★2026-09-05 조각 ㋿¹⁸⁸★ 글로벌 거래소(spot·futures)도 코인 계좌다. 종전에는 여기서
    #   400 으로 막아, 바이낸스·바이비트·OKX·코인베이스·크라켄·쿠코인 계좌를 건 고객은
    #   KPI 「총 평가금액」에 총액만 뜨고 **무엇으로 이루어졌는지는 화면에 한 줄도** 못 봤다
    #   ('보유 코인 상세' 표·도넛·각주가 전부 이 라우트의 `holdings` 로 그려진다).
    if ac not in ("crypto", "spot", "futures"):
        raise HTTPException(
            400, "코인(crypto)·글로벌 거래소(spot/futures) 인스턴스만 지원합니다."
        )

    from app.services.instance_manager import _decrypt
    from app.adapters.crypto_factory import get_crypto_exchange
    from app.adapters.crypto_base import total_holding

    def _empty(reason: str) -> dict:
        return {
            "instance_id": instance_id, "exchange": inst.broker_type,
            "available_krw": None, "total_krw": None,
            "holdings": [], "total_eval_krw": None, "reason": reason,
        }

    # ★모의투자인지를 «키 검사보다 먼저» 묻는다★ (2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᵈ²)
    #   `open-orders` 에서 고친 것과 **같은 함정이 이 라우트에도 있었다** — 종전에는
    #   키부터 봐서, 키가 없는 모의 계좌가 `no_keys` 로 떨어졌다. PC 는 그 사유를
    #   「거래소 API 키가 등록되지 않아 잔고를 조회하지 못했습니다 — 인스턴스
    #   설정에서 API 키를 연결해 주세요」로 적는다(`instanceAssetNote.NO_KEYS_NOTE`).
    #   모의는 키를 **애초에 쓰지 않으므로** 넣어도 안 풀린다. 할 수 없는 일을
    #   시키는 안내다(§178).
    #   ★키가 «있는» 모의 국내 코인 계좌는 더 나빴다★ 아래 국내 갈래는 `is_mock` 을
    #   보지 않고 `get_crypto_exchange(broker_type)` 로 **실거래소**에 그 키로 붙어,
    #   모의 인스턴스 화면에 실계좌 잔고·보유코인을 그렸다. 글로벌(spot·futures)
    #   갈래는 `mock_adapter` 가드가 있었지만 그 역시 **키 검사 뒤**라 키 없는 모의는
    #   닿지도 못했다.
    #   ★화면은 0줄 바뀐다★ PC 는 `mock_adapter` 를 이미 「모의(paper) 인스턴스라
    #   거래소 실잔고를 조회하지 않습니다」로 적고 **실패로 세지 않는다**
    #   (`instanceAssetNote.MOCK_ACCOUNT_NOTE` · `cryptoBalanceTargets` 의 주석은
    #   서버가 이렇게 한다고 이미 적어 두고 있었다 — 그 약속을 이제 서버가 지킨다).
    #   판정은 `open-orders` 와 **같은 한 벌**이다(`is_paper_instance`).
    # ★사유는 «거래소가 말한 것» 을 옮긴다(2026-09-19 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹)★
    #   미체결 라우트가 먼저 고친 그 한 벌(`open_orders_error_reason`)을 그대로 쓴다 —
    #   종전에는 예외 «이름» 만 남겨, PC 「거래소 잔고를 조회하지 못했습니다 ·
    #   error: RuntimeError · …」 · 폰 연결확인 「거래소가 이 키를 받아 주지
    #   않았습니다」로 나가, 키 만료·IP 미등록·호출제한 중 무엇인지 고객이 못 읽었다.
    from app.services.instance_open_orders import (
        is_paper_instance,
        open_orders_error_reason,
    )

    if is_paper_instance(ac, inst.broker_type, bool(getattr(inst, "is_mock", False))):
        return _empty("mock_adapter")

    api_key = _decrypt(inst.api_key_enc) if inst.api_key_enc else ""
    api_secret = _decrypt(inst.api_secret_enc) if inst.api_secret_enc else ""
    if not api_key or not api_secret:
        return _empty("no_keys")

    # 가동 중이면 런타임 broker 재사용, 아니면 임시 어댑터 생성 (READ-ONLY)
    rt = instance_manager._runtime.get(instance_id)
    adapter = rt.broker if (rt and rt.broker) else None
    owns_adapter = False

    if ac in ("spot", "futures"):
        # ★글로벌 거래소 갈래(조각 ㋿¹⁸⁸)★ 국내 갈래와 어댑터도 잔고 모양도 다르다
        #   (ccxt 는 `CryptoBalance` 가 아니라 원본 dict 를 준다) — 그래서 갈래를 가른다.
        #   ★임시 어댑터를 열 수 있다★ `crypto_factory` 에는 없지만
        #   `UnifiedRegistry.get_adapter` 에 `spot`→`SpotCCXTAdapter` ·
        #   `futures`→`CCXTAdapter` 갈래가 이미 있고 생성자가 키를 받는다(`connect()` 불필요).
        #   그래서 **중지된 계좌도** 잔고를 볼 수 있다(조각 ㋿¹⁷⁵′ 이 없다고 적은 그 길).
        from app.adapters.unified_registry import UnifiedRegistry
        from app.services.instance_sync_engine import (
            ccxt_holdings, ccxt_market_type, unvalued_ccxt_symbols,
        )

        if adapter is None:
            try:
                adapter = UnifiedRegistry.get_adapter(
                    user_id=current_user.id,
                    broker_type=inst.broker_type,
                    account_no=getattr(inst, "account_no", "") or "",
                    is_mock=bool(getattr(inst, "is_mock", True)),
                    api_key=api_key,
                    api_secret=api_secret,
                    asset_class=ac,
                    instance_id=inst.id,
                )
            except Exception as e:  # noqa: BLE001
                return _empty(open_orders_error_reason(e))
            if adapter is None:
                return _empty("no_adapter")
            owns_adapter = True

        try:
            # ★모의 어댑터의 잔고는 실잔고가 아니다★ (2026-09-05 조각 ㋿¹⁸⁹)
            #   `CCXTAdapter`/`SpotCCXTAdapter` 는 `_mock` 이면 `get_balance()` 가
            #   하드코딩 상수(`MOCK_BALANCE` — 선물 5,000 USDT · 현물 10,000 USDT+0.05 BTC)를
            #   돌려준다. 선물 쪽 상수는 `{"total": {"USDT": 5000.0}}` 라 `_ccxt_parts` 가
            #   **정상으로 해석**해 버려, 고객이 넣은 적 없는 5,000 USDT 가 PC 통합 대시보드
            #   KPI 「총 평가금액」에 실잔고로 떴다(§178).
            #   ★같은 판정이 이미 있다★ `instance_sync_engine._sync_one` 은 방송 직전에
            #   `not getattr(rt.broker, "_mock", False)` 로 같은 이유를 적어 두고 막는다 —
            #   직전 조각 ㋿¹⁸⁸ 이 라우트를 넓히며 그 가드만 빠뜨렸다. 새 규칙이 아니라
            #   **이미 합의된 판정 한 벌**을 같은 자리에 세운다.
            if getattr(adapter, "_mock", False):
                return _empty("mock_adapter")

            balance = await adapter.get_balance()
            if not isinstance(balance, dict):
                # 모양을 모르는 응답을 0 으로 지어내지 않는다(§178).
                return _empty("unreadable_balance")

            market_type = ccxt_market_type(adapter)
            symbols = unvalued_ccxt_symbols(balance, market_type)
            prices: dict = {}
            if symbols:
                raw = await adapter.get_tickers(symbols)
                if isinstance(raw, dict):
                    for sym in symbols:
                        tick = raw.get(sym)
                        if not isinstance(tick, dict):
                            continue
                        px = tick.get("last")
                        if px is None:
                            px = tick.get("close")
                        try:
                            px = float(px)
                        except (TypeError, ValueError):
                            continue
                        if px > 0:
                            prices[sym] = px

            holdings = ccxt_holdings(balance, prices, market_type)
            if holdings is None:
                # 정산 통화를 못 찾았거나 시세를 하나라도 못 받았다 — 값을 짓지 않는다.
                return _empty("no_quote")

            totals = balance.get("total") or {}
            frees = balance.get("free") or {}
            settle = next(
                (c for c in ("USDT", "USDC", "BUSD", "USD") if c in totals), None
            )
            total = float(totals.get(settle, 0) or 0) if settle else 0.0
            available = float(frees.get(settle, 0) or 0) if settle else 0.0

            return {
                "instance_id": instance_id, "exchange": inst.broker_type,
                "available_krw": available, "total_krw": total,
                "holdings": holdings,
                "total_eval_krw": total + sum(h["eval_krw"] for h in holdings),
                "reason": None,
            }
        except Exception as e:  # noqa: BLE001
            return _empty(open_orders_error_reason(e))
        finally:
            if owns_adapter and adapter is not None:
                close = getattr(adapter, "close", None)
                if close is not None:
                    try:
                        await close()
                    except Exception:
                        pass

    try:
        if adapter is None:
            adapter = get_crypto_exchange(inst.broker_type)
            owns_adapter = True
            await adapter.connect(api_key, api_secret)
        balances = await adapter.get_balance()  # READ-ONLY: 전 코인 반환
        krw = next((b for b in balances if getattr(b, "currency", "") == "KRW"), None)
        # ★§178★ `balance` 의 뜻은 거래소마다 다르다 — 업비트는 '주문가능' 이라
        #   그대로 읽으면 묶인 예수금이 총액에서 빠지고 `available` 에서 **두 번** 빠진다.
        #   총 보유는 어댑터가 채운 `total` 로 읽는다(`crypto_base.total_holding`).
        total = total_holding(krw) if krw is not None else 0.0
        locked = float(getattr(krw, "locked", 0) or 0) if krw is not None else 0.0
        available = total - locked

        # 보유 0 초과 코인마다 현재가(public 시세)로 평가. 주문 절대 없음.
        async def _coin_price(coin: str) -> float:
            """public 시세로 KRW 현재가. 실패 시 0(평가는 매수가로 폴백)."""
            try:
                tk = await adapter.get_ticker(f"KRW-{coin}")
                return float(getattr(tk, "trade_price", 0) or 0)
            except Exception:
                return 0.0

        holdings = []
        for b in balances:
            cur = str(getattr(b, "currency", "") or "").upper()
            if not cur or cur == "KRW":
                continue
            qty = total_holding(b)  # 가용+묶인 총 보유(매도 주문에 묶인 수량도 고객 것)
            if qty <= 0:
                continue
            avg = float(getattr(b, "avg_buy_price", 0) or 0)
            price = await _coin_price(cur)
            # 현재가 조회 실패(0)면 매수가로 폴백 평가(가짜 금지, 최선 근사)
            eval_price = price if price > 0 else avg
            row = {
                "currency": cur,
                "balance": qty,
                "avg_buy_price": avg,
                "current_price": price,
                "eval_krw": qty * eval_price,
            }
            # ★2026-09-05 조각 ㋿¹⁹³′ᵃ³★ `balance` 는 **가용+묶인**이라 매도 수량의
            #   기준이 될 수 없다(`total_holding` 의 독스트링이 「주문 산정에 쓰지
            #   마라」고 못박은 그 값이다). 그런데 PC 의 매도 [100%] 는 그 칸을 읽어
            #   왔고, 미체결 매도가 걸린 코인에서는 거래소가 통째로 되돌린다.
            #   묶인 수량은 이미 손에 있다 — 국내 어댑터 셋이 `locked` 를 채운다
            #   (업비트·빗썸·코인원). KRW 예수금은 이 라우트가 이미 같은 셈을 쓴다.
            #   ★셀 수 있을 때만 싣는다★ `locked` 가 숫자가 아니면 키를 아예 넣지
            #   않는다 — 0 으로 대신하면 팔 수 있는 코인을 못 팔게 막고, `balance`
            #   로 대신하면 지금 있는 병을 그대로 두면서 값이 있는 척하게 된다.
            lk = getattr(b, "locked", None)
            if isinstance(lk, (int, float)) and not isinstance(lk, bool):
                #  묶인 수량이 총 보유보다 크게 오는 거래소가 있어도 음수를 싣지
                #  않는다(수량 칸이다). 위로도 총 보유를 넘지 않는다.
                row["available"] = max(0.0, min(qty, qty - float(lk)))
            holdings.append(row)

        holdings.sort(key=lambda h: h["eval_krw"], reverse=True)
        # ★§178★ 합산의 KRW 항은 `available`(=총KRW−묶인KRW)이 아니라 **총 KRW** 다.
        #   예전에는 `available` 을 더해서, 지정가 매수 주문을 걸어 둔 고객은 주문에
        #   묶인 예수금만큼 자산이 **사라진 화면**을 봤다 — PC 는 이 값을 「총 평가금액」
        #   (`UnifiedDashboard.tsx`)과 인스턴스 「보유자산」(`useInstanceHydrate.ts`)으로
        #   찍는다. 묶인 돈도 고객 돈이고, 체결되면 그대로 코인 평가로 옮겨 갈 뿐이다.
        #   폰이 보는 `/api/crypto/balance` 는 처음부터 `krw.balance + Σ평가` 라 안 뺐다 —
        #   같은 계좌를 두 화면이 다른 금액으로 말하던 것을 총 KRW 쪽으로 맞춘다.
        #   `available_krw` 는 '지금 주문에 쓸 수 있는 돈' 이라 그대로 둔다(용도가 다르다).
        total_eval_krw = total + sum(h["eval_krw"] for h in holdings)

        return {
            "instance_id": instance_id, "exchange": inst.broker_type,
            "available_krw": available, "total_krw": total,
            "holdings": holdings, "total_eval_krw": total_eval_krw,
            "reason": None,
        }
    except Exception as e:  # noqa: BLE001
        return _empty(open_orders_error_reason(e))
    finally:
        if owns_adapter and adapter is not None:
            try:
                await adapter.disconnect()
            except Exception:
                pass


@router.get("/{instance_id}/open-orders", summary="인스턴스 미체결 주문 (READ-ONLY)")
async def get_instance_open_orders(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """거래소에 «걸려 있는» 주문 목록. READ-ONLY — 주문·취소·정정 0줄.

    ★왜 냈나(조각 ᵒᵐᶜ-b¹ᵇ¹)★ 인스턴스 주문(`POST /{id}/order`)은 DB `Order` 표에
    행을 남기지 않아 `/api/account/pending` 에 안 잡히고, 화면의 「미체결」 표는
    키움 브리지 국내주식 장부뿐이다. 그래서 코인 주문을 낸 고객은 자기 주문이
    걸려 있는지를 이 제품 안에서 확인할 길이 **0개**였다.

    ★`items` 의 두 뜻을 뭉치지 않는다(§178)★
      · `[]`   — 물어봤고 걸린 주문이 없다
      · `null` — 물어보지 못했다(키 없음·어댑터 없음·조회 실패·미지원 자산군)
    판정 규칙은 `services/instance_open_orders` 한 벌이다.
    """
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(404, "인스턴스를 찾을 수 없습니다.")

    from app.services.instance_open_orders import (
        SUPPORTED_ASSET_CLASSES, adapter_is_sandbox, empty_open_orders,
        is_paper_instance, normalize_open_orders, paper_may_reach_testnet,
        open_orders_error_reason,
    )
    from app.services.instance_manager import _decrypt

    ac = getattr(inst, "asset_class", None) or "stock"
    exchange = inst.broker_type

    def _empty(reason: str) -> dict:
        return empty_open_orders(instance_id, exchange, ac, reason)

    # ★400 으로 막지 않는다★ 화면은 자산군을 가리지 않고 이 문을 두드리고, 「여기서는
    #   확인할 수 없다」를 그대로 적어야 한다. 오류로 돌려주면 그 문장이 「조회 실패」가
    #   되어 고객이 다시 눌러 볼 수 있는 것처럼 보인다 — 다시 눌러도 안 된다.
    if ac not in SUPPORTED_ASSET_CLASSES:
        return _empty("unsupported_asset_class")

    # ★국내주식 OCX 브리지는 «키 검사보다 먼저» 가른다★ (2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ)
    #   그 연결은 고객 PC 의 키움 컨트롤이라 API 키를 애초에 쓰지 않는다 — 아래
    #   `no_keys` 로 떨어지면 「API 키가 연결되어 있지 않아」라는 **거짓 사유**가
    #   고객 화면에 적힌다(§178). 그 브리지에는 미체결 조회 메서드가 0개이므로
    #   여기서 그 사실을 그대로 적고, 어댑터도 짓지 않는다.
    #   ★그중 «모의» 는 「조회가 없다」가 아니다 — 제품 안 엔진이 받았다★
    #   (2026-09-20 조각 ᵈʳᵛ-l · 소스로 셌다) `UnifiedRegistry.get_adapter` 의 `ocx`
    #   갈래는 `is_mock` 이면 `KiwoomBridgeBroker(is_mock=True)` 를 주는데, 그 어댑터는
    #   생성자에서 `self._mock = MockBroker(is_mock=True)` 를 만들고 `buy`·`sell`·
    #   `get_balance`·`cancel_order` 가 첫 줄에서 그 `_mock` 에 위임한다 — **브리지에
    #   한 번도 닿지 않는다**(`kiwoom_bridge_broker.py:70·204·228`). 그래서 종전
    #   `adapter_no_open_orders`(「이 증권사 연결에는 미체결 조회가 없어 확인하지
    #   못했습니다 — 증권사 앱에서 보세요」)는 **세 마디가 다 거짓이다**(§178) —
    #   증권사 탓이 아니고, 확인 못 한 것도 아니며(모의 엔진은 접수 즉시 체결/미체결을
    #   확정한다 — `mock_broker.py:259`), 영웅문에는 볼 것이 없다.
    #   판정은 `is_paper_instance` 한 벌이고(폰 `paperEngineAccount.OCX_PAPER_ENGINE_BROKERS`
    #   와 같은 값), 이제 이 라우트가 `connection_type` 을 **넘겨서** 그 갈래를 쓴다.
    #   ★목록 밖 증권사(삼성·미래에셋·대신·NH)는 한 글자도 안 바뀐다★ 그 넷은 `ocx`
    #   갈래에 닿기 전에 `get_adapter` 가 `None` 을 돌려주므로(오주문 방지 게이트)
    #   제품 안 엔진이 받은 것이 아니다 — 아래 종전 사유로 그대로 간다.
    conn_type = str(getattr(inst, "connection_type", "") or "")
    if ac == "stock" and conn_type.lower() == "ocx":
        if is_paper_instance(ac, exchange, bool(getattr(inst, "is_mock", False)), conn_type):
            return _empty("mock_adapter")
        return _empty("adapter_no_open_orders")

    # ★모의투자 인스턴스도 «키 검사보다 먼저» 가른다★ (2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᵈ)
    #   판정은 `services/instance_open_orders.is_paper_instance` 한 벌이고, 그 함수
    #   머리말이 근거를 적는다. 여기서 안 가르면 세 가지가 어긋난다 —
    #     ⑴ 키 없는 모의(무료체험 기본값)는 `no_keys` 로 떨어져 「API 키가 연결되어
    #        있지 않아」라는 **거짓 사유**가 적힌다(모의는 키를 안 쓴다).
    #     ⑵ 가동 중인 모의 코인은 런타임 `PaperCryptoBroker` 에 조회 메서드가 없어
    #        `adapter_no_open_orders` 가 되어 「이 거래소 연결에는 미체결 조회가
    #        없어」로 읽힌다 — 거래소 탓이 아니다.
    #     ⑶ ★키가 남아 있는 모의 코인★ 은 아래 코인 갈래가 `is_mock` 을 보지 않고
    #        `get_crypto_exchange` 로 **실거래소**에 붙어, 모의투자 인스턴스 화면에
    #        **실계좌에 걸린 진짜 주문**을 그렸다(§178).
    #   화면 문구는 이미 있다 — `mock_adapter` → 「모의 계좌라 거래소에 걸린 주문이
    #   없습니다」(PC·폰 `coinOpenOrders.ts` 한 벌). 프론트 0줄.
    api_key = _decrypt(inst.api_key_enc) if inst.api_key_enc else ""
    api_secret = _decrypt(inst.api_secret_enc) if inst.api_secret_enc else ""
    has_keys = bool(api_key and api_secret)
    is_paper = bool(getattr(inst, "is_mock", False))

    # ★모의 현물·선물에 키가 있으면 «묻고 나서» 말한다★ (2026-09-18 조각 ᵃ¹)
    #   위 가름은 모의 인스턴스를 **한 덩어리로** `mock_adapter` 로 답했는데, 그
    #   문장(「모의 계좌라 거래소에 걸린 주문이 없습니다」)은 모의 현물·선물에
    #   **거짓일 수 있다** — 키가 있고 거래소가 sandbox 를 지원하면 그 주문은
    #   testnet 에 진짜로 걸려 있다(`ccxt_adapter.py` `set_sandbox_mode`). 그러면
    #   고객은 걸린 주문을 없는 것으로 읽고 같은 주문을 한 번 더 낸다.
    #   ★실서버로는 한 걸음도 안 간다★ 아래 갈래는 어댑터를 `is_mock=True` 로 짓고
    #   (=sandbox 또는 인메모리), 그것이 정말 sandbox 인지 `adapter_is_sandbox` 로
    #   다시 물은 뒤에만 조회한다. sandbox 가 아니면 종전 그대로 `mock_adapter`.
    if is_paper_instance(ac, exchange, is_paper) and not paper_may_reach_testnet(
        ac, is_paper, has_keys
    ):
        return _empty("mock_adapter")

    if not has_keys:
        return _empty("no_keys")

    # 가동 중이면 런타임 broker 재사용, 아니면 임시 어댑터 (crypto-balance 와 같은 길)
    rt = instance_manager._runtime.get(instance_id)
    adapter = rt.broker if (rt and rt.broker) else None
    owns_adapter = False

    # ★해외주식 — «조회를 가진 연결»만 묻는다★ (2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᵇ)
    #   `kis_us` 는 `KisOverseasBroker.get_open_orders()`(inquire-ccnl · 미체결만).
    #   Alpaca 는 `get_orders` 를 갖고 있지만 **쓰지 않는다** — `status=all` 이라
    #   체결·취소까지 섞여 오고 예외를 `[]` 로 삼킨다. 그 목록을 「걸려 있는 주문」
    #   으로 그리면 없는 주문을 있다고, 있는 주문을 없다고 말한다(§178).
    #   이름이 `get_open_orders` 인 연결에만 묻고, 없으면 사유를 적는다.
    if ac == "us_stock":
        from app.adapters.unified_registry import UnifiedRegistry

        if adapter is None:
            try:
                adapter = UnifiedRegistry.get_adapter(
                    user_id=current_user.id,
                    broker_type=exchange,
                    account_no=getattr(inst, "account_no", "") or "",
                    is_mock=bool(getattr(inst, "is_mock", True)),
                    api_key=api_key,
                    api_secret=api_secret,
                    asset_class=ac,
                    instance_id=inst.id,
                )
            except Exception as e:  # noqa: BLE001
                return _empty(open_orders_error_reason(e))
            if adapter is None:
                return _empty("no_adapter")
            owns_adapter = True
        fn = getattr(adapter, "get_open_orders", None)
        if fn is None:
            return _empty("adapter_no_open_orders")
        try:
            # ★모의도 «진짜로» 묻는다★ KIS 모의투자는 실제 서버라 미체결이 실재한다
            #   (`VTTS3035R`). ccxt 갈래의 `_mock` 가드는 인메모리 흉내 어댑터를
            #   가르는 것이라 여기에 해당하지 않는다 — 여기서 묻지 않으면 모의로
            #   연습하는 고객은 자기 주문이 걸렸는지 영영 못 본다.
            rows = normalize_open_orders(await fn(), source="kis_overseas")
        except Exception as e:  # noqa: BLE001
            return _empty(open_orders_error_reason(e))
        finally:
            if owns_adapter and adapter is not None:
                try:
                    await adapter.disconnect()
                except Exception:
                    pass
        return {
            "instance_id": instance_id, "exchange": exchange, "asset_class": ac,
            "supported": True, "items": rows, "reason": None,
        }

    # ★국내주식 — 한국투자 OpenAPI 연결에만 묻는다★ (2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ)
    #   `HantuBroker.get_open_orders()`(inquire-daily-ccld · CCLD_DVSN=02 · 미체결만).
    #   키움 OCX 브리지는 위(키 검사 앞)에서 이미 갈렸다 — 여기 닿지 않는다.
    #   ★끊지 않는다(`owns_adapter` 를 안 세운다)★ 국내주식 연결은 `broker_registry`
    #   가 들고 도는 **공용 연결**이다(`get_or_connect`). 코인·해외주식 갈래처럼
    #   `disconnect()` 하면 지금 매매 중인 인스턴스의 연결까지 끊는다.
    if ac == "stock":
        from app.adapters.unified_registry import UnifiedRegistry

        if adapter is None:
            try:
                adapter = await UnifiedRegistry.get_adapter_async(
                    user_id=current_user.id,
                    broker_type=exchange,
                    account_no=getattr(inst, "account_no", "") or "",
                    is_mock=bool(getattr(inst, "is_mock", True)),
                    api_key=api_key,
                    api_secret=api_secret,
                    connection_type=getattr(inst, "connection_type", "") or "openapi",
                    asset_class=ac,
                    instance_id=inst.id,
                )
            except Exception as e:  # noqa: BLE001
                return _empty(open_orders_error_reason(e))
            if adapter is None:
                return _empty("no_adapter")
        fn = getattr(adapter, "get_open_orders", None)
        if fn is None:
            return _empty("adapter_no_open_orders")
        try:
            # ★모의도 «진짜로» 묻는다★ KIS 모의투자는 실제 서버라 미체결이 실재한다
            #   (`VTTC8001R`) — 해외주식 갈래와 같은 판단이다.
            rows = normalize_open_orders(await fn(), source="kis_domestic")
        except Exception as e:  # noqa: BLE001
            return _empty(open_orders_error_reason(e))
        return {
            "instance_id": instance_id, "exchange": exchange, "asset_class": ac,
            "supported": True, "items": rows, "reason": None,
        }

    # ★`spot` 과 `futures` 를 한 갈래로 묻는다★ (2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²)
    #   둘 다 ccxt 어댑터고 메서드 이름이 `get_orders` 로 같다
    #   (`SpotCCXTAdapter.get_orders` · `CCXTAdapter.get_orders`). 어댑터를 고르는
    #   것은 `UnifiedRegistry` 한 벌이라 여기서 거래소를 다시 가르지 않는다.
    if ac in ("spot", "futures"):
        from app.adapters.unified_registry import UnifiedRegistry

        if adapter is None:
            try:
                adapter = UnifiedRegistry.get_adapter(
                    user_id=current_user.id,
                    broker_type=exchange,
                    account_no=getattr(inst, "account_no", "") or "",
                    is_mock=bool(getattr(inst, "is_mock", True)),
                    api_key=api_key,
                    api_secret=api_secret,
                    asset_class=ac,
                    instance_id=inst.id,
                )
            except Exception as e:  # noqa: BLE001
                return _empty(open_orders_error_reason(e))
            if adapter is None:
                return _empty("no_adapter")
            owns_adapter = True
        try:
            # ★모의 어댑터는 물어볼 것이 없다★ 두 ccxt 어댑터
            #   (`SpotCCXTAdapter.get_orders`·`CCXTAdapter.get_orders`) 는 `_mock`
            #   이면 **올려 보낸다** — 잰 적 없는 것을 `[]` 로 답하면 「거래소에 걸린
            #   주문이 없다」는 말이 되기 때문이다(crypto-balance 와 같은 가드).
            #   그런데 그대로 두면 사유가 `error: RuntimeError` 가 되어 고객에게
            #   「조회가 실패했다」로 보인다 — 실패가 아니라 «물어볼 것이 없는»
            #   것이라 여기서 먼저 가른다.
            if getattr(adapter, "_mock", False):
                return _empty("mock_adapter")
            # ★모의 인스턴스는 «sandbox 로 붙었다»고 어댑터가 말한 회에만 묻는다★
            #   (2026-09-18 조각 ᵃ¹) 모르는 어댑터·옛 런타임 broker 는 False 다 —
            #   모의 계좌를 실서버에 묻는 일이 한 번도 없어야 한다. 그 회의 답은
            #   종전과 같은 `mock_adapter` 다(거래소에 닿지 않는 모의이므로 참이다).
            if is_paper and not adapter_is_sandbox(adapter):
                return _empty("mock_adapter")
            fn = getattr(adapter, "get_orders", None)
            if fn is None:
                return _empty("adapter_no_open_orders")
            rows = normalize_open_orders(await fn(), source="ccxt")
        except Exception as e:  # noqa: BLE001
            return _empty(open_orders_error_reason(e))
        finally:
            if owns_adapter and adapter is not None:
                close = getattr(adapter, "close", None)
                if close is not None:
                    try:
                        await close()
                    except Exception:
                        pass
        return {
            "instance_id": instance_id, "exchange": exchange, "asset_class": ac,
            "supported": True, "items": rows, "reason": None,
        }

    from app.adapters.crypto_factory import get_crypto_exchange

    try:
        if adapter is None:
            adapter = get_crypto_exchange(exchange)
            owns_adapter = True
            await adapter.connect(api_key, api_secret)
        fn = getattr(adapter, "get_open_orders", None)
        if fn is None:
            return _empty("adapter_no_open_orders")
        rows = normalize_open_orders(await fn(), source="crypto")
    except Exception as e:  # noqa: BLE001
        return _empty(open_orders_error_reason(e))
    finally:
        if owns_adapter and adapter is not None:
            try:
                await adapter.disconnect()
            except Exception:
                pass
    return {
        "instance_id": instance_id, "exchange": exchange, "asset_class": ac,
        "supported": True, "items": rows, "reason": None,
    }


@router.get("/{instance_id}/stock-balance", summary="주식 인스턴스 매수가능 현금 (READ-ONLY)")
async def get_instance_stock_balance(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """★2026-09-05 조각 ㋿¹⁹⁵ᶠ′★ 주식 인스턴스의 **broker 가 말하는** 매수가능 현금.

    ★왜 `Account.cash_balance` 로 대신하면 안 되나(직전 회차가 실측한 그대로)★
      폰·PC 의 인스턴스 주문은 `POST /api/instances/{id}/order`(`:440`) 로
      **broker 어댑터에 직행**하고 `Account.cash_balance` 게이트(`order.py:60`)를
      타지 않는다. 그러니 그 값을 「매수가능」이라 적으면 실계좌에서 거짓이다(§178).

    ★READ-ONLY★ 주문·체결 **0줄**. 키 복호화도 임시 어댑터 생성도 하지 않는다 —
      **가동 중인 런타임 broker**(`instance_manager._runtime`)의 `get_balance()` 만
      읽는다. 그 객체가 바로 이 주문이 갈 곳이라, 여기서 읽은 수가 주문이 마주할 수다.
      중지된 계좌는 잔고를 **지어내지 않고** `reason="not_running"` 으로 낸다
      (코인 갈래처럼 임시 어댑터를 여는 길은 이 조각이 열지 않았다 — 키를 만지는 일은
      별도 판단이 필요하다).

    코인·글로벌 거래소는 `/{id}/crypto-balance` 가 이미 있다 — 갈래를 겹치지 않는다.
    """
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(404, "인스턴스를 찾을 수 없습니다.")

    ac = getattr(inst, "asset_class", None) or "stock"

    def _empty(reason: str) -> dict:
        return {
            "instance_id": instance_id,
            "broker_type": getattr(inst, "broker_type", None),
            "asset_class": ac,
            "is_mock": bool(inst.is_mock) if inst.is_mock is not None else None,
            "available_cash": None,
            "total_asset": None,
            "stock_value": None,
            # 「이 현금이 어느 칸의 값인가」 — 증권사가 알려 준 이름표(모르면 None)와,
            # 이 경로가 이름표를 실을 수 있는가. 둘 다 어댑터가 말한 것만 옮긴다.
            "cash_field": None,
            "cash_field_expected": False,
            # 보유 종목 목록(READ-ONLY, 조각 WO-D1) — `None` = 물어보지 못했다,
            # `[]` = 물어봤고 보유가 없다. 아래서 못 읽으면 덮지 않는다(§178).
            "holdings": None,
            "reason": reason,
        }

    if ac in ("crypto", "spot", "futures"):
        # 코인 갈래는 원화·코인이 섞여 모양이 다르다. 여기서 답하는 척하지 않는다.
        return _empty("use_crypto_balance")

    rt = instance_manager._runtime.get(instance_id)
    broker = getattr(rt, "broker", None) if rt else None
    if broker is None:
        # 중지·일시정지·재기동 직후 — 물어볼 곳이 없다. 0 을 만들지 않는다(§178).
        return _empty("not_running")

    try:
        bal = await broker.get_balance()
    except Exception as e:  # noqa: BLE001
        # ★증권사가 말한 것을 버리지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹ᵅ)★
        #   종전에는 `error: RuntimeError` 만 남겨, 폰 [연결 확인] 이 그것을 그대로
        #   「증권사가 알려 온 사유: error: RuntimeError」로 적었다 — 토큰 만료인지
        #   IP 미등록인지 브리지가 꺼진 것인지 고객이 읽을 길이 없었다.
        #   미체결·코인잔고 라우트가 쓰는 그 한 벌(`open_orders_error_reason`)을
        #   그대로 쓴다(URL·긴 토큰은 그 안에서 지워진다).
        from app.services.instance_open_orders import open_orders_error_reason
        return _empty(open_orders_error_reason(e))

    def _num(v):
        """숫자로 읽히는 것만 낸다 — 모르면 `None`(0 으로 넘겨짚지 않는다)."""
        if isinstance(v, bool):
            return None
        try:
            f = float(v)
        except (TypeError, ValueError):
            return None
        return f if f == f and f not in (float("inf"), float("-inf")) else None

    def _label(v):
        """문자열로 온 이름표만 낸다 — 그 밖은 None(모른다고 말한다)."""
        return v.strip() or None if isinstance(v, str) else None

    out = _empty("")
    out["available_cash"] = _num(getattr(bal, "available_cash", None))
    out["total_asset"] = _num(getattr(bal, "total_asset", None))
    out["stock_value"] = _num(getattr(bal, "stock_value", None))
    # ★이름표는 어댑터가 실제로 받은 것만 옮긴다★ (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″)
    #   키움 브리지의 `deposit` 키에는 **주문가능금액**과, 옛 브리지가 그 자리에
    #   덮어쓰던 **추정예탁자산(계좌 총액)** 이 둘 다 들어올 수 있다. 이름표가 없으면
    #   여기서 「주문가능금액이다」라고 단정하지 않는다 — 화면이 그 사실을 말한다(§178).
    out["cash_field"] = _label(getattr(bal, "cash_field", None))
    out["cash_field_expected"] = getattr(bal, "cash_field_expected", None) is True
    # 한 칸도 못 읽었으면 성공이라고 말하지 않는다.
    out["reason"] = None if out["available_cash"] is not None else "unreadable_balance"

    # ── 보유 종목(READ-ONLY, 조각 WO-D1 · Q-180) ──────────────────────────────
    # PC 가 서버 경로(KIS 등 OpenAPI) 인스턴스를 고르면 % 수량 버튼의 매도 기준이
    # 될 보유목록이 없었다 — 이 라우트는 이미 **가동 중인 런타임 broker** 에 붙어
    # 있으므로 그 broker 의 `get_holdings()` 를 한 벌 더 읽는다(새 연결·새 어댑터 0개,
    # `get_balance()` 와 같은 broker 인스턴스). 못 읽으면(`None`) `holdings` 도
    # `None` 으로 둔다 — '물어봤고 없다' 와 '못 물어봤다' 를 섞지 않는다(§178).
    get_holdings_fn = getattr(broker, "get_holdings", None)
    holdings_raw = None
    if callable(get_holdings_fn):
        try:
            holdings_raw = await get_holdings_fn()
        except Exception:  # noqa: BLE001
            holdings_raw = None

    def _holding_row(h) -> dict | None:
        try:
            code = str((h.get("code") or h.get("symbol") or "")).strip()
            qty = _num(h.get("qty"))
        except AttributeError:
            return None
        if not code or qty is None or qty <= 0:
            return None
        row = {
            "code": code,
            "name": str(h.get("name") or ""),
            "quantity": qty,
            "avg_price": _num(h.get("avg_price")) or 0.0,
            "current_price": _num(h.get("cur_price")) or 0.0,
            "profit": _num(h.get("pnl")) or 0.0,
            "profit_rate": _num(h.get("pnl_rate")) or 0.0,
            "eval_amount": _num(h.get("eval_amount")) or 0.0,
        }
        # ★매매가능수량은 있을 때만 싣는다★ 0 으로 채우면 팔 수 있는 주식을
        # 못 팔게 막는다 — `hantu_broker.get_holdings` 의 `available` 과 같은 사정.
        avail = _num(h.get("available"))
        if avail is not None:
            row["sellable_qty"] = avail
        return row

    if isinstance(holdings_raw, list):
        out["holdings"] = [r for r in (_holding_row(h) for h in holdings_raw) if r is not None]

    return out


#: 모의 계좌가 `config['mock_state']` 가 **아니라** DB(`PaperAccountState`)에 사는
#  자산군. 지금은 코인 하나다 — `UnifiedRegistry` 가 `asset_class='crypto'` 이고
#  `is_mock` 이면 `PaperCryptoBroker(user_id=...)` 를 주고, 그 어댑터는 계좌를
#  사용자·자산군 단위 DB 행에서 읽고 쓴다(`mock_broker.PaperCryptoBroker`).
DB_BACKED_MOCK_ASSET_CLASSES = frozenset({"crypto"})

#: 멈춰 있는 DB 계좌를 되돌려 달라는 회에 할 말. ★막다른 길로 두지 않는다★
#  되는 길이 실제로 있다 — 계좌를 켜면 런타임 어댑터가 서고, 그 `reset()` 이
#  DB 에도 적는다(`PaperCryptoBroker.reset`).
MOCK_RESET_NEEDS_RUNNING = (
    "이 코인 모의 계좌의 예수금·보유는 계좌가 멈춰 있는 동안에는 되돌릴 수 없습니다"
    "(코인 모의 계좌는 계좌 설정이 아니라 서버의 모의투자 계좌에 있습니다). "
    "계좌를 [시작] 한 뒤 다시 [초기화] 를 눌러 주세요."
)


def _mock_runtime_reset_fn(instance_id: int):
    """이 인스턴스의 런타임에서 «제 손으로 되돌릴 줄 아는» 쪽을 골라 준다.

    ★밖에서 property 에 대입하지 않는다★ `MockBroker.balance`·`holdings` 는 setter
    없는 property 라 대입하면 `AttributeError` 다 — 종전 이 라우트가 늘 500 이던
    이유다(`test_instance_reset_mock_runtime`).
    ★`_mock` 이 객체가 아닐 수 있다★ `ccxt_adapter._mock` 은 bool 이다.
    """
    rt = instance_manager._runtime.get(instance_id)
    if not rt or rt.broker is None:
        return None
    target = getattr(rt.broker, "_mock", None)
    if not callable(getattr(target, "reset", None)):
        target = rt.broker
    fn = getattr(target, "reset", None)
    return fn if callable(fn) else None


@router.post("/{instance_id}/reset-mock", summary="모의투자 state 리셋 (v10.8.2)")
async def reset_mock_state(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """모의투자 인스턴스의 잔고/holdings/orders 를 초기 상태로 리셋.

    Reset 정책:
    - balance = 10,000,000원
    - holdings, orders 비움
    - inst.config['mock_state'] 도 제거
    - 가동 중인 broker._mock 도 즉시 리셋
    - ★멈춰 있는 코인 모의 계좌는 거절한다★ 그 계좌는 DB 에 살아 여기서 되돌릴
      길이 없다 — 아무것도 지우지 않고 `ok:false` 로 되는 길을 알려 준다.
    """
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(404, "인스턴스를 찾을 수 없습니다.")
    if not inst.is_mock:
        raise HTTPException(400, "실거래 인스턴스는 리셋할 수 없습니다.")

    # ★지우기 **전에** 되돌릴 수 있는지 본다 (2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′³ᵃ)★
    #   코인 모의 계좌는 `config['mock_state']` 에 살지 않는다 — DB
    #   `PaperAccountState`(사용자·자산군 단위)에 산다(`PaperCryptoBroker`).
    #   그래서 멈춰 있는 코인 계좌에서 이 라우트가 하는 일은 «사본 한 벌을 지우는 것»
    #   뿐이고, 다음 시작 때 `_load_from_db` 가 **되돌리기 전 계좌를 그대로 다시**
    #   올린다. 그런데 답은 「되돌렸습니다 — 다음 시작 때 기본 예수금으로 시작합니다」
    #   였다 — 일어나지 않을 일을 약속한 것이다(§178).
    #   ★되돌릴 길이 있을 때만 손댄다★ 못 되돌리는 회는 사본도 지우지 않고(반쯤
    #   지워 두면 무엇이 남았는지 아무도 모른다) **되는 길**을 알려 준다.
    reset_fn = _mock_runtime_reset_fn(instance_id)
    asset_class = (getattr(inst, "asset_class", None) or "stock")
    if reset_fn is None and str(asset_class).lower() in DB_BACKED_MOCK_ASSET_CLASSES:
        return {
            "ok": False,
            "instance_id": instance_id,
            "balance": None,
            "runtime_reset": False,
            "message": MOCK_RESET_NEEDS_RUNNING,
        }

    # DB persist 제거
    new_config = dict(inst.config or {})
    new_config.pop("mock_state", None)
    inst.config = new_config
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(inst, "config")
    db.commit()

    runtime_cash: Optional[float] = None
    if reset_fn is not None:
        runtime_cash = float(reset_fn())

    # ★잔고를 지어내지 않는다(§178)★ 런타임을 실제로 되돌린 회만 그 수를 적는다.
    #   멈춰 있는 계좌는 `mock_state` 가 지워졌을 뿐이라, 예수금은 **다음 시작 때**
    #   정해진다 — 그 수를 지금 적으면 재지 않은 금액을 답이 짓는 것이다.
    if runtime_cash is not None:
        message = f"모의투자 계좌를 되돌렸습니다 — 예수금 {runtime_cash:,.0f}원"
    else:
        message = "모의투자 계좌를 되돌렸습니다 — 다음 시작 때 기본 예수금으로 시작합니다"

    return {
        "ok": True,
        "instance_id": instance_id,
        # 실제로 되돌린 예수금. 멈춰 있어 런타임을 안 만진 회는 None 이다.
        "balance": runtime_cash,
        "runtime_reset": runtime_cash is not None,
        "message": message,
    }


@router.post("/{instance_id}/pause", summary="인스턴스 일시정지")
async def pause_instance(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        result = await instance_manager.pause_instance(db, instance_id, current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return result


@router.post("/{instance_id}/resume-strategies", summary="인스턴스와 함께 멈춘 전략 일괄 재개")
def resume_instance_strategies(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """계좌를 [중지]/[일시정지] 하며 함께 멈춘 예약매매 전략을 한 번에 되살린다.

    ★왜 필요한가 (2026-09-06 실측)★ 인스턴스를 멈추면 그 계좌의 전략이 **한꺼번에**
    'paused' 가 되는데(`pause_strategies_for_instance`), 되살리는 길은 전략 한 건씩
    `POST /api/strategies/scheduled/{id}/resume` 뿐이었다. 전략을 열 개 걸어 둔 고객은
    잠깐 쉬었다 켤 때마다 열 번을 눌러야 했고, 하나를 빠뜨리면 그 종목만 조용히
    멈춘 채 남았다.

    ★인스턴스가 돌고 있을 때만 켠다★ 예약매매 루프는 `ScheduledStrategy.status` 만
    보고 `TradingInstance.status` 는 보지 않는다 — 멈춰 있는 계좌의 전략을 켜면
    화면은 '중지' 인데 실계좌로는 주문이 나간다(§178). 그래서 running 이 아니면
    아무것도 켜지 않고 사유를 돌려준다.

    ★멈춘 이유가 다른 것은 켜지 않는다★ 서킷브레이커·긴급정지·고객이 직접 멈춘
    전략은 건너뛰고 **건수를 그대로 돌려준다**(화면이 숨기지 않고 말한다).
    """
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(status_code=404, detail="인스턴스를 찾을 수 없습니다.")

    if inst.status != "running":
        return {
            "ok": False,
            "reason": "instance_not_running",
            "instance_id": instance_id,
            "instance_status": inst.status,
            "resumed": [],
            "resumed_to": {"pending_entry": 0, "entered": 0},
            "skipped": {"circuit_breaker": 0, "emergency_stop": 0, "manual_pause": 0},
            "paused_total": 0,
        }

    from app.engine.scheduled_strategy_engine import resume_strategies_for_instance
    result = resume_strategies_for_instance(db, instance_id, current_user.id)

    try:
        from app.services.audit_service import record_audit
        record_audit(
            db,
            user_id=current_user.id,
            action="INSTANCE_RESUME_STRATEGIES",
            instance_id=instance_id,
            meta={"resumed": result["resumed"], "skipped": result["skipped"],
                  "asset_class": inst.asset_class},
        )
    except Exception:
        pass

    return {"ok": True, "instance_id": instance_id,
            "instance_status": inst.status, **result}


# ── 전략 할당 (보너스) ─────────────────────────────────────────────────────

@router.post("/{instance_id}/strategies", summary="인스턴스에 전략 할당", status_code=201)
def assign_strategy(
    instance_id: int,
    data: InstanceStrategyAssignRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(status_code=404, detail="인스턴스를 찾을 수 없습니다.")

    existing = db.query(InstanceStrategyModel).filter(
        InstanceStrategyModel.instance_id == instance_id,
        InstanceStrategyModel.strategy_id == data.strategy_id,
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="이미 할당된 전략입니다.")

    is_ = InstanceStrategyModel(
        instance_id=instance_id,
        strategy_id=data.strategy_id,
        params=data.params or {},
        status="active",
    )
    db.add(is_)
    db.commit()
    db.refresh(is_)
    return {"id": is_.id, "instance_id": instance_id, "strategy_id": data.strategy_id, "status": is_.status}


@router.delete("/{instance_id}/strategies/{strategy_id}", summary="전략 할당 해제", status_code=204)
def unassign_strategy(
    instance_id: int,
    strategy_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(status_code=404, detail="인스턴스를 찾을 수 없습니다.")

    is_ = db.query(InstanceStrategyModel).filter(
        InstanceStrategyModel.instance_id == instance_id,
        InstanceStrategyModel.strategy_id == strategy_id,
    ).first()
    if not is_:
        raise HTTPException(status_code=404, detail="할당된 전략을 찾을 수 없습니다.")

    db.delete(is_)
    db.commit()


# ═══════════════════════════════════════════════════════════════════════════
# 인스턴스 주문 취소·정정 (WO-B5, 2026-10-28)
#
# ★왜 필요한가★ `POST /{id}/order` 는 `Order` 표에 행을 남기지 않아 `/api/order/cancel`·
# `/modify`(Order 표만 봄)로는 앱에서 낸 주문을 지울 수 없었다. 여기서는 그 주문을 받은
# **인스턴스 어댑터** 의 `cancel_order`/`modify_order` 를 직접 부른다. 미체결 목록은
# `GET /{id}/open-orders` 가 같은 어댑터에서 읽는다(`order_id`·`symbol`·`side`·
# `quantity`·`remaining_quantity`).
# 결과는 §178 — `ok` 기본 False, 브로커 원문 메시지, 접수 불명은 `unconfirmed`.
# ═══════════════════════════════════════════════════════════════════════════
from pydantic import Field as _Field  # noqa: E402


class InstanceCancelBody(BaseModel):
    order_no: str = _Field(..., min_length=1, max_length=64)
    symbol: Optional[str] = None
    qty: Optional[float] = _Field(default=None, gt=0)
    side: Optional[str] = None
    org_branch_no: Optional[str] = None


class InstanceModifyBody(BaseModel):
    order_no: str = _Field(..., min_length=1, max_length=64)
    symbol: str = _Field(..., min_length=1, max_length=64)
    qty: float = _Field(..., gt=0)
    price: float = _Field(..., gt=0)
    side: Optional[str] = None
    org_branch_no: Optional[str] = None


async def _manage_instance_order(
    action: str, instance_id: int, body, current_user, db,
) -> dict:
    """취소(`cancel`)·정정(`modify`) 공통 본체. 라우트 두 개가 이것을 부른다."""
    from app.services.instance_open_orders import (
        adapter_is_sandbox, is_paper_instance, paper_may_reach_testnet,
    )
    from app.services.instance_order_manage import (
        MANAGE_ASSET_CLASSES, PAPER_NO_RESTING_MESSAGE, UNCONFIRMED_MESSAGE,
        build_candidates, interpret_result, plan_call,
    )
    from app.services.platform_halt import is_halted_for

    label = "취소" if action == "cancel" else "정정"
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(404, "인스턴스를 찾을 수 없습니다.")

    ac = getattr(inst, "asset_class", None) or "stock"
    order_no = body.order_no.strip()
    if not order_no:
        raise HTTPException(400, "order_no 필수")

    # ★플랫폼 전역 킬스위치 — `/order` 라우트와 같은 패턴(§178)★
    #   부분 정지(매수정지·매도정지)에선 취소는 열어 두고, 정정은 그 주문의 방향으로 본다.
    halted, halt_note = is_halted_for(
        db, ac, "cancel" if action == "cancel" else getattr(body, "side", None),
    )
    if halted:
        raise HTTPException(503, halt_note)

    def _result(ok: bool, message: str, *, new_order_no=None, unconfirmed=False) -> dict:
        return {
            "ok": ok, "action": action, "instance_id": instance_id, "asset_class": ac,
            "order_no": order_no, "new_order_no": new_order_no,
            "symbol": getattr(body, "symbol", None), "side": getattr(body, "side", None),
            "qty": getattr(body, "qty", None), "message": message,
            "unconfirmed": unconfirmed,
        }

    if ac not in MANAGE_ASSET_CLASSES:
        raise HTTPException(501, f"이 자산군({ac})은 앱에서 주문 {label}를 아직 지원하지 않습니다.")

    conn_type = str(getattr(inst, "connection_type", "") or "").lower()
    is_mock = bool(getattr(inst, "is_mock", False))
    exchange = inst.broker_type

    # 키움 OCX 브리지는 고객 PC 의 컨트롤이라 서버가 닿지 못한다(모의는 아래 가상엔진 갈래).
    if ac == "stock" and conn_type == "ocx" and not is_paper_instance(ac, exchange, is_mock, conn_type):
        raise HTTPException(
            501, f"키움 OCX 브리지 연결은 고객 PC 에서만 {label}됩니다 — PC 앱 또는 영웅문에서 {label}해 주세요.")

    from app.services.instance_manager import _decrypt
    has_keys = bool(
        (_decrypt(inst.api_key_enc) if inst.api_key_enc else "")
        and (_decrypt(inst.api_secret_enc) if inst.api_secret_enc else "")
    )
    # 제품 안 가상엔진은 걸려 있는 주문이 없다 — 어댑터를 부르지 않는다(가짜 성공 금지).
    if is_paper_instance(ac, exchange, is_mock, conn_type) and not paper_may_reach_testnet(ac, is_mock, has_keys):
        return _result(False, PAPER_NO_RESTING_MESSAGE)

    # 어댑터 — `/order` 라우트와 같은 길(가동 중이면 런타임 broker, 아니면 임시 생성).
    rt = instance_manager._runtime.get(instance_id)
    adapter = rt.broker if (rt and getattr(rt, "broker", None) is not None) else None
    if adapter is None:
        from app.adapters.unified_registry import UnifiedRegistry
        api_key = _decrypt(inst.api_key_enc) if inst.api_key_enc else None
        api_secret = _decrypt(inst.api_secret_enc) if inst.api_secret_enc else None
        kw = dict(
            user_id=current_user.id, broker_type=exchange, account_no=inst.account_no,
            is_mock=inst.is_mock, api_key=api_key, api_secret=api_secret,
            connection_type=getattr(inst, "connection_type", None) or "openapi",
            asset_class=ac, instance_id=inst.id,
        )
        adapter = UnifiedRegistry.get_adapter(**kw)
        if adapter is None:
            adapter = await UnifiedRegistry.get_adapter_async(**kw)
        if adapter is None:
            from app.services.order_adapter_reason import adapter_unavailable_reason
            reason = adapter_unavailable_reason(
                broker_type=exchange, asset_class=ac, is_mock=is_mock)
            # 구조적으로 어댑터가 없는 증권사(키로 안 풀린다)는 501, 키 문제일 수 있으면 409.
            raise HTTPException(409 if reason.credentials_may_help else 501, reason.message)

    fn = getattr(adapter, f"{action}_order", None)
    if fn is None or not callable(fn):
        raise HTTPException(
            501, f"이 계좌의 증권사·거래소 연결은 앱에서 주문 {label}를 아직 지원하지 않습니다.")

    # ccxt 모의: 인메모리 강등이거나 sandbox 가 아니면 실서버에 묻지 않는다.
    if ac in ("spot", "futures"):
        if getattr(adapter, "_mock", False) or (is_mock and not adapter_is_sandbox(adapter)):
            return _result(False, PAPER_NO_RESTING_MESSAGE)

    cand = build_candidates(
        asset_class=ac, symbol=getattr(body, "symbol", None), side=getattr(body, "side", None),
        qty=getattr(body, "qty", None), price=getattr(body, "price", None),
        org_branch_no=getattr(body, "org_branch_no", None),
    )
    kwargs, missing = plan_call(fn, order_no, cand)
    if missing:
        raise HTTPException(400, f"주문 {label}에 필요한 값이 없습니다: {', '.join(missing)}")

    try:
        raw = await fn(order_no, **kwargs)
    except HTTPException:
        raise
    except Exception:  # noqa: BLE001
        # 원문은 로그에만 — 접수 여부를 모르는데 「실패」로 못 박지 않는다.
        logger.exception("[Instance #%s] 주문 %s 예외 order_no=%s", instance_id, action, order_no)
        return _result(False, UNCONFIRMED_MESSAGE, unconfirmed=True)

    out = interpret_result(raw)
    logger.info("[Instance #%s] 주문 %s order_no=%s ok=%s", instance_id, action, order_no, out.ok)
    new_no = out.order_no if (out.ok and out.order_no and out.order_no != order_no) else None
    return _result(
        out.ok,
        out.message or ("" if out.ok else f"주문 {label}가 처리되지 않았습니다."),
        new_order_no=new_no,
    )


@router.post("/{instance_id}/cancel", summary="인스턴스 주문 취소 (어댑터 직접 호출)")
async def cancel_order_on_instance(
    instance_id: int,
    body: InstanceCancelBody,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """body: {order_no, symbol?, qty?, side?, org_branch_no?}. 404 남의 인스턴스 · 503 긴급정지 ·
    501 이 연결은 취소 미지원. 성공은 `ok:true` 일 때만(브로커 원문은 `message`)."""
    return await _manage_instance_order("cancel", instance_id, body, current_user, db)


@router.post("/{instance_id}/modify", summary="인스턴스 주문 정정 (어댑터 직접 호출)")
async def modify_order_on_instance(
    instance_id: int,
    body: InstanceModifyBody,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """body: {order_no, symbol, qty, price, side?, org_branch_no?}. 어댑터에 `modify_order` 가
    없으면(코인·ccxt) 501 — 취소 후 재주문 안내."""
    return await _manage_instance_order("modify", instance_id, body, current_user, db)


# ── Q-180 잔여(2026-10-28) — 주식 인스턴스 보유 종목 (READ-ONLY) ───────────────────────
# PC·폰의 서버 경로 계좌(KIS·모의)는 «그 계좌의» 보유를 읽을 길이 없어 매도 [%] 와 잔고 탭이
# 키움 브리지 문구를 띄웠다. `stock-balance` 와 같은 규약: **가동 중인 런타임 broker** 의
# `get_holdings()` 만 읽고(키 복호화·임시 어댑터 0), 멈춘 계좌는 `reason="not_running"`,
# 조회 실패는 None 과 사유(빈 목록 `[]` 과 «못 읽음» 을 가른다 §178). 주문·체결 0줄.
@router.get("/{instance_id}/stock-holdings", summary="주식 인스턴스 보유 종목 (READ-ONLY)")
async def get_instance_stock_holdings(
    instance_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(TradingInstanceModel).filter(
        TradingInstanceModel.id == instance_id,
        TradingInstanceModel.user_id == current_user.id,
    ).first()
    if not inst:
        raise HTTPException(404, "인스턴스를 찾을 수 없습니다.")
    ac = getattr(inst, "asset_class", None) or "stock"

    def _out(items, reason):
        return {"instance_id": instance_id, "asset_class": ac,
                "is_mock": bool(inst.is_mock) if inst.is_mock is not None else None,
                "items": items, "reason": reason}

    if ac in ("crypto", "spot", "futures"):
        return _out(None, "use_crypto_balance")
    rt = instance_manager._runtime.get(instance_id)
    broker = getattr(rt, "broker", None) if rt else None
    if broker is None:
        return _out(None, "not_running")
    fn = getattr(broker, "get_holdings", None)
    if fn is None:
        return _out(None, "unsupported")
    try:
        rows = await fn()
    except Exception as e:  # noqa: BLE001
        from app.services.instance_open_orders import open_orders_error_reason
        return _out(None, open_orders_error_reason(e))
    if rows is None:
        return _out(None, "unreadable_holdings")

    def _num(v):
        if isinstance(v, bool):
            return None
        try:
            f = float(v)
        except (TypeError, ValueError):
            return None
        return f if f == f and f not in (float("inf"), float("-inf")) else None

    items = []
    for r in rows or []:
        if not isinstance(r, dict):
            continue
        code = str(r.get("code") or r.get("symbol") or "").strip()
        qty = _num(r.get("qty"))
        if not code or qty is None or qty <= 0:
            continue
        items.append({
            "code": code,
            "name": (str(r.get("name") or "").strip() or None),
            "qty": qty,
            # 주문가능(매도가능) 수량 — 증권사가 알려줄 때만. 모르면 None(qty 로 채우지 않는다).
            "sellable_qty": _num(r.get("available")),
            "avg_price": _num(r.get("avg_price")),
            "cur_price": _num(r.get("cur_price")),
        })
    return _out(items, None)
