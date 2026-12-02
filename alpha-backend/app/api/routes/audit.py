"""감사 로그 조회 API (v9.4 — 어드민 / 사용자 본인).

GET  /api/admin/audit/orders                — 모든 사용자 실주문 감사 (어드민)
GET  /api/audit/my-orders                   — 본인 실주문 감사 (인증)
GET  /api/admin/audit/today                 — 오늘 전체 감사 (어드민)
"""
from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends, Query

from app.api.deps import get_current_admin, get_current_user
from app.models.models import User
from app.services.audit_service import get_audit_logs, get_audit_logs_today
# ★자산군 표를 여기서 새로 짓지 않는다 — 이웃 탭이 이미 가진 한 벌을 가져다 쓴다★
#   (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷)
#   같은 패널(`MyLogsPanel.tsx`)의 [📈 매매] 탭이 쓰는 `TRADE_LOG_ASSET_CLASSES` 다.
#   두 곳에 표를 따로 적으면 갈린다 — 실제로 그렇게 갈려 있었다(아래 pattern 주석).
from app.api.routes.trade_logs import TRADE_LOG_ASSET_CLASSES

router = APIRouter(prefix="/api/audit", tags=["감사 로그"])
admin_router = APIRouter(prefix="/api/admin/audit", tags=["감사 로그(어드민)"])


@router.get("/my-orders", summary="본인 실주문 감사 로그")
def my_orders(
    days: int = Query(7, ge=1, le=90),
    action: Optional[str] = Query(None, pattern="^(BUY|SELL|CANCEL)$"),
    limit: int = Query(200, ge=1, le=1000),
    current_user: User = Depends(get_current_user),
):
    items = get_audit_logs(days=days, action=action, user_id=current_user.id, limit=limit)
    return {
        "count": len(items),
        "days": days,
        "items": items,
        "disclaimer": "감사 로그는 변경 불가능 (append-only). compliance 증빙 용도입니다.",
    }


@router.get("/my-timeline", summary="본인 전략/체결 타임라인 (v14 명세서 3.3.1)")
def my_timeline(
    days: int = Query(7, ge=1, le=90),
    asset_class: Optional[str] = Query(
        None,
        # ★다섯이 아니라 일곱이다 — 국내 선물·옵션 고객이 제 기록을 좁힐 칩이 0개였다★
        #   (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷ · 소스로 셌다 · 추측 0건)
        #   종전 pattern 은 `^(stock|us_stock|crypto|spot|futures)$` **다섯**이었다.
        #   그런데 이 타임라인의 두 원천에는 `kr_futures`·`kr_options` 도 **실제로
        #   쌓인다** ::
        #     · `scheduled_strategy.py:1182` — `scheduled_register` 가
        #       `metadata={"asset_class": body.asset_class}` 로 적고, 그 body 의
        #       pattern(`:82`)은 일곱이다.
        #     · 같은 파일의 `record_audit` 여섯 호출부(일시정지·재개·매수정지·해제·
        #       조건변경·거래소변경)가 `asset_class=s.asset_class` 를 그대로 싣고,
        #       `ScheduledStrategy.asset_class` 도 일곱을 받는다.
        #   즉 국내 선물·옵션을 돌리는 고객의 타임라인에는 그 줄이 서는데, 좁힐 수 있는
        #   칩은 **한 개도 없었다**(이웃 [📈 매매] 탭은 조각 `4bb603758` 이후 된다 —
        #   한 패널 안에서 갈려 있었다).
        #   ★표 밖의 값은 여전히 422 다★ 조용히 무시하면(필터를 안 걸고 전체를 주면)
        #   화면은 「국내 선물만」이라 적고 국내주식 줄까지 세운다 — 좁힌 줄 알고 잘못
        #   읽는다(§178). 화면도 `timelineAssetParam` 이 표 밖의 값을 안 보낸다.
        pattern="^(" + "|".join(TRADE_LOG_ASSET_CLASSES) + ")$",
    ),
    instance_id: Optional[int] = Query(None),
    event_types: Optional[str] = Query(None, description="콤마구분 — BUY,SELL,STRATEGY_PAUSE 등"),
    limit: int = Query(50, ge=1, le=200),
    before: Optional[str] = Query(None, description="cursor — ISO timestamp. 이 시각 이전 이벤트만 (무한 스크롤)"),
    current_user: User = Depends(get_current_user),
):
    """본인 트레이딩 이벤트 타임라인 — cursor 기반 페이지네이션 지원.

    필터:
      - asset_class: 자산군 (stock/us_stock/crypto/spot/futures/kr_futures/kr_options)
      - instance_id: 특정 인스턴스만
      - event_types: 액션 타입 (BUY,SELL,CANCEL,STRATEGY_*,SCHEDULED_*)
      - before: ISO timestamp — 무한 스크롤용 cursor (이 시각 이전 데이터만)

    응답에 next_cursor 포함 (다음 페이지 요청 시 before 에 대입).
    """
    from app.services.audit_service import get_user_timeline
    types_list = [t.strip() for t in event_types.split(",")] if event_types else None

    # cursor 가 있으면 그 시점 이전 데이터까지만 가져옴. 효율을 위해 days 자동 확장.
    present: set = set()
    present_ev: set = set()
    items = get_user_timeline(
        user_id=current_user.id,
        days=days,
        asset_class=asset_class,
        instance_id=instance_id,
        event_types=types_list,
        limit=limit * 5,  # 필터 후 limit 만큼 남도록 여유롭게
        present_assets=present,
        present_events=present_ev,
    )
    if before:
        items = [it for it in items if (it.get("ts") or "") < before]
    page = items[:limit]
    next_cursor = page[-1]["ts"] if len(page) == limit and page else None

    return {
        "count": len(page),
        "days": days,
        "filters": {
            "asset_class": asset_class,
            "instance_id": instance_id,
            "event_types": types_list,
        },
        # ★이 고객의 기록에 «실제로 있는» 자산군만 내려준다★
        #   (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ)
        #
        # ★왜(소스로 셌다 · 추측 0건)★ 이 칸이 없던 동안 두 기기의 자산군 칩 줄은
        # `TIMELINE_ASSET_FILTERS` **여섯을 통째로 박아** 세웠다
        # (`alpha-desktop/src/lib/timelineListState.ts:287` · 폰 같은 파일 `:351`).
        # 그런데 자산군은 고객이 «어떤 계좌를 붙였는지» 로 정해진다 — 코인만 돌리는
        # 고객의 타임라인에는 `crypto`(·`spot`) 밖에 안 쌓이므로 🇰🇷·🇺🇸·⚡ **셋~넷**은
        # 누를 때마다 반드시 0건이다. 이웃 탭인 매매일지(`trade_logs.py:239` 의
        # `asset_classes`)와 접속 기록(`access_logs.py` 의 `device_types`·`events`)이
        # §178 로 막아 둔 것과 **같은 결함**이 이 탭에 남아 있었다.
        #
        # ★차례는 화면이 쥔다 — 여기서는 가나다순으로만 준다★ 뜨는 차례는
        # `TIMELINE_ASSET_FILTERS` 표가 정한다(이름표와 차례가 한 자리에 있어야
        # 갈리지 않는다). 화면은 이 목록을 **있음/없음만** 쓴다.
        #
        # ★§178 — 값을 고쳐 적지 않는다★ 위 `asset_class` pattern 밖의 값(대문자로
        # 쌓인 옛 행 등)도 **원문 그대로** 올린다. 화면이 표에 없는 값으로는 칩을
        # 세우지 않으므로(422 를 부르는 칩이 되면 「좁힌 줄 알고 잘못 읽는다」) 조용히
        # 무시되지만, 여기서 소문자로 바꾸거나 빼 버리면 그 갈래가 **있다는 사실
        # 자체**가 사라진다.
        #   ★`kr_futures`·`kr_options` 는 이제 표 «안» 이다★ (조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷)
        #   위 pattern 이 일곱으로 넓어져 그 두 갈래도 칩이 서고 좁혀진다.
        "asset_classes": sorted(present),
        # ★이 고객의 기록에 «실제로 있는» 구분만 내려준다★
        #   (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ)
        #
        # ★왜(소스로 셌다 · 추측 0건)★ 이 라우트는 `event_types` 를 **처음부터 받는데**
        # 그 칸을 보내는 화면이 **0곳**이었다(`git grep event_types -- alpha-desktop/src
        # alpha-mobile/app` = 0건 · 폰 `client.ts` 에 파라미터 자리만 있었다). 그래서 두
        # 기기의 타임라인은 기간·자산군·검색칸 셋뿐이었고, 「내가 언제 이 예약매매를
        # 걸었나」·「전략이 언제 멈췄나」를 찾으려면 90일 목록을 [더 보기] 로 훑어야 했다.
        # 검색칸은 **손에 든 쪽** 위에서만 거르므로(`filterTimelineItems`) 다음 쪽에 있는
        # 줄은 아예 못 찾는다. 이웃 두 탭은 이 칸을 이미 갖는다
        # (매매일지 `trade_logs.py` 의 `events` · 접속 기록 `access_logs.py` 의 `events`).
        #
        # ★이름은 이웃과 같은 `events` 다★ 같은 패널의 세 탭이 같은 뜻의 칸을 다른
        # 이름으로 주면 화면 쪽 한 벌이 갈린다.
        # ★차례는 화면이 쥔다 — 여기서는 가나다순으로만 준다★ 백엔드의 이름표 표
        # (`audit_service._event_title`)는 «줄 제목» 을 만드는 표라 뜨는 차례가 아니다.
        # 화면은 이 목록을 **있음/없음만** 쓴다.
        "events": sorted(present_ev),
        "items": page,
        "next_cursor": next_cursor,
        "has_more": next_cursor is not None,
    }


@admin_router.get("/orders", summary="모든 사용자 실주문 감사 (어드민)")
def admin_orders(
    days: int = Query(7, ge=1, le=90),
    action: Optional[str] = Query(None, pattern="^(BUY|SELL|CANCEL)$"),
    user_id: Optional[int] = Query(None),
    limit: int = Query(500, ge=1, le=2000),
    _: User = Depends(get_current_admin),
):
    items = get_audit_logs(days=days, action=action, user_id=user_id, limit=limit)
    return {
        "count": len(items),
        "days": days,
        "filters": {"action": action, "user_id": user_id},
        "items": items,
    }


@admin_router.get("/today", summary="오늘 전체 감사 로그 (어드민)")
def admin_today(_: User = Depends(get_current_admin)):
    items = get_audit_logs_today()
    return {"count": len(items), "items": items}
