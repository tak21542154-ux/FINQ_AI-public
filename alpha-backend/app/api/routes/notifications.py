"""사용자 알림 통합 API (v9.4).

본인의 ScheduledStrategy 실주문 감사 로그 + 저장된 알림(브리핑·마감 요약·
이상 변동·어드민 푸시)을 하나의 알림 형식으로 합쳐서 준다.

GET  /api/notifications             — 최근 N일 알림 리스트 (인증)
POST /api/notifications/read-all    — 「모두 읽음」 기준 시각을 서버에 저장
POST /api/notifications/read-reset  — 그 기준을 지운다(다시 안 읽음으로)

★읽음 기준은 «시각» 하나다(조각 ⓜ-1)★
  알림 목록은 두 갈래가 섞여 있다 — 감사 로그(문자열 ID, DB 행이 없다)와
  저장된 알림(`Message`). 저장된 알림 중 브리핑·마감 요약은 `user_id=None`
  **전체 공지**라서, 그 행의 `Message.is_read` 를 켜면 **모든 고객이 읽은 것이
  된다.** 그래서 항목별 플래그 대신 사용자별 «이 시각 이전은 읽음» 워터마크를
  둔다. 두 갈래 모두에 똑같이 적용되고, 스키마 변경도 필요 없다
  (`UserSettings.data` JSON 블롭에 넣는다).
"""
from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Body, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import Message, User, UserSettings
from app.services.audit_service import (
    _action_label,
    _audit_strategy_id,
    # ★이름표 한 벌은 「📜 내 기록」과 **공유**한다★ 한 감사 기록이 흐르는 화면이
    #   둘이라, 여기서 따로 지으면 두 화면이 한 사건을 다른 말로 부른다.
    #   `_blocked_reason`·`is_blocked_result` 는 이 파일에 섰던 것을 2026-10-02 에
    #   `audit_service` 로 내린 것이다(조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㈏ — 그쪽 머리말 참조).
    _blocked_reason,
    _fill_price_text,
    _fill_qty_text,
    _result_text,
    _strategy_asset_classes,
    # ★「무슨 종목인가」 한 벌도 공유한다★ 감사 기록의 `symbol` 은 종목코드뿐이라
    #   국내주식 고객은 알림함에서 「005930 …」 을 읽었다(그쪽 머리말에 실로그로
    #   센 수가 있다). 이름은 고객이 전략에 적어 둔 `symbol_name` 을 쓴다.
    _strategy_symbol_names,
    _symbol_text,
    get_audit_logs,
    is_blocked_result,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/notifications", tags=["알림"])


# ── 실패한 매도의 «무슨 매도였나»·«증권사가 뭐라 했나» ───────────────────────
#
# ★고객이 겪던 것(2026-09-27 · 소스로 셌다 · 추측 0건)★ 아래 `_audit_to_notification`
#   의 SELL 갈래는 사유를 **부분 일치**로 봤다(`"stop_loss" in result.lower()`).
#   그런데 실패 기록에도 그 사유가 그대로 실려 있다 ::
#     · `_execute_exit`  → `FAILED reason=stop_loss msg=<증권사 원문>`
#       (`scheduled_strategy_engine.py:2487`)
#     · `_split_sell_tranche` → `FAILED split_sell 1/3 reason=take_profit`
#       (`:3737`)
#   그래서 **손절이 실패해 종목을 그대로 들고 있는 회**에 알림함 제목이
#   「손절 매도 체결」·「목표수익 도달 — 매도 체결」로 떴다 — 고객은 손실이 끊긴
#   줄로 읽는다(§178 이 금하는 «성공 위장» 이다). `is_failed` 를 **먼저** 가른다.
#
# ★사유 이름을 새로 짓지 않는다★ 엔진이 이미 들고 있는 한 벌
#   (`scheduled_strategy_engine._exit_reason_label` — 「익절」·「손절」·
#   「트레일링 손절」·「보유선 이탈」·「종가매도」…)을 그대로 부른다. 알림 본문·
#   서버 로그와 같은 낱말이어야 고객이 고객센터에 물을 때 말이 어긋나지 않는다.
#
# ★표에 없는 사유는 이름을 안 붙인다★ 그 함수는 모르는 사유를 **내부 이름 그대로**
#   돌려주는데(엔진의 일부러 한 선택), 그것을 제목에 끼우면 고객이 제목에서
#   `circuit_breaker` 같은 영문을 읽는다. 그런 회는 「매도 실패」 한 마디만 적는다 —
#   없는 한글을 지어내지도, 영문을 보이지도 않는다.

# ★같은 병이 «접수 여부 불명» 갈래에 그대로 남아 있었다(2026-09-27 · 소스로 셌다 ·
#   추측 0건)★ 위 수는 `FAILED`·`ERROR` 로 시작하는 기록만 갈랐다. 그런데 엔진은
#   **나갔는지 아닌지를 모르는** 회에 `AMBIGUOUS_DISCONNECT` 를 적고, 그 문장에도
#   사유가 그대로 실려 있다 ::
#     · `_execute_exit`        → `AMBIGUOUS_DISCONNECT reason=stop_loss — 접수 여부 불명(대사 대기)`
#       (`scheduled_strategy_engine.py:2457`)
#     · `_split_sell_tranche`  → `AMBIGUOUS_DISCONNECT split_sell 1/3 reason=take_profit — …`
#       (`:3720`)
#     · 매수 셋 — `:2280`(단발) · `:2998`(물타기 `dca_tier=`) · `:3512`(`split_buy`)
#   `startswith("FAILED")` 도 `startswith("ERROR")` 도 거짓이므로 이 기록들은
#   **성공 갈래로 떨어졌다** — 손절 매도가 접수됐는지도 모르는 회에 알림함 제목이
#   「손절 매도 체결」이었고, 익절 쪽은 타입까지 `target` 이라 폰이 **초록 «목표 달성»
#   아이콘**을 달았다. 매수 셋은 「매수 체결」이었다. 즉 §178 이 금하는 «성공 위장» 이
#   한 갈래 더 살아 있었다. 그래서 `is_unknown` 을 **성공 갈래보다 먼저** 가른다.
#
# ★타입은 새로 만들지 않는다 — 소스로 셌다★ 폰·PC 가 아는 타입은 다섯뿐이고
#   (`alpha-mobile/app/notifications.tsx` 의 `ICON`/`COLOR` · PC
#   `lib/notificationsView.ts` 의 `KINDS`) **모르는 값은 둘 다 `system` 으로 떨어뜨린다.**
#   PC 에서 `system` 은 「📰 브리핑·요약」 칸이라, 새 타입을 만들면 이 급한 알림이
#   브리핑 더미에 묻힌다. `stop_loss` 는 PC 에서 「📉 손절·실패」 칸이고 — 고객이
#   «안 나간 주문» 을 찾는 자리다. PC·폰 **0줄**로 도는 쪽을 골랐다.
#
# ★본문에 «어디서 확인하라» 를 안 적었다(§178)★ 그 문장은 실계좌와 모의투자가
#   **글자가 달라야 한다**(`order_error_text.py` 가 꼬리를 일곱 벌 들고 있는 까닭 —
#   모의 계좌의 「미체결」은 구조적으로 0건이다). 그런데 감사 기록에는 `is_mock` 칸이
#   **없다**(`_audit_real_order:3993` 이 넘기는 것은 user/action/symbol/qty/price/
#   order_id/result/strategy 여덟뿐이다). 모르는 것을 단정하지 않는다 — 제목이
#   «체결이 아니다» 를 말하는 것이 이 조각이다. 나머지는 BACKLOG 에 적었다.

_SELL_REASON_RE = re.compile(r"reason=([A-Za-z_]+)")


def _sell_reason_label(result: str) -> str:
    """실패한 매도가 «무슨» 매도였는지. 모르는 사유면 빈 문자열."""
    m = _SELL_REASON_RE.search(result or "")
    if not m:
        return ""
    raw = m.group(1)
    # 엔진 모듈은 앱 기동 때 이미 올라와 있다(`sys.modules`) — 여기서 부르는 것은
    # 라우트 임포트 시점에 엔진을 끌어오지 않기 위한 것이다.
    from app.engine.scheduled_strategy_engine import _exit_reason_label
    label = _exit_reason_label(raw)
    # 번역이 된 회만 쓴다 — 표에 없으면 함수가 `raw` 를 그대로 돌려준다.
    return "" if label == raw else label


def _sell_fail_broker_msg(result: str) -> str:
    """증권사가 준 실패 원문(`msg=` 뒤). 없으면 빈 문자열 — 지어내지 않는다.

    ★30자가 아니라 60자다★ 이 함수가 돌려주는 것은 «증권사 원문만» 이라
    (BUY 갈래의 `result[:30]` 은 `FAILED …` 접두까지 포함한 통짜다) 30자에서
    자르면 「주문가능금액을 초과…」 처럼 정작 까닭이 잘린다.
    """
    if " msg=" not in (result or ""):
        return ""
    return result.split(" msg=", 1)[1].strip()[:60]


# ── 🚫 «나가지도 않은» 주문을 「매수 체결」로 적지 않는다 ─────────────────────
#
# ★고객이 겪던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★
#   아래 `_audit_to_notification` 의 BUY 갈래는 실패를 `FAILED`·`ERROR` 접두로,
#   접수 불명을 `AMBIGUOUS_DISCONNECT` 접두로만 갈랐다. 그런데 예약매매 엔진에는
#   ★주문을 아예 보내지 않고 되돌아오는★ 문이 둘 더 있고, 그 둘이 적는 접두는
#   `BLOCKED_` 다 ::
#     · `_license_blocks_buy`  → `result="BLOCKED_LICENSE"`
#       (`engine/scheduled_strategy_engine.py:2115` · `qty=0`·`price=0`)
#     · `_limit_blocks_buy`    → `result=f"BLOCKED_LIMIT — {reason}"`
#       (`:2210` · ★`qty`·`price` 는 **내려던** 주문의 값이다★)
#   두 함수 모두 `True` 를 돌려주면 호출부가 **즉시 중단**한다(제 독스트링이
#   「True 면 차단(호출부는 즉시 중단해야 한다)」 이라고 적어 둔 그대로다) —
#   증권사·거래소로 나간 주문이 **0건**이다.
#
#   그 접두가 세 갈래 어디에도 안 걸려서 이 기록들은 ★성공 갈래로 떨어졌다★ ::
#     · 제목  :: 「매수 체결」      ← ★한 주도 안 샀는데 샀다고 적었다(§178)★
#     · 타입  :: `execution`        ← 폰이 **초록 체결 아이콘**을 달았다
#                                     (`alpha-mobile/app/notifications.tsx:58`·`:66`)
#     · 본문  :: 「삼성전자 10주 @ 70,000원」  ← 차단 사유가 **0글자**다.
#                 라이선스 갈래는 `qty=0`·`price=0` 이라 「0주 @ 0원」 이 섰다.
#   ★이 둘은 드문 갈래가 아니다★ 라이선스가 만료된 고객의 예약매매는 **매 회
#   돌 때마다** 이 문을 지난다 — 부르는 자리가 여섯이다(진입 `:2248`·`:2255` ·
#   물타기 각 차수 `:2979`·`:2987` · 분할매수 `:3469`·`:3482`).
#   고객이 「매수 체결」을 읽고 계좌에 가 보면 아무것도 없다.
#
# ★말을 새로 짓지 않았다★ 「차단」은 엔진이 **같은 사건을 전략 카드에 적을 때**
#   이미 쓰는 낱말이다(`_record_check(… f"{label} 차단 — {reason}")` · `:2214`).
#   사유 문장도 지어내지 않는다 — `BLOCKED_LIMIT` 은 기록에 한글 사유가 **실려
#   있으므로 그것을 그대로** 싣고, 실려 있지 않은 `BLOCKED_LICENSE` 만 아래 표가
#   엔진이 같은 자리에서 카드에 적는 문장(`:2123`)과 같은 말로 적는다.
#
# ★사유 문장과 접두 판정은 이 파일에 없다 — `audit_service` 가 갖는다★
#   (2026-10-02 · 조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㈏) 같은 기록이 「📜 내 기록」에도 흐르는데
#   거기서도 「체결」이라고 적고 있었다. 두 화면이 한 벌을 쓰도록 `_blocked_reason`
#   ·`_BLOCKED_REASON_TEXT`·`is_blocked_result` 를 그 파일로 내렸다(위 import).


# ── 🔔 알림함 체결 줄의 단위·통화 ────────────────────────────────────────────
#
# ★고객이 겪던 것(2026-10-02 · 소스로 셌다 · 추측 0건)★ 아래 `_audit_to_notification`
#   은 체결 본문을 `f"{symbol} {qty}주 @ {int(price):,}원"` 으로 **박아 썼다** ::
#     · 해외주식 :: 「AAPL 3주 @ 185원」  ← ★달러를 「원」으로 적고, `int()` 가
#       센트를 버려 $185.32 가 「185」가 된다 — 단위도 금액도 틀리다★
#     · 코인     :: 「0.0031주」          ← 0.0031 BTC 를 「주」로 읽힌다
#   알림함은 고객이 체결을 **가장 먼저 보는 자리**다(폰 `app/notifications.tsx`·PC
#   `lib/notificationsView.ts` 가 서버가 준 `message` 를 그대로 그린다 — 서버가
#   고쳐야 바뀐다).
#
# ★새로 짓지 않았다 — 「📜 내 기록」이 쓰는 네 벌을 그대로 부른다★
#   `_fill_qty_text`·`_fill_price_text`(자산군을 알면 그 단위·통화로, 모르면 **수만**)
#   `_audit_strategy_id`·`_strategy_asset_classes`(번호→자산군 한 번 조회).
#   같은 감사 기록이 흐르는 **두 번째** 화면이라 글자가 어긋나면 안 된다.
#
# ★모르는 줄에는 통화를 안 붙인다(§178)★ 감사 기록은 `asset_class` 칸을 아예 안
#   싣는다(열한 칸 — `audit_service.log_order_audit`). 번호가 없는 기록·지워진
#   전략·DB 가 죽은 회에는 단위·통화를 **생략**한다(지어내지 않는다).


def _audit_asset_class(rec: dict, sid_assets: dict | None = None) -> str | None:
    """이 체결 줄의 자산군. 모르면 None — 「📜 내 기록」과 같은 순서로 찾는다.

    기록에 직접 적힌 값이 **먼저**다(뒷날 적는 쪽이 싣기 시작하면 그것이 정본이다).
    """
    meta = rec.get("meta") or {}
    return (
        meta.get("asset_class")
        or rec.get("asset_class")
        or (sid_assets or {}).get(_audit_strategy_id(rec) or -1)
    )


def _fill_body(symbol: str, qty: object, price: object, asset_class: str | None) -> str:
    """체결 한 줄 — 「{종목} {수량}{단위} @ {금액}{통화}」."""
    return f"{symbol} {_fill_qty_text(qty, asset_class)} @ {_fill_price_text(price, asset_class)}"


def _audit_to_notification(rec: dict, sid_assets: dict | None = None,
                           sid_names: dict | None = None) -> dict:
    """감사 로그 → 알림 포맷 변환.

    `sid_assets` 는 예약매매 번호→자산군 표다(목록 자리에서 **한 번** 만들어 넘긴다 —
    낱줄마다 DB 를 묻지 않는다. 한 화면에 수백 줄이 온다).
    `sid_names` 도 같은 꼴의 번호→종목명 표다 — 없으면 종전처럼 **코드만** 선다(§178).
    """
    action = rec.get("action", "")
    symbol = rec.get("symbol", "?")
    result = rec.get("result") or ""
    qty = rec.get("qty", 0)
    price = rec.get("price", 0.0)
    ac = _audit_asset_class(rec, sid_assets)
    # ★본문에만 쓴다★ 응답의 `symbol` 칸과 `id` 는 **코드 그대로** 둔다 — 기계가
    #   읽는 칸이라(기기 간 읽음 대조·중복 제거) 한 글자도 바꾸지 않는다.
    sym_text = _symbol_text(symbol, sid_names, _audit_strategy_id(rec))

    is_failed = result.startswith("FAILED") or result.startswith("ERROR")
    is_unknown = result.startswith("AMBIGUOUS_DISCONNECT")
    # ★«막혀서 안 나간» 것은 실패도 불명도 아니다 — 위 머리말★
    is_blocked = is_blocked_result(result)
    if action == "BUY":
        if is_unknown:
            n_type = "stop_loss"
            title = "매수 접수 여부 불명"
        elif is_blocked:
            # 주문이 **0건** 나갔다 — 「체결」도 「실패」도 아니고 「차단」이다.
            n_type = "stop_loss"
            title = "매수 차단"
        else:
            n_type = "stop_loss" if is_failed else "execution"
            title = "매수 실패" if is_failed else "매수 체결"
        if is_blocked:
            # ★수량·금액은 «내려던» 주문의 값이라 「체결」 꼴로 적지 않는다(§178)★
            #   `_fill_body` 가 짓는 「{종목} {수량} @ {금액}」 은 체결 줄의 글자다.
            #   라이선스 갈래는 `qty=0`·`price=0` 이어서 그 꼴로 적으면 「0주 @ 0원」
            #   이라는 **없던 주문**이 선다. 종목과 사유만 적는다.
            reason = _blocked_reason(result)
            msg = f"{sym_text} — {reason}" if reason else sym_text
        else:
            msg = _fill_body(sym_text, qty, price, ac) + (f" — {result[:30]}" if is_failed else "")
    elif action == "SELL":
        # ★실패를 먼저 가른다★ 아래 두 갈래는 사유를 부분 일치로 보는데 실패 기록에도
        #   그 사유가 실려 있다 — 순서를 바꾸면 실패가 «체결» 로 나간다(위 머리말).
        if is_unknown:
            n_type = "stop_loss"
            label = _sell_reason_label(result)
            title = f"{label} 매도 접수 여부 불명" if label else "매도 접수 여부 불명"
        elif is_failed:
            n_type = "stop_loss"
            label = _sell_reason_label(result)
            title = f"{label} 매도 실패" if label else "매도 실패"
        elif "take_profit" in result.lower():
            n_type = "target"
            title = "목표수익 도달 — 매도 체결"
        elif "stop_loss" in result.lower():
            n_type = "stop_loss"
            title = "손절 매도 체결"
        else:
            n_type = "execution"
            title = "매도 체결"
        msg = _fill_body(sym_text, qty, price, ac)
        if is_failed:
            # ★BUY 갈래는 사유를 붙이는데 SELL 은 «한 글자도» 안 붙였다★ 그래서
            #   「매도 실패 · 삼성전자 10주 @ 70,000원」이 왜 실패했는지가 0곳이었다.
            broker_msg = _sell_fail_broker_msg(result)
            if broker_msg:
                msg += f" — {broker_msg}"
        elif " pnl=" in result:
            # SUCCESS reason=take_profit pnl=+12000 (+1.37%) 같은 형식 파싱
            try:
                pnl_part = result.split(" pnl=", 1)[1]
                msg += f" · 손익 {pnl_part[:30]}"
            except Exception:
                pass
    else:
        # ★옆자리 「📜 내 기록」과 **같은 표**로 제목을 짓는다(2026-10-02)★
        #   종전에는 `action` 원문 그대로여서 알림함 제목에
        #   「FUTURES_STRATEGY_LIVE_CONSENT」 가 섰다 — 같은 감사 기록이 흐르는
        #   「📜 내 기록」은 이미 `_action_label` 로 이름을 붙이므로, 한 사건을
        #   두 화면이 서로 다른 말로 부르고 있었다.
        #   ★새 어휘 0글자★ 그 표를 그대로 부른다 — 글자가 갈리면 안 되는 자리다.
        #   ★표 밖의 값은 종전처럼 원문 그대로다(§178 — 지어내지 않는다)★
        n_type = "system"
        title = _action_label(action) if action else "알림"
        #   ★본문도 같은 표를 지난다(2026-10-02 · 조각 ᵈʳᵛ-ᵃᶜᵗⁿˡᵃᵇᵉˡ¹ ㈏)★ 제목만 한글로
        #   고쳐 두었던 회차에, 본문은 아직 서버가 적어 둔 값 원문이어서 고객이
        #   「BTC/USDT:USDT — CONSENT」 를 읽었다. 사유 한 벌은 「📜 내 기록」과
        #   **공유**한다(`audit_service._RESULT_TEXT` 머리말에 값 우주를 세어 두었다).
        #   ★표 밖의 값은 종전처럼 원문 그대로다(§178 — 지어내지 않는다)★
        msg = f"{sym_text} — {_result_text(result) or result[:50]}"

    return {
        "id": f"audit_{rec.get('timestamp', '')}_{action}_{symbol}",
        "type": n_type,
        "title": title,
        "message": msg,
        "timestamp": rec.get("timestamp"),
        "symbol": symbol,
        "raw_result": result,
        "strategy": rec.get("strategy"),
    }


# ── 저장된 알림(Message) → 알림 포맷 ─────────────────────────────────────────
#   브리핑·마감 요약·이상 변동은 `ai_scheduler` 가 푸시하면서 전체 공지 행
#   (`Message(user_id=None)`)으로 남긴다. 어드민 수동 푸시는 `PUSH` 로 남는다.
#   ★타입은 앱이 아는 5가지 밖으로 나가면 안 된다★ 폰 알림 화면의 아이콘·색
#   테이블은 `execution|target|stop_loss|system|signal` 로 못박혀 있어(
#   `alpha-mobile/app/notifications.tsx`) 모르는 타입이 오면 아이콘이 빈다.
_MESSAGE_TYPE_MAP = {
    "ANOMALY": "signal",
    "ALERT": "signal",
    # ★2026-09-19 · BACKLOG ˢⁿᵖ-b′³ᵇ★ 매매 «체결» 한 줄
    # (`trade_telegram_notifier.TRADE_EXECUTION_TYPE`). 여기 없으면 아래 기본값
    # `system` 으로 떨어져 체결이 공지와 같은 아이콘을 단다.
    "EXECUTION": "execution",
    # ★2026-09-30 · 조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ★ 예약매매 엔진이 «청산 사유» 로 이미 가려
    # 두는 둘(`user_push.exit_push_category` → `target`·`stop_loss`). 여기 없으면
    # 아래 기본값 `system` 으로 떨어져 목표수익·손절 청산이 공지와 같은 아이콘을
    # 단다 — 폰 표(`notifications.tsx`)에는 `trending-up`·`trending-down` 이
    # 그 둘을 위해 이미 서 있다.
    "TARGET": "target",
    "STOP_LOSS": "stop_loss",
    "BRIEFING": "system",
    "CLOSING": "system",
    "PUSH": "system",
    "SYSTEM": "system",
    "INFO": "system",
}


def _message_to_notification(msg: Message) -> dict:
    """저장된 알림 → 알림 포맷 변환. 문구는 발송된 그대로 쓴다(§178)."""
    created = msg.created_at
    return {
        "id": f"msg_{msg.id}",
        "type": _MESSAGE_TYPE_MAP.get((msg.message_type or "").upper(), "system"),
        "title": msg.title or "알림",
        "message": msg.content or "",
        "timestamp": created.isoformat() if created else None,
        "raw_result": "",
        "strategy": None,
    }


_EPOCH = datetime.min.replace(tzinfo=timezone.utc)


def _sort_key(item: dict) -> datetime:
    """감사 로그(ISO 문자열)와 저장 알림(DB 시각)을 한 줄로 세우기 위한 키."""
    raw = item.get("timestamp")
    if not raw:
        return _EPOCH
    try:
        parsed = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except ValueError:
        return _EPOCH
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


# ── 읽음 기준(워터마크) ──────────────────────────────────────────────────────
#   `UserSettings.data`(JSON 블롭) 안의 한 칸. 스키마 변경 없음.
_READ_KEY = "notifications_read_at"


def _parse_ts(raw) -> datetime | None:
    """ISO 문자열 → aware datetime. 못 읽으면 None(모르면 아무 말도 하지 않는다)."""
    if not raw:
        return None
    try:
        parsed = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _load_settings(db: Session, user_id: int) -> tuple[UserSettings | None, dict]:
    row = db.query(UserSettings).filter(UserSettings.user_id == user_id).first()
    if not row or not row.data:
        return row, {}
    try:
        data = json.loads(row.data) if isinstance(row.data, str) else row.data
    except (json.JSONDecodeError, TypeError):
        # ★남의 설정을 지우지 않는다★ 못 읽으면 빈 dict 로 시작하되, 저장 시점에
        #   덮어쓰는 것은 이 키뿐이 아니므로 아래 save 에서 다시 병합하지 않는다.
        return row, {}
    return row, (data if isinstance(data, dict) else {})


def _read_watermark(db: Session, user_id: int) -> datetime | None:
    """이 시각 이전 알림은 읽음. 없으면 None(= 읽은 것이 없다)."""
    try:
        _, data = _load_settings(db, user_id)
    except Exception as e:                                  # pragma: no cover - DB 장애
        logger.error("[알림] 읽음 기준 조회 실패: %s", e)
        return None
    return _parse_ts(data.get(_READ_KEY))


@router.post("/read-all", summary="「모두 읽음」 기준 시각 저장")
def mark_all_read(
    payload: dict = Body(default={}),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """읽음 기준을 서버에 남긴다. 기기가 바뀌어도 같은 기준을 쓴다.

    `until` 을 주면 그 시각까지, 없으면 지금까지를 읽음으로 본다.
    ★기준은 뒤로 가지 않는다★ 이미 읽은 것을 다시 안 읽음으로 되돌리는 것은
    「읽음 초기화」(`/read-reset`)의 일이다.
    ★아직 오지 않은 알림을 미리 읽음 처리하지 않는다★ `until` 은 현재 시각으로
    자른다(기기 시계가 앞서 있어도 미래 알림이 읽음이 되지 않게).
    """
    now = datetime.now(timezone.utc)
    until = _parse_ts((payload or {}).get("until")) or now
    if until > now:
        until = now

    current = _read_watermark(db, current_user.id)
    if current and current >= until:
        return {"ok": True, "read_at": current.isoformat(), "changed": False}

    try:
        row, data = _load_settings(db, current_user.id)
        data[_READ_KEY] = until.isoformat()
        data_json = json.dumps(data, ensure_ascii=False)
        if row:
            row.data = data_json
        else:
            db.add(UserSettings(user_id=current_user.id, data=data_json))
        db.commit()
    except Exception as e:                                  # pragma: no cover - DB 장애
        # ★§178★ 저장하지 못했으면 성공이라 하지 않는다. 화면이 「모두 읽음」이라
        #   말하면 다음에 열었을 때 그대로 남아 있어 고객이 두 번 속는다.
        db.rollback()
        logger.error("[알림] 읽음 기준 저장 실패 — 사용자 #%s: %s", current_user.id, e)
        return {
            "ok": False,
            "reason": "save_failed",
            "read_at": current.isoformat() if current else None,
        }

    return {"ok": True, "read_at": until.isoformat(), "changed": True}


@router.post("/read-reset", summary="읽음 기준 지우기(다시 안 읽음)")
def reset_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """서버의 읽음 기준을 지운다. 지운 뒤에는 모든 알림이 다시 안 읽음이다."""
    try:
        row, data = _load_settings(db, current_user.id)
        if row is None or _READ_KEY not in data:
            return {"ok": True, "read_at": None, "changed": False}
        data.pop(_READ_KEY, None)
        row.data = json.dumps(data, ensure_ascii=False)
        db.commit()
    except Exception as e:                                  # pragma: no cover - DB 장애
        db.rollback()
        logger.error("[알림] 읽음 기준 초기화 실패 — 사용자 #%s: %s", current_user.id, e)
        return {"ok": False, "reason": "save_failed"}

    return {"ok": True, "read_at": None, "changed": True}


@router.get("", summary="본인 알림 리스트 (감사 로그 + 저장된 알림)")
def list_notifications(
    days: int = Query(30, ge=1, le=90),
    limit: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """본인 실주문 감사 로그 + 저장된 알림을 시간순으로 합쳐서 준다.

    클라이언트는 ID 로 read/unread 상태를 AsyncStorage 등에 로컬 관리.
    """
    records = get_audit_logs(days=days, user_id=current_user.id, limit=limit)
    # ★기록이 안 적어 둔 자산군을 예약매매 번호로 되찾는다 — 조회는 한 번이다★
    #   (위 `_audit_asset_class` 머리말 · 「📜 내 기록」이 쓰는 그 한 벌이다)
    sid_assets = _strategy_asset_classes(records, current_user.id)
    # ★종목명도 같은 꼴로 한 번만 묻는다★ 못 받으면 빈 표라 종전처럼 코드만 선다.
    sid_names = _strategy_symbol_names(records, current_user.id)
    notifications = [_audit_to_notification(r, sid_assets, sid_names) for r in records]

    # 저장된 알림 — 본인 앞으로 온 것 + 전체 공지(user_id=None)
    stored: list[dict] = []
    stored_failed = False
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    try:
        rows = (
            db.query(Message)
            .filter(
                (Message.user_id == current_user.id) | (Message.user_id.is_(None))
            )
            .filter(Message.created_at >= cutoff)
            .order_by(Message.created_at.desc())
            .limit(limit)
            .all()
        )
        stored = [_message_to_notification(m) for m in rows]
    except Exception as e:                                  # pragma: no cover - DB 장애
        # ★§178★ 조용히 빼고 '전부 보여줬다' 고 하지 않는다. 빠진 사실을 응답에 적는다.
        stored_failed = True
        logger.error("[알림] 저장된 알림 조회 실패 — 목록에서 빠집니다: %s", e)

    items = sorted(notifications + stored, key=_sort_key, reverse=True)[:limit]

    # 읽음 기준(서버) — 기기마다 따로 두지 않기 위해 여기서 함께 준다.
    #   ★시각을 모르는 항목은 읽음이라 하지 않는다★ 판단 근거가 없다.
    read_at = _read_watermark(db, current_user.id)
    for item in items:
        ts = _parse_ts(item.get("timestamp"))
        item["read"] = bool(read_at and ts and ts <= read_at)

    result = {
        "count": len(items),
        "days": days,
        "read_at": read_at.isoformat() if read_at else None,
        "items": items,
    }
    if stored_failed:
        result["partial"] = True
        result["missing"] = (
            "브리핑·마감 요약·이상 변동 등 저장된 알림을 불러오지 못해 "
            "목록에서 빠져 있습니다. 잠시 후 다시 시도해 주세요."
        )
    return result
