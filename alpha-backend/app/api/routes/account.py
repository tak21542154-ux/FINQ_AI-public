import logging
import math
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session
from typing import List, Optional
from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.models import User, Account, Holding, Order, License
from app.schemas.schemas import (
    AccountSummary, HoldingItem, ExecutedOrder, PendingOrder, ProfitRecord,
    LifetimeRealized,
)
from datetime import timedelta, datetime, timezone

from app.services.partial_fill import measured_filled_qty, settled_executed_qty
from app.services.placeholder_email import is_placeholder_email

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/account", tags=["계좌"])


# ─────────────────────────────────────────────────────────────────────────────
# 체결 내역 — 두 장부(DB `Order` + 가동 중 인스턴스 broker)를 합치는 규칙
#
# ★고치기 전에 있던 것(조각 ㋿¹⁹⁵ᵈ¹ᵃ²)★ DB 최신 50건을 먼저 담고 → 인스턴스 체결을
# **뒤에** 붙이고 → `items[:50]` 으로 잘랐다. 그래서 DB 체결이 50건인 고객에게는
# **가동 중인 인스턴스(자동매매) 체결이 한 건도 안 실렸다.** 화면은 그것을 '없다' 로
# 읽는다(§178). 그리고 인스턴스 줄의 체결 시각은 `datetime.now()` 로 **찍어 넣고**
# 있었다 — broker 가 `ts` 를 실제로 갖고 있는데(`adapters/mock_broker.py:232`)
# 버리고 지금 시각을 말한 것이다. 재시작으로 복원된(`load_state`) 어제 체결까지
# '방금' 이 됐다.
# ─────────────────────────────────────────────────────────────────────────────

#: 한 번에 내려주는 최대 체결 건수. 폰이 이 값을 알고 잘림 고지를 낸다
#: (`alpha-mobile/src/lib/executedList.ts` `EXECUTED_SERVER_CAP = 50`).
#: ★올리지 마라★ 올리면 그 고지가 조용히 틀려진다 — 바꿀 거면 폰·PC 와 같이 바꾼다.
EXECUTED_LIMIT = 50

#: 보유 목록에서 **못 물어본 계좌 수**를 싣는 응답 헤더(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ).
#: ★응답 본문의 모양을 못 바꾼다★ `/api/account/holdings` 는 `List[HoldingItem]` 이고
#: 폰에서 부르는 자리가 넷이다(`account.tsx`·`order.tsx`·`condition-search.tsx`·
#: `mock-trading.tsx`). 본문을 봉투로 바꾸면 그 넷이 한꺼번에 깨진다 — 그래서
#: 「못 물었다」는 헤더로 싣는다. 이 헤더가 없는 회(구버전 서버)는 폰이 아무 말도
#: 안 한다(모르는 것을 «없다» 로도 «있다» 로도 안 바꾼다 · §178).
#: 값은 **개수뿐**이다 — 계좌 이름은 한글이라 HTTP 헤더(latin-1)에 실을 수 없다.
HOLDINGS_UNREACHABLE_HEADER = "X-Holdings-Unreachable"

#: 체결 목록에서 **못 물어본 계좌 수**를 싣는 응답 헤더(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³).
#: ★위 보유 헤더와 같은 까닭·같은 규칙이다★ `/api/account/executed` 도 응답이
#: `List[ExecutedOrder]` 라 「못 물었다」를 실을 칸이 본문에 없다. 다만 **다른 헤더**다 —
#: 두 라우트는 같은 회에도 못 물은 계좌 수가 다를 수 있고(보유는 `get_holdings()` 가
#: 터진 계좌까지 세지만 체결은 런타임이 안 붙은 계좌만 센다), 한 이름으로 뭉치면
#: 화면이 한쪽 수를 다른 쪽 일로 말하게 된다.
EXECUTED_UNREACHABLE_HEADER = "X-Executed-Unreachable"


def _as_utc(dt):
    """naive datetime 은 UTC 로 읽는다.

    `Order.executed_at` 은 `DateTime(timezone=True)` 지만 드라이버(SQLite 등)가
    tz 를 떼고 돌려주는 경우가 있다. 그대로 두면 aware 와 섞여 정렬이 TypeError 로
    죽고, 체결 내역이 통째로 500 이 된다.
    """
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _parse_broker_ts(raw):
    """broker.orders 의 `ts`(ISO 문자열)를 읽는다. 못 읽으면 **None** 이다.

    ★모르는 시각을 지금으로 채우지 않는다(§178)★ 채우면 그 줄이 '가장 최근 체결'
    자리로 올라가 다른 체결을 밀어낸다.
    """
    if isinstance(raw, datetime):
        return _as_utc(raw)
    if not isinstance(raw, str) or not raw:
        return None
    try:
        return _as_utc(datetime.fromisoformat(raw.replace("Z", "+00:00")))
    except ValueError:
        return None


#: broker.orders 의 `status` → 응답 어휘. ★새 어휘를 만들지 않는다★ DB `Order.status`
#: 가 이미 쓰는 두 값(`EXECUTED` · `PARTIAL`) 그대로다 — 두 장부를 합쳐 한 표로 내는
#: 자리라 어휘가 두 벌이면 안 된다.
#:
#: ★고치기 전에 있던 것(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′)★ 거르는 줄이 `("체결", "EXECUTED", "PARTIAL")`
#: 였는데 broker 가 실제로 적는 말은 **`"부분체결"`**(`adapters/mock_broker.py:230`)이라
#: **일부만 체결된 주문이 체결 내역에서 통째로 사라졌다.** 돈이 오간 사실이다.
#: 그리고 실리는 줄은 전부 `status="EXECUTED"` 하드코딩이었다 — 통과시키기만 하고
#: 그대로 뒀으면 부분체결을 '전량 체결' 이라 부르는 새 거짓말이 된다(§178).
_BROKER_STATUS_TO_EXECUTED = {
    "체결": "EXECUTED",
    "EXECUTED": "EXECUTED",
    "부분체결": "PARTIAL",
    "PARTIAL": "PARTIAL",
}


def executed_status_of(raw) -> Optional[str]:
    """broker.orders 한 줄의 `status` 를 응답 어휘로 옮긴다. **모르는 말은 `None`**.

    `None` 은 '체결이 아니다' 라는 뜻이고, 호출부는 그 줄을 싣지 않는다.
    ★모르는 말을 체결로 치지 않는다(§178)★ 접수·거부·취소를 체결 내역에 실으면
    고객은 오가지 않은 돈을 오간 것으로 읽는다.
    """
    if not isinstance(raw, str):
        return None
    return _BROKER_STATUS_TO_EXECUTED.get(raw.strip())


def executed_order_quantity(raw) -> Optional[float]:
    """broker.orders 한 줄의 `order_qty`(고객이 낸 주문 수량)를 읽는다.

    **모르면 `None`** — 화면은 그 줄에 주문 수량을 아예 말하지 않는다(§178).
    0 으로 채우면 '주문 0주 중 3주 체결' 이라는 없는 사실이 되고, 폰이 그 차이로
    잔량을 만들어 낸다.

    ★소수도 그대로 싣는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)★ 종전에는 「정수로 떨어지지 않으면
    침묵」이었다 — 응답 칸이 옆 칸(`executed_quantity`)과 같은 `int` 라, 0.5 를
    실으면 **체결(0.5)보다 작은 주문(0)** 같은 줄이 나왔기 때문이다. 이제 두 칸을
    **함께** 소수로 열었으므로 침묵할 이유가 없다. 코인·선물 부분체결 줄은
    이 값이 없으면 안 나간 수량을 읽을 방법이 아예 없다.
    """
    if isinstance(raw, bool) or raw is None:
        return None
    if isinstance(raw, (int, float)):
        v = float(raw)
        # NaN·inf 는 수가 아니다. 실으면 폰이 그 값으로 잔량을 빼서 NaN 을 그린다.
        if not math.isfinite(v) or v <= 0:
            return None
        return v
    return None


def executed_filled_quantity(raw) -> float:
    """broker.orders 한 줄의 체결 수량을 읽는다. **깎지 않는다.**

    ★고치기 전에 있던 일(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)★ 이 자리는 `int(o.get("qty") or 0)`
    이었다. `qty` 는 `paper_account` 의 `filled_qty` 라 코인·선물에서 실수다 —
    같은 파일 실측 주석이 「10개 주문 → 6.99451991개 체결」을 적어 뒀다. 그것이
    **6** 으로, 0.5 짜리 체결이 **0** 으로 나갔다. 0 은 '체결되지 않았다' 는
    없는 사실이라 고객이 같은 주문을 한 번 더 낸다.

    ★모르는 줄은 종전 그대로 `0.0`★ 여기서 `None` 을 낼 수는 없다 —
    `ExecutedOrder.executed_quantity` 는 필수 칸이고, 이 조각은 칸의 필수 여부를
    바꾸지 않는다(구버전 장부 줄이 통째로 500 이 되면 안 된다).
    """
    if isinstance(raw, bool) or raw is None:
        return 0.0
    if isinstance(raw, (int, float)):
        v = float(raw)
        return v if math.isfinite(v) else 0.0
    try:
        v = float(raw)
    except (TypeError, ValueError):
        return 0.0
    return v if math.isfinite(v) else 0.0


def _executed_sort_key(item: ExecutedOrder):
    """체결 시각 내림차순(`reverse=True` 로 쓴다). **시각을 모르는 줄은 맨 뒤.**"""
    at = _as_utc(item.executed_at)
    if at is None:
        return (0, datetime.min.replace(tzinfo=timezone.utc))
    return (1, at)


def merge_executed_orders(
    db_items: List[ExecutedOrder],
    instance_items: List[ExecutedOrder],
    limit: int = EXECUTED_LIMIT,
) -> List[ExecutedOrder]:
    """두 장부를 합쳐 **체결 시각 최신순**으로 자른다.

    잘려 나가는 것은 언제나 **가장 오래된** 줄이다 — 어느 한 장부가 통째로
    빠지지 않는다. DB 쪽 조회를 `.limit(50)` 으로 두는 것은 그대로 안전하다:
    DB 최신 50건 밖의 줄은 합친 뒤에도 상위 50 안에 들 수 없다.
    """
    return sorted(
        list(db_items) + list(instance_items),
        key=_executed_sort_key,
        reverse=True,
    )[:limit]


@router.get("/license", summary="내 라이센스 정보 + 한도/사용량 (v17)")
def my_license(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """v17 (2026-05-21) — 라이선스 현황 화면용 통합 정보.

    포함: 등급/만료일/남은일수/인스턴스 한도/AI 한도/백테스트 한도/실 사용량.
    """
    from app.services.instance_manager import (
        get_max_instances, get_ai_monthly_limit,
        get_backtest_monthly_limit, get_allowed_asset_classes,
        is_mock_only, get_user_license_type, get_license_label,
    )
    from app.models.models import TradingInstance, UserActivityEvent
    from sqlalchemy import func as _f

    lic = (
        db.query(License)
        .filter(License.user_id == current_user.id, License.status == "active")
        .order_by(License.end_date.desc())
        .first()
    )

    # 라이센스 없으면 trial 기본값으로 표시
    license_type = lic.type if lic else "trial"

    # ★주문 한도를 «주문을 내 보고 막혀야» 알던 것을 멈춘다 (2026-10-01 · ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ¹ ㈐)★
    #   앞 조각(`7d52c115f`)이 고친 것은 **거부 사유**라, 고객은 ⑴ 주문을 내고
    #   ⑵ 막힌 뒤에야 「내 등급이 한도표에 없어 체험판 한도가 걸려 있다」를 알았다.
    #   이 응답의 `limits` 는 인스턴스·AI·백테스트·자산군만 말하고 ★주문 금액 한도는
    #   한 칸도 없었다★ — 돈을 낸 회원이 종목당 50만원에 막히는 그 수를 화면
    #   어디에서도 미리 볼 수 없었다.
    #   ★새 표를 짓지 않는다★ 값도 문장도 주문 검증이 쓰는 **바로 그 함수**에서
    #   온다(`middleware/order_validator`). 경로마다 다른 수·다른 말이 나올 수 없다.
    #   ★한도 값은 0줄 변경★ `"paid"` 가 어느 한도인가는 여전히 사람이 정할 몫이다
    #   (BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`) — 이 조각은 **지금 걸려 있는 것을 보이게만** 한다.
    from app.middleware.order_validator import (
        limits_for_license_type, unknown_grade_text,
    )
    _order_limits, _unknown_grade = limits_for_license_type(license_type)
    _unknown_grade_note = unknown_grade_text(_unknown_grade) or None

    # ★「오늘 이미 쓴 매수 금액」 (2026-10-09 · 조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀)★
    #   앞 조각(`a9258a911`)이 세운 등록 전 경고는 ⟪일일 매수 한도⟫ 를
    #   «오늘 다른 주문이 0원이어도» 라는 ★바닥★ 에서만 말했다 — 이 응답에
    #   「오늘 이미 쓴 금액」 칸이 ★0개★ 여서다. 그래서 오늘 이미 80만원을 쓴
    #   고객은 1차부터 막히는데도 「3차부터 막힙니다」를 읽었다.
    #   ★새 식을 짓지 않는다★ 엔진이 막을 때 세는 **바로 그 함수**를 읽는다
    #   (`services/daily_buy_usage.daily_buy_used_krw` · 엔진
    #    `_limit_blocks_buy` 가 같은 것을 쓴다) — 두 자리가 갈라지면 화면이
    #   엔진과 다른 수를 말한다.
    #   ★못 쟀으면 `None` 이다★ 0 을 돌려주면 화면이 ⟪0원 썼다⟫ 로 읽고
    #   «아직 여유가 있다» 는 거짓을 말한다. 읽는 쪽은 `None` 에 침묵한다(§178).
    from app.services.daily_buy_usage import daily_buy_used_krw
    try:
        _used_today = float(daily_buy_used_krw(db, current_user.id))
    except Exception:  # noqa: BLE001
        logger.warning("[account/license] 오늘 매수 누계 조회 실패 — 칸을 비운다",
                       exc_info=True)
        _used_today = None

    # ★«업그레이드하세요» 를 돈을 낸 고객에게 말하지 않는다 (2026-10-01 · ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ²)★
    #   위 두 칸(`order_limits.unknown_grade*`)은 **주문 금액** 한도표(`DEFAULT_LIMITS`)
    #   가 모르는 등급을 말한다. 그런데 「내 라이선스」가 그리는 **권한** 세 칸
    #   (`mock_only`·`max_instances`·`asset_classes`)은 그와 **다른 표**
    #   (`LICENSE_TIERS`)에서 온다 — `"paid"` 는 그 표에도 없어 `mock_only=True` ·
    #   `max_instances=1` 로 떨어지는데, 응답에 그 사실을 적을 칸이 **0개**였다.
    #   그래서 PC 「내 라이선스」(`MyLicenseModal` → `liveUpgradeHint`)와 폰
    #   (`app/my-license.tsx`)이 ★이미 돈을 낸 회원에게★ 「실계좌 매매가 되는 등급 —
    #   스타터 …」 를 권했다. 커밋 `fab6f9924` 가 **거부 사유**에서 없앤 바로 그 말이
    #   화면에는 그대로 남아 있었다.
    #   ★판정도 문장도 새로 짓지 않는다★ 인스턴스 생성이 막힐 때 쓰는 **같은 두 함수**
    #   (`unknown_grade_tier`·`unknown_grade_tier_note`)를 그대로 읽는다 — 같은 사실을
    #   거부 사유와 화면이 다르게 말하면 상담이 갈라진다.
    #   ★권한 값은 0줄 변경★ `"paid"` 가 어느 권한인가는 사람이 정할 몫이다
    #   (BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`) — 이 조각은 **지금 걸려 있는 이유를 보이게만** 한다.
    from app.services.instance_manager import (
        unknown_grade_tier, unknown_grade_tier_note,
    )
    _unknown_tier = unknown_grade_tier(license_type)
    _unknown_tier_note = (unknown_grade_tier_note(license_type) or "").strip() or None

    now = datetime.now(timezone.utc)
    end = lic.end_date if lic else None
    if end and end.tzinfo is None:
        end = end.replace(tzinfo=timezone.utc)
    # 남은 일수는 `days_left_kst` 하나로만 센다 — 만료 알림·체험 상태와 같은 자.
    # (예전엔 여기만 경과시간 floor 라 알림이 "내일 만료" 일 때 화면은 "0일" 이었다.)
    from app.services.license_service import days_left_kst
    days_left = days_left_kst(end, now)

    # 실 사용량
    inst_count = (
        db.query(_f.count(TradingInstance.id))
        .filter(TradingInstance.user_id == current_user.id)
        .scalar() or 0
    )
    # 이번 달 AI 호출 (30일)
    since_30d = now - timedelta(days=30)
    ai_used_30d = (
        db.query(_f.count(UserActivityEvent.id))
        .filter(
            UserActivityEvent.user_id == current_user.id,
            UserActivityEvent.event_type == "ai_copilot_call",
            UserActivityEvent.occurred_at >= since_30d,
        )
        .scalar() or 0
    )
    # 이번 달 백테스트 호출
    bt_used_30d = (
        db.query(_f.count(UserActivityEvent.id))
        .filter(
            UserActivityEvent.user_id == current_user.id,
            UserActivityEvent.event_type == "backtest_run",
            UserActivityEvent.occurred_at >= since_30d,
        )
        .scalar() or 0
    )

    return {
        "ok": True,
        "has_license": lic is not None,
        "license_key": lic.license_key if lic else None,
        "license_type": license_type,
        # ★모르는 등급을 «🎯 무료체험» 으로 위장하지 않는다 (2026-09-30 · §178)★
        #   여기는 `LICENSE_TIERS.get(t, LICENSE_TIERS["trial"])` 를 읽고 있었다.
        #   `License.type` 에 실제로 들어오는 `"paid"`(월요금 결제 · 이관 유료회원)는
        #   그 표에 없어서, **돈을 낸 회원의 「내 라이선스」가 「🎯 무료체험」** 이라고
        #   말했다 — PC `licenseBadge`·`myLicenseHead` 와 폰 `licenseExpiryBanner`·
        #   `licenseHeadNotice` 가 이 글자를 그대로 그린다.
        #   ★한도 칸은 한 줄도 안 바꿨다★ `paid` 가 어느 한도인지는 여전히 사람이
        #   정할 몫이다(BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`) — 이 조각은 «거짓말만» 없앤다.
        "license_label": get_license_label(license_type),
        "start_date": lic.start_date.isoformat() if lic and lic.start_date else None,
        "end_date": end.isoformat() if end else None,
        "status": lic.status if lic else "no_license",
        "days_left": days_left,
        # ★만료 안내 «메일» 이 이 회원에게 닿을 수 있는가★ (2026-10-03 · ᵈʳᵛ-ᵉˣᵖᶜʰᵃⁿ ㉢)
        #   `False` = 가입 경로가 지어 넣은 자리채움 주소(`.local`)라 ★메일은 0통★ 이고
        #   안내는 앱 「알림」·푸시로만 온다(`placeholder_email` docstring 에 세 경로).
        #   폰 「내 라이선스」 맨 아래 줄이 종전에 「메일 주소가 **등록되어 있어야**
        #   받으실 수 있고」 라고 적어, 자리채움이 박힌 고객이 「나는 받는다」 로 읽고
        #   영영 오지 않는 메일함을 기다렸다.
        #   ★주소는 싣지 않는다★ 불리언 하나뿐이다(응답에 PII 를 늘리지 않는다).
        #   ★`True` 는 «도착한다» 가 아니다★ 오타·수신거부·스팸함은 서버가 모른다 —
        #   그래서 읽는 쪽은 `True` 인 회에 종전 글자를 그대로 둔다(§178).
        #   읽는 쪽이 낡아 이 칸을 모르면 종전과 똑같이 동작한다(칸 추가뿐).
        "expiry_mail_reachable": not is_placeholder_email(
            getattr(current_user, "email", None)
        ),
        # v17 — 등급별 한도
        "limits": {
            "max_instances": get_max_instances(license_type),  # None = 무제한
            "asset_classes": get_allowed_asset_classes(license_type),
            # ★모의에서 열리는 것까지 말해 준다★ (2026-09-16)
            #   여태 이 응답은 **실계좌 기준 목록 하나뿐**이었다. 그래서 폰의
            #   「내 라이선스 › 허용 자산군」이 무료체험 고객에게 해외주식·코인 현물·
            #   코인 선물을 **자물쇠**로 그렸다 — 그런데 그 셋은 모의투자에서 실제로
            #   열려 있고(`LICENSE_TIERS['trial']['asset_classes_mock']`),
            #   홈페이지는 「무료체험(모의투자)에서도 5개 자산군을 모두 사용해 보실 수
            #   있습니다」라고 **약속**하고 있다. 즉 화면이 가진 것을 없다고 말했다.
            #   ★기존 칸은 0줄 안 바꿨다★ `asset_classes` 의 뜻(=실계좌에서 되는 것)은
            #   그대로다. 읽는 쪽이 낡아 이 칸을 모르면 종전과 똑같이 동작한다.
            #   모의 확장이 없는 등급은 `asset_classes` 와 같은 목록이 온다.
            "asset_classes_mock": get_allowed_asset_classes(license_type, is_mock=True),
            "mock_only": is_mock_only(license_type),
            # ★위 세 칸이 «왜» 체험 기준인지★ (2026-10-01 · ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ²)
            #   `unknown_grade` 가 문자열이면 그 등급이 **권한표(`LICENSE_TIERS`)에
            #   없어** 기본값으로 떨어졌다는 뜻이다 — `None` 이면 제 등급 그대로다.
            #   읽는 쪽이 낡아 이 칸을 모르면 종전과 똑같이 동작한다(칸 추가뿐).
            "unknown_grade": _unknown_tier,
            "unknown_grade_note": _unknown_tier_note,
            "ai_monthly_limit": get_ai_monthly_limit(license_type),
            "backtest_monthly_limit": get_backtest_monthly_limit(license_type),
            # ★주문 검증 5단계가 **실제로** 쓰는 수 그대로★ (Step 3 금액 · Step 4 리스크)
            #   `unknown_grade` 가 문자열이면 «그 등급이 한도표에 없어 체험판 한도로
            #   떨어져 있다»는 뜻이다 — `None` 이면 제 등급의 한도를 그대로 받았다.
            "order_limits": {
                "per_stock": _order_limits["per_stock"],
                "daily": _order_limits["daily"],
                # ★오늘 이미 쓴 매수 금액(원) — 엔진의 `used` 와 같은 함수★
                #   `None` 이면 «못 쟀다» 다(0 과 다르다 · 위 주석).
                #   읽는 쪽이 낡아 이 칸을 모르면 종전과 똑같이 동작한다(칸 추가뿐).
                "used_today": _used_today,
                "max_stocks": _order_limits["max_stocks"],
                "daily_loss": _order_limits["daily_loss"],
                "unknown_grade": _unknown_grade,
                "unknown_grade_note": _unknown_grade_note,
            },
        },
        # v17 — 실 사용량
        "usage": {
            "instances_used": int(inst_count),
            "ai_used_30d": int(ai_used_30d),
            "backtest_used_30d": int(bt_used_30d),
        },
    }


@router.get("/summary", response_model=AccountSummary, summary="계좌 요약")
def get_account_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        account = db.query(Account).filter(Account.user_id == current_user.id).first()
        if not account:
            return AccountSummary(
                account_number="N/A",
                total_assets=0,
                cash_balance=0,
                invested_amount=0,
                total_profit=0,
                total_profit_rate=0,
                daily_profit=0,
                daily_profit_rate=0,
            )
        return AccountSummary(
            account_number=account.account_number,
            total_assets=account.total_assets,
            cash_balance=account.cash_balance,
            invested_amount=account.invested_amount,
            total_profit=account.total_profit,
            total_profit_rate=account.total_profit_rate,
            daily_profit=account.daily_profit,
            daily_profit_rate=account.daily_profit_rate,
        )
    except Exception as e:
        logger.error(f"[Account] 계좌 요약 조회 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="계좌 정보를 불러오는 중 오류가 발생했습니다.")


def _asset_class_or_none(*candidates) -> Optional[str]:
    """자산군을 **문자열로 받았을 때만** 낸다. 아니면 `None`(§178).

    수량 칸의 단위(`주`·`개`·`계약`)가 이 값에서 갈린다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴).
    broker 어댑터가 무엇을 적어 둘지는 이 라우트가 정하지 못하므로, 문자열이 아닌
    것을 그대로 실으면 응답 전체가 검증 오류로 500 이 된다 — 보유 목록을 통째로
    잃는다. 모르면 `None` 이고, 화면은 `None` 인 줄에 단위를 안 붙인다.
    (폰 `src/lib/executedQtyUnit.ts` 의 `typeof assetClass !== 'string'` 과 같은 규칙이다.)
    """
    for c in candidates:
        if isinstance(c, str) and c.strip():
            return c.strip()
    return None


def _orderable_or_none(row: dict) -> Optional[float]:
    """이 보유 중 **지금 주문을 낼 수 있는 수량**. 못 읽으면 `None`(조각 ㋿¹⁹³′ᵃ³‴).

    ★왜 `quantity` 로 대신 채우면 안 되나★ `quantity` 는 총 보유다. 미체결 매도가
    걸린 종목은 그만큼이 이미 묶여 있어 팔 수 없는데, 화면의 [전량] 이 총 보유를
    채우면 증권사가 그때서야 거절한다 — 고객은 무엇이 틀렸는지 모른다.
    그렇다고 모르는 줄에 `quantity` 를 적으면 「전량 팔 수 있다」는 **거짓**이 된다.
    그래서 broker 가 그 칸을 실제로 준 줄에만 값이 있고, 안 주면 `None` 이다(§178).

    키 이름은 어댑터마다 다르다 — 브리지·KIS·모의가 각기 다른 말을 쓴다.
    음수는 읽지 않는다(어느 어댑터도 뜻을 정해 두지 않았다 — 모른다고 둔다).
    """
    for key in ("available", "orderable_qty", "ord_psbl_qty", "sellable_qty"):
        if key not in row:
            continue
        try:
            v = float(row.get(key))
        except (TypeError, ValueError):
            continue
        if v >= 0:
            return v
    return None


def _position_side_or_none(row: dict) -> Optional[str]:
    """이 보유가 **매수 진입인지 매도 진입(숏)인지**. 못 읽으면 `None`(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹).

    ★왜 필요한가★ 선물옵션은 매도로도 신규 진입한다. 방향 없이 그 줄을 세우면
    **숏이 롱으로** 보인다 — 값이 반대로 움직이는 보유를 반대로 읽는 것이라,
    줄이 통째로 없는 것보다 나쁘다. 그래서 이 칸이 생기기 전까지
    `kis_derivatives_broker` 의 보유는 여기서 **일부러** 버려지고 있었다.

    어댑터가 쓰는 말은 주문과 같은 `"buy"`/`"sell"` 이다
    (`kis_derivatives_broker.get_holdings` — KIS `sll_buy_dvsn_cd` 01 매도 / 02 매수).
    응답에 싣는 말은 `engine/futures_strategy_engine.PositionSide` 가 이미 쓰는
    `'long'`/`'short'` 그대로다 — **새로 지은 말 0개**.

    ★수량 부호로 추론하지 않는다★ 이 라우트의 `qty` 는 `qty <= 0` 인 줄을 이미
    버리므로 부호가 남지 않는다. 그리고 어느 어댑터도 음수 수량의 뜻을 정해 둔 적이
    없다(`_orderable_or_none` 과 같은 판정이다).
    모르는 줄은 `None` 이고, 화면은 방향을 아무 말도 안 한다(§178).
    """
    raw = row.get("side") or row.get("position_side") or row.get("direction")
    if not isinstance(raw, str):
        return None
    v = raw.strip().lower()
    if v in ("short", "sell"):
        return "short"
    if v in ("long", "buy"):
        return "long"
    return None


@router.get("/holdings", response_model=List[HoldingItem], summary="보유종목")
async def get_holdings(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """DB Holding 테이블 + 가동중인 인스턴스 broker 의 holdings 합산.

    v10.8 (2026-05-14): 모의투자 인스턴스의 메모리 보유 종목도 함께 반환 — 매수 직후 화면에서 보이게.

    v18 (2026-08-27): 각 보유가 **어느 계좌의 것인지** 함께 낸다
    (`source`·`instance_id`·`instance_name`·`is_mock`).
    합치기만 하고 표시가 없어서, 모의 인스턴스 보유와 실제 돈이 들어간 보유가
    고객 화면에 구분 없이 놓여 있었다. 값을 바꾸지 않고 출처만 덧붙인다.

    ★«못 물어본 계좌» 를 버리지 않는다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ · §178)★ 가동 중인 인스턴스의
    `broker.get_holdings()` 가 터지거나 런타임이 붙어 있지 않으면 종전에는 `continue`
    로 **그 계좌의 보유를 통째로 버리고** `logger.warning` 만 남겨다. 응답에는 그 사실이
    한 자도 없어서, 폰 잔고 탭은 남은 목록을 **전부** 로 읽었다 — 0건이면
    「아직 체결된 종목이 없습니다」라고까지 단정했다. 이제 못 물어본 계좌 수를
    `X-Holdings-Unreachable` 헤더에 실어 화면이 그 말을 할 수 있게 한다.
    """
    try:
        items: list[HoldingItem] = []
        #: 물어보지 못한 계좌 수. 0 이면 헤더를 안 붙인다(할 말이 없다).
        unreachable = 0

        # 1) DB Holding (legacy / 실거래 어카운트)
        account = db.query(Account).filter(Account.user_id == current_user.id).first()
        if account:
            for h in db.query(Holding).filter(Holding.account_id == account.id).all():
                item = HoldingItem.model_validate(h)
                # 어느 인스턴스의 체결이 쌓인 것인지 기록이 없다 — 모른다고 둔다(§178).
                item.source = "account"
                item.is_mock = None
                # ★자산군도 모른다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴)★ `Holding` 모델에 컬럼이 0개다.
                # `'stock'` 으로 채우면 코인 보유에 「주」가 붙던 그 거짓이 서버 쪽에서
                # 되살아난다 — 이 줄을 쌓는 `order_engine._apply_fill_to_holding` 는
                # 자산군을 보지 않는다. 화면은 `None` 인 줄에 단위를 안 붙인다.
                item.asset_class = None
                items.append(item)

        # 2) 가동중 인스턴스 broker.get_holdings() 합산
        from app.services.instance_manager import instance_manager
        from app.models.models import TradingInstance as TradingInstanceModel
        instances = db.query(TradingInstanceModel).filter(
            TradingInstanceModel.user_id == current_user.id,
            TradingInstanceModel.status == "running",
        ).all()
        for inst in instances:
            is_mock = bool(inst.is_mock) if inst.is_mock is not None else None
            rt = instance_manager._runtime.get(inst.id)
            if not rt or not rt.broker:
                # DB 는 'running' 인데 런타임이 안 붙어 있다 — 물어볼 길이 없다.
                # 「보유가 없다」가 아니라 「못 물었다」다(§178).
                unreachable += 1
                continue
            try:
                rows = await rt.broker.get_holdings()
            except Exception as e:
                logger.warning(f"[Account] 인스턴스 #{inst.id} holdings 조회 실패: {e}")
                unreachable += 1
                continue
            # ★`None` 은 「보유 없음」이 아니라 「못 물었다」다(§178)★ 어댑터의
            #   `get_holdings` 는 **실패를 `None`, 조회 성공+미보유를 `[]`** 로
            #   구분해 말한다(`hantu_broker.get_holdings` docstring — 「조회 실패 시
            #   None(§178 — []와 구분)」 · 토큰 발급 실패·`rt_cd != '0'`·네트워크
            #   예외·연속조회 페이지 상한 초과가 모두 `None` 이다).
            #   그런데 종전 `for row in rows or []` 는 그 `None` 을 **빈 목록과 똑같이**
            #   읽어 `unreachable` 을 한 건도 세지 않았다 — 응답은 200 + 보유 0건이고
            #   헤더도 안 붙어서, 폰 계좌 탭은 그 0건을 **전부**로 읽고
            #   「아직 체결된 종목이 없습니다」라고 단정했다. 바로 위 `except` 가
            #   막아 주는 것과 **같은 일**(못 물었다)인데 말하는 방식만 달랐을 뿐이다.
            #   ★`[]` 는 한 자도 안 바뀐다★ 그것은 「물어봤고 보유가 없다」다.
            if rows is None:
                logger.warning(
                    f"[Account] 인스턴스 #{inst.id} holdings 조회 불완전(None) — "
                    f"보유 0건이 아니라 '못 물었다'로 센다"
                )
                unreachable += 1
                continue
            for row in rows:
                # ★`shcode` 를 함께 본다(조각 ㋿¹⁹³′ᵃ³‴¹)★ 키움 브리지는 종목코드를
                # `shcode`, 종목명을 `hname` 으로 싣는다(`broker_bridge/bridge_server.py:405`
                # 의 opw00018 보유목록). 어댑터(`kiwoom_bridge_broker.get_holdings`)는 그
                # 줄을 손대지 않고 그대로 넘기는데, 여기서 `code` 가 빈 문자열이 되어
                # 아래 `if not code` 가 **키움 브리지 보유를 한 줄도 남기지 않고 버렸다.**
                # 고객 화면에는 보유가 통째로 없는 것으로 보였다.
                code = row.get("code") or row.get("stock_code") or row.get("shcode") or ""
                # ★수량을 깎지 않는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴)★ 종전 `int()` 는 0.5 BTC 를
                # **0** 으로 만들었고 바로 아래 `qty <= 0` 이 그 줄을 **버렸다** —
                # 코인 보유가 계좌 화면에서 통째로 사라졌다. broker 가 문자열
                # `"0.5"` 를 주면 `int("0.5")` 는 아예 ValueError 라 라우트 전체가
                # 500 이었다. 정수 줄(국내주식)은 값이 한 자도 바뀌지 않는다.
                try:
                    qty = float(row.get("qty") or row.get("quantity") or 0)
                except (TypeError, ValueError):
                    # 숫자가 아닌 줄은 수를 지어내지 않고 건너뛴다(§178).
                    logger.warning(
                        f"[Account] 인스턴스 #{inst.id} 보유 수량을 읽지 못했다: "
                        f"code={code!r} qty={row.get('qty')!r}"
                    )
                    continue
                if not code or qty <= 0:
                    continue
                avg = float(row.get("avg_price") or 0)
                cur = float(row.get("cur_price") or row.get("current_price") or avg)
                eval_amt = float(row.get("eval_amount") or cur * qty)
                # 매수 진입인지 매도 진입(숏)인지 — 아래 손익 폴백이 이 값을 읽는다.
                side = _position_side_or_none(row)
                # ★손익 폴백이 방향을 읽는다(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹ᶜ)★ 종전 `(cur - avg) * qty` 는
                # **롱 기준**이라 매도 진입(숏)의 손익을 **반대 부호**로 찍었다 — 값이 내려
                # 이익인 포지션이 손실로 보였다. 지어낸 걱정이 아니라 닿는 자리다:
                # `kis_derivatives_broker.get_holdings` 는 `evlu_pfls_amt` 가 없거나 빈
                # 문자열이면 `float(... or 0)` 로 **0.0** 을 싣고, 바로 아래 `or` 사슬은
                # 0.0 을 '없다' 로 읽어 폴백으로 떨어진다.
                # ★숏이 아닌 줄은 한 자도 안 바뀐다★ `side` 가 `'short'` 인 줄은 지금
                # 선물옵션 어댑터 하나뿐이다(다른 어댑터의 `get_holdings` 는 방향을
                # 아예 안 싣는다 — 세어 봤다). broker 가 `pnl` 을 실어 준 줄도 그대로다.
                fallback_profit = (avg - cur) * qty if side == "short" else (cur - avg) * qty
                profit = float(row.get("pnl") or row.get("profit") or fallback_profit)
                rate = float(row.get("pnl_rate") or row.get("profit_rate") or
                             ((profit / (avg * qty)) * 100 if avg and qty else 0))
                items.append(HoldingItem(
                    stock_code=code,
                    # 키움 브리지는 `hname` 이다 — 없으면 종전대로 코드를 쓴다(지어내지 않는다).
                    stock_name=row.get("name") or row.get("stock_name") or row.get("hname") or code,
                    quantity=qty,
                    avg_price=avg,
                    current_price=cur,
                    eval_amount=eval_amt,
                    profit=profit,
                    profit_rate=rate,
                    source="instance",
                    instance_id=inst.id,
                    instance_name=inst.name,
                    is_mock=is_mock,
                    # 수량 칸의 단위(주·개·계약)가 여기서 갈린다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴).
                    # broker 가 줄에 직접 적어 둔 값이 있으면 그것이 더 참이다 —
                    # 한 어댑터가 여러 자산군을 담을 수 있다(`ExecutedOrder` 와 같은 규칙).
                    asset_class=_asset_class_or_none(
                        row.get("asset_class"), getattr(inst, "asset_class", None)
                    ),
                    # 주문에 묶이지 않은 몫. broker 가 준 줄에만 값이 있다(조각 ㋿¹⁹³′ᵃ³‴).
                    orderable_quantity=_orderable_or_none(row),
                    # 매수 진입인지 매도 진입(숏)인지. 선물옵션만 이 말을 한다(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹).
                    position_side=side,
                ))
        if unreachable:
            response.headers[HOLDINGS_UNREACHABLE_HEADER] = str(unreachable)
        return items
    except Exception as e:
        logger.error(f"[Account] 보유종목 조회 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="보유종목 조회 중 오류가 발생했습니다.")


@router.get("/executed", response_model=List[ExecutedOrder], summary="체결 내역")
def get_executed_orders(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """DB Order + 가동중 인스턴스 broker.orders 합산 (v10.8)

    두 장부를 합쳐 **체결 시각 최신순 50건**을 낸다(`merge_executed_orders`).

    ★«못 물어본 계좌» 를 버리지 않는다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³ · §178)★ DB 는 'running'
    인데 런타임이 안 붙어 있는 인스턴스는 종전에 `continue` 한 줄로 **그 계좌의 체결
    장부를 통째로 버렸다.** 로그조차 없었다(옆 `/holdings` 는 같은 자리에서 적어도
    `logger.warning` 은 남긴다). 응답에는 그 사실이 한 자도 없어서 폰 「체결」 탭은
    남은 목록을 **전부** 로 읽었고, 0건이면 「체결 내역이 없습니다」라고 단정했다.
    이제 못 물어본 계좌 수를 `X-Executed-Unreachable` 헤더에 실어 화면이 그 말을
    할 수 있게 한다.
    """
    try:
        db_items: list[ExecutedOrder] = []
        instance_items: list[ExecutedOrder] = []
        #: 물어보지 못한 계좌 수. 0 이면 헤더를 안 붙인다(할 말이 없다).
        unreachable = 0

        for o in (
            db.query(Order)
            .filter(Order.user_id == current_user.id, Order.status.in_(["EXECUTED", "PARTIAL"]))
            .order_by(Order.executed_at.desc())
            .limit(EXECUTED_LIMIT)
            .all()
        ):
            item = ExecutedOrder.model_validate(o)
            # ★어느 인스턴스의 체결인지 기록이 없다 — 모른다고 둔다(§178·조각 ⓐ-3ᵖ³⁸)★
            # `models.Order` 에는 인스턴스 컬럼이 0개다. 실계좌라고 단정하면, 모의
            # 인스턴스가 DB 장부에 남긴 줄까지 「실계좌」로 부르게 된다.
            item.source = "account"
            item.is_mock = None
            db_items.append(item)

        # 인스턴스 broker.orders 합산
        from app.services.instance_manager import instance_manager
        from app.models.models import TradingInstance as TradingInstanceModel
        for inst in db.query(TradingInstanceModel).filter(
            TradingInstanceModel.user_id == current_user.id,
            TradingInstanceModel.status == "running",
        ).all():
            rt = instance_manager._runtime.get(inst.id)
            if not rt or not rt.broker:
                # DB 는 'running' 인데 런타임이 안 붙어 있다 — 물어볼 길이 없다.
                # 「체결이 없다」가 아니라 「못 물었다」다(§178).
                logger.warning(f"[Account] 인스턴스 #{inst.id} 체결장부 조회 불가: 런타임 미부착")
                unreachable += 1
                continue
            broker_orders = getattr(rt.broker, "orders", None)
            if not broker_orders and hasattr(rt.broker, "_mock"):
                broker_orders = getattr(rt.broker._mock, "orders", None)
            for o in (broker_orders or []):
                exec_status = executed_status_of(o.get("status"))
                if exec_status is None:
                    continue
                # ★체결 시각은 broker 가 적어 둔 것을 쓴다★ 없으면 `None` —
                # 지금 시각으로 채우면 재시작으로 복원된(`load_state`) 어제 체결이
                # '방금' 이 되고, 정렬에서 다른 체결을 밀어낸다.
                filled_at = _parse_broker_ts(o.get("ts"))
                instance_items.append(ExecutedOrder(
                    order_number=o.get("order_no") or o.get("order_number") or "",
                    stock_code=o.get("code") or o.get("stock_code") or "",
                    stock_name=o.get("name") or o.get("stock_name") or o.get("code") or "",
                    order_type="매수" if o.get("type") in ("매수", "buy") else "매도",
                    executed_price=float(o.get("price") or 0),
                    # ★소수 수량을 깎지 않는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)★ 종전 `int()` 는
                    #   코인 0.5 체결을 `0` 으로 내보냈다.
                    executed_quantity=executed_filled_quantity(
                        o.get("qty") if o.get("qty") is not None else o.get("quantity")),
                    # ★낸 주문 수량은 어댑터가 적어 둔 것만 싣는다★ 없으면 `None` 이고
                    # 폰은 그 줄에 주문 수량을 말하지 않는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³).
                    order_quantity=executed_order_quantity(
                        o.get("order_qty", o.get("order_quantity"))),
                    # ★수량 단위가 여기서 갈린다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹)★ 폰은 이 칸이
                    #   있을 때만 「주」·「개」·「계약」을 붙인다. 인스턴스 갈래는 루프가
                    #   이미 `inst` 를 쥐고 있어 그대로 실을 수 있다 — DB 갈래(`Order`)에는
                    #   이 컬럼이 없어 `None` 으로 나가고, 그 줄은 단위 없이 수만 보인다.
                    #   ★broker 가 적어 둔 값이 있으면 그것을 먼저 쓴다★ 한 인스턴스가
                    #   여러 자산군을 담는 어댑터라면 인스턴스 설정보다 그 줄이 더 참이다
                    #   (`instances.py:215` 가 체결 줄에 `asset_class` 를 적는다고 밝힌다).
                    asset_class=(o.get("asset_class")
                                 or getattr(inst, "asset_class", None) or None),
                    # ★이 체결에 실제 돈이 나갔는가(조각 ⓐ-3ᵖ³⁸)★ 루프가 이미 `inst`
                    #   를 쥐고 있어 그대로 실을 수 있다. 옆 탭(잔고)이 v18 부터 쓰는
                    #   그 넷과 **같은 칸 이름**이다 — 두 벌이 되면 화면이 갈린다.
                    #   `inst.is_mock` 이 NULL 인 옛 행은 `None`(모른다)으로 둔다.
                    source="instance",
                    instance_id=inst.id,
                    instance_name=inst.name,
                    is_mock=(bool(inst.is_mock) if inst.is_mock is not None else None),
                    status=exec_status,
                    created_at=filled_at or datetime.now(timezone.utc),
                    executed_at=filled_at,
                ))
        # ★0 은 안 싣는다★ 헤더가 없는 회와 「0개」를 화면이 구분할 필요가 없고,
        # 구버전 서버(헤더 자체가 없는 회)와 같은 뜻이라 한 갈래로 둔다.
        if unreachable > 0:
            response.headers[EXECUTED_UNREACHABLE_HEADER] = str(unreachable)
        return merge_executed_orders(db_items, instance_items)
    except Exception as e:
        logger.error(f"[Account] 체결내역 조회 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="체결 내역 조회 중 오류가 발생했습니다.")


#: ★부분체결 실측치는 `Order` 가 아니라 `OrderQueue` 에 있다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ³)★
#: `order_engine._record_partial_fill` 은 증권사 체결조회(대사)로 잰 부분체결을
#: `OrderQueue.filled_qty` 에만 적고 `Order` 행은 `executed_quantity=0` ·
#: `status='PENDING'` 그대로 둔다 — 「상태는 올리지 않는다」는 **의도된 설계**다
#: (잔량이 남았는데 filled 로 승격하면 보유수량이 부풀고 이후 매도가 어긋난다).
#: 그런데 이 라우트가 `Order` 만 읽어 그 `0` 을 내보내는 바람에, 폰 「미체결」 열
#: (`주문량 - 체결량`)이 **10주 중 6주가 이미 체결됐는데 「10」 이라고 단정**했다(§178).
#: 그래서 여기서 그 실측치를 **읽기만** 한다 — DB 에 쓰지 않는다.
def _measured_partial_fills(db: Session, orders: list) -> dict:
    """PENDING 주문들의 증권사 실측 부분체결 수량 — `{주문번호: 체결수량}`.

    ★규칙은 `app/services/partial_fill.py` 한 벌이다★ 같은 주문을 이 표와
    취소 환불(`/api/order/cancel`)이 다르게 판정하면 안 된다.
    ★못 재면 빈 dict 다★ 그때 표는 장부값 그대로다(§178).
    """
    if not orders:
        return {}
    return measured_filled_qty(db, [o.order_number for o in orders])


def _pending_executed_qty(order, measured: dict) -> int:
    """미체결 표에 낼 체결수량. 장부가 이미 말한 값이 우선이다.

    ★재지 않은 수를 채우지 않는다★ 판정은 `partial_fill.settled_executed_qty` 다.
    """
    return settled_executed_qty(
        order.executed_quantity,
        measured.get(order.order_number),
        order.order_quantity,
    )


@router.get("/pending", response_model=List[PendingOrder], summary="미체결 주문")
def get_pending_orders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        orders = (
            db.query(Order)
            .filter(Order.user_id == current_user.id, Order.status == "PENDING")
            .order_by(Order.created_at.desc())
            .all()
        )
        measured = _measured_partial_fills(db, orders)
        return [
            {
                "order_number": o.order_number,
                "stock_code": o.stock_code,
                "stock_name": o.stock_name,
                "order_type": o.order_type,
                "order_price": o.order_price,
                "order_quantity": o.order_quantity,
                "executed_quantity": _pending_executed_qty(o, measured),
                "status": o.status,
                "created_at": o.created_at,
            }
            for o in orders
        ]
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[Account] 미체결주문 조회 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="미체결 주문 조회 중 오류가 발생했습니다.")


@router.get(
    "/profit/lifetime",
    response_model=LifetimeRealized,
    summary="전 기간 누적 실현손익",
)
def get_lifetime_realized(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """창을 두지 않은 **전 기간** 누적 실현손익(원화).

    ★왜 필요한가(2026-08-28)★ `/api/account/profit` 의 `cumulative` 는 **받은 창의
    시작에서 0 으로 놓고** 누적한 값이라 전 기간 누계가 아니다. 그것을 '누적' 이라
    부르던 화면이 실제로 있었고, 1년을 매매한 고객이 최근 한 달치를 '누적' 으로
    읽었다(§178). 창 밖의 과거는 그 응답 어느 필드에도 없어 화면이 만들 수 없다.

    ★`Account.total_profit` 을 돌려주지 않는다★ 그건 미실현 + 실현 합계라
    '누적 실현손익' 이 아니다 — 그대로 쓰면 새 오표기가 된다.

    집계 범위는 **예약매매 청산분만**이다(`ScheduledStrategy.status == 'exited'`).
    화면은 이 범위를 반드시 함께 밝혀야 한다. 청산이 없으면 `exit_count == 0` 이
    나가고, 화면은 그것을 '0원' 이 아니라 **빈 상태**로 읽는다.
    """
    try:
        from app.services.profit_aggregator import compute_user_lifetime_realized
        return LifetimeRealized(**compute_user_lifetime_realized(db, current_user.id))
    except Exception as e:
        logger.error(
            f"[Account] 전 기간 실현손익 조회 실패 user={current_user.id}: {e}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="수익 현황 조회 중 오류가 발생했습니다.")


@router.get("/profit", response_model=List[ProfitRecord], summary="수익 현황")
def get_profit_history(
    days: int = Query(
        30, ge=1, le=366,
        description="집계 창 길이(일). 오늘 포함. 기본 30 — 지정하지 않으면 종전과 같다.",
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # §178 — ★가짜/랜덤 수익 금지★. 예약매매 청산(realized_pnl)의 실데이터만 일별 집계.
    # 청산 내역이 없으면 랜덤이 아니라 정직한 0(빈 상태)을 반환한다.
    #
    # ★`days` 를 여는 이유(2026-08-28)★ 창이 30 고정이라 화면이 '이번달 실현손익' 을
    # 낼 수 없었다 — 창이 '오늘 ~ 29일 전' 이라 **31일인 달의 말일에는 그 달 1일이 창
    # 밖으로 밀린다.** 그런 달에만 조용히 하루가 빠진 값을 '이번달' 이라 부르게 되므로
    # 화면은 아예 그 칸을 내지 않고 있었다. 클라이언트가 '이번달 1일 ~ 오늘' 길이를
    # 계산해 요청할 수 있게 창 길이만 연다. 집계 규칙·숫자는 한 줄도 바뀌지 않는다.
    # 상한 366 은 윤년 한 해 — 그보다 긴 창은 이 화면의 용도가 아니고, 열어 두면
    # 한 번의 요청으로 전체 이력을 훑게 되어 DB 를 흔든다.
    try:
        from app.services.profit_aggregator import compute_user_daily_profit
        records = compute_user_daily_profit(db, current_user.id, days=days)
        return [ProfitRecord(**r) for r in records]
    except Exception as e:
        logger.error(f"[Account] 수익현황 조회 실패 user={current_user.id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="수익 현황 조회 중 오류가 발생했습니다.")
