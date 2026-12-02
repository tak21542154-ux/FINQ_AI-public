"""
멀티 인스턴스 매니저

한 계정에서 여러 증권사/거래소를 독립적으로 동시 실행.
각 인스턴스는 독립 StrategyEngine + 독립 BrokerAdapter를 가짐.
"""
from __future__ import annotations

import asyncio
from concurrent.futures import TimeoutError as FuturesTimeoutError
import logging
import os
from datetime import datetime
from typing import Dict, Optional

from cryptography.fernet import Fernet
from sqlalchemy.orm import Session

from app.core.background_tasks import spawn as _spawn_bg
from app.core.config import _is_placeholder, settings
from app.core.venues import KST
from app.engine.scheduler import (
    ENGINE_WINDOW_LINE,
    STOP_BUTTON,
    TradingScheduler,
    holiday_stop_lead,
    special_hours_stop_lead,
    market_closed_start_note,
)
from app.engine.strategy_engine import StrategyEngine, EngineConfig
from app.models.models import TradingInstance as TradingInstanceModel
# ★자산군 이름은 한 벌만 읽는다★ PC·폰 `ASSET_CLASS_NAMES` 와 글자까지 같은 일곱 칸.
#   여기에 표를 다시 적으면 고객이 고른 이름과 거절 사유의 이름이 또 갈린다.
from app.services.asset_class_label import asset_class_label

logger = logging.getLogger(__name__)

# ── 서버가 정정한 정지 표시 ──────────────────────────────────────────────────
# `reconcile_dead_runtimes` 가 '가동중' 을 'stopped' 로 되돌릴 때 남기는 표시.
# 고객이 직접 누른 정지와 구별하기 위한 것이다 — 화면이 "내가 멈춘 게 아닌데
# 왜 꺼져 있지" 에 답할 수 있어야 한다. 전용 컬럼을 새로 만들지 않고 기존
# `config`(JSON) 에 넣는다(마이그레이션 없이 운영에 바로 닿는다).
SYSTEM_STOP_AT_KEY = "system_stopped_at"        # 정정한 시각(KST ISO)
# ★정정한 시각과 «끝난 시각» 은 다르다★ 추석 15:20 에 스스로 끝난 인스턴스를
#   다음 영업일 아침에 목록으로 열면 정정은 그때 난다. 고객이 읽는 한 줄이
#   「휴장이었습니다」를 말하려면 **끝난 그 날**을 알아야 하고, 정정 시각으로
#   판정하면 영업일을 휴장이라고 말하게 된다(§178). 모르면 비운다.
SYSTEM_STOP_ENDED_AT_KEY = "system_stopped_ended_at"   # 루프가 끝난 시각(KST ISO)
SYSTEM_STOP_FROM_KEY = "system_stopped_from"    # 정정 직전 DB 상태(running/paused)
# 그 정정과 **함께 멈춘 예약매매 전략 건수**. 0 이면 멈출 것이 없었다는 뜻이고,
# None(키 없음)은 옛 표시라 세어 본 적이 없다는 뜻이다 — 둘을 구별해서 말한다(§178).
SYSTEM_STOP_PAUSED_KEY = "system_stopped_paused_strategies"

# ── 왜 멈췄는가 ─────────────────────────────────────────────────────────────
# 이 표시는 `reconcile_dead_runtimes`(서버 재시작으로 런타임이 사라진 것) 하나만을
# 위해 만들어졌고, 문구도 「서버가 재시작되면서」로 박혀 있었다. 그런데 고객이
# 누르지 않았는데 멈추는 자리는 하나가 더 있다 — **라이선스 만료·어드민 정지로
# 계정이 잠기는 갈래**(`license_service.stop_user_trading`)다. 거기에는 표시가
# 아예 안 붙어 화면에 '중지' 만 남았고(고객은 자기가 껐다고 믿는다), 그렇다고 옛
# 문구를 그대로 붙이면 **사유가 거짓**이 된다(§178). → 사유 칸을 둔다.
# ★키가 없는 옛 표시는 재시작 갈래다★ 그때는 그 자리 하나뿐이었다.
SYSTEM_STOP_REASON_KEY = "system_stopped_reason"
SYSTEM_STOP_RUNTIME_LOST = "runtime_lost"       # 서버 재시작으로 실행이 사라짐
SYSTEM_STOP_ACCOUNT_LOCKED = "account_locked"   # 라이선스 만료·어드민 정지로 계정 잠금
# ★세 번째 자리(2026-09-16 운영 로그로 확증)★ 장이 닫혀 있으면 스케줄러가 스스로
# 끝난다(`scheduler.run` — AFTER_CLOSE·CLOSED 에서 `break`). 그러면 task 가 done 이
# 되어 `is_runtime_alive` 가 죽은 것으로 잡고, 아래 정정이 돌면서 **서버가 재시작한
# 적이 없는데** 「서버가 재시작되면서」가 고객에게 나갔다. 평일 15:20 이후와 주말
# 내내가 그 시간대다 — 개인 고객이 앱을 여는 시간 대부분이다.
SYSTEM_STOP_MARKET_CLOSED = "market_closed"     # 장 마감으로 매매 엔진이 스스로 종료
# 계정 잠금과 **함께 취소된 예약매매 건수**. `..._PAUSED_KEY` 와 다른 자리를 쓴다 —
# 그쪽은 인스턴스 단위 '일시정지' 이고, 이쪽은 계정 단위 '취소'다(되살아나지 않는다).
SYSTEM_STOP_CANCELLED_KEY = "system_stopped_cancelled_strategies"

_STATUS_KO = {"running": "가동중", "paused": "일시정지"}

# 계정이 잠긴 고객이 갈 수 있는 유일한 길 — 앱 안에 결제·갱신 화면은 없다
# (수기 처리 모드). 그래서 이 자리는 「그냥 안내문구」가 아니라 꼭 번호가 있어야
# 하는 자리다.
# ★옛 대표번호(1533-3151)를 치웠다(2026-10-18 · 토니 지시)★ 제품 전역의
# 대표번호를 전부 없애면서, 꼭 필요한 이 자리만 토니가 지정한 번호로 바꿨다.
# ★프론트(`HelpModal`·`StatusBar`·`RemoteSupportModal`·`accountDeleteNotice`)는
# 이 변경 범위 밖이다★ 이 회차는 alpha-backend 만 본다 — 그 화면들이 아직 옛
# 번호를 쓰고 있다면 번호가 어긋난 채로 남는다. 따로 맞춰야 한다.
SUPPORT_PHONE = "010-4694-5203"


def _mark_system_stop(
    inst,
    prev_status: str,
    paused_strategies: int | None = None,
    *,
    reason: str = SYSTEM_STOP_RUNTIME_LOST,
    cancelled_strategies: int | None = None,
    ended_at: str | None = None,
) -> None:
    """서버가 정정한 정지임을 `config` 에 남긴다. ★JSON 컬럼은 통째로 재대입해야 저장된다★"""
    cfg = dict(getattr(inst, "config", None) or {})
    cfg[SYSTEM_STOP_AT_KEY] = datetime.now(KST).isoformat()
    cfg[SYSTEM_STOP_FROM_KEY] = prev_status
    cfg[SYSTEM_STOP_REASON_KEY] = reason
    if paused_strategies is not None:
        cfg[SYSTEM_STOP_PAUSED_KEY] = int(paused_strategies)
    if cancelled_strategies is not None:
        cfg[SYSTEM_STOP_CANCELLED_KEY] = int(cancelled_strategies)
    # ★모르면 아예 적지 않는다★ 빈 값을 적어 두면 「기록이 없다」와 「읽지 못했다」가
    #   구별되지 않는다 — `/health` 의 커밋 칸이 그랬다(2026-09-17 · `8d4de3a05`).
    if ended_at:
        cfg[SYSTEM_STOP_ENDED_AT_KEY] = ended_at
    else:
        cfg.pop(SYSTEM_STOP_ENDED_AT_KEY, None)
    inst.config = cfg


def mark_system_stop_account_locked(
    inst, prev_status: str, cancelled_strategies: int | None = None
) -> None:
    """라이선스 만료·어드민 정지로 계정이 잠겨 멈춘 것임을 남긴다.

    ★문구를 부르는 쪽에서 만들지 않는다★ `license_service` 는 사실(사유·직전 상태·
    함께 취소한 건수)만 넘기고, 고객이 읽을 한 줄은 `system_stop_notice` 한 곳에서
    만든다 — 갈래마다 다른 말이 나가면 같은 사건이 화면마다 달라진다.
    """
    _mark_system_stop(
        inst,
        prev_status,
        reason=SYSTEM_STOP_ACCOUNT_LOCKED,
        cancelled_strategies=cancelled_strategies,
    )


def clear_system_stop(inst) -> bool:
    """고객이 직접 시작/정지를 눌렀으면 표시를 지운다 — 남겨 두면 화면이 거짓말을 한다."""
    cfg = dict(getattr(inst, "config", None) or {})
    if SYSTEM_STOP_AT_KEY not in cfg and SYSTEM_STOP_FROM_KEY not in cfg:
        return False
    cfg.pop(SYSTEM_STOP_AT_KEY, None)
    cfg.pop(SYSTEM_STOP_FROM_KEY, None)
    cfg.pop(SYSTEM_STOP_PAUSED_KEY, None)
    cfg.pop(SYSTEM_STOP_REASON_KEY, None)
    cfg.pop(SYSTEM_STOP_CANCELLED_KEY, None)
    cfg.pop(SYSTEM_STOP_ENDED_AT_KEY, None)
    inst.config = cfg
    return True


def _strategy_count(raw) -> int | None:
    """`config` 에 적힌 전략 건수를 읽는다. ★센 적이 없으면 None★ (값을 만들지 않는다)"""
    if isinstance(raw, bool):
        return None              # True/False 는 건수가 아니다 — 값을 만들지 않는다
    if isinstance(raw, int):
        return raw if raw >= 0 else None
    if isinstance(raw, str) and raw.strip().isdigit():
        return int(raw.strip())
    return None


def _account_locked_stop_notice(cfg: dict, when: str, prev: str) -> str:
    """라이선스 만료·어드민 정지로 계정이 잠겨 멈춘 인스턴스에 붙는 한 줄.

    ★재시작 갈래와 말이 다르다★ 저쪽은 '언제 멈췄는지 서버가 모른다'(런타임이
    메모리와 함께 사라졌다). 여기는 **서버가 스스로 끊은 시각**이라 안다 —
    「그보다 앞설 수 있습니다」를 붙이면 아는 것을 모른다고 하는 것이다.

    ★전략은 '일시정지' 가 아니라 '취소' 다★ (`stop_user_trading`) 다시 켠다고
    되살아나지 않으므로, 재시작 갈래의 「전략도 다시 켜 주세요」를 쓰면 안 된다.
    건수는 **계정 단위**라 그렇게 말한다(인스턴스별로 센 값이 아니다 — §178).
    """
    body = "고객님이 멈춘 것이 아닙니다 — 라이선스가 만료되었거나 계정이 정지되어 "
    body += f"{when}에 " if when else ""
    body += f"서버가 매매를 멈추고 '{prev}' 에서 '중지' 로 바꿨습니다."

    cancelled = _strategy_count(cfg.get(SYSTEM_STOP_CANCELLED_KEY))
    if cancelled:
        body += (
            f" 이 계정에서 실행 중이던 예약매매 {cancelled}건도 함께 취소했습니다 — "
            "다시 하시려면 새로 등록해 주셔야 합니다."
        )
    elif cancelled == 0:
        body += " 실행 중이던 예약매매는 없었습니다."

    return body + (
        f" 라이선스 갱신·계정 정지 해제는 고객센터 {SUPPORT_PHONE} 로 문의해 주세요."
    )


# ── 「'시작' 을 다시 눌러 주세요」 라고 말해도 되는 계좌인가 ────────────────────
#
# ★왜 필요한가(2026-09-10 실측 · BACKLOG ㋐-2ᵃ²¹)★
# 위아래 두 안내(`system_stop_notice` · `start_failure_notice`)는 **끝에서 늘 같은
# 말로 닫는다** — 「이어가려면 '시작' 을 다시 눌러 주세요」 · 「API 키…를 확인한 뒤
# '시작' 을 다시 눌러 주세요」. 그런데 어댑터가 **아예 없는** 증권사/거래소로 만든
# 계좌는 그 말이 영영 참이 되지 않는다. `start_instance` 가 이제 그 갈래를 먼저
# 거절하기 때문에(`rt.broker is None and not rt.is_mock`) 몇 번을 눌러도 같은
# 실패로 돌아온다. 고객은 그 두 줄을 읽고 [시작] 을 반복하거나 키를 다시 넣어
# 본다 — 지금 해야 할 일(연동된 계좌로 다시 등록)은 아무도 말해 주지 않았다.
# 특히 `start_failure_notice` 는 **한 문장 안에서 스스로를 뒤집었다**: 사유 칸에는
# 이미 「기다려도 주문이 나가지 않습니다 — 연동된 계좌로 다시 등록해 주세요」가
# 실려 나가는데(`start_instance` 가 `no_adapter_note` 를 그대로 넣는다) 바로 다음
# 문장이 「키를 확인한 뒤 '시작' 을 다시 눌러 주세요」였다.
#
# ★판정·문장을 새로 만들지 않는다★ [시작] 게이트·예약매매 엔진·어드민 집계가 쓰는
# 그 한 벌(`no_adapter_note` → `adapter_missing` → `UnifiedRegistry`)을 그대로 읽는다.
# 어댑터가 생기는 날 그 표에서 빠지고 이 갈래도 함께 사라진다.
# ★모르면 갈라 말하지 않는다(§178)★ 판정이 `None`(증권사 값이 비었다·판단 근거가
# 없다)이면 종전 문장 그대로다 — 근거 없이 「영영 안 됩니다」 라고 말하지 않는다.


def _resume_tail(inst, retry_text: str, *, already_said: str = "") -> str:
    """안내의 **마지막 한 문장**을 고른다.

    · 어댑터가 없는 계좌  → 「연동되지 않았습니다 … 다시 등록해 주세요」 한 벌
    · 그 밖(있다·모른다) → 부르는 쪽이 준 `retry_text` 그대로

    `already_said` 에 그 문장이 이미 들어 있으면 **빈 문자열**을 돌려준다 —
    같은 말을 한 안내 안에서 두 번 하지 않는다.
    """
    from app.services.instance_admin_view import no_adapter_note

    note = no_adapter_note(
        getattr(inst, "broker_type", None), getattr(inst, "asset_class", None)
    )
    if not note:
        return retry_text
    if note in (already_said or ""):
        return ""
    return " " + note


def _ended_at(cfg: dict):
    """루프가 **끝난 그 시각**(KST). 모르면 `None`.

    ★왜 정정 시각을 안 쓰나(2026-09-17 · BACKLOG P00 ①-1ᶠ¹)★ 추석 15:20 에 스스로
    끝난 인스턴스를 고객이 다음 영업일 아침에 목록으로 열면 **정정은 그때** 난다.
    그 시각으로 휴장일을 판정하면 「오늘은 휴장입니다」를 영업일에 말하게 된다 —
    지금 없애는 그 거짓말을 방향만 바꿔 되풀이하는 것이다.
    그래서 스케줄러가 끝내며 적어 둔 시각(`SYSTEM_STOP_ENDED_AT_KEY`)만 본다.
    그 칸이 없는 옛 표시에는 **아무 말도 덧붙이지 않는다**(§178 — 모르면 종전 문구).

    ★날짜가 아니라 시각까지 돌려준다(2026-09-17 · ①-1ᵍ²)★ 휴장일은 날짜만 보면
    되지만 수능일은 **몇 시에 끝났는지**가 갈라야 할 것이다 — 그 날 15:20 은 장이
    아직 열려 있는 자리다.
    """
    raw = cfg.get(SYSTEM_STOP_ENDED_AT_KEY)
    if not raw:
        return None
    try:
        ended = datetime.fromisoformat(str(raw))
    except (TypeError, ValueError):
        return None
    if ended.tzinfo is not None:
        ended = ended.astimezone(KST)
    return ended


def _ended_on_holiday(cfg: dict) -> str:
    """루프가 «끝난 그 날»이 평일 휴장일이었으면 그 머리말. 아니거나 모르면 빈 문자열."""
    ended = _ended_at(cfg)
    return (holiday_stop_lead(ended) or "") if ended else ""


def _ended_while_market_open(cfg: dict) -> str:
    """루프가 끝난 «그 시각»에 국내 증시가 **아직 열려 있었으면** 그 머리말.

    아니거나 모르면 빈 문자열 — 그때는 종전 문구가 사실이다.
    """
    ended = _ended_at(cfg)
    return (special_hours_stop_lead(ended) or "") if ended else ""


def _market_closed_stop_notice(inst, cfg: dict, when: str, prev: str) -> str:
    """장이 닫혀 매매 엔진이 스스로 끝난 인스턴스에 붙는 한 줄.

    ★재시작 갈래와 무엇이 다른가★ 저쪽은 서버가 죽어 런타임이 «메모리와 함께»
    사라진 것이라 언제 멈췄는지 서버가 모른다. 여기는 **이 프로세스가 계속 살아
    있고**(런타임 객체가 그대로 남아 사유를 적어 두었다) 루프가 장 마감에 스스로
    끝난 것이다 — 그래서 「서버가 재시작되면서」도, 「실제로 멈춘 시각은 그보다
    앞설 수 있습니다」도 여기서는 거짓이다.

    ★주문에 대해 아무 말도 하지 않는다(§178)★ 재시작 갈래는 「전략이 주문을 냈을
    수 있으니 체결 내역을 확인」이라고 경고하는데, 그 경고의 근거는 '서버가 다시
    뜬 뒤 정정 전까지의 공백' 이다. 여기에는 그 공백이 없다. 없는 위험을 만들어
    고객을 체결 내역으로 보내지 않는다.

    ★「장이 마감되어」·「다음 개장에」가 누구의 장인지 말한다(2026-09-17 · ①-1ᵉ)★
    이 문구는 KRX 이야기로만 읽힌다. 업비트 계좌로 만든 인스턴스도 **같은 초에**
    여기서 끝나는데(`_run_loop` 은 자산군을 보지 않는다), 코인 고객은 거래소가 열려
    있는 것을 보고 「내 장은 안 닫혔는데?」 하며 곧바로 [▶ 시작] 을 다시 누른다 —
    그러면 같은 자리에서 또 꺼지고 **예약매매 전략이 또 함께 일시정지된다.**
    「누르기 전」·「누른 뒤」 두 쪽지는 이미 그 사실을 말하는데(`ENGINE_WINDOW_LINE`)
    정작 고객이 **사고가 난 뒤 읽는 이 한 줄**만 빠져 있었다.
    """
    holiday = _ended_on_holiday(cfg)
    still_open = "" if holiday else _ended_while_market_open(cfg)
    if holiday:
        # 열린 적 없는 장을 「마감되었다」고 하지 않는다. 날짜를 박아 말하므로
        # 정정이 며칠 뒤에 나도 「오늘」로 읽히지 않는다.
        body = f"고객님이 멈춘 것이 아닙니다 — {holiday}. 매매 엔진이 그날 몫을 마치고 "
    elif still_open:
        # 수능일 15:20 — 장은 16:30 까지 열려 있었다. 「장이 마감되어」는 여기서
        # 거짓이다. 엔진 창이 먼저 끝났다는 **사실만** 말한다.
        body = (
            f"고객님이 멈춘 것이 아닙니다 — {still_open}. 장이 아직 열려 있는 동안 "
            "매매 엔진이 그날 몫을 마치고 "
        )
    else:
        body = "고객님이 멈춘 것이 아닙니다 — 장이 마감되어 매매 엔진이 오늘 몫을 마치고 "
    body += "스스로 종료한 것을 "
    body += f"{when}에 확인해 " if when else "확인해 "
    body += f"'{prev}' 에서 '중지' 로 정정했습니다. 서버는 정상입니다."
    body += f" {ENGINE_WINDOW_LINE}"

    paused = _strategy_count(cfg.get(SYSTEM_STOP_PAUSED_KEY))
    if paused:
        body += f" 이 인스턴스의 예약매매 전략 {paused}건도 함께 일시정지했습니다."
        return body + _resume_tail(
            inst, " 다음 개장에 '시작' 을 누르고 전략도 다시 켜 주세요."
        )
    if paused == 0:
        body += " 이 인스턴스에 돌고 있던 예약매매 전략은 없었습니다."
    return body + _resume_tail(inst, " 다음 개장에 '시작' 을 다시 눌러 주세요.")


def system_stop_notice(inst) -> str:
    """고객에게 보일 한 줄. 표시가 없으면 빈 문자열(§178 — 모르면 말하지 않는다).

    ★확인 시각을 '멈춘 시각' 이라고 말하지 않는다★ 런타임이 언제 사라졌는지는
    서버가 알지 못한다(프로세스 메모리와 함께 사라졌다). 아는 것은 '정정한 시각'
    뿐이므로 그렇게만 말하고, 실제 정지는 그보다 앞설 수 있다고 덧붙인다.

    ★'주문은 나가지 않았습니다' 는 거짓이었다(2026-09-06 실측)★ 사라지는 것은
    인스턴스 런타임(`_runtime`)뿐이고, **예약매매 엔진은 별개의 루프**다
    (`run_scheduled_strategy_loop` — main.py 가 재시작마다 다시 띄운다). 그 엔진은
    `ScheduledStrategy.status` 만 보고 돌며 `TradingInstance.status` 를 **어디서도
    보지 않고**, 브로커도 인스턴스에 저장된 키로 **직접 만든다**. 즉 화면이 '중지'
    가 된 뒤에도 그 인스턴스의 전략은 실주문을 계속 낼 수 있었다.
    → `reconcile_dead_runtimes` 가 이제 전략도 함께 멈춘다. 여기서는 **몇 건을
      멈췄는지**와 **정정 전에 주문이 나갔을 수 있다**는 사실까지 말한다.
    """
    if getattr(inst, "status", "") != "stopped":
        return ""
    cfg = getattr(inst, "config", None) or {}
    at = cfg.get(SYSTEM_STOP_AT_KEY)
    if not at:
        return ""
    when = ""
    try:
        when = datetime.fromisoformat(str(at)).astimezone(KST).strftime("%Y-%m-%d %H:%M")
    except (TypeError, ValueError):
        when = ""
    prev = _STATUS_KO.get(cfg.get(SYSTEM_STOP_FROM_KEY) or "", "가동중")

    # ★사유를 모르면 사유를 말하지 않는다(§178)★ 아래 재시작 문구는 이 표시가
    #   재시작 갈래 하나뿐이던 시절의 것이다. 키가 없으면 그 시절 표시라 그대로
    #   맞지만, **모르는 사유**(더 새 버전이 같은 DB 에 쓴 값)에까지 「서버가
    #   재시작되면서」를 붙이면 없는 원인을 지어내는 것이다.
    reason = str(cfg.get(SYSTEM_STOP_REASON_KEY) or SYSTEM_STOP_RUNTIME_LOST)
    if reason == SYSTEM_STOP_ACCOUNT_LOCKED:
        return _account_locked_stop_notice(cfg, when, prev)
    if reason == SYSTEM_STOP_MARKET_CLOSED:
        return _market_closed_stop_notice(inst, cfg, when, prev)
    if reason != SYSTEM_STOP_RUNTIME_LOST:
        body = "고객님이 멈춘 것이 아닙니다 — 서버가 "
        body += f"{when}에 " if when else ""
        return body + f"'{prev}' 에서 '중지' 로 정정했습니다. 사유는 고객센터 {SUPPORT_PHONE} 로 문의해 주세요."

    head = f"고객님이 멈춘 것이 아닙니다 — 서버가 재시작되면서 실행이 사라진 것을 "
    head += f"{when}에 확인해 " if when else "확인해 "
    body = (
        head
        + f"'{prev}' 에서 '중지' 로 정정했습니다. 실제로 멈춘 시각은 그보다 앞설 수 "
        "있습니다."
    )

    # ★센 적이 없으면 아무 말도 하지 않는다★ 옛 표시(키 없음)에까지 '0건' 이라고
    #   말하면 세어 보지도 않은 것을 확인한 것처럼 꾸미는 것이다(§178).
    paused = _strategy_count(cfg.get(SYSTEM_STOP_PAUSED_KEY))

    if paused:
        body += (
            f" 이 인스턴스의 예약매매 전략 {paused}건도 함께 일시정지했습니다 — "
            "서버가 다시 뜬 뒤 이 정정 전까지는 그 전략이 주문을 냈을 수 있으니 "
            "체결 내역을 확인해 주세요."
        )
        body += _resume_tail(inst, " 이어가려면 '시작' 을 누르고 전략도 다시 켜 주세요.")
    elif paused == 0:
        body += " 이 인스턴스에 돌고 있던 예약매매 전략은 없었습니다."
        body += _resume_tail(inst, " 이어가려면 '시작' 을 다시 눌러 주세요.")
    else:
        body += _resume_tail(inst, " 이어가려면 '시작' 을 다시 눌러 주세요.")
    return body

# ── 시작이 실패한 표시 ──────────────────────────────────────────────────────
# `start_instance` 가 **엔진을 띄우지 못한 채** 끝났을 때 남기는 표시.
# 예전에는 어댑터 연결이 실패해도 `{"status": "started"}` 를 돌려주고 DB 를
# 'running' 으로 커밋했다 — 고객 화면은 '가동중' 인데 주문은 한 건도 안 나갔다(§178).
# 특히 `auto_start` 로 서버가 대신 켜 주는 갈래에서는 고객이 누른 적조차 없어
# **실패했다는 사실을 알 길이 아예 없었다.**
# `system_stop_*` 과 같은 자리(`config` JSON)를 쓴다 — 운영 DB 마이그레이션이 없다.
START_FAIL_AT_KEY = "start_failed_at"          # 실패한 시각(KST ISO)
START_FAIL_REASON_KEY = "start_failed_reason"  # 백엔드가 실제로 받은 사유
START_FAIL_AUTO_KEY = "start_failed_auto"      # True 면 서버가 자동으로 켜다 실패


def _mark_start_failure(inst, reason: str, *, auto: bool = False) -> None:
    """시작 실패를 `config` 에 남긴다. ★JSON 컬럼은 통째로 재대입해야 저장된다★"""
    cfg = dict(getattr(inst, "config", None) or {})
    cfg[START_FAIL_AT_KEY] = datetime.now(KST).isoformat()
    cfg[START_FAIL_REASON_KEY] = str(reason or "")
    cfg[START_FAIL_AUTO_KEY] = bool(auto)
    inst.config = cfg


def clear_start_failure(inst) -> bool:
    """실제로 켜졌거나 고객이 직접 껐으면 표시를 지운다 — 남기면 화면이 거짓말을 한다."""
    cfg = dict(getattr(inst, "config", None) or {})
    keys = (START_FAIL_AT_KEY, START_FAIL_REASON_KEY, START_FAIL_AUTO_KEY)
    if not any(k in cfg for k in keys):
        return False
    for k in keys:
        cfg.pop(k, None)
    inst.config = cfg
    return True


def start_failure_notice(inst) -> str:
    """고객에게 보일 한 줄. 표시가 없으면 빈 문자열(§178 — 모르면 말하지 않는다).

    ★'주문이 나갔을 수도 있다' 로 넓히지 않는다★ 이 표시는 엔진이 **뜨지 못한**
    갈래에서만 남는다(어댑터가 없으면 `_run_loop` 이 엔진을 시작하지 않는다).
    그러므로 매매가 없었다는 것은 확실하다. 대신 **왜** 못 붙었는지는 백엔드가
    받은 사유를 그대로 옮기고, 지어내지 않는다.
    """
    if getattr(inst, "status", "") == "running":
        return ""
    cfg = getattr(inst, "config", None) or {}
    at = cfg.get(START_FAIL_AT_KEY)
    if not at:
        return ""
    when = ""
    try:
        when = datetime.fromisoformat(str(at)).astimezone(KST).strftime("%Y-%m-%d %H:%M")
    except (TypeError, ValueError):
        when = ""
    reason = str(cfg.get(START_FAIL_REASON_KEY) or "").strip()
    head = (
        "서버가 자동 시작을 시도했지만 "
        if cfg.get(START_FAIL_AUTO_KEY)
        else "시작을 시도했지만 "
    )
    head += f"{when}에 " if when else ""
    tail = f" 사유: {reason}" if reason else ""
    return (
        head
        + "증권사/거래소에 연결하지 못해 가동되지 않았습니다. "
        + "매매는 시작되지 않았고 주문도 나가지 않았습니다."
        + tail
        + _resume_tail(
            inst,
            " API 키·시크릿·계좌번호와 거래소 IP 허용 설정을 확인한 뒤 '시작' 을 다시 눌러 주세요.",
            already_said=tail,
        )
    )


# ── 정지가 실패한 표시 ──────────────────────────────────────────────────────
# `stop_instance` 가 **엔진 task 를 끊지 못한 채** 끝났을 때 남기는 표시.
# 예전에는 `wait_for(..., timeout=5.0)` 이 TimeoutError 로 빠져도 그냥 `pass` 하고
# 런타임을 `pop` 한 뒤 DB 를 'stopped' 로 커밋하고 `{"status":"stopped"}` 를 돌려줬다.
# 그러면 **아직 도는 엔진을 아무도 다시 끊을 수 없고**(dict 에서 사라졌다) 화면은
# '중지' 라고 말한다 — 시작 쪽에서 닫은 그 유령(`_drop_runtime` 참조)이 정지 쪽에
# 그대로 남아 있었다(§178 가짜 성공). `system_stop_*`·`start_fail_*` 과 같은 자리
# (`config` JSON)를 쓴다 — 운영 DB 마이그레이션이 없다.
STOP_FAIL_AT_KEY = "stop_failed_at"          # 실패한 시각(KST ISO)
STOP_FAIL_REASON_KEY = "stop_failed_reason"  # 백엔드가 실제로 본 사유

# 문구를 한 리터럴로 유지한다 — 쪼개 놓으면 운영에서 grep 이 안 걸린다.
STOP_TIMEOUT_REASON = "매매 엔진 실행이 취소 신호를 받고도 5초 안에 끝나지 않았습니다"


def _mark_stop_failure(inst, reason: str) -> None:
    """정지 실패를 `config` 에 남긴다. ★JSON 컬럼은 통째로 재대입해야 저장된다★"""
    cfg = dict(getattr(inst, "config", None) or {})
    cfg[STOP_FAIL_AT_KEY] = datetime.now(KST).isoformat()
    cfg[STOP_FAIL_REASON_KEY] = str(reason or "")
    inst.config = cfg


def clear_stop_failure(inst) -> bool:
    """실제로 멈췄거나 고객이 다시 켰으면 표시를 지운다 — 남기면 화면이 거짓말을 한다."""
    cfg = dict(getattr(inst, "config", None) or {})
    keys = (STOP_FAIL_AT_KEY, STOP_FAIL_REASON_KEY)
    if not any(k in cfg for k in keys):
        return False
    for k in keys:
        cfg.pop(k, None)
    inst.config = cfg
    return True


def stop_failure_notice(inst) -> str:
    """고객에게 보일 한 줄. 표시가 없으면 빈 문자열(§178 — 모르면 말하지 않는다).

    ★'멈췄다' 고도 '안 멈췄다' 고도 단정하지 않는다★ 서버가 아는 것은 «취소 신호를
    보냈는데 실행이 제때 끝나지 않았다» 뿐이다. 그 사이 주문이 나갔는지는 서버가
    모르므로 «나갔을 수 있다» 까지만 말하고, 고객이 지금 할 수 있는 일(다시 정지 ·
    거래소에서 직접 확인)을 준다.

    표시가 남아 있는데 이미 'stopped' 로 정리됐다면(다음 정지가 성공했거나 서버
    재시작으로 실행이 사라졌다) 지난 일이므로 말하지 않는다.
    """
    if getattr(inst, "status", "") == "stopped":
        return ""
    cfg = getattr(inst, "config", None) or {}
    at = cfg.get(STOP_FAIL_AT_KEY)
    if not at:
        return ""
    when = ""
    try:
        when = datetime.fromisoformat(str(at)).astimezone(KST).strftime("%Y-%m-%d %H:%M")
    except (TypeError, ValueError):
        when = ""
    reason = str(cfg.get(STOP_FAIL_REASON_KEY) or "").strip()
    head = f"{when}에 " if when else ""
    tail = f" 사유: {reason}" if reason else ""
    return (
        head
        + "'정지' 를 눌렀지만 매매 엔진 실행이 끊기지 않았습니다. 예약매매 전략은 "
        "함께 멈췄지만 이 인스턴스는 아직 완전히 멈추지 않았고, 그 사이 주문이 "
        "나갔을 수 있습니다."
        + tail
        + " '정지' 를 다시 눌러 주시고, 계속 멈추지 않으면 증권사/거래소에서 "
        "미체결 주문과 포지션을 직접 확인해 주세요."
    )


# ── 코인 봇을 못 멈춘 표시 ────────────────────────────────────────────────────
# Why (2026-09-09 실측): 계좌 [정지]/[일시정지] 는 코인 봇(WILD_SNIPER)을 함께 멈추는데,
# 봇이 멈추지 않으면 라우트는 `status:'stop_failed'` + `reason` 을 **응답 본문으로만**
# 냈다. 그런데 그 갈래에서 DB 는 이미 'stopped'/'paused' 로 커밋됐고
# `clear_stop_failure()` 까지 돌아, 목록을 다시 읽으면 화면은 「중지됨」이라고만 하고
# **아무 말도 남지 않았다.** 알림을 닫거나 앱을 다시 켠 고객은 봇이 실계좌에서 계속
# 주문을 내고 있다는 사실을 알 길이 없다(§178 가짜 성공).
# 엔진 정지 실패(`STOP_FAIL_*`)와 **다른 자리**를 쓴다 — 그때는 인스턴스 자체가 아직
# 도는 것이고, 이번은 인스턴스는 멈췄는데 봇만 도는 것이라 고객이 할 일이 다르다.
SNIPER_FAIL_AT_KEY = "sniper_stop_failed_at"          # 못 멈춘 것을 확인한 시각(KST ISO)
SNIPER_FAIL_REASON_KEY = "sniper_stop_failed_reason"  # 백엔드가 실제로 본 사유


def _mark_sniper_stop_failure(inst, reason: str) -> None:
    """봇을 못 멈춘 사실을 `config` 에 남긴다. ★JSON 컬럼은 통째로 재대입해야 저장된다★"""
    cfg = dict(getattr(inst, "config", None) or {})
    cfg[SNIPER_FAIL_AT_KEY] = datetime.now(KST).isoformat()
    cfg[SNIPER_FAIL_REASON_KEY] = str(reason or "")
    inst.config = cfg


def clear_sniper_stop_failure(inst) -> bool:
    """봇이 실제로 멈춘 것을 **확인했을 때만** 지운다 — 짐작으로 지우면 경고가 사라진다."""
    cfg = dict(getattr(inst, "config", None) or {})
    keys = (SNIPER_FAIL_AT_KEY, SNIPER_FAIL_REASON_KEY)
    if not any(k in cfg for k in keys):
        return False
    for k in keys:
        cfg.pop(k, None)
    inst.config = cfg
    return True


def sniper_stop_failure_notice(inst) -> str:
    """고객에게 보일 한 줄. 표시가 없으면 빈 문자열(§178 — 모르면 말하지 않는다).

    ★인스턴스 status 로 가리지 않는다★ `stop_failure_notice` 는 'stopped' 면 지난
    일이라 입을 다물지만, 이 표시는 **계좌가 멈춘 바로 그 상태에서 봇만 도는 것**이
    본론이다. status 로 가리면 정작 말해야 할 회에 아무 말도 하지 않는다.
    """
    cfg = getattr(inst, "config", None) or {}
    at = cfg.get(SNIPER_FAIL_AT_KEY)
    if not at:
        return ""
    when = ""
    try:
        when = datetime.fromisoformat(str(at)).astimezone(KST).strftime("%Y-%m-%d %H:%M")
    except (TypeError, ValueError):
        when = ""
    # 사유를 못 읽어도 이 표시가 있다는 것 자체가 «봇이 안 멈췄다» 이므로, 그 사실만
    # 한 벌 문구로 적는다(문구를 새로 짓지 않는다 — 라우트 응답과 같은 리터럴이다).
    reason = str(cfg.get(SNIPER_FAIL_REASON_KEY) or "").strip() or SNIPER_STOP_FAILED_REASON
    head = f"{when} " if when else ""
    return head + "계좌를 멈출 때 " + reason


def instance_stop_notice(inst, auth_note: Optional[str] = None) -> str:
    """화면에 내보낼 한 줄 — ★문구를 라우터에서 만들지 않는다★

    표시들이 함께 남아 있을 일은 없지만(서로를 지운다), 겹치면 **더 나중에 일어난**
    것이 이긴다 — 고객이 지금 해야 할 일이 그쪽이다. 정지 실패는 인스턴스가 아직
    도는 중이라는 뜻이라 가장 급하다.

    ★코인 봇을 못 멈춘 표시가 맨 앞이다★ (2026-09-09) 나머지 셋은 «인스턴스가
    안 멈췄다/안 떴다» 이고 고객이 할 일은 [정지]/[시작] 을 다시 누르는 것이다.
    그런데 봇은 인스턴스 런타임 밖에서 돌기 때문에 [정지] 를 다시 눌러도 안 닿을 수
    있고, 그 사이 **실계좌에서 주문이 계속 나간다** — 스나이퍼 화면으로 가라는 말이
    먼저 나와야 한다.

    ★증권사가 키를 거절한 계좌의 쪽지는 ⟪맨 끝⟫ 이다 (2026-10-04)★
      위 넷은 전부 «인스턴스가 안 멈췄다/안 떴다» 이고 고객이 할 일은 단추를 다시
      누르는 것이다. 인증 거절은 ★켜져는 있다★ — 급한 순서가 뒤다. 끝에 두면
      ⟪넷 중 하나라도 있는 회의 문장이 한 글자도 안 바뀐다⟫(§178).
      ★`auth_note` 를 안 주면 종전과 완전히 같다★ — 다른 호출자는 0글자 바뀜.
    """
    return (
        sniper_stop_failure_notice(inst)
        or stop_failure_notice(inst)
        or start_failure_notice(inst)
        or system_stop_notice(inst)
        or (auth_note or "").strip()
    )


# ── 암호화 키 (환경변수 또는 고정 dev 기본 키) ────────────────────────────────
# ★ 중요: 키가 설정됐는데 잘못된 경우 절대 랜덤 키로 빠지지 않는다.
#   랜덤 키는 매 재시작마다 바뀌어 저장된 고객 API 키를 전부 복호화 불가로 만든다.
_ENCRYPT_KEY = os.environ.get("INSTANCE_ENCRYPT_KEY", "")


def _build_fernet() -> Fernet:
    if not _is_placeholder(_ENCRYPT_KEY):
        # 명시적으로 키가 설정됨 → 반드시 유효해야 함. 잘못되면 기동 실패(fail-fast)로
        # 운영자에게 즉시 알림(조용한 랜덤 회전 = 전 고객 키 복호화 불가 사고 방지).
        try:
            return Fernet(_ENCRYPT_KEY.encode())
        except Exception as e:
            raise RuntimeError(
                "INSTANCE_ENCRYPT_KEY 가 유효한 Fernet 키(44자 base64)가 아닙니다. "
                "잘못된 키로 기동하면 저장된 고객 API 키를 전부 복호화할 수 없습니다. "
                f"환경변수를 확인하세요: {e}"
            ) from e
    if settings.DEBUG:
        logger.warning(
            "INSTANCE_ENCRYPT_KEY 미설정 — 개발 전용 임시 키를 사용합니다. "
            "재시작 후 기존 개발 자격증명은 복호화할 수 없습니다."
        )
        return Fernet(Fernet.generate_key())
    raise RuntimeError(
        "INSTANCE_ENCRYPT_KEY 가 설정되지 않았습니다. 고객 API 키를 보호하기 위해 "
        "고정 기본키로 기동하지 않습니다."
    )


_fernet = _build_fernet()


# ── 마스터(운영자) 계정 화이트리스트 ──────────────────────────────────────────
# 여기 등록된 username 은 라이선스 등급/제한을 전부 무시하고 "master" 등급(전 권한·
# 무제한 인스턴스·모든 자산군·실매매)을 갖는다. 개발/운영 계정이 키움 실계좌·코인 등
# 모든 연동을 직접 테스트하기 위함. 환경변수 MASTER_USERNAMES(콤마구분)로 재정의 가능.
# 기본값은 비어 있다. 운영자 권한은 DB의 is_admin 및 명시적으로 주입한 환경변수로만
# 부여한다. 소스에 사용자명을 넣으면 동일한 username을 가진 계정이 실거래 제한을
# 우회할 수 있다.
MASTER_USERNAMES = {
    u.strip().lower()
    for u in os.environ.get("MASTER_USERNAMES", "").split(",")
    if u.strip()
}


def _encrypt(text: str) -> str:
    """API Key/Secret 암호화"""
    if not text:
        return ""
    return _fernet.encrypt(text.encode()).decode()


def _decrypt(cipher: str) -> str:
    """API Key/Secret 복호화"""
    if not cipher:
        return ""
    try:
        return _fernet.decrypt(cipher.encode()).decode()
    except Exception:
        logger.warning("복호화 실패 — 빈 문자열 반환")
        return ""


# ── 등급 체계 ──────────────────────────────────────────────────────────────
# 스펙: 골드/플래티넘/다이아 모두 증권사 수 제한 없음 (고객 희망에 따라 자유)
# 명세서 5.1.1 — 등급별 기능 플래그 전 구간 일관 적용. 무제한은 None.
# ⚠️ 유료 등급은 반드시 mock_only=False 명시 — is_mock_only() 기본값이 True 라
#    키 누락 시 유료 고객이 모의투자로 잠긴다 (2026-07 골드/플래티넘에서 실제 발생·수정).
# ★고객에게 보이는 이름은 «파는 이름» 하나뿐이다 (2026-09-16 · 회장님 결정)★
#   이 표에는 어휘가 두 벌 들어 있다 — 결제 등급(gold·platinum·diamond)과
#   실제로 발급되는 라이선스 종류(starter·pro·vip). 둘은 `GRADE_TO_LICENSE_TYPE`
#   이 잇는다(gold→starter …). 그런데 **발급되는 쪽이 starter** 라서, 골드를 산
#   고객의 앱에는 「🥉 스타터」가 떴다 — 산 적 없는 이름이다.
#
#   회장님 결정: **골드·플래티넘·다이아로 통일**(고객이 실제로 돈을 내고 사는 이름).
#   그래서 starter·pro·vip 의 `label` 을 그 이름으로 바꿨다. 값·한도는 0줄 안 바꿨다 —
#   이름만 고치는 것이고, 한도를 건드리면 과금 사고다.
#
#   ★이름이 겹쳐 보인다고 되돌리지 마라★ gold 칸과 starter 칸이 둘 다 「골드」인 것은
#   **같은 상품이기 때문**이다. 고객은 골드를 사고(gold) 골드 라이선스를 받는다(starter).
#   결제 등급 칸(gold·platinum·diamond)의 한도는 **고객이 실제로 받는 것과 다를 수
#   있어** 조회하면 안 된다 — `api/routes/payment.py` 가 그 이유를 적어 두고
#   일부러 `GRADE_TO_LICENSE_TYPE` 을 거쳐 starter 칸을 읽는다.
#
#   ★안전했던 이유★ 이 회차 시점 운영 DB 의 라이선스는 `trial` 4건뿐이고 유료는
#   0건이었다(회원 5명). 첫 판매 전에 이름을 바로잡는 것이라 기존 고객 표시가
#   바뀌는 일이 없다.
LICENSE_TIERS = {
    "trial": {
        # 2026-07-11 무료체험 정책: 체험 기간 동안 인스턴스 무제한(None) 생성 허용.
        #   (기존 1개 제한 해제 — 유료 등급 제한은 그대로 유지)
        "max_instances": None,
        # 2026-07-04 온보딩 수정: 무료체험도 자기 계좌(코인원 등) 실연동 허용 —
        # 가입→코인원 연동→메인 진입 흐름이 여기서 400 으로 막히던 문제.
        "asset_classes": ["stock", "crypto"],
        # ★2026-08-25 — 랜딩이 약속한 것을 제품이 못 하고 있었다★
        #   홈페이지에 "무료체험(모의투자)에서도 5개 자산군을 모두 사용해 보실 수 있습니다"
        #   라고 적혀 있는데, 체험 등급은 stock·crypto 만 열려 있어 해외주식·글로벌 현물·
        #   선물 인스턴스를 만들면 "등급 업그레이드가 필요합니다" 로 막혔다(실측).
        #   화면이 약속한 것을 제품이 못 하면 둘 중 하나를 맞춰야 한다 — 약속을 지킨다.
        #   ★단, 모의(is_mock=True)일 때만★ 체험 등급은 실계좌도 허용(mock_only=False)이라
        #   자산군을 그냥 넓히면 체험 회원이 **실자금으로** 글로벌 선물을 돌리게 된다.
        #   랜딩 문구도 '모의투자에서' 라고 못 박고 있으므로 딱 그만큼만 연다.
        "asset_classes_mock": ["stock", "us_stock", "crypto", "spot", "futures"],
        "mock_only": False,
        "ai_monthly_limit": 100,
        "backtest_monthly_limit": 10,
        "label": "🎯 무료체험",
    },
    # 👑 마스터(운영자) — 전 권한·무제한. MASTER_USERNAMES 화이트리스트로만 부여된다.
    #   운영/개발 계정(예: tak2154)이 모든 자산군·무제한 인스턴스·실매매를 직접 테스트.
    "master": {
        "max_instances": None,
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures", "kr_futures", "kr_options"],
        "mock_only": False,
        "ai_monthly_limit": None,
        "backtest_monthly_limit": None,
        "label": "👑 마스터",
    },
    # 판매 등급 (홈페이지/구버전 명칭) — 전부 실매매 허용
    "gold": {
        "max_instances": None,
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures"],
        "mock_only": False,
        "ai_monthly_limit": 500,
        "backtest_monthly_limit": None,
        "label": "🥇 골드 (500만)",
    },
    "platinum": {
        "max_instances": None,
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures"],
        "mock_only": False,
        "ai_monthly_limit": None,
        "backtest_monthly_limit": None,
        "label": "🥈 플래티넘 (800만)",
    },
    "starter": {
        "max_instances": 2,
        "asset_classes": ["stock"],
        "mock_only": False,
        "ai_monthly_limit": 200,
        "backtest_monthly_limit": None,
        "label": "🥇 골드",
    },
    "pro": {
        "max_instances": 5,
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures"],
        "mock_only": False,
        "ai_monthly_limit": 500,
        "backtest_monthly_limit": None,
        "label": "🥈 플래티넘",
    },
    "vip": {
        "max_instances": None,
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures"],
        "mock_only": False,
        "ai_monthly_limit": None,
        "backtest_monthly_limit": None,
        "label": "💎 다이아",
    },
    # 후방 호환
    "diamond": {
        "max_instances": None,
        "asset_classes": ["stock", "us_stock", "crypto", "spot", "futures"],
        "mock_only": False,
        "ai_monthly_limit": None,
        "backtest_monthly_limit": None,
        "label": "💎 다이아 (1100만)",
    },
}


def get_max_instances(license_type: str) -> Optional[int]:
    """라이센스 등급별 최대 인스턴스 수 (None = 무제한)"""
    return LICENSE_TIERS.get(license_type, {}).get("max_instances", 1)


def get_allowed_asset_classes(license_type: str, is_mock: bool = False) -> list[str]:
    """등급이 허용하는 자산군 목록.

    ``is_mock=True`` 이면 모의 전용 확장 목록(``asset_classes_mock``)이 있는 등급은 그것을
    쓴다. 없는 등급은 기존 목록 그대로 — 넓힌 것이지 바꾼 게 아니다.

    ★표에 없는 등급은 **두 갈래가 같은 기본값**을 본다 (2026-10-01 · ᵈʳᵛ-ᵘⁿᵍʳᵈᵐᶜᵏᵃᶜ)★
      아래 `return` 은 처음부터 `LICENSE_TIERS.get(license_type, LICENSE_TIERS["trial"])`
      — 즉 «표에 없는 등급은 체험 기준» 이 이 함수가 적어 둔 기본값이다. 그런데 위
      `is_mock` 갈래만 `.get(license_type, {})` 여서 **그 기본값을 안 봤다.** 쟀다 ::
        · `get_allowed_asset_classes("paid", is_mock=True)` → `["stock","crypto"]`
        · `get_allowed_asset_classes("trial", is_mock=True)` →
          `["stock","us_stock","crypto","spot","futures"]`
      `"paid"` 는 월요금 결제(`admin_payment.UNGRADED_LICENSE_TYPE`)와 이관 유료회원
      (`admin_members.MIGRATED_LICENSE_TYPE`)이 **실제로** 적는 값이고,
      `is_mock_only("paid")` 는 **True** 라 그 고객이 할 수 있는 것은 모의뿐이다 —
      ★그 하나뿐인 길에서 무료체험보다 자산군 셋(해외주식·글로벌 현물·선물)을 적게
      받고 있었다★. 그리고 `unknown_grade_tier_note` 는 같은 고객에게 「그래서 **체험
      기준이 적용된 상태입니다**」 라고 말한다 — 말과 동작이 어긋나 있었다(§178).
    ★새 권한을 짓지 않았다★ `LICENSE_TIERS` 의 값은 **0줄** 안 바꿨고, 표에 있는 등급은
      전부 종전과 같은 목록이다(모의 확장이 있는 등급은 `trial` 하나뿐이라, 이 변경이
      닿는 것은 «표에 없는 등급» 과 **모의** 갈래뿐이다). 실계좌 목록도 0줄 그대로이고
      `is_mock_only("paid") == True` 도 그대로라 ★실자금 경로는 한 글자도 안 열린다★ —
      `"paid"` 가 실계좌·인스턴스 수에서 어느 권한인가는 여전히 «사람이 정할 몫» 이다
      (BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`).
    """
    fallback = LICENSE_TIERS.get(license_type, LICENSE_TIERS["trial"])
    if is_mock:
        mock_list = fallback.get("asset_classes_mock")
        if mock_list:
            return list(mock_list)
    return fallback.get("asset_classes", ["stock"])


def can_use_asset_class(license_type: str, asset_class: str, is_mock: bool = False) -> bool:
    """이 등급으로 해당 자산군 사용 가능한지.

    ``is_mock`` 을 넘기지 않으면 예전과 똑같이 실계좌 기준으로 판단한다(하위호환).
    """
    return asset_class in get_allowed_asset_classes(license_type, is_mock=is_mock)


def get_ai_monthly_limit(license_type: str) -> Optional[int]:
    """월 AI 호출 한도 (None = 무제한)."""
    return LICENSE_TIERS.get(license_type, {}).get("ai_monthly_limit", 100)


def get_backtest_monthly_limit(license_type: str) -> Optional[int]:
    """월 백테스트 한도 (None = 무제한)."""
    return LICENSE_TIERS.get(license_type, {}).get("backtest_monthly_limit", 10)


def is_mock_only(license_type: str) -> bool:
    """이 등급은 모의투자만 허용?"""
    return LICENSE_TIERS.get(license_type, {}).get("mock_only", True)


def get_license_label(license_type: str | None) -> str:
    """고객 화면에 보이는 등급 이름.

    ★모르는 등급을 «체험» 으로 위장하지 않는다 (2026-09-30 · §178)★
      `License.type` 에는 이 표에 없는 값이 실제로 들어온다 — `"paid"` 다
      (`admin_payment.UNGRADED_LICENSE_TYPE` · `admin_members.MIGRATED_LICENSE_TYPE`).
      그런데 `api/routes/account.py` 는 `LICENSE_TIERS.get(t, LICENSE_TIERS["trial"])`
      로 읽고 있어서, **돈을 낸 회원의 「내 라이선스」 화면이 「🎯 무료체험」** 이라고
      말했다(그 뒤 `.get("label", license_type)` 의 fallback 은 tier 에 label 이
      언제나 있어 **닿지 않는 죽은 갈래**였다).
      이 함수는 이웃 둘이 이미 지키던 규율을 한 벌로 모은 것이다 ::
        · `notification_service._tier_label` — 모르면 `""` (위장 안 함)
        · `grade_names.of` — 「없는 등급을 골드로 위장하면 고객이 낸 돈과 받은 것이
          어긋난다(§178)」
    ★한도는 이 함수가 안 건드린다★ 어느 한도를 줄지는 여전히 사람이 정할 몫이라
    `get_max_instances`·`is_mock_only` 등의 기본값은 **한 줄도 안 바꿨다**.
    """
    meta = LICENSE_TIERS.get(str(license_type or "").strip().lower())
    if isinstance(meta, dict) and meta.get("label"):
        return str(meta["label"])
    from app.services import grade_names
    return grade_names.of(license_type)


def unknown_grade_tier(license_type: str | None) -> str | None:
    """★표에 없는 등급이면 그 이름 · 있으면 `None`★

    `LICENSE_TIERS` 에는 여덟 낱말뿐인데(trial·master·gold·platinum·starter·pro·
    vip·diamond) `License.type` 에는 **그 밖의 값이 실제로 들어온다** — `"paid"` 다
    (`admin_payment.UNGRADED_LICENSE_TYPE` · `admin_members.MIGRATED_LICENSE_TYPE`).
    `limits_for_license_type`(주문 한도) 가 쓰는 것과 **같은 판정**을 권한표 쪽에도
    둔다 — 한쪽만 «모르는 등급» 으로 세면 두 경로가 갈라진다.
    """
    key = str(license_type or "").strip().lower()
    if not key or key in LICENSE_TIERS:
        return None
    return key


def unknown_grade_tier_note(license_type: str | None) -> str:
    """★«왜 체험 기준으로 막혔나» 한 마디★ 표에 있는 등급이면 빈 문자열.

    ── 왜 생겼나 (BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ¹` · 2026-10-01 실측) ──────────────────
    `"paid"` 는 이 표에 없어서 조회 넷이 **전부 기본값**으로 떨어진다. 쟀다 ::
      · `is_mock_only("paid")` → **True** (키 누락 시 기본값) — ★돈을 낸 고객이
        실계좌 인스턴스를 **한 개도** 만들 수 없다. 무료체험(`mock_only=False`)
        보다도 적게 받는다★
      · `get_max_instances("paid")` → **1** (무료체험은 `None` = 무제한)
      · `get_allowed_asset_classes("paid")` → `["stock","crypto"]` (실계좌 기준)
        ★이 셋 가운데 **모의 자산군만** 2026-10-01 에 고쳤다(`ᵈʳᵛ-ᵘⁿᵍʳᵈᵐᶜᵏᵃᶜ`)★ —
        `is_mock=True` 갈래가 체험 기본값을 안 봐서 모의에서도 둘뿐이었고, 그것은
        아래 「체험 기준이 적용된 상태입니다」 와 **어긋난 말**이었다. 실계좌 목록·
        `is_mock_only`·`get_max_instances` 는 여전히 **0줄 그대로**다.
    ★그런데 고객이 읽는 문장이 «원인» 을 한 글자도 말하지 않았다★ 그 자리에서
    읽히던 줄은 「유료 등급은 모의투자만 사용할 수 있습니다. 실계좌 사용을
    위해서는 **유료 등급 (스타터 이상) 으로 업그레이드하세요**」 였다 —
    ★이미 돈을 낸 고객에게 «유료로 업그레이드하라» 고 말한다★. 고객도 상담원도
    무엇을 해야 하는지 알 수 없고, 상담원은 같은 줄을 보고 「등급이 맞다」고 답한다.

    ★새 정책도 새 한도도 짓지 않는다★ `"paid"` 가 어느 권한인가는 실자금이 걸린
    «사람이 정할 몫» 이라(BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`) 이 자리가 지어내지 않는다 —
    `LICENSE_TIERS` 의 값과 기본값은 **한 줄도 안 바꿨다**. 이 함수가 하는 일은
    그 결정을 **고객·상담원 눈에 보이게** 하는 것뿐이고, 「열어 준다 · 올려 준다」는
    약속은 **0글자**다(§178 — 없는 정책을 말하지 않는다).
    """
    grade = unknown_grade_tier(license_type)
    if not grade:
        return ""
    return (
        f" 결제 등급이 «{grade}» 로만 적혀 있어 등급별 권한표에서 찾지 못했습니다."
        " 그래서 체험 기준이 적용된 상태입니다 — 결제하신 등급으로 맞추려면"
        " 고객센터에 문의해 주세요."
    )


def has_real_broker_credentials(db, user_id: int) -> bool:
    """실거래용 증권사/거래소 자격증명이 하나라도 등록돼 있는지 (2026-07-11 무료체험 정책).

    체크 대상:
      1. BrokerCredential — 증권사 API 키 (is_active)
      2. ExchangeCredential — 코인 거래소 API 키 (is_active)
      3. 기존 실거래(is_mock=False) TradingInstance 에 저장된 API 키
    """
    from app.models.broker_credential import BrokerCredential
    from app.models.exchange_credential import ExchangeCredential

    if db.query(BrokerCredential).filter(
        BrokerCredential.user_id == user_id,
        BrokerCredential.is_active == True,  # noqa: E712 — SQLAlchemy 필터
    ).first():
        return True
    if db.query(ExchangeCredential).filter(
        ExchangeCredential.user_id == user_id,
        ExchangeCredential.is_active == True,  # noqa: E712
    ).first():
        return True
    if db.query(TradingInstanceModel).filter(
        TradingInstanceModel.user_id == user_id,
        TradingInstanceModel.is_mock == False,  # noqa: E712
        TradingInstanceModel.api_key_enc.isnot(None),
        TradingInstanceModel.api_key_enc != "",
    ).first():
        return True
    return False


# ── 잠긴 계정은 서버가 대신 켜 주지 않는다 ────────────────────────────────────
#
# ★실측(2026-09-10)★ 라이선스가 만료되면 `license_service.lock_expired_accounts` 가
#   `User.is_active=False` 로 계정을 잠그고 `stop_user_trading` 이 인스턴스를
#   'stopped' 로 내린다. 그런데 그 함수는 `auto_start` 를 건드리지 않는다(소스 0곳).
#   그래서 **백엔드가 재시작될 때마다** `auto_start_runner.run_auto_start_once` 가
#   `auto_start==True and status!='running'` 만 보고 그 인스턴스를 다시 켰다.
#   고객 화면으로는 손쓸 수 없는 갈래다 — 잠긴 계정은 `deps.get_current_user` 가
#   `User.is_active == True` 로 거르므로 **로그인조차 안 된다.** 즉 고객이 [정지] 를
#   누를 수 없는 상태에서 실계좌 주문만 다시 나갔다.
#
# ★막는 방향만 한다★ 여기서 새로 판정하는 것은 없다 — 인증이 이미 쓰고 있는
#   `User.is_active` 라는 «같은 사실» 하나만 본다. 라이선스 만료 여부를 여기서
#   따로 재지 않는다(잣대가 둘이 되면 화면과 서버가 다른 말을 한다).
INSTANCE_START_ACCOUNT_LOCKED = (
    "계정이 잠겨 있어 시작하지 않았습니다 — 라이선스를 갱신하면 다시 켤 수 있습니다."
)


def is_account_locked(db, user_id: int) -> bool:
    """이 계정이 «잠긴 것을 확인했는가». ★모르면 막지 않는다(§178)★

    - 계정 행을 읽었고 `is_active` 가 거짓 → True(잠겼다).
    - 계정 행이 아예 없음 → True. 주인이 없는 계좌를 서버가 대신 켜지 않는다.
    - 조회가 예외로 실패 → **False**. 판정하지 못한 것을 「잠겼다」고 말하지 않는다.
      DB 가 잠깐 흔들렸다고 돈을 낸 고객의 계좌를 못 켜게 하면 그쪽이 더 큰 손해다
      (`app/engine/strategy_engine._check_license_active` 의 「DB 오류는 일단 통과」와
      같은 규칙이다).
    """
    from app.models.models import User
    try:
        row = db.query(User).filter(User.id == user_id).first()
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "[InstanceManager] 계정 잠금 판정 실패 user=%s: %s — 막지 않는다", user_id, exc
        )
        return False
    if row is None:
        return True
    return getattr(row, "is_active", True) is False


def get_user_license_type(db, user_id: int) -> str:
    """사용자 활성 라이선스 type 반환 (없으면 trial).

    👑 마스터 화이트리스트(MASTER_USERNAMES)에 속한 username 은 라이선스와 무관하게
    'master' 등급을 반환 → 등급 제한(인스턴스 수·자산군·모의전용)을 전부 우회한다.
    """
    from app.models.models import License, User
    user = db.query(User).filter(User.id == user_id).first()
    if user and (user.username or "").strip().lower() in MASTER_USERNAMES:
        return "master"
    rec = (
        db.query(License)
        .filter(License.user_id == user_id, License.status == "active")
        .order_by(License.created_at.desc())
        .first()
    )
    return rec.type if rec else "trial"


# ── 계좌를 멈추면 코인 봇(WILD_SNIPER)도 멈춘다 ────────────────────────────────
#
# ★왜 여기 있나★ (2026-09-06 실측) 예약매매(`ScheduledStrategy`)는
#   `pause_strategies_for_instance` 로 함께 멈추는데, **코인 스나이퍼 봇은 아무도
#   멈추지 않았다.** 봇은 `sniper_registry`(메모리)가 `instance_id` 로 들고 있는
#   별개의 asyncio 루프이고, 그 루프는 `TradingInstance.status` 를 **보지 않는다**
#   (소스 0곳). 그래서 고객이 계좌 [정지]·[일시정지] 를 눌러도, 긴급정지(/stop →
#   `emergency_stop_all` → `stop_instance`)를 해도 봇은 계속 스캔하고 **실자금
#   주문을 냈다.** 화면은 '중지' 라고 말했다(§178 가짜 성공).
#
# ★청산은 하지 않는다(liquidate=False)★ 계좌를 멈추라는 말은 "더 사고팔지 마라"
#   이지 "들고 있는 것을 지금 시장가로 팔아라" 가 아니다. 청산은 고객이 스나이퍼
#   [정지] 에서 확인창을 눌러 따로 지시하는 일이다. 여기서 임의로 팔면 되돌릴 수
#   없는 실자금 처분이 된다. 대신 **남아 있는 포지션을 그대로 보고**한다 —
#   거래소에 열려 있는 것을 고객이 모른 채 자리를 뜨면 안 된다.
#
# ★멈추지 못했으면 멈췄다고 하지 않는다★ 봇에게 되물어(`is_running`) 사실만 낸다.
SNIPER_HALT_STOPPED = "instance_stopped"   # 고객이 계좌 [정지] 를 눌렀다
SNIPER_HALT_PAUSED = "instance_paused"     # 고객이 계좌 [일시정지] 를 눌렀다
# ★그 봇의 화면을 «스나이퍼» 라고 부르는 기기는 **없다**(2026-10-01 · 소스로 셌다 · 추측 0건)★
#
# 이 문장은 `stop_notice` 로 **두 기기에 그대로** 나간다(라우트 `instances.py:215` →
# 폰 `app/(tabs)/instances.tsx:952` 의 `⚠ {inst.stop_notice}` · PC
# `UnifiedDashboard.tsx:2395` 의 `⚠ {inst.stopNotice}`). 그런데 여태 적어 보낸 이름은
# 「스나이퍼 화면」이었고, ★두 기기 어디에도 그 글자가 렌더되지 않는다★ —
# `git grep '스나이퍼'` 로 양쪽을 세니 나온 것은 전부 주석·시험·거래기록 라벨이다.
# 두 클라이언트는 진작 제 기기의 **실재하는** 이름을 상수로 들고 있었는데
# (`instanceSniperHalt.SNIPER_SCREEN_NAME` — PC 「「SNIPER 시그널」 탭의 「WILD_SNIPER」
# 패널」 · 폰 「「시스템」 탭의 「SNIPER 시그널」 화면」), ★서버만 낡아 있었다.★
#
# ★이 한 줄이 왜 급한가★ 이 갈래는 고객이 계좌를 멈췄는데 **코인 봇이 안 멈춘** 회다 —
# 실계좌에서 주문이 계속 나가는 중이고, 고객이 지금 해야 할 단 하나의 행동이 그 화면을
# 찾아 [정지] 를 누르는 것이다. 이름을 못 찾으면 돈이 계속 움직인다.
#
# ★이름을 새로 짓지 않았다★ 「SNIPER 시그널」은 두 기기가 **이미 그리는** 글자다
#   · PC 탭줄 `{ id: 'sniper', label: 'SNIPER 시그널' }`(`screens/TradingScreen.tsx:72`)
#     → 그 안의 패널 제목 「WILD_SNIPER」(`WildSniperPanel.tsx:250`·`:320`)
#   · 폰 「시스템」 탭(`SYSTEM_TAB_LABEL`) 안의 카드 `title="SNIPER 시그널"`
#     (`app/(tabs)/system.tsx:508`) → 그 화면 머리글(`app/(tabs)/sniper.tsx:341`)
# 기기를 괄호로 밝혀 적는 꼴은 이 코드베이스가 이미 쓴다
# (`scheduled_strategy.CONDITION_SEARCH_PLACE` · `order_error_text.open_orders_panel_place()`).
#
# ★「[정지]」는 그대로 둔다★ 봇을 멈추는 버튼은 PC `⏹ 정지`(`WildSniperPanel.tsx:470`) ·
# 폰 `봇 정지`(`app/(tabs)/sniper.tsx:499`) 라 **두 기기에 다 있는 글자**다
# (계좌 버튼의 `STOP_BUTTON = "[중지]"` 와 다른 이유가 이것이다 —
# `tests/test_instance_stop_button_name_exists.py` 가 그 경계를 못 박아 두었다).
SNIPER_SCREEN_PLACE = (
    "「SNIPER 시그널」(PC 프로그램은 탭 안 「WILD_SNIPER」 패널 · 폰 앱은 「시스템」 탭 안)"
)

# 봇을 못 멈춘 갈래에서 화면에 그대로 나가는 사유(정지/일시정지 공통).
SNIPER_STOP_FAILED_REASON = (
    "코인 자동 봇(WILD_SNIPER)이 멈추지 않았습니다 — 실계좌에서 계속 주문이 나갈 수 "
    f"있습니다. {SNIPER_SCREEN_PLACE}에서 [정지] 를 눌러 직접 멈추고, 거래소에서 "
    "포지션을 확인하세요."
)

# ★멈추지 못한 계좌는 지우지 않는다★ (2026-09-09) — 삭제 갈래에 그대로 나가는 안내.
#   `stop_instance` 는 못 멈춰도 예외를 던지지 않고 `status:'stop_failed'` 를 **값으로**
#   낸다. 삭제가 그 값을 보지 않으면 실계좌에서는 계속 주문이 나가는데 화면은
#   「삭제됨」이라고 한다(§178 가짜 성공). 게다가 행이 사라지면 정지 실패 표시를 담아
#   둘 자리도, 고객이 [정지] 를 다시 눌러 닿을 자리(`_get_owned`)도 함께 사라진다.
DELETE_STOP_FAILED_REASON = (
    "계좌가 아직 멈추지 않아 삭제하지 않았습니다 — 지금 지우면 앱에서 다시 멈출 수 "
    "없습니다."
)
# 정지 시도 자체가 실패해 «멈췄는지조차 모르는» 회. 모르면 지우지 않는다.
DELETE_STOP_UNKNOWN_REASON = (
    "계좌를 멈추려다 오류가 나서 삭제하지 않았습니다 — 멈췄는지 확인하지 못했습니다. "
    f"잠시 뒤 {STOP_BUTTON} 를 눌러 멈춘 것을 확인하고 다시 시도하세요."
)


async def halt_sniper_for_instance(db, instance_id: int, reason: str) -> dict:
    """인스턴스와 함께 코인 스나이퍼 봇을 멈춘다(청산 없음).

    Returns:
        · `checked` — 레지스트리를 실제로 들여다봤는가(False 면 아무것도 모른다).
        · `was_running` — 부르기 직전 봇이 돌고 있었는가.
        · `stopped` — **이번에 실제로 멈춰 세웠는가.**
        · `still_running` — 멈추라고 했는데도 아직 도는가(★실자금이 계속 움직인다★).
        · `open_positions` — 멈춘 뒤에도 거래소에 남아 있는 포지션 심볼.
        · `error` — 실패 사유(없으면 빈 문자열).

    ★예외를 밖으로 던지지 않는다★ 이 함수가 터져서 인스턴스 정지 자체가 500 이 되면
    예약매매까지 못 멈춘다. 실패는 값과 로그로 낸다.
    """
    result = {"checked": False, "was_running": False, "stopped": False,
              "still_running": False, "open_positions": [], "error": ""}
    try:
        from app.engine.wild_sniper import sniper_registry
    except Exception as exc:  # noqa: BLE001
        result["error"] = f"sniper_registry 로드 실패: {exc}"
        logger.warning("[InstanceStop] #%s 코인 봇 확인 불가: %s", instance_id, exc)
        return result

    result["checked"] = True
    bot = sniper_registry.get(instance_id)
    if bot is None:
        return result  # 이 계좌에 뜬 봇이 없다 — 멈출 것도, 지어낼 말도 없다

    was_running = bool(getattr(bot, "is_running", False))
    result["was_running"] = was_running
    try:
        await sniper_registry.stop(instance_id, liquidate=False)
    except Exception as exc:  # noqa: BLE001
        result["error"] = str(exc) or exc.__class__.__name__
        logger.error(
            "[InstanceStop] 인스턴스 #%s 코인 봇 정지 실패 — ★봇이 계속 주문할 수 있다★: %s",
            instance_id, exc,
        )

    still = bool(getattr(bot, "is_running", False))
    result["still_running"] = still
    result["stopped"] = was_running and not still
    try:
        result["open_positions"] = sorted((getattr(bot, "positions", None) or {}).keys())
    except Exception:  # noqa: BLE001
        result["open_positions"] = []

    if still:
        logger.error(
            "[InstanceStop] 인스턴스 #%s 코인 봇이 아직 돈다 — ★실자금★", instance_id,
        )
    elif result["stopped"]:
        # 정지 사유를 설정 행에 남긴다 — 서버가 재시작돼도 화면이 «왜 꺼졌는지» 말한다.
        # 모양은 스나이퍼 정지 라우트와 **한 벌**을 쓴다(갈리면 화면이 한쪽만 읽는다).
        try:
            from app.api.routes.sniper import _record_user_stop
            _record_user_stop(db, instance_id, bot, result["open_positions"], reason=reason)
        except Exception as exc:  # noqa: BLE001
            logger.warning("[InstanceStop] #%s 코인 봇 정지 기록 실패: %s", instance_id, exc)
        logger.warning(
            "[InstanceStop] 인스턴스 #%s 코인 봇 정지(%s) — 남은 포지션 %s건",
            instance_id, reason, len(result["open_positions"]),
        )
    return result


# ── 계정이 «잠기면» 코인 봇도 멈춘다 (BACKLOG ⓞ-2) ────────────────────────────
#
# ★왜 따로 필요한가★ (2026-09-06 실측) 위 `halt_sniper_for_instance` 는 async 라
#   고객이 계좌 [정지]/[일시정지] 를 누르는 async 라우트에서만 불린다. 그런데
#   **계정이 잠기는 자리는 전부 이벤트 루프 «밖»** 이다 — 만료 잠금
#   (`trial_expiry_scheduler` 의 `run_in_executor`) · 어드민 정지
#   (`PUT /api/admin/members/{id}/status`, 동기 `def` → FastAPI 스레드풀).
#   그래서 조각 19·22 가 인스턴스 엔진은 `halt_runtime_sync` 로 끊었지만
#   **코인 스나이퍼 봇은 아무도 안 끊었다** — 봇은 `sniper_registry`(메모리)가
#   들고 있는 별개의 asyncio 루프이고 `TradingInstance.status` 도 `User.is_active`
#   도 보지 않는다(소스 0곳). 만료·정지된 계정의 봇이 실자금 주문을 계속 냈다.
#
# ★청산하지 않는다(liquidate=False)★ 계정을 잠그는 것은 "더 사고팔지 마라" 이지
#   "들고 있는 것을 지금 시장가로 팔아라" 가 아니다. 되돌릴 수 없는 실자금 처분을
#   레인이 임의로 하지 않는다 — 대신 남은 포지션을 그대로 보고한다.
SNIPER_HALT_ACCOUNT_LOCKED = "account_locked"   # 만료·어드민 정지로 계정이 잠겼다
# ★탈퇴는 잠금과 다른 일이다★ 잠긴 계정은 결제하면 돌아오지만 탈퇴한 계정은
#   돌아오지 않는다. 같은 말로 적으면 나중에 기록을 보는 사람이 둘을 못 가른다.
SNIPER_HALT_ACCOUNT_DELETED = "account_deleted"  # 본인이 탈퇴해 계정이 사라졌다


def _bot_event_loop(bot) -> "asyncio.AbstractEventLoop | None":
    """봇의 데몬 task 가 속한 이벤트 루프. 알 수 없으면 None(지어내지 않는다)."""
    tasks = [getattr(bot, "_scanner_task", None), getattr(bot, "_midnight_task", None)]
    try:
        tasks.extend((getattr(bot, "_symbol_tasks", None) or {}).values())
    except Exception:  # noqa: BLE001
        pass
    for t in tasks:
        if t is None:
            continue
        try:
            return t.get_loop()
        except Exception:  # noqa: BLE001
            continue
    return None


def halt_sniper_sync(db, instance_id: int, *, reason: str = SNIPER_HALT_ACCOUNT_LOCKED,
                     timeout: float = 8.0) -> dict:
    """이벤트 루프 **밖의 스레드**에서 코인 스나이퍼 봇을 멈춘다(청산 없음).

    `halt_runtime_sync`(인스턴스 엔진)의 코인 봇 짝이다. 봇의 데몬 task 가 속한
    루프에 `sniper_registry.stop` 을 넘겨 실제로 멈추고 결과를 기다린다.

    ★일어난 일만 돌려준다(§178)★ 못 멈췄으면 멈췄다고 하지 않는다.
        · `checked` — 레지스트리를 들여다봤는가(False 면 아무것도 모른다)
        · `was_running` / `stopped` / `still_running` / `open_positions`
        · `halt_requested` — 아직 «시작하는 중» 이라 정지를 걸어만 뒀는가
          (★멈췄다는 뜻이 아니다★ 다만 데몬이 뜨기 전에 접히므로 주문은 안 나간다)
        · `outcome` — "no_bot" · "not_running" · "halted" · "halted_no_daemon" ·
          "halt_requested_starting" · "no_loop" ·
          "loop_closed" · "timeout" · "scheduled_on_loop" · "still_running" ·
          "registry_unavailable" · "error: …"
    ★예외를 밖으로 던지지 않는다★ 여기서 터져서 계정 잠금 자체가 실패하면
      인스턴스 엔진까지 못 끊는다. 실패는 값과 로그로 낸다.
    """
    result = {"checked": False, "was_running": False, "stopped": False,
              "still_running": False, "open_positions": [], "outcome": "", "error": "",
              "halt_requested": False}
    try:
        from app.engine.wild_sniper import sniper_registry
    except Exception as exc:  # noqa: BLE001
        result["outcome"] = "registry_unavailable"
        result["error"] = str(exc) or exc.__class__.__name__
        logger.warning("[AccountLock] #%s 코인 봇 확인 불가: %s", instance_id, exc)
        return result

    result["checked"] = True
    bot = sniper_registry.get(instance_id)
    if bot is None:
        result["outcome"] = "no_bot"
        return result  # 이 계좌에 뜬 봇이 없다 — 멈출 것도, 지어낼 말도 없다

    if not bool(getattr(bot, "is_running", False)):
        result["outcome"] = "not_running"
        return result  # 이미 멈춰 있다 — 「이번에 멈췄다」고 말하지 않는다
    result["was_running"] = True

    loop = _bot_event_loop(bot)
    if loop is None:
        # ★루프를 못 찾는 데는 두 가지가 있다★ 하나는 «데몬이 애초에 안 떴다»
        #   (시작 도중 끊긴 반쪽 봇 — 주문이 나갈 수 없다), 다른 하나는 «돌고 있는데
        #   어느 루프인지 모른다» 이다. 앞엣것은 봇 자신만이 안다(`mark_start_aborted`
        #   는 데몬이 하나라도 있으면 거절한다) — 그때만 표시를 내리고 멈췄다고 적는다.
        aborted = getattr(bot, "mark_start_aborted", None)
        if callable(aborted):
            try:
                marked = bool(aborted(reason))
            except Exception as exc:  # noqa: BLE001
                marked = False
                result["error"] = str(exc) or exc.__class__.__name__
        else:
            marked = False
        if marked:
            result["outcome"] = "halted_no_daemon"
            result["stopped"] = True
            result["still_running"] = False
            logger.warning(
                "[AccountLock] 인스턴스 #%s 코인 봇은 시작 도중 끊긴 반쪽이었다 — "
                "데몬이 없어 주문이 나가지 않는 상태였고, «가동 중» 표시를 내렸다",
                instance_id,
            )
            return result
        # ★남은 갈래 — «지금 뜨고 있는» 봇★ 시작은 거래소 연결·알림·고아주문
        #   정리를 await 하는 동안 몇 초씩 걸린다. 그 사이라면 데몬이 아직 없어
        #   넘길 루프도 없지만, 봇이 «반쪽으로 끊긴» 것도 아니다(곧 데몬이 뜬다).
        #   예전에는 여기서 「못 멈췄다」고 적고 끝났고 — 시작은 그대로 이어져
        #   ★잠긴 계정의 봇이 실자금 주문을 냈다★. 이제 정지를 걸어 둔다.
        request = getattr(bot, "request_halt", None)
        if callable(request):
            try:
                requested = bool(request(reason))
            except Exception as exc:  # noqa: BLE001
                requested = False
                result["error"] = str(exc) or exc.__class__.__name__
        else:
            requested = False
        if requested:
            # ★멈췄다고 적지 않는다(§178)★ 지금 이 순간 봇은 여전히 «가동 중» 이다.
            #   달라진 것은 «데몬이 뜨기 전에 스스로 접는다» 는 사실뿐이다.
            result["outcome"] = "halt_requested_starting"
            result["halt_requested"] = True
            result["stopped"] = False
            result["still_running"] = True
            logger.warning(
                "[AccountLock] 인스턴스 #%s 코인 봇은 아직 시작하는 중이라 정지를 "
                "걸어 뒀다 — 데몬 task 가 뜨기 전에 접히므로 주문은 나가지 않는다",
                instance_id,
            )
            return result

        result["outcome"] = "no_loop"
        result["still_running"] = True
        logger.error(
            "[AccountLock] 인스턴스 #%s 코인 봇의 루프를 못 찾았다 — ★실자금 주문이 "
            "계속 나갈 수 있다★", instance_id,
        )
        return result
    if loop.is_closed():
        result["outcome"] = "loop_closed"
        result["still_running"] = bool(getattr(bot, "is_running", False))
        return result

    try:
        current = asyncio.get_running_loop()
    except RuntimeError:
        current = None
    if current is loop:
        # ★그 루프 위에서 불렸다면 기다리는 순간 데드락★ 예약만 하고 멈췄다고
        #   말하지 않는다(halt_runtime_sync 와 같은 규칙).
        # ★참조를 붙든다★ 여기는 «멈췄다고 말하지 않는» 갈래다 — 태스크마저
        #   사라지면 계좌는 [중지] 인데 스나이퍼는 계속 돈다.
        _spawn_bg(sniper_registry.stop(instance_id, liquidate=False),
                  f"sniper_stop#{instance_id}", loop=loop)
        result["outcome"] = "scheduled_on_loop"
        result["still_running"] = True
        return result

    try:
        fut = asyncio.run_coroutine_threadsafe(
            sniper_registry.stop(instance_id, liquidate=False), loop,
        )
        fut.result(timeout=timeout)
    except FuturesTimeoutError:
        result["error"] = "timeout"
        logger.error(
            "[AccountLock] 인스턴스 #%s 코인 봇을 %s초 안에 못 멈췄다 "
            "★실자금 주문이 계속 나갈 수 있다★", instance_id, timeout,
        )
    except Exception as exc:  # noqa: BLE001
        result["error"] = str(exc) or exc.__class__.__name__
        logger.error(
            "[AccountLock] 인스턴스 #%s 코인 봇 정지 실패 — ★봇이 계속 주문할 수 "
            "있다★: %s", instance_id, exc,
        )

    still = bool(getattr(bot, "is_running", False))
    result["still_running"] = still
    result["stopped"] = not still
    try:
        result["open_positions"] = sorted((getattr(bot, "positions", None) or {}).keys())
    except Exception:  # noqa: BLE001
        result["open_positions"] = []

    if still:
        result["outcome"] = f"error: {result['error']}" if result["error"] else "still_running"
        logger.error(
            "[AccountLock] 인스턴스 #%s 코인 봇이 아직 돈다 — ★실자금★", instance_id,
        )
        return result

    result["outcome"] = "halted"
    # 왜 꺼졌는지를 설정 행에 남긴다 — 서버가 재시작돼도 화면이 사유를 말한다.
    # 기록의 «모양» 은 다른 정지 갈래와 한 벌을 쓴다.
    try:
        from app.api.routes.sniper import _record_user_stop
        _record_user_stop(db, instance_id, bot, result["open_positions"], reason=reason)
    except Exception as exc:  # noqa: BLE001
        logger.warning("[AccountLock] #%s 코인 봇 정지 기록 실패: %s", instance_id, exc)
    logger.warning(
        "[AccountLock] 인스턴스 #%s 코인 봇 정지(%s) — 남은 포지션 %s건",
        instance_id, reason, len(result["open_positions"]),
    )
    return result


# ── 증권사 «인증 검증» 이 거절한 회 ─────────────────────────────────────────
# ★왜 한 벌로 두는가★ 이 사실을 적는 자리가 둘이다 — `last_error`(어드민·로그)와
#   [시작] 응답의 `auth_note`(PC·폰 토스트). 두 곳에서 따로 문장을 지으면 같은
#   계좌를 PC 로 켠 고객과 어드민이 다른 말을 읽는다.
#: 종전부터 `last_error` 에 적히던 **그 문장** — 한 글자도 바꾸지 않는다.
BROKER_AUTH_FAIL_LEAD = "증권사/거래소 인증 검증 실패 (키 확인 필요)"
#: 증권사가 한 말을 옮길 때 쓰는 머리 — 이 앱이 이미 쓰는 그 낱말이다
#: (예약매매 점검 사유·잔고 사유가 같은 꼴로 적는다). 새 어휘 0단어.
BROKER_REASON_LEAD = "증권사가 알려 온 사유"


def broker_auth_error_text(detail: Optional[str]) -> str:
    """`last_error` 한 줄 — 사유를 알면 **종전 문장 뒤에** 붙인다.

    ★모르면 종전과 완전히 같다(§178)★ 사유가 없으면 지어내지 않는다.
    """
    d = (detail or "").strip()
    return f"{BROKER_AUTH_FAIL_LEAD} — {BROKER_REASON_LEAD}: {d}" if d else BROKER_AUTH_FAIL_LEAD


def broker_auth_start_note(detail: Optional[str],
                           failed: bool = True) -> Optional[str]:
    """[시작] 을 누른 **그 순간** 고객에게 할 말. 할 말이 없으면 ``None``.

    ★왜 필요한가(2026-10-04 · 소스로 셌다 · 추측 0건)★ `_init_broker` 는 인증
    검증이 실패하면 `status="error"` + `last_error` 를 적고 **그대로 돌아온다**
    (예외가 아니다). 그런데 `start_instance` 의 「시작 실패」 갈래는
    `rt.broker is None` 일 때만 들어가고, 이 회는 어댑터가 만들어져 있어
    ★그 갈래로 영영 들어가지 않는다★ — 바로 아래 `rt.status = "running"` 이
    그 error 를 덮고, `clear_start_failure(inst_db)` 가 사유까지 지우고,
    DB 와 응답이 'running'/`{"status":"started"}` 가 된다. 그래서 그 두 줄은
    ★아무도 읽지 않는 값★ 이었다(`.last_error` 를 읽는 자리는
    `instance_manager:2130` 한 곳이고 그 줄도 `rt.broker is None` 안에 있다).
    ⟹ 고객은 키가 거절된 계좌를 ★「가동중」★ 으로 보고, 주문이 전부 거절될
    때까지 그 사실을 알 길이 없었다.

    ★그렇다고 시작을 막지 않는다★ 이 거절은 **다시 물으면 통하는** 것일 수 있다
    (호출 제한·일시 장애). 막아 버리면 멀쩡한 계좌를 못 켠다 — 그래서
    `start_instance` 가 지금 그렇게 하는 판정(「어댑터가 없으면 확정 실패」)은
    ★한 줄도 바꾸지 않고★, 켠 것은 켰다고 말한 뒤 **알면서 말하지 않는 것**만
    고친다(장 마감 쪽지 `market_closed_start_note` 와 같은 자리·같은 모양이다).

    ★지어내지 않는다(§178)★ 검증이 통한 회(`failed=False`)에는 ``None`` 이다 —
    「정상입니다」 라고 바꿔 적지 않는다.
    """
    if not failed:
        return None
    d = (detail or "").strip()
    note = ("증권사 인증 확인에 실패했습니다 — 켜 두어도 주문이 거절될 수 있습니다. "
            "API 키·시크릿·계좌번호와 증권사 IP 허용 설정을 확인해 주세요.")
    return f"{note} ({BROKER_REASON_LEAD}: {d})" if d else note


# ── 런타임 인스턴스 컨테이너 ──────────────────────────────────────────────────
class RuntimeInstance:
    """메모리상 실행 중인 인스턴스 컨테이너"""

    def __init__(
        self,
        db_id: int,
        user_id: int,
        name: str,
        broker_type: str,
        account_no: str,
        is_mock: bool,
        api_key: str,
        api_secret: str,
        config: dict,
        connection_type: str = "openapi",
        asset_class: Optional[str] = None,
    ) -> None:
        """RuntimeInstance 초기화.

        Args:
            db_id: DB의 TradingInstance.id
            user_id: 소유 사용자 ID
            name: 인스턴스 이름
            broker_type: 브로커/거래소 타입 (kiwoom, hantu, upbit, bithumb 등)
            account_no: 계좌번호
            is_mock: 모의투자 여부
            api_key: 복호화된 API Key
            api_secret: 복호화된 API Secret
            config: 인스턴스별 추가 설정 dict
        """
        self.db_id = db_id
        self.user_id = user_id
        self.name = name
        self.broker_type = broker_type
        self.account_no = account_no
        self.is_mock = is_mock
        self._api_key = api_key
        self._api_secret = api_secret
        self.config = config or {}
        # v15 하이브리드 연결 방식 — "openapi"(REST/WS) | "ocx"(사용자 PC Bridge)
        self.connection_type = (connection_type or "openapi").lower()
        # 2026-07: DB에 저장된 명시 자산군(선물옵션 kr_futures/kr_options 라우팅용).
        #   kis/hantu 는 주식과 broker_type 을 공유하므로 broker_type 추론만으론 부족.
        self._explicit_asset_class = (asset_class or "").lower() or None

        self.status: str = "stopped"
        self.last_error: str = ""   # 연결/실행 실패 사유 — 고객/어드민에 노출
        # ★증권사가 «인증 검증» 에서 뭐라고 했는가★ `_validate_broker_cached` 가
        #   채운다(성공한 회에는 빈 문자열로 되돌린다). 종전에는 그 예외를
        #   로그에만 남기고 버렸고, 고객이 읽는 칸에는 「키 확인 필요」 한 문장만
        #   갔다 — IP 미등록인지 토큰 만료인지 호출 제한인지 가릴 길이 없었다.
        #   키는 한 글자도 싣지 않는다(`safe_error_detail` 한 벌이 지운다).
        self.broker_auth_detail: str = ""
        # ★사유 문구가 비어도 «거절이었다» 는 것은 잃지 않는다(§178)★ 예외 문구가
        #   정제 뒤 빈 문자열이 되는 회가 있다(URL 하나만 들고 오는 ccxt 예외 등).
        #   그 회에 `broker_auth_detail` 만 보면 「검증을 통했다」 로 읽힌다.
        self.broker_auth_failed: bool = False
        self.engine: Optional[StrategyEngine] = None
        self.broker = None
        self._task: Optional[asyncio.Task] = None
        # ★루프가 «왜» 끝났는가★ `_run_loop` 이 정상 반환하면서 채운다.
        #   `reconcile_dead_runtimes` 가 이 값을 읽어 「서버 재시작」과 「장 마감」을
        #   가른다 — 둘을 못 가르던 동안 고객에게 거짓 사유가 나갔다(§178).
        self.exit_reason: Optional[str] = None
        # ★끝난 «시각»도 함께 받아 둔다★ 사유만으로는 고객에게 할 말을 못 고른다.
        #   휴장일에 끝났는지는 **끝난 그 날**로만 판정할 수 있고, 정정하는 날은
        #   그보다 뒤일 수 있다(추석에 끝나 다음 영업일 아침에 정정).
        self.exit_at: Optional[datetime] = None
        self._paused = asyncio.Event()
        self._paused.set()  # 기본: 실행 허용 상태

    def _get_is_crypto(self) -> bool:
        """코인 거래소 브로커인지 판별한다 (현물 + 선물 통합)."""
        from app.adapters.unified_registry import UnifiedRegistry
        ac = UnifiedRegistry.asset_class_for(self.broker_type)
        return ac in ("crypto", "futures")

    @property
    def asset_class(self) -> str:
        """v9: 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures'
        + 2026-07: 'kr_futures' | 'kr_options'(국내 선물옵션).

        2026-07 수정: us_stock/spot 이 'stock' 으로 강등되어 kis_us·binance_spot
        인스턴스가 시작 불가하던 버그 해결 — 자산군 전부 인정.
        + 선물옵션은 broker_type(kis/hantu)으로 추론 불가 → DB 명시값을 최우선한다.
        """
        _VALID = ("stock", "us_stock", "crypto", "spot", "futures",
                  "kr_futures", "kr_options")
        if self._explicit_asset_class in _VALID:
            return self._explicit_asset_class
        from app.adapters.unified_registry import UnifiedRegistry
        ac = UnifiedRegistry.asset_class_for(self.broker_type)
        return ac if ac in _VALID else "stock"

    async def _init_broker(self):
        """브로커/거래소 어댑터 초기화 (v9: UnifiedRegistry 단일 진입점).

        자산군에 따라 connect 시그니처가 다르므로 분기:
          - stock:   connect(api_key, api_secret, account_no)
          - crypto:  connect(api_key, api_secret)
          - futures: ccxt 어댑터 — 생성 시점에 키 주입
        """
        from app.adapters.unified_registry import UnifiedRegistry
        # 명시 자산군(선물옵션 등)을 최우선 — property 가 broker_type 추론보다 우선한다.
        ac = self.asset_class
        bt = self.broker_type.lower()

        try:
            if ac == "stock":
                # v10.7: UnifiedRegistry 단일 진입점 — KiwoomBridgeBroker (OCX Bridge proxy) 디스패치
                # mock 모드는 내부에서 캐싱된 stateful MockBroker 위임 사용.
                self.broker = await UnifiedRegistry.get_adapter_async(
                    user_id=self.user_id,
                    broker_type=bt,
                    account_no=self.account_no,
                    is_mock=self.is_mock,
                    api_key=self._api_key,
                    api_secret=self._api_secret,
                    # ★모의 어댑터는 인스턴스별로 따로다(2026-09-07)★ 계좌번호가 빈
                    #   인스턴스 둘이 하나의 MockBroker 를 나눠 쓰던 것을 막는다.
                    instance_id=self.db_id,
                    connection_type=self.connection_type,
                )
                # UnifiedRegistry 가 None 반환 (지원되지 않는 broker_type) 시 broker_factory legacy fallback
                if self.broker is None:
                    from app.services.broker_factory import get_broker
                    self.broker = get_broker(bt, is_mock=self.is_mock)
                    await self.broker.connect(self._api_key, self._api_secret, self.account_no)
                # v10.8: mock state 복원 (uvicorn reload 후에도 잔고/holdings 유지)
                if self.is_mock and self.broker is not None and hasattr(self.broker, "load_state"):
                    mock_state = (self.config or {}).get("mock_state")
                    if mock_state:
                        try:
                            self.broker.load_state(mock_state)
                            logger.info(f"[Instance #{self.db_id}] mock state 복원 — balance={mock_state.get('balance')}")
                        except Exception as e:
                            logger.warning(f"[Instance #{self.db_id}] mock state 복원 실패: {e}")
            elif ac == "us_stock":
                # 2026-07: kis_us(한투 미국주식)/alpaca — 엔진과 동일한 registry async 경로.
                # (이전엔 분기 자체가 없어 else 로 빠져 인스턴스 start 불가)
                self.broker = await UnifiedRegistry.get_adapter_async(
                    user_id=self.user_id,
                    broker_type=bt,
                    account_no=self.account_no,
                    is_mock=self.is_mock,
                    api_key=self._api_key,
                    api_secret=self._api_secret,
                    # ★모의 어댑터는 인스턴스별로 따로다(2026-09-07)★ 계좌번호가 빈
                    #   인스턴스 둘이 하나의 MockBroker 를 나눠 쓰던 것을 막는다.
                    instance_id=self.db_id,
                    # ★자산군을 넘긴다★ 안 넘기면 broker_type="mock" 이 «주식» 으로 추론돼
                    #   주식용 MockBroker 가 붙고 주문이 TypeError 500 이 된다(2026-11-06 운영 E2E).
                    asset_class=ac,
                )
                if self.broker is None:
                    raise RuntimeError(f"해외주식 어댑터 연결 실패 ({bt})")
            elif ac == "crypto":
                # ★2026-08-17 수정★ 이전엔 registry 를 우회해 거래소 어댑터를 직접
                #   생성하고 키로 connect 했다 — **is_mock 을 아예 보지 않았다.**
                #   그래서 '모의투자' 로 만든 코인 인스턴스가 실거래소에 붙었다.
                #   registry 경유로 통일하면 is_mock 일 때 PaperCryptoBroker
                #   (업비트 실시세 기반 가상체결)가 오고, 실거래일 때만 키로 붙는다.
                self.broker = await UnifiedRegistry.get_adapter_async(
                    user_id=self.user_id,
                    broker_type=bt,
                    account_no=self.account_no,
                    is_mock=self.is_mock,
                    api_key=self._api_key,
                    api_secret=self._api_secret,
                    # ★모의 어댑터는 인스턴스별로 따로다(2026-09-07)★ 계좌번호가 빈
                    #   인스턴스 둘이 하나의 MockBroker 를 나눠 쓰던 것을 막는다.
                    instance_id=self.db_id,
                )
                if self.broker is None:
                    # registry 가 모르는 거래소 — 종전 경로로 폴백(기능 유지).
                    from app.adapters.crypto_factory import get_crypto_exchange
                    self.broker = get_crypto_exchange(bt)
                    await self.broker.connect(self._api_key, self._api_secret)
                elif not self.is_mock and hasattr(self.broker, "connect"):
                    try:
                        await self.broker.connect(self._api_key, self._api_secret)
                    except TypeError:
                        pass  # 어댑터별 connect 시그니처 상이 — 생성만으로 충분
            elif ac == "spot":
                # 2026-07: 글로벌 코인 현물(binance_spot 등) — registry 경유(is_mock 전파).
                # (이전엔 분기 부재로 start 불가)
                self.broker = await UnifiedRegistry.get_adapter_async(
                    user_id=self.user_id,
                    broker_type=bt,
                    account_no=self.account_no,
                    is_mock=self.is_mock,
                    api_key=self._api_key,
                    api_secret=self._api_secret,
                    # ★모의 어댑터는 인스턴스별로 따로다(2026-09-07)★ 계좌번호가 빈
                    #   인스턴스 둘이 하나의 MockBroker 를 나눠 쓰던 것을 막는다.
                    instance_id=self.db_id,
                    asset_class=ac,
                )
                if self.broker is None:
                    raise RuntimeError(f"코인 현물 어댑터 연결 실패 ({bt})")
            elif ac == "futures":
                # 2026-07: registry 경유로 통일 — 이전 직접 생성은 CCXTAdapter 에 없는
                # api_secret= 키워드를 써서 TypeError → start 항상 실패했음.
                self.broker = await UnifiedRegistry.get_adapter_async(
                    user_id=self.user_id,
                    broker_type=bt,
                    account_no=self.account_no,
                    is_mock=self.is_mock,
                    api_key=self._api_key,
                    api_secret=self._api_secret,
                    # ★모의 어댑터는 인스턴스별로 따로다(2026-09-07)★ 계좌번호가 빈
                    #   인스턴스 둘이 하나의 MockBroker 를 나눠 쓰던 것을 막는다.
                    instance_id=self.db_id,
                    asset_class=ac,
                )
                if self.broker is None:
                    raise RuntimeError(f"코인 선물 어댑터 연결 실패 ({bt})")
                if hasattr(self.broker, "connect"):
                    _c = getattr(self.broker, "connect", None)
                    if callable(_c) and asyncio.iscoroutinefunction(_c):
                        try:
                            await _c()
                        except TypeError:
                            pass  # 어댑터별 connect 시그니처 상이 — 생성만으로 충분
            elif ac in ("kr_futures", "kr_options"):
                # 2026-07: 국내 선물옵션(KIS) — ⚠️ 실주문 미검증 스캐폴딩.
                #   선물옵션은 증거금·승수·만기·양방향(매도 신규 숏)이 주식과 다르다.
                #   어댑터가 _LIVE_ORDER_ENABLED=False 로 실 주문 POST 를 차단한다.
                self.broker = await UnifiedRegistry.get_adapter_async(
                    user_id=self.user_id,
                    broker_type=bt,
                    account_no=self.account_no,
                    is_mock=self.is_mock,
                    api_key=self._api_key,
                    api_secret=self._api_secret,
                    # ★모의 어댑터는 인스턴스별로 따로다(2026-09-07)★ 계좌번호가 빈
                    #   인스턴스 둘이 하나의 MockBroker 를 나눠 쓰던 것을 막는다.
                    instance_id=self.db_id,
                    asset_class=ac,
                )
                if self.broker is None:
                    raise RuntimeError(f"선물옵션 어댑터 연결 실패 ({bt}/{ac}) — KIS 계열만 지원")
            else:
                logger.warning(f"[InstanceManager] 알 수 없는 asset_class={ac} for broker={bt}")
                return
        except Exception as e:
            # 연결 실패를 조용히 삼키지 않음 — 고객/어드민이 '실행중'으로 오인하지 않도록
            # status=error + 사유 기록. (이전엔 broker=None 인 채 루프 진입 → 매매 무반응)
            logger.error(f"[InstanceManager] 어댑터 연결 실패 ({bt}/{ac}): {e}")
            self.status = "error"
            self.last_error = f"증권사/거래소 연결 실패: {e}"
            return

        # ── 모의투자 계좌 복원 (자산군 공통, 2026-08-17) ──────────────────────
        # 예전에는 이 복원이 `ac == "stock"` 분기 안에만 있었다. 코인 모의투자가
        # registry 경유로 바뀌면서 코인도 stateful PaperCryptoBroker 를 쓰는데,
        # 여기서 복원하지 않으면 **재기동/리로드 때마다 잔고가 초기화**된다.
        # (주식 분기의 기존 복원은 그대로 둔다 — 중복 호출은 무해하다.)
        if self.is_mock and self.broker is not None and hasattr(self.broker, "load_state"):
            mock_state = (self.config or {}).get("mock_state")
            if mock_state:
                try:
                    self.broker.load_state(mock_state)
                except Exception as e:  # noqa: BLE001
                    logger.warning(f"[Instance #{self.db_id}] mock state 복원 실패: {e}")

        # v9 C2: 어댑터 유효성 캐싱 (60초 TTL — engine 이 매 tick 마다 재검증하지 않게)
        self._broker_valid_until: float = 0.0
        if not await self._validate_broker_cached():
            # 키는 들어왔으나 인증/잔고조회 실패 — 역시 표면화
            self.status = "error"
            # ★종전 문장은 한 글자도 안 바꾼다 — 사유를 «뒤에» 붙인다(§178)★
            #   모르면 종전과 완전히 같은 한 문장이다(지어내지 않는다).
            self.last_error = broker_auth_error_text(self.broker_auth_detail)

    def mark_broker_auth_ok(self) -> None:
        """증권사가 ★방금★ 이 계좌의 물음에 답했다 — 옛 거절을 들고 있지 않는다.

        ★왜 한 벌로 두는가(2026-10-14 · 소스로 셌다 · 추측 0건)★
        `_validate_broker_cached` 는 ⟪인스턴스 수명에 딱 한 번⟫ 불린다 —
        `grep -rn _validate_broker_cached app/` 로 세니 호출자는 `_init_broker`
        ★한 곳★ 이다. 그래서 그 60초 TTL 에는 ⟪두 번째 물음⟫ 이 영영 오지 않고,
        [시작] 때 한 번 빗나간 거절(호출 제한·일시 장애)이 ★멀쩡한 계좌에 영영★
        붙어 있었다 — 목록의 `stop_notice` 가 그 얼어붙은 판정을 그대로 읽어
        (`get_runtime_auth_note`) PC·폰이 「증권사 인증 확인에 실패했습니다 … API
        키·시크릿 … 확인해 주세요」 를 계속 적었고, 고객은 멀쩡한 키를 ★반복해서
        다시 넣었다★.
        ⟹ 다시 묻는 자리는 ★이미 있다★ — `instance_sync_engine._sync_one` 이 같은
        어댑터의 `get_balance()` 를 주기로 부른다(이 함수가 쓰는 그 물음과 ⟪같은
        호출⟫ 이다). 그 답을 여기로 들여보낸다 — ★새 증권사 호출 0회★.

        ★이 함수는 ⟪거절을 지우는 것⟫ 만 한다(§178)★ 실패를 받아 ⟪거절⟫ 로 적는
        일은 하지 않는다 — 조회 실패는 네트워크가 한 번 끊긴 것일 수도 있고, 그것을
        「키를 확인하세요」 로 말하면 멀쩡한 계좌에 ★없는 병★ 을 적는다.
        적는 쪽은 ⟪증권사가 거절했다고 가릴 수 있는 회⟫ 에만 서는 짝
        `mark_broker_auth_failed` 다.
        TTL(`_broker_valid_until`)도 ★한 줄도 안 건드린다★ — 그것은 엔진의
        게이트이고, 고객이 읽는 칸과는 다른 물음이다.
        """
        self.broker_auth_detail = ""
        self.broker_auth_failed = False

    def mark_broker_auth_failed(self, detail: str = "") -> None:
        """증권사가 ★이 계좌의 자격증명을 거절했다★ — 목록이 그것을 적게 한다.

        ★왜 ⟪반대 방향⟫ 이 필요한가(2026-10-14 · 소스로 셌다 · 추측 0건)★
        짝인 `mark_broker_auth_ok` 가 닫은 것은 ⟪[시작] 때 한 번 빗나간 거절이
        멀쩡한 계좌에 영영 붙는 것⟫ 이다. 그 ★반대 방향은 아직 0글자★ 였다 —
        [시작] 때는 통한 뒤 토큰 만료·IP 변경·키 폐기로 증권사가 거절하기
        시작하면 `broker_auth_failed` 는 ★영영 `False`★ 다(그것을 `True` 로
        바꾸는 자리가 `_init_broker` 의 검증 ★한 곳★ 뿐이고, 그 검증은 인스턴스
        수명에 한 번만 불린다). 그래서 목록은 ★키가 죽은 계좌★ 를 멀쩡한 계좌와
        ⟪한 픽셀도 다르지 않게⟫ 그렸고, 고객은 주문이 전부 거절되는 것을 한참
        뒤에 ⟪체결 0건⟫ 으로 알아챘다.

        ★누가 부르는가 — ⟪증권사가 거절했다고 가릴 수 있는 회⟫ 에만★
        `instance_sync_engine._sync_one` 이 `upstream_error_kind(exc) == "auth"`
        인 회에만 부른다. 조회가 깨진 ★모든★ 회에 이것을 부르면 ⟪네트워크가 한 번
        끊긴 것⟫ 을 「키를 확인하세요」 로 말하게 되어 멀쩡한 계좌에 ★없는 병★ 을
        적는다(§178) — 그 잣대는 이 앱이 이미 가진 한 벌이다(`upstream_error_kind`
        는 예외의 ⟪클래스⟫ 만 보고 문구를 뒤지지 않는다).

        ★새 문장 0글자★ 고객이 읽는 줄은 짝과 같은 한 벌이 만든다
        (`broker_auth_start_note` — [시작] 토스트·목록 `stop_notice` 가 그것을
        읽는다). 같은 사실을 두 문장으로 말하지 않는다.

        ★이 칸은 고객이 읽는 쪽지뿐이다 — 주문을 막지 않는다★ `broker_auth_failed`
        를 읽는 자리는 `broker_auth_start_note`·`get_runtime_auth_note` ★둘★ 이고
        (`grep -rn broker_auth_failed app/`), 엔진의 게이트인 `_broker_valid_until`·
        `status`·`last_error` 는 ★한 줄도★ 건드리지 않는다.
        """
        self.broker_auth_failed = True
        self.broker_auth_detail = (detail or "").strip()

    async def _validate_broker_cached(self) -> bool:
        """브로커 유효성 검증 — 60초 TTL 캐시. 만료 시 get_balance() 1회 호출.

        정상 시 _broker_valid_until 갱신, 실패 시 False 반환.
        """
        import time as _t
        now = _t.time()
        if getattr(self, "_broker_valid_until", 0.0) > now:
            return True
        if self.broker is None:
            # ★여기는 「어댑터가 없다」 는 다른 병이다★ `start_instance` 의 확정
            #   실패 갈래(`rt.broker is None`)가 이미 제 문장으로 말한다 — 여기에
            #   인증 쪽지를 켜면 같은 사실을 두 문장으로 말하게 된다.
            return False
        try:
            # 가벼운 쿼리 — 잔고 조회 (대부분 어댑터가 이를 통해 인증 검증)
            await self.broker.get_balance()
            self._broker_valid_until = now + 60.0
            # ★통한 회에는 옛 사유를 남겨 두지 않는다★ 판정은 한 벌이다
            #   (`mark_broker_auth_ok` — 주기로 다시 묻는 자리도 그것을 부른다).
            self.mark_broker_auth_ok()
            return True
        except Exception as e:
            logger.warning(f"[InstanceManager] 어댑터 검증 실패 ({self.broker_type}): {e}")
            self._broker_valid_until = 0.0
            # ★증권사가 한 말을 버리지 않는다★ 종전에는 이 `e` 가 로그에만 남았다.
            #   키·URL 은 `safe_error_detail` 이 지운다(미체결 라우트가 쓰는 그 한 벌).
            try:
                from app.services.instance_open_orders import safe_error_detail
                detail = safe_error_detail(e)
            except Exception:   # pragma: no cover - 사유 정제 실패가 판정을 바꾸지 않는다
                detail = ""
            # ★판정은 한 벌이다★ 지우는 쪽(`mark_broker_auth_ok`)과 ⟪적는 쪽⟫ 이
            #   같은 자리에 선다 — 갈라지면 두 자리가 다른 판정을 한다.
            #   (이 갈래가 적는 값은 종전과 ⟪한 바이트도 같다⟫ — [시작] 그 순간의
            #    검증 실패는 종전대로 모든 예외를 거절로 적는다.)
            self.mark_broker_auth_failed(detail)
            return False

    async def _run_loop(self):
        """인스턴스 메인 루프 — StrategyEngine 실행"""
        try:
            if self.broker is None:
                await self._init_broker()

            # 실거래(non-mock) 인데 어댑터 연결 실패면 엔진을 가짜로 시작하지 않음
            # (broker=None 으로 돌면 매매 무반응인데 '실행중'으로 보임)
            if self.broker is None and not self.is_mock:
                if self.status != "error":
                    self.status = "error"
                    self.last_error = self.last_error or "증권사/거래소 미연결 — 키 확인 필요"
                logger.error(f"[Instance #{self.db_id}] '{self.name}' 어댑터 미연결로 시작 중단: {self.last_error}")
                return

            if self.engine is None:
                # ★2026-11-05★ 자산군을 실제로 넘긴다 — 코인·해외코인(crypto/spot/
                #   futures)은 EngineConfig → TradingScheduler 로 전달되어 24시간
                #   상시가동이 된다. 국내주식 등은 default "stock" 그대로다.
                self.engine = StrategyEngine(
                    EngineConfig(dry_run=self.is_mock, asset_class=self.asset_class)
                )

            logger.info(f"[Instance #{self.db_id}] '{self.name}' 엔진 시작")
            self.exit_reason = None       # 이번 회의 사유만 남긴다
            self.exit_at = None
            await self.engine.start()
            # 여기까지 왔으면 스케줄러 루프가 **스스로** 끝났다는 뜻이다.
            # 사유는 스케줄러만 안다 — 여기서 짐작하지 않고 그대로 받아 온다.
            self.exit_reason = getattr(
                getattr(self.engine, "scheduler", None), "exit_reason", None
            )
            self.exit_at = getattr(
                getattr(self.engine, "scheduler", None), "exit_at", None
            )
        except asyncio.CancelledError:
            logger.info(f"[Instance #{self.db_id}] '{self.name}' 태스크 취소됨")
        except Exception as e:
            logger.error(f"[Instance #{self.db_id}] '{self.name}' 엔진 오류: {e}")
            self.status = "error"


# ── 인스턴스 매니저 (싱글톤) ─────────────────────────────────────────────────
def _sync_sniper_stop_failure(inst, sniper: dict) -> bool:
    """`halt_sniper_for_instance` 결과를 인스턴스 표시에 반영한다. 바뀌었으면 True.

    ★모르면 건드리지 않는다(§178)★ `checked=False` 는 레지스트리를 들여다보지도
    못한 회다 — 봇이 멈췄다는 증거가 아니므로 지난 경고를 지우지 않는다.
    """
    if not sniper.get("checked"):
        return False
    if sniper.get("still_running"):
        _mark_sniper_stop_failure(inst, SNIPER_STOP_FAILED_REASON)
        return True
    # 봇이 돌지 않는 것을 이번에 직접 확인했다 — 지난 경고는 거짓이 된다.
    return clear_sniper_stop_failure(inst)


class InstanceManager:
    """
    멀티 인스턴스 관리자 (싱글톤)

    - DB 영속 + 메모리 런타임 두 레이어를 관리
    - 인스턴스별 독립 asyncio task 실행
    """

    _instance: Optional["InstanceManager"] = None

    def __new__(cls) -> "InstanceManager":
        """싱글톤 패턴 구현. 최초 호출 시 런타임 dict를 초기화한다."""
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._runtime: Dict[int, RuntimeInstance] = {}
            # ★인스턴스 하나당 시작/정지를 한 번에 하나씩★ (2026-09-06)
            #   start_instance 는 중간에 await(_init_broker) 가 있어 두 요청이
            #   서로의 사이로 끼어든다. 자세한 사유는 `_lock_for` 참조.
            cls._instance._op_locks: Dict[int, "asyncio.Lock"] = {}
        return cls._instance

    def _lock_for(self, instance_id: int) -> "asyncio.Lock":
        """인스턴스별 시작/정지 직렬화 락.

        Why (2026-09-06 실측):
          `start_instance` 는 `await rt._init_broker()` 에서 이벤트 루프를 놓는다.
          그 사이에 **같은 인스턴스의 두 번째 시작 요청**(고객이 [시작] 을 두 번
          누르거나, PC 와 폰에서 동시에 누르거나, 네트워크 재시도)이 들어오면
          둘 다 `already_running` 가드를 통과한다 — 그때 DB 는 아직 'running'
          으로 커밋되기 전이기 때문이다. 결과는 **같은 인스턴스에 엔진 두 벌**,
          즉 같은 신호에 주문이 두 번 나간다. 게다가 `_runtime[id]` 에는 나중
          것만 남아 먼저 뜬 task 는 **고객이 [정지] 를 눌러도 끊을 수 없는
          유령**이 된다(프로세스가 죽을 때까지 매매한다).
          시작/정지가 엇갈릴 때도 같다 — 정지가 끊은 뒤에 시작이 새 task 를
          얹으면 화면은 '중지' 인데 실제로는 돌고 있다.
        """
        locks = getattr(self, "_op_locks", None)
        if locks is None:
            locks = {}
            self._op_locks = locks
        lock = locks.get(instance_id)
        if lock is None:
            lock = asyncio.Lock()
            locks[instance_id] = lock
        return lock

    async def _drop_runtime(self, instance_id: int) -> bool:
        """이 인스턴스의 옛 런타임을 **끊고** 걷어낸다. 살아 있던 것을 끊었으면 True.

        `_runtime.pop()` 만 하면 task 는 그대로 돈다 — dict 에서 사라졌을 뿐이라
        아무도 그것을 멈출 수 없다. 실주문을 내는 엔진이라 그냥 두면 안 된다.
        """
        rt = self._runtime.pop(instance_id, None)
        if rt is None:
            return False
        task = getattr(rt, "_task", None)
        if task is None or task.done():
            return False
        engine = getattr(rt, "engine", None)
        if engine is not None:
            try:
                engine.stop()
            except Exception as e:  # 엔진이 이미 망가져 있어도 task 는 끊는다
                logger.warning("[InstanceManager] #%s 옛 엔진 stop 실패: %s", instance_id, e)
        task.cancel()
        try:
            await asyncio.wait_for(asyncio.shield(task), timeout=5.0)
        except (asyncio.CancelledError, asyncio.TimeoutError):
            pass
        except Exception:
            pass
        logger.warning(
            "[InstanceManager] #%s 이미 돌고 있던 task 를 끊고 새로 시작한다 "
            "(엔진 두 벌 = 이중 주문 방지)", instance_id,
        )
        return True

    def halt_runtime_sync(self, instance_id: int, *, timeout: float = 8.0) -> dict:
        """이벤트 루프 **밖의 스레드**에서 이 인스턴스의 매매 엔진을 실제로 끊는다.

        Why (2026-09-06 실측):
          라이센스 만료 잠금(`license_service.stop_user_trading`)은
          `TradingInstance.status` 를 'stopped' 로 바꾸고 예약매매를 취소한다.
          그런데 **실행 중인 것은 `_runtime[id]` 의 asyncio task** 이고, 그 엔진은
          DB 의 status 를 한 번도 읽지 않는다. 그래서 만료로 잠긴 계정의 화면은
          '중지' 인데 **실계좌에서는 인스턴스 엔진이 계속 주문을 냈다**(§178 —
          화면이 사실이 아닌 말을 한다. 게다가 만료 계정의 실주문이다).
          `stop_instance` 는 async 라 여기서 못 부른다 — 이 자리들은 전부 루프
          밖 스레드다(`run_in_executor(_run_expiry_check)` · FastAPI 동기
          엔드포인트 스레드풀). task 를 그 스레드에서 직접 `cancel()` 하면
          안 되므로, **task 가 속한 루프에 넘겨서** 끊는다.

        ★일어난 일만 돌려준다(§178)★ 못 끊었으면 끊었다고 하지 않는다.
          {"halted": bool, "reason": str}
          reason — "no_runtime"(애초에 도는 것이 없음) · "not_alive"(task 가 이미
          끝남) · "halted"(실제로 끊음) · "loop_closed" · "timeout" ·
          "scheduled_on_loop"(루프 위에서 불려 기다릴 수 없어 예약만 함) ·
          "error: …"
        """
        rt = self._runtime.get(instance_id)
        if rt is None:
            return {"halted": False, "reason": "no_runtime"}
        task = getattr(rt, "_task", None)
        if task is None or task.done():
            # 이미 끝난 런타임은 사전에서만 걷어낸다(끊을 것이 없다).
            self._runtime.pop(instance_id, None)
            return {"halted": False, "reason": "not_alive"}

        try:
            loop = task.get_loop()
        except Exception as exc:  # noqa: BLE001
            return {"halted": False, "reason": f"error: {exc}"}
        if loop.is_closed():
            # 루프가 죽었으면 task 도 돌지 않는다 — 사전만 정리한다.
            self._runtime.pop(instance_id, None)
            return {"halted": False, "reason": "loop_closed"}

        # ★그 루프 위에서 불렸다면 결과를 기다리면 데드락이다★ 기다리지 않고
        #   예약만 하고, 끊었다고 말하지 않는다.
        try:
            current = asyncio.get_running_loop()
        except RuntimeError:
            current = None
        if current is loop:
            _spawn_bg(self._drop_runtime(instance_id),
                      f"drop_runtime#{instance_id}", loop=loop)
            return {"halted": False, "reason": "scheduled_on_loop"}

        try:
            fut = asyncio.run_coroutine_threadsafe(
                self._drop_runtime(instance_id), loop,
            )
            dropped = fut.result(timeout=timeout)
        except FuturesTimeoutError:
            logger.error(
                "[InstanceManager] #%s 매매 엔진을 %s초 안에 끊지 못했다 "
                "★주문이 계속 나갈 수 있다★", instance_id, timeout,
            )
            return {"halted": False, "reason": "timeout"}
        except Exception as exc:  # noqa: BLE001
            logger.error(
                "[InstanceManager] #%s 매매 엔진 정지 실패 ★주문이 계속 나갈 수 "
                "있다★: %s", instance_id, exc,
            )
            return {"halted": False, "reason": f"error: {exc}"}

        if dropped:
            logger.warning("[InstanceManager] #%s 매매 엔진을 끊었다", instance_id)
            return {"halted": True, "reason": "halted"}
        return {"halted": False, "reason": "not_alive"}

    def halt_sniper_sync(self, db, instance_id: int, *,
                         reason: str = SNIPER_HALT_ACCOUNT_LOCKED,
                         timeout: float = 8.0) -> dict:
        """같은 자리에서 코인 스나이퍼 봇도 멈춘다(모듈 함수로 넘긴다).

        ★왜 메서드로도 두는가★ 계정을 잠그는 자리(만료·어드민 정지·탈퇴)는
        `instance_manager.halt_runtime_sync(...)` 를 부른다. 봇만 다른 손잡이를
        쓰게 하면 한쪽만 부르는 자리가 생긴다 — 그러면 인스턴스 엔진은 끊겼는데
        봇은 계속 실주문을 내는 지금의 병이 그대로 남는다.
        """
        return halt_sniper_sync(db, instance_id, reason=reason, timeout=timeout)

    # ── CRUD ──────────────────────────────────────────────────────────────

    def create_instance(
        self,
        db: Session,
        user_id: int,
        name: str,
        broker_type: str,
        account_no: str,
        api_key: str,
        api_secret: str,
        is_mock: bool = True,
        config: dict = None,
        asset_class: str | None = None,
        connection_type: str = "openapi",  # v15: "openapi" | "ocx"
    ) -> TradingInstanceModel:
        """새 인스턴스 생성 (DB 저장).

        asset_class 가 None 이면 broker_type 으로 자동 추론 (UnifiedRegistry).
        """
        # asset_class 자동 추론 (v10.2: us_stock + spot / 2026-07: kr_futures·kr_options)
        # kr_futures/kr_options 는 broker_type(kis/hantu)으로 추론 불가 → 명시값만 인정.
        # 중복 계좌 체크보다 먼저 정해야 한다 — 크립토 계열(계좌번호 없음)은
        # asset_class 로도 구분해야 같은 거래소의 현물+선물 인스턴스를 둘 다 만들 수 있다.
        _VALID_AC = ("stock", "us_stock", "crypto", "spot", "futures",
                     "kr_futures", "kr_options")
        if asset_class not in _VALID_AC:
            try:
                from app.adapters.unified_registry import UnifiedRegistry
                ac = UnifiedRegistry.asset_class_for(broker_type)
                asset_class = ac if ac in _VALID_AC else "stock"
            except Exception:
                asset_class = "stock"

        # 중복 계좌 체크 (Q-185: asset_class 도 키에 포함 — account_no 가 빈 값인
        # 크립토 계열에서 "둘 다 계좌번호가 없을 뿐"인 걸 "동일 계좌"로 오판하지 않는다)
        existing = db.query(TradingInstanceModel).filter(
            TradingInstanceModel.user_id == user_id,
            TradingInstanceModel.account_no == account_no,
            TradingInstanceModel.broker_type == broker_type,
            TradingInstanceModel.asset_class == asset_class,
        ).first()
        if existing:
            raise ValueError(f"동일 계좌({account_no})로 이미 인스턴스가 존재합니다.")

        # ── 무료체험 기본 모의투자 정책 (2026-07-11) ──────────────────────────
        # trial 등급이 실거래(is_mock=False)를 요청했는데 이번 요청에 API 키도 없고
        # 기존 등록 자격증명(BrokerCredential/ExchangeCredential/실거래 인스턴스 키)도
        # 없으면 기본값을 모의투자(mock)로 전환한다. 차단이 아니라 '기본값' —
        # 실계좌 키를 등록했거나 이번 요청에 키를 제공한 사용자는 실매매 그대로 진행.
        # OCX(HTS 로그인 기반)는 API 키 개념이 없어 자격증명 보유로 간주
        # (강제 전환 시 실연동 인스턴스가 조용히 모의로 바뀌는 사고 방지).
        # master/admin 은 기존 우회 로직 그대로 적용(전환 없음).
        if not is_mock:
            from app.models.models import User
            _user = db.query(User).filter(User.id == user_id).first()
            _is_admin = bool(_user and getattr(_user, "is_admin", False))
            if not _is_admin and get_user_license_type(db, user_id) == "trial":
                _has_creds = (
                    bool(api_key)
                    or (connection_type or "").lower() == "ocx"
                    or has_real_broker_credentials(db, user_id)
                )
                if not _has_creds:
                    logger.info(
                        f"[InstanceManager] 무료체험 사용자 #{user_id} 실거래 요청 — "
                        "등록된 실계좌 자격증명이 없어 기본 모의투자(mock)로 생성"
                    )
                    is_mock = True

        # 라이센스 한도 체크 — 명세서 5.1.1: 자산군/실전모드/인스턴스수 일괄 검증
        # (모의투자도 자산군은 검증, mock_only 등급은 실전 차단)
        self._check_license_limit(db, user_id, asset_class=asset_class, is_mock=is_mock)

        inst = TradingInstanceModel(
            user_id=user_id,
            name=name,
            broker_type=broker_type.lower(),
            asset_class=asset_class,
            connection_type=(connection_type or "openapi").lower(),
            account_no=account_no,
            is_mock=is_mock,
            status="stopped",
            api_key_enc=_encrypt(api_key),
            api_secret_enc=_encrypt(api_secret),
            config=config or {},
        )
        db.add(inst)
        db.commit()
        db.refresh(inst)
        logger.info(f"[InstanceManager] 인스턴스 생성: #{inst.id} '{name}' ({broker_type}/{asset_class})")
        return inst

    def _check_license_limit(self, db: Session, user_id: int, asset_class: Optional[str] = None, is_mock: bool = True):
        """라이센스 등급에 따른 인스턴스 수 + 자산군 + 모의/실전 제한 체크 (명세서 5.1.1).

        v18.6 (2026-05-23): is_admin=True 사용자는 모든 자산군 + 실계좌 자동 허용.
        admin 은 시스템 운영자 (4,768 회원 관리) 라 라이선스 등급 제한 무의미.
        """
        # v18.6 admin 자동 우회 (license 등급 무관)
        from app.models.models import User
        user = db.query(User).filter(User.id == user_id).first()
        if user and getattr(user, 'is_admin', False):
            return  # admin 은 모든 자산군 + 실계좌 + 인스턴스 수 제한 없음

        license_type = get_user_license_type(db, user_id)

        # 자산군 제한 — 모의는 등급별 확장 목록이 있으면 그것을 쓴다(랜딩 약속과 맞춘다)
        if asset_class and not can_use_asset_class(license_type, asset_class, is_mock=is_mock):
            allowed = get_allowed_asset_classes(license_type, is_mock=is_mock)
            label = get_license_label(license_type)
            # ★막힌 이유를 정확히 말한다★ 모의에서는 되는데 실계좌라 막힌 경우를
            #   "등급 업그레이드" 하나로 뭉뚱그리면 무엇을 해야 하는지 알 수 없다.
            extra = ""
            if not is_mock and can_use_asset_class(license_type, asset_class, is_mock=True):
                extra = " (모의투자에서는 사용할 수 있습니다 — 실계좌는 유료 등급이 필요합니다)"
            # ★등급이 표에 없어 떨어진 것이면 «업그레이드» 가 답이 아니다★
            #   이미 돈을 낸 고객이다 — 원인을 말한다(`unknown_grade_tier_note` 참조).
            unknown_note = unknown_grade_tier_note(license_type)
            # ★고객이 «고른 그 이름» 으로 되돌려 말한다 (2026-10-01)★
            #   종전엔 `'us_stock'`·`허용 자산군: stock, crypto` 처럼 내부 키를 적었다.
            #   고객이 화면에서 고른 것은 「해외주식」 이고, 바로 그 화면의 표
            #   (`ASSET_CLASS_NAMES`)가 서버의 `asset_class_label` 과 글자까지 같다.
            #   ★모르는 값은 지어내지 않는다(§178)★ 표에 없으면 받은 값을 그대로 적는다.
            ac_name = asset_class_label(asset_class) or asset_class
            allowed_names = ", ".join(asset_class_label(a) or a for a in allowed)
            if unknown_note:
                raise ValueError(
                    f"{label} 등급은 {ac_name} 자산군을 사용할 수 없습니다. "
                    f"허용 자산군: {allowed_names}.{unknown_note}"
                )
            raise ValueError(
                f"{label} 등급은 {ac_name} 자산군을 사용할 수 없습니다. "
                f"허용 자산군: {allowed_names}. 등급 업그레이드가 필요합니다.{extra}"
            )

        # 모의/실전 제한 (trial 은 mock 만)
        if not is_mock and is_mock_only(license_type):
            label = get_license_label(license_type)
            # ★★여기가 가장 아팠다★★ `"paid"` 는 `is_mock_only` 의 **기본값 True** 에
            #   걸려 실계좌 인스턴스를 한 개도 못 만든다(무료체험보다 적게 받는다).
            #   그런데 종전 문장은 그 고객에게 「유료 등급으로 업그레이드하세요」
            #   라고 말했다 — ★이미 돈을 낸 사람에게★. 원인을 말한다.
            unknown_note = unknown_grade_tier_note(license_type)
            if unknown_note:
                raise ValueError(
                    f"{label} 등급은 실계좌를 쓸 수 없는 상태입니다.{unknown_note}"
                )
            raise ValueError(
                f"{label} 등급은 모의투자만 사용할 수 있습니다. "
                f"실계좌 사용을 위해서는 유료 등급 (스타터 이상) 으로 업그레이드하세요."
            )

        # 인스턴스 수 제한
        max_inst = get_max_instances(license_type)
        if max_inst is None:
            return  # 무제한

        current_count = db.query(TradingInstanceModel).filter(
            TradingInstanceModel.user_id == user_id
        ).count()

        if current_count >= max_inst:
            # ★`"paid"` 는 `get_max_instances` 의 기본값 **1개** 에 걸린다★
            #   (무료체험은 `None` = 무제한) — 여기도 «업그레이드» 가 답이 아니다.
            unknown_note = unknown_grade_tier_note(license_type)
            if unknown_note:
                raise ValueError(
                    f"최대 인스턴스 수({max_inst}개)에 도달했습니다.{unknown_note}"
                )
            # ★이 줄을 읽는 사람은 «돈을 낸 고객뿐»이다 — 세고 나서 적는다★
            #   (BACKLOG `drv-mxinstlabel` · 2026-10-01 실측)
            #   `get_max_instances` 가 수를 돌려주는 등급은 셋뿐이다 ::
            #     starter=2 · pro=5 · paid=1 — 나머지 다섯(trial·master·gold·
            #     platinum·diamond·vip)은 `None`(무제한)이라 이 줄에 **영원히 닿지
            #     않는다.** `paid` 는 바로 위 `unknown_note` 갈래로 빠진다.
            #   그래서 남는 둘이 `GRADE_TO_LICENSE_TYPE` 의 **결제 등급** 그 자체다 ::
            #     골드 5,000,000원 → `starter` · 플래티넘 8,000,000원 → `pro`.
            #   ★그런데 이 줄만 영문 키를 그대로 내보냈다★ 500만원을 낸 골드 고객이
            #   「현재 등급(**starter**)」을, 800만원을 낸 플래티넘 고객이
            #   「현재 등급(**pro**)」을 읽었다 — 둘 다 **그가 사지 않은 이름**이고
            #   애초에 고객이 모르는 말이다. 같은 함수의 다른 사유 셋은 이미
            #   `get_license_label` 로 「🥇 골드」·「🥈 플래티넘」을 적고 있었다.
            #   ★한도는 한 줄도 안 건드린다★ 바뀌는 것은 고객이 읽는 등급 이름뿐이다.
            label = get_license_label(license_type)
            raise ValueError(
                f"현재 등급({label})의 최대 인스턴스 수({max_inst}개)에 도달했습니다. "
                f"등급 업그레이드가 필요합니다."
            )

    # ── 런타임 제어 ────────────────────────────────────────────────────────

    async def start_instance(
        self, db: Session, instance_id: int, user_id: int, *, auto: bool = False
    ) -> dict:
        """인스턴스 시작 — 독립 asyncio task

        Args:
            auto: 고객이 누른 것이 아니라 **서버가 대신** 켠 갈래(`auto_start_runner`).
                  실패 안내 문장이 달라진다 — 고객은 자기가 누른 적이 없다.
        """
        # ★이 인스턴스의 시작/정지는 한 번에 하나씩★ (2026-09-06) — `_lock_for` 참조.
        async with self._lock_for(instance_id):
            inst_db = self._get_owned(db, instance_id, user_id)

            # ★잠긴 계정은 켜지 않는다★ (2026-09-10 — `is_account_locked` 참조)
            #   고객이 누르는 갈래는 `deps.get_current_user` 가 이미 막는다. 뚫려 있던
            #   것은 **서버가 대신 켜는 갈래**(`auto_start_runner`)다 — 재시작마다
            #   만료 계정의 실계좌 주문이 되살아났다.
            #   ★DB 를 건드리지 않는다★ 상태는 이미 'stopped' 이고, `config` 에는
            #   `mark_system_stop_account_locked` 가 남긴 「계정 잠금」 안내가 들어
            #   있다. 여기서 `clear_system_stop`·`_mark_start_failure` 를 하면 고객이
            #   갱신하고 돌아왔을 때 **왜 멈췄는지가 지워져 있다**(§178).
            if is_account_locked(db, inst_db.user_id):
                logger.warning(
                    "[InstanceManager] 인스턴스 #%s 시작 거절 — 계정 잠김 user=%s auto=%s",
                    instance_id, inst_db.user_id, auto,
                )
                return {
                    "status": "account_locked",
                    "instance_id": instance_id,
                    "reason": INSTANCE_START_ACCOUNT_LOCKED,
                }

            # ★DB 상태만 보지 않는다★ 백엔드 재시작 뒤에는 DB 가 'running' 인데 도는 것이
            # 없다 — 예전에는 여기서 `already_running` 으로 거절해 **고객이 자기 인스턴스를
            # 다시 켤 방법이 없었다.** 실제로 살아 있을 때만 거절한다.
            if inst_db.status == "running" and self.is_runtime_alive(instance_id):
                return {"status": "already_running"}
            # 옛 런타임이 남아 있으면 새 task 를 얹기 전에 **끊고** 걷어낸다.
            # (pop 만 하면 dict 에서만 사라지고 엔진은 계속 주문을 낸다)
            await self._drop_runtime(instance_id)

            # 런타임 객체 생성
            rt = RuntimeInstance(
                db_id=inst_db.id,
                user_id=inst_db.user_id,
                name=inst_db.name,
                broker_type=inst_db.broker_type,
                account_no=inst_db.account_no,
                is_mock=inst_db.is_mock,
                api_key=_decrypt(inst_db.api_key_enc or ""),
                api_secret=_decrypt(inst_db.api_secret_enc or ""),
                config=inst_db.config or {},
                connection_type=getattr(inst_db, "connection_type", "openapi"),
                asset_class=getattr(inst_db, "asset_class", None),
            )

            # v10.8.2: broker init 을 await — task 시작 전에 broker ready 보장
            # (이전에는 _run_loop 안에서 비동기 init 해서 start 직후 broker=None 인 race window 발생)
            init_error = ""
            try:
                await rt._init_broker()
            except Exception as e:
                init_error = f"증권사/거래소 연결 실패: {e}"
                logger.warning(f"[InstanceManager] #{instance_id} broker pre-init 실패: {e}")

            # ★엔진이 뜨지 않을 것이 «확정» 된 경우에 '시작됐다' 고 말하지 않는다★ (2026-09-06)
            #   `_init_broker` 는 연결 실패를 스스로 삼키고 `status="error"` 만 남긴 뒤
            #   돌아온다 — 예외가 아니라서 위 except 로도 안 걸렸다. 그런데 아래에서
            #   `rt.status = "running"` 이 그 error 를 덮어쓰고 DB 까지 'running' 으로
            #   커밋했다. 실계좌 인스턴스는 어댑터가 없으면 `_run_loop` 이 엔진을 아예
            #   시작하지 않으므로(같은 파일의 그 판정을 그대로 쓴다) **매매가 한 건도
            #   일어나지 않는데 화면은 '가동중'** 이었다(§178 가짜 성공).
            #   여기서 막는 것은 그 «확정» 갈래 하나뿐이다 — 모의 인스턴스는 어댑터
            #   없이도 dry-run 으로 도는 것이 설계이므로 종전 그대로 두고, 인증 검증
            #   실패(`_validate_broker_cached`)처럼 엔진이 «뜨기는 하는» 갈래도
            #   '시작 실패' 로 넓혀 말하지 않는다.
            if rt.broker is None and not rt.is_mock:
                # ★«키를 확인하라» 고 말해도 되는 계좌인지 먼저 갈른다 (2026-09-10)★
                #   BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹² 실측: 아래 세 문장은 **전부 다시 해 보면
                #   될 것처럼 읽힌다** — `last_error` 는 「증권사/거래소 연결 실패:
                #   해외주식 어댑터 연결 실패 (ibkr)」, 기본값은 「증권사/거래소 미연결
                #   — 키 확인 필요」다. 그런데 IBKR·Schwab·TD·유안타·KB·NXT 는 어댑터가
                #   백엔드에 0건이라 **어떤 키를 넣어도 영영 안 뜬다.** 그 계좌로
                #   [시작] 을 누른 고객은 이 줄을 읽고 키를 다시 넣어 보기를 반복한다.
                #   (등록 게이트가 생기기 전에 만들어 둔 계좌가 그대로 남아 있다.)
                #   ★판정·문장을 새로 만들지 않는다★ 예약매매 엔진이 쓰는 그 한 벌
                #   (`no_adapter_note` → `adapter_missing`)을 그대로 읽는다. 어댑터가
                #   생기는 날 저 표에서 빠지고 이 문장도 같이 사라진다.
                #   ★모르면 갈라 말하지 않는다(§178)★ `None` 이면 종전 문장 그대로다.
                from app.services.instance_admin_view import no_adapter_note

                reason = (no_adapter_note(getattr(rt, "broker_type", None),
                                          getattr(rt, "asset_class", None))
                          or getattr(rt, "last_error", "") or init_error
                          or "증권사/거래소 미연결 — 키 확인 필요")
                # 아직 task 를 만들지 않았고 `_runtime` 에도 넣지 않았다 — 걷어낼 것이 없다.
                inst_db.status = "stopped"
                clear_system_stop(inst_db)      # 이번 실패가 더 나중 일이다
                _mark_start_failure(inst_db, reason, auto=auto)
                db.commit()
                logger.error(
                    "[InstanceManager] 인스턴스 #%s 시작 실패 — %s", instance_id, reason
                )
                return {"status": "error", "instance_id": instance_id, "reason": reason}

            # 독립 asyncio task 시작
            task = asyncio.create_task(rt._run_loop(), name=f"instance-{instance_id}")
            rt._task = task
            rt.status = "running"
            self._runtime[instance_id] = rt

            # DB 업데이트
            inst_db.status = "running"
            clear_system_stop(inst_db)   # 고객이 다시 켰다 — 정정 안내를 계속 띄우면 거짓이다
            clear_start_failure(inst_db) # 이번엔 실제로 떴다 — 옛 실패 안내를 남기면 거짓이다
            clear_stop_failure(inst_db)  # 다시 켰다 — 지난 정지 실패 안내는 지금 상태가 아니다
            db.commit()

            logger.info(f"[InstanceManager] 인스턴스 #{instance_id} 시작")
            result = {"status": "started", "instance_id": instance_id}
            # ★켜 두고 «곧 꺼질» 것을 알면서 말하지 않는 것도 거짓이다(2026-09-17)★
            #   장 마감 뒤·주말에는 스케줄러가 첫 바퀴에서 `break` 한다
            #   (`scheduler.run` — AFTER_CLOSE·CLOSED). 즉 이 200 응답은 사실이지만
            #   몇 초 뒤 `reconcile_dead_runtimes` 가 '중지' 로 정정하고, 이 인스턴스의
            #   예약매매 전략도 함께 일시정지한다. 끝난 «뒤» 사유는 이미 사실대로
            #   말하지만(`b451b5a4d`), 고객은 그 전에 알아야 켜지 않을 수 있다.
            #   판정·문장은 스케줄러 한 벌이 만든다 — 화면이 요일·시각으로 다시
            #   계산하면 시간표 상수가 바뀔 때 한쪽만 낡는다.
            # ★켠 것은 사실이지만, 증권사가 키를 거절한 것도 사실이다(2026-10-04)★
            #   `_init_broker` 가 적은 `status="error"`·`last_error` 는 바로 위
            #   `rt.status = "running"` 과 `clear_start_failure` 가 덮어 ★아무도
            #   읽지 않는 값★ 이었다 — 고객은 키가 거절된 계좌를 「가동중」 으로
            #   보았다. 시작을 막지는 않는다(다시 물으면 통할 수 있는 거절이다).
            auth_note = broker_auth_start_note(
                getattr(rt, "broker_auth_detail", ""),
                failed=bool(getattr(rt, "broker_auth_failed", False)),
            )
            if auth_note:
                result["auth_note"] = auth_note
            # ★2026-11-05★ asset_class 를 넘긴다 — 코인·해외코인(crypto/spot/
            #   futures) 계좌는 이제 24시간 상시가동이라 이 경고가 거짓이다.
            closed = market_closed_start_note(asset_class=getattr(rt, "asset_class", None))
            if closed:
                result["market_note"] = closed["note"]
                result["market_state"] = closed["state"]
            return result

    async def stop_instance(self, db: Session, instance_id: int, user_id: int) -> dict:
        """인스턴스 중지 — ★멈추지 못했으면 '중지' 라고 말하지 않는다★

        Why (2026-09-06 실측): 예전에는 `wait_for(..., timeout=5.0)` 이 TimeoutError
        로 빠져도 그냥 `pass` 하고 `_runtime.pop()` 한 뒤 DB 를 'stopped' 로 커밋하고
        `{"status":"stopped"}` 를 돌려줬다. 그런데 timeout 은 **task 가 아직 살아
        있다** 는 뜻이다. dict 에서 지워졌으니 다음 [정지] 도 그것을 찾지 못한다 —
        시작 쪽에서 닫은 유령(`_drop_runtime`)이 정지 쪽에 그대로 남아 있었고,
        화면은 '중지' 라고 말했다(§178 가짜 성공).
        """
        # ★시작과 엇갈리지 않게 같은 락을 쓴다★ (2026-09-06) — `_lock_for` 참조.
        #   락이 없으면 정지가 끊은 뒤에 시작이 새 task 를 얹어, 화면은 '중지'
        #   인데 실계좌에서는 계속 주문이 나가는 상태가 된다.
        async with self._lock_for(instance_id):
            inst_db = self._get_owned(db, instance_id, user_id)

            rt = self._runtime.get(instance_id)
            still_running = False
            if rt and rt._task and not rt._task.done():
                # ★매매하는 주체부터 세운다★ 예전에는 `cancel()` 을 보내고 최대 5초를
                #   기다린 **뒤에야** 엔진을 세웠다 — 그 5초 동안 엔진은 그대로 돌았다.
                #   `_drop_runtime` 과 같은 순서로 맞춘다.
                if rt.engine:
                    try:
                        rt.engine.stop()
                    except Exception as e:  # 엔진이 망가져 있어도 task 는 끊는다
                        logger.warning("[InstanceManager] #%s 엔진 stop 실패: %s", instance_id, e)
                rt._task.cancel()
                try:
                    await asyncio.wait_for(asyncio.shield(rt._task), timeout=5.0)
                except (asyncio.CancelledError, asyncio.TimeoutError):
                    pass
                except Exception:
                    pass
                still_running = not rt._task.done()
                if not still_running:
                    rt.status = "stopped"

            # ★예약매매 전략은 어느 갈래에서든 먼저 멈춘다★
            #   엔진은 TradingInstance.status 를 보지 않는다 — 인스턴스만 'stopped' 로
            #   바꾸면 **전략은 계속 실주문을 낸다.** task 를 못 끊은 갈래에서는 더더욱
            #   이쪽이 먼저 멈춰야 한다. 이 함수는 예외를 밖으로 던지지 않는다(실패는 로그).
            from app.engine.scheduled_strategy_engine import pause_strategies_for_instance
            paused = pause_strategies_for_instance(db, instance_id, "인스턴스 수동 정지")

            # ★멈춘 것은 전략이지 «이미 나간 주문» 이 아니다★ (2026-09-14 · BACKLOG
            #   ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ) 위 함수는 일시정지가 부르는 것과 **같은 한 벌**이라
            #   `ScheduledStrategy.status` 만 바꾼다 — 그 전략들이 증권사에 낸 지정가
            #   미체결 주문은 그대로 살아 있다. 그런데 [일시정지] 만 그 사실을 말하고
            #   더 센 말인 [중지] 가 침묵했다. 계좌를 «껐다» 고 읽는 쪽이라 창을 닫을
            #   확률은 오히려 더 높다. ★대신 취소해 주지 않는다★(실자금 경로) — 알린다.
            #   ★더하는 칸이다★ 이 칸을 모르는 옛 화면은 종전과 똑같이 동작한다.
            from app.engine.scheduled_strategy_engine import (
                instance_pause_unsettled_report,
                instance_stop_unsettled_note,
            )
            open_orders_note = instance_stop_unsettled_note(
                instance_pause_unsettled_report(db, paused)
            )

            def _with_note(out: dict) -> dict:
                """세 갈래가 같은 칸을 같은 규칙으로 싣는다 — 문장을 세 번 적지 않는다."""
                if open_orders_note:
                    out["open_orders_note"] = open_orders_note
                return out

            # ★코인 봇도 같이 멈춘다★ 예약매매와 마찬가지로 봇은 인스턴스 런타임 밖에서
            #   돈다 — 여기서 멈추지 않으면 계좌를 껐는데도 실주문이 계속 나간다.
            #   청산은 하지 않는다(고객이 지시한 적 없는 실자금 처분이다).
            sniper = await halt_sniper_for_instance(db, instance_id, SNIPER_HALT_STOPPED)
            # ★봇을 못 멈춘 사실은 응답에만 두지 않는다★ (2026-09-09) 아래 두 갈래 모두
            #   DB 를 커밋하는데, 예전에는 이 사실이 응답 본문에만 있었다 — 알림을 닫으면
            #   목록은 「중지됨」이라고만 하고 실계좌에서는 봇이 계속 주문을 냈다.
            _sync_sniper_stop_failure(inst_db, sniper)

            if still_running:
                # ★런타임을 버리지 않는다★ `pop` 하면 아직 도는 task 를 아무도 다시
                #   끊을 수 없다 — 고객이 [정지] 를 다시 눌러도 닿지 않는다.
                #   DB 도 'stopped' 로 커밋하지 않는다 — 멈추지 못했으므로 거짓이다.
                #   sync 캐시도 지우지 않는다(아직 도는 인스턴스의 잔고는 지난 값이 아니다).
                _mark_stop_failure(inst_db, STOP_TIMEOUT_REASON)
                db.commit()
                logger.error(
                    "[InstanceManager] 인스턴스 #%s 정지 실패 — ★엔진이 아직 돌고 있다★ "
                    "(전략 %s건은 멈춤)", instance_id, len(paused),
                )
                return _with_note({"status": "stop_failed", "instance_id": instance_id,
                                   "reason": STOP_TIMEOUT_REASON,
                                   "paused_strategies": paused, "sniper": sniper})

            self._runtime.pop(instance_id, None)

            # ★sync 엔진이 들고 있던 이 인스턴스의 잔고도 함께 지운다★
            #   (2026-09-05 조각 ㋿¹⁸¹) 아래에서 status 가 'stopped' 가 되면 sync 루프는
            #   이 인스턴스를 더 이상 돌지 않는다. 그런데 `/api/instances/sync-cache` 는
            #   소유자만 걸러 캐시를 내주므로, 지우지 않으면 **정지하던 순간의 잔고와
            #   '오늘 수익' 이 며칠이고 지금 값인 것처럼** 폰 합계에 남는다(§178).
            from app.services.instance_sync_engine import forget_instance
            forget_instance(instance_id)

            inst_db.status = "stopped"
            clear_system_stop(inst_db)   # 이번엔 고객이 직접 눌렀다
            clear_start_failure(inst_db) # 고객이 직접 껐다 — 시작 실패 안내는 지난 일이다
            clear_stop_failure(inst_db)  # 이번엔 실제로 멈췄다 — 지난 정지 실패 안내는 거짓이 된다
            db.commit()

            logger.info(f"[InstanceManager] 인스턴스 #{instance_id} 중지 (전략 {len(paused)}건 함께 정지)")
            # ★봇을 못 멈췄으면 '중지' 라고 말하지 않는다★ 인스턴스 엔진은 멈췄지만
            #   코인 봇이 아직 돌면 실계좌에서는 계속 주문이 나간다 — 이것을 '중지'
            #   라고 부르면 §178 가짜 성공이다. DB 상태는 이미 사실대로 'stopped'
            #   (엔진은 정말 멈췄다)이고, 아직 도는 것이 무엇인지를 응답에 적는다.
            if sniper.get("still_running"):
                return _with_note({"status": "stop_failed", "instance_id": instance_id,
                                   "reason": SNIPER_STOP_FAILED_REASON,
                                   "paused_strategies": paused, "sniper": sniper})
            return _with_note({"status": "stopped", "instance_id": instance_id,
                               "paused_strategies": paused, "sniper": sniper})

    async def pause_instance(self, db: Session, instance_id: int, user_id: int) -> dict:
        """인스턴스 일시정지 — ★멈추지 못했으면 '일시정지' 라고 말하지 않는다★

        Why (2026-09-06 실측): 예전에는 이 함수가 **인스턴스 런타임의 엔진만** 세우고
        끝났다. 그런데 예약매매는 `run_scheduled_strategy_loop` 라는 **별개의 루프**로
        돌고 `ScheduledStrategy.status` 만 본다 — `TradingInstance.status` 는 어디서도
        보지 않는다(0곳). 브로커도 `_evaluate_one` 이 인스턴스에 저장된 키로 직접
        만들기 때문에 런타임이 멈춰도 **실주문은 계속 나갔다.**

        고객이 누른 [정지](`stop_instance`)와 서버 재시작 정정
        (`reconcile_dead_runtimes`)은 둘 다 `pause_strategies_for_instance` 를 부르는데
        일시정지만 부르지 않았다. 같은 '멈춤' 인데 갈래에 따라 전략이 살아남으면 안 된다.

        ★task 는 살려 둔다★ 일시정지는 정지가 아니다(`test_instance_runtime_reconcile`
        이 못박는다) — 엔진만 세우고 런타임은 그대로 둔다.

        ★전략 재개는 수동이다★ `pause_strategies_for_instance` 가 `[paused_from=X]`
        마커를 남기고 'paused' 로 두므로 [시작] 을 눌러도 전략은 자동으로 돌아오지
        않는다. 그 사실을 응답으로 알려 화면이 고객에게 그대로 말하게 한다.
        """
        # ★시작/정지와 엇갈리지 않게 같은 락을 쓴다★ (2026-09-06) — `_lock_for` 참조.
        #   락이 없으면 일시정지가 엔진을 세운 뒤에 시작이 새 task 를 얹어, 화면은
        #   '일시정지' 인데 실계좌에서는 계속 주문이 나가는 상태가 된다.
        async with self._lock_for(instance_id):
            inst_db = self._get_owned(db, instance_id, user_id)

            rt = self._runtime.get(instance_id)
            engine_failed = ""
            if rt and rt.engine:
                try:
                    rt.engine.stop()  # 스케줄러 일시 중단
                except Exception as e:  # noqa: BLE001
                    # ★엔진을 못 세웠으면 삼키지 않는다★ 예전에는 예외가 그대로 올라가
                    #   500 이 됐고, 그 갈래에서는 예약매매 전략도 못 멈췄다.
                    engine_failed = str(e) or e.__class__.__name__
                    logger.warning(
                        "[InstanceManager] #%s 엔진 stop 실패: %s", instance_id, e,
                    )

            # ★매매하는 주체를 먼저 멈춘다★ 엔진 stop 이 실패한 갈래에서는 더더욱
            #   이쪽이 멈춰야 한다. 이 함수는 예외를 밖으로 던지지 않는다(실패는 로그).
            from app.engine.scheduled_strategy_engine import pause_strategies_for_instance
            paused = pause_strategies_for_instance(db, instance_id, "인스턴스 일시정지")

            # ★멈춘 것은 전략이지 «이미 나간 주문» 이 아니다★ (2026-09-14 · BACKLOG
            #   ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²) 위 함수는 `ScheduledStrategy.status` 만 바꾼다 —
            #   그 전략들이 증권사에 낸 지정가 미체결 주문은 그대로 살아 있다.
            #   종전 응답은 「전략 N건도 함께 멈췄습니다」까지였고, 고객은 계좌를 다
            #   멈춘 줄 알고 창을 닫았다. 취소 경로가 이미 말하는 사실을 여기서도
            #   말한다. ★대신 취소해 주지 않는다★(실자금 경로) — 알린다.
            #   ★더하는 칸이다★ 이 칸을 모르는 옛 화면은 종전과 똑같이 동작한다.
            from app.engine.scheduled_strategy_engine import (
                instance_pause_unsettled_note,
                instance_pause_unsettled_report,
            )
            open_orders_note = instance_pause_unsettled_note(
                instance_pause_unsettled_report(db, paused)
            )

            def _with_note(out: dict) -> dict:
                """세 갈래가 같은 칸을 같은 규칙으로 싣는다 — 문장을 세 번 적지 않는다."""
                if open_orders_note:
                    out["open_orders_note"] = open_orders_note
                return out

            # ★코인 봇도 같이 멈춘다★ 같은 '멈춤' 인데 갈래에 따라 봇이 살아남으면
            #   안 된다. 청산은 하지 않는다 — 일시정지는 처분이 아니다.
            sniper = await halt_sniper_for_instance(db, instance_id, SNIPER_HALT_PAUSED)
            # ★정지와 같은 규칙★ (2026-09-09) — 봇이 안 멈춘 사실을 응답에만 두지 않는다.
            #   여기서 커밋해 둔다: 아래 `engine_failed` 갈래는 인스턴스 status 를
            #   'paused' 로 바꾸지 않고 그대로 돌아가므로(그게 사실이다) 커밋 자리가 없다.
            if _sync_sniper_stop_failure(inst_db, sniper):
                db.commit()

            if engine_failed:
                # 엔진이 아직 돌 수 있다 — DB 를 'paused' 로 커밋하지 않는다(거짓이다).
                logger.error(
                    "[InstanceManager] 인스턴스 #%s 일시정지 실패 — ★엔진이 아직 돌 수 있다★ "
                    "(전략 %s건은 멈춤)", instance_id, len(paused),
                )
                return _with_note({"status": "pause_failed", "instance_id": instance_id,
                                   "reason": engine_failed, "paused_strategies": paused,
                                   "sniper": sniper})

            if rt:
                rt.status = "paused"

            inst_db.status = "paused"
            db.commit()

            logger.info(
                f"[InstanceManager] 인스턴스 #{instance_id} 일시정지 (전략 {len(paused)}건 함께 정지)"
            )
            if sniper.get("still_running"):
                # 봇이 아직 돈다 — 일시정지라고 말하지 않는다(위 정지와 같은 규칙).
                return _with_note({"status": "pause_failed", "instance_id": instance_id,
                                   "reason": SNIPER_STOP_FAILED_REASON,
                                   "paused_strategies": paused, "sniper": sniper})
            return _with_note({"status": "paused", "instance_id": instance_id,
                               "paused_strategies": paused, "sniper": sniper})

    # ── 대시보드 ───────────────────────────────────────────────────────────

    async def get_dashboard(self, db: Session, user_id: int) -> dict:
        """전체 인스턴스 자산/수익 합산 통합 대시보드"""
        instances = db.query(TradingInstanceModel).filter(
            TradingInstanceModel.user_id == user_id
        ).all()

        # 도는 것이 없는데 '가동중' 이라고 말하지 않는다 — 대시보드가 자산 0원짜리
        # '가동중' 을 그리던 자리다.
        self.reconcile_dead_runtimes(db, instances)

        total_asset = 0.0
        total_pnl = 0.0
        total_pnl_rate = 0.0
        instance_summaries = []

        for inst in instances:
            rt = self._runtime.get(inst.id)
            asset = 0.0
            pnl = 0.0
            pnl_rate = 0.0
            # ★잰 것과 ⟪재지 못한 것⟫ 을 가른다(§178)★ 종전에는 둘 다 `0.0` 이라
            #   화면이 ⟪중지 중인 계좌⟫·⟪잔고 조회가 실패한 계좌⟫ 를 「자산 0원 ·
            #   오늘 +0원 (+0.00%)」 로 ★상승 빨강★ 에 적었다. 재지 못한 칸은 `None`
            #   으로 내보내고, 합계(`total_*`)는 ⟪종전과 한 푼도 같게⟫ 둔다 —
            #   합계가 못 읽은 계좌를 0원으로 더하는 것은 별개 조각이다(BACKLOG ㊂).
            asset_measured = False
            pnl_measured = False

            if rt and rt.broker:
                try:
                    # 코인 거래소는 CryptoBalance, 증권사는 AccountBalance
                    balance = await rt.broker.get_balance()
                    if hasattr(balance, "total_asset"):
                        asset = balance.total_asset or 0.0
                        pnl = getattr(balance, "total_pnl", 0.0) or 0.0
                        pnl_rate = getattr(balance, "total_pnl_rate", 0.0) or 0.0
                        asset_measured = True
                        pnl_measured = True
                    elif hasattr(balance, "total_krw"):
                        # CryptoBalance
                        asset = (balance.total_krw or 0.0) + sum(
                            (getattr(b, "eval_amount", 0.0) or 0.0)
                            for b in (balance.holdings or [])
                        )
                        asset_measured = True
                        # ★코인 잔고에는 손익 칸이 없다★ `CryptoBalance` 는 `total_pnl`
                        #   을 주지 않는다 — 그래서 `pnl`·`pnl_rate` 는 ⟪재지 않은 값⟫ 이다.
                except Exception as e:
                    logger.warning(f"[Dashboard] 인스턴스 #{inst.id} 잔고 조회 실패: {e}")

            total_asset += asset
            total_pnl += pnl

            instance_summaries.append({
                "id": inst.id,
                "name": inst.name,
                "broker_type": inst.broker_type,
                "asset_class": getattr(inst, "asset_class", None) or "stock",
                "account_no": inst.account_no,
                "is_mock": inst.is_mock,
                "status": inst.status,
                # ★모르면 `None`★ 화면이 ⟪0원⟫ 과 ⟪아직 못 읽었다⟫ 를 가를 수 있는
                #   유일한 길이다(구 클라이언트는 `?? 0` 으로 종전과 같이 그린다).
                "asset": asset if asset_measured else None,
                "pnl": pnl if pnl_measured else None,
                "pnl_rate": pnl_rate if pnl_measured else None,
                "created_at": inst.created_at.isoformat() if inst.created_at else None,
            })

        # 전략별 수익 집계
        strategy_summary: Dict[str, dict] = {}
        for inst in instances:
            for is_ in (inst.instance_strategies or []):
                sid = str(is_.strategy_id)
                if sid not in strategy_summary:
                    strategy_summary[sid] = {
                        "strategy_id": is_.strategy_id,
                        "instances_using": 0,
                        "active_count": 0,
                    }
                strategy_summary[sid]["instances_using"] += 1
                if is_.status == "active":
                    strategy_summary[sid]["active_count"] += 1

        # 인스턴스별 총수익률 기반 정렬 (최고→최저)
        # `pnl` 이 `None`(재지 못한 계좌)인 줄도 섞이므로 정렬 키에서만 0 으로 본다
        # — 응답에 실리는 값은 `None` 그대로다(수를 지어내지 않는다).
        sorted_instances = sorted(
            instance_summaries, key=lambda x: x.get("pnl") or 0, reverse=True
        )

        if total_asset > 0 and total_pnl != 0:
            total_pnl_rate = round(total_pnl / (total_asset - total_pnl) * 100, 2) if (total_asset - total_pnl) > 0 else 0
        else:
            total_pnl_rate = 0

        # v9: 자산군별 자산 합산
        by_asset_class: Dict[str, float] = {"stock": 0.0, "crypto": 0.0, "futures": 0.0}
        for s in instance_summaries:
            ac = s.get("asset_class") or "stock"
            if ac not in by_asset_class:
                by_asset_class[ac] = 0.0
            by_asset_class[ac] += s.get("asset", 0) or 0

        return {
            "total_asset": total_asset,
            "total_pnl": total_pnl,
            "total_pnl_rate": total_pnl_rate,
            "instance_count": len(instances),
            "running_count": sum(1 for i in instances if i.status == "running"),
            "stopped_count": sum(1 for i in instances if i.status == "stopped"),
            "paused_count": sum(1 for i in instances if i.status == "paused"),
            "error_count": sum(1 for i in instances if i.status == "error"),
            "broker_types": list(set(i.broker_type for i in instances)),
            "by_asset_class": by_asset_class,
            "strategy_summary": list(strategy_summary.values()),
            "instances": sorted_instances,
            "best_instance": sorted_instances[0] if sorted_instances else None,
            "worst_instance": sorted_instances[-1] if sorted_instances else None,
        }

    # ── 헬퍼 ──────────────────────────────────────────────────────────────

    def _get_owned(self, db: Session, instance_id: int, user_id: int) -> TradingInstanceModel:
        """사용자 소유의 인스턴스를 조회한다.

        Args:
            db: SQLAlchemy 세션
            instance_id: TradingInstance PK
            user_id: 요청 사용자 ID (소유권 검증)

        Returns:
            TradingInstance DB 모델

        Raises:
            ValueError: 인스턴스 없음 또는 권한 없음
        """
        inst = db.query(TradingInstanceModel).filter(
            TradingInstanceModel.id == instance_id,
            TradingInstanceModel.user_id == user_id,
        ).first()
        if not inst:
            raise ValueError(f"인스턴스 #{instance_id}를 찾을 수 없거나 권한이 없습니다.")
        return inst

    def get_runtime_status(self, instance_id: int) -> Optional[str]:
        """런타임 상태 조회"""
        rt = self._runtime.get(instance_id)
        return rt.status if rt else None

    def get_runtime_auth_note(self, instance_id: int) -> str:
        """증권사가 ★이 계좌의 키를 거절했다★ 를 목록에 적을 한 줄. 없으면 빈 문자열.

        ★왜 필요한가(2026-10-04 · 소스로 셌다 · 추측 0건)★ `broker_auth_start_note`
        는 [시작] 을 누른 **그 순간의 응답**에만 실린다 — 그 토스트를 흘려보낸
        고객, 또는 앱을 새로 열어 ★목록만 보는★ 고객에게는 그 사실이 닿는 자리가
        0곳이었다. `_init_broker` 가 적는 `status="error"`·`last_error` 는 바로
        아래 `rt.status = "running"` 에 덮여 ★아무도 읽지 않는 값★ 이고(그 셈은
        `broker_auth_start_note` 의 주석에 있다), 목록 라우트가 내려주는 칸을
        세어 보니 ★사유를 적을 자리는 `stop_notice` 한 곳★ 이었다 —
        PC(`UnifiedDashboard.tsx` `⚠ {inst.stopNotice}` · 탭줄 `⚠`)·
        폰(`app/(tabs)/instances.tsx` `⚠ {inst.stop_notice}`) 이 둘 다 그린다.

        ★새 문장 0줄 — [시작] 토스트와 ⟪한 글자도 같은⟫ 한 벌이다★
          `broker_auth_start_note` 를 그대로 부른다. 같은 계좌를 켠 직후에 읽은
          문장과 목록에서 읽는 문장이 다르면 고객은 둘을 다른 사건으로 읽는다.

        ★모르면 침묵한다(§178)★ 런타임이 없거나(정지된 계좌 — `stop_instance` 가
        `_runtime.pop()` 한다) 검증이 통한 회에는 ★0글자★ 다. 「정상입니다」 라고
        바꿔 적지 않는다.
        """
        rt = self._runtime.get(instance_id)
        if rt is None:
            return ""
        if not bool(getattr(rt, "broker_auth_failed", False)):
            return ""
        return broker_auth_start_note(
            getattr(rt, "broker_auth_detail", ""),
            failed=True,
        ) or ""

    def is_runtime_alive(self, instance_id: int) -> bool:
        """실제로 도는 task 가 있는가.

        `_runtime` 은 **프로세스 메모리**다. 백엔드가 재시작(배포·크래시·Render
        슬립)하면 통째로 비는데 DB 의 `status` 는 'running' 으로 남는다.
        그래서 '런타임 객체가 있다' 가 아니라 **task 가 살아 있다**로 판정한다 —
        `_run_loop` 이 예외로 끝난 인스턴스도 여기서 죽은 것으로 잡힌다.
        """
        rt = self._runtime.get(instance_id)
        if not rt:
            return False
        task = getattr(rt, "_task", None)
        return bool(task is not None and not task.done())

    def reconcile_dead_runtimes(self, db: Session, instances) -> list[int]:
        """DB 는 '가동중/일시정지' 인데 도는 것이 없는 인스턴스를 'stopped' 로 되돌린다.

        Why (2026-08-27 실측):
          백엔드가 재시작하면 `_runtime` 이 비는데 DB 는 그대로다. 그 뒤 고객 화면은
          **'가동중' 인데 자산 0원·보유종목 0** 을 보여 준다 — 유료 고객이 자기 시스템이
          매매 중이라고 믿는 상태다(§178). `start_instance` 도 `already_running` 으로
          거절해 **다시 켤 수도 없었다.**
        값은 만들지 않는다 — 상태만 사실로 되돌린다. 재시작은 하지 않는다
        (실계좌 인스턴스를 서버가 임의로 켜지 않는다).
        """
        stale: list[int] = []
        for inst in instances:
            if inst.status not in ("running", "paused"):
                continue
            if self.is_runtime_alive(inst.id):
                continue
            # ★사유는 «걷어내기 전에» 읽는다★ (2026-09-16)
            #   런타임 객체가 **아직 있다**는 것 자체가 사실 하나다 — `_runtime` 은
            #   프로세스 메모리라 서버가 재시작했으면 통째로 비어 있다. 즉
            #     · 객체 없음        → 재시작(종전 판정 그대로)
            #     · 객체 있음·task done → 이 프로세스 안에서 루프가 스스로 끝났다
            #   그 사유를 `_run_loop` 이 적어 둔다(장 마감이면 'market_closed').
            #   여기서 요일·시각으로 다시 계산하지 «않는다» — 지금 장이 닫혀 있다는
            #   것과 이 인스턴스가 장 마감으로 끝났다는 것은 다른 말이고, 짐작으로
            #   사유를 붙이면 지금 고치는 그 거짓말을 방향만 바꿔 되풀이하는 것이다.
            dead_rt = self._runtime.get(inst.id)
            # ★모의 인스턴스는 부팅 직후 서버가 다시 켠다 — 그 전에 내리지 않는다★
            #   (2026-11-14 운영 실측) 배포로 재시작한 지 5분 뒤 고객 화면의 목록 조회가
            #   이 함수를 불러 코인원 모의 인스턴스를 stopped 로 내리고 예약매매 전략까지
            #   일시정지했다 — 모의투자 전략이 «재시작마다» 멈췄다. 위 정지 논리의 근거
            #   (화면은 중지인데 실계좌 주문이 계속 나간다)는 실계좌의 것이다. 모의는
            #   `auto_start_runner.resume_paper_instances_once` 가 부팅 때 다시 켜고,
            #   그것이 끝나기 전까지만 여기서 건너뛴다. 끝난 뒤에도 못 뜬 모의 인스턴스는
            #   아래 종전 갈래로 사실대로 내린다.
            if (dead_rt is None and bool(getattr(inst, "is_mock", False))
                    and not getattr(self, "paper_boot_resume_done", False)):
                continue
            stop_reason = SYSTEM_STOP_RUNTIME_LOST
            ended_at = None
            if getattr(dead_rt, "exit_reason", None) == TradingScheduler.EXIT_MARKET_CLOSED:
                stop_reason = SYSTEM_STOP_MARKET_CLOSED
                # ★여기서도 «지금» 으로 대신하지 않는다★ 루프가 적어 둔 시각이
                #   없으면 없는 대로 둔다 — 정정 시각을 끝난 시각인 척 적으면
                #   휴장일 판정이 하루씩 어긋난다(§178).
                _ended = getattr(dead_rt, "exit_at", None)
                if _ended is not None:
                    try:
                        ended_at = _ended.isoformat()
                    except AttributeError:
                        ended_at = str(_ended)
            self._runtime.pop(inst.id, None)
            # ★런타임이 죽은 인스턴스의 캐시도 지운다★ (2026-09-05 조각 ㋿¹⁸¹)
            #   여기는 고객이 누르지 않았는데 멈춘 자리라, 남겨 두면 **서버가 죽던
            #   순간의 잔고**가 계속 지금 값처럼 나간다 — 고객이 가장 속기 쉬운 갈래다.
            from app.services.instance_sync_engine import forget_instance
            forget_instance(inst.id)
            # ★예약매매 전략도 함께 멈춘다★ (2026-09-06 실측)
            #   런타임과 함께 사라지는 것은 인스턴스 엔진뿐이다. 예약매매 엔진은
            #   `run_scheduled_strategy_loop` 라는 **별개의 루프**로, 재시작할 때마다
            #   main.py 가 다시 띄우고 `ScheduledStrategy.status` 만 보고 돈다 —
            #   `TradingInstance.status` 는 어디서도 보지 않고, 브로커도 인스턴스에
            #   저장된 키로 직접 만든다. 그래서 여기서 상태만 'stopped' 로 되돌리면
            #   **화면은 '중지' 인데 실계좌에서는 그 인스턴스의 전략이 계속 실주문을
            #   낸다.** 고객이 가장 속기 쉬운 자리다(§178).
            #   `stop_instance`(고객이 직접 누른 정지)와 **같은 함수**를 쓴다 —
            #   같은 '멈춤' 인데 갈래에 따라 전략이 살아남으면 안 된다.
            #   ★한 번도 시작하지 않은 인스턴스의 전략은 건드리지 않는다★ 위
            #   `status not in ("running", "paused")` 가드가 이미 걸러 준다.
            paused_cnt = None
            try:
                from app.engine.scheduled_strategy_engine import pause_strategies_for_instance
                paused_cnt = len(pause_strategies_for_instance(
                    db, inst.id,
                    "장 마감으로 매매 엔진 종료"
                    if stop_reason == SYSTEM_STOP_MARKET_CLOSED
                    else "서버 재시작으로 매매 엔진 실행이 사라짐",
                ))
            except Exception as exc:  # noqa: BLE001
                # 여기서 터져도 상태 정정(이 함수의 본래 일)은 반드시 끝낸다.
                # 다만 조용히 넘기면 전략이 계속 주문하는 것을 아무도 모른다.
                logger.error(
                    "[InstanceManager] 인스턴스 #%s 전략 일시정지 실패 — "
                    "★전략이 계속 주문할 수 있다★: %s", inst.id, exc,
                )
            # ★고객이 누른 정지와 구별한다★ 표시가 없으면 화면은 '중지' 만 보여
            # 주고, 고객은 자기가 껐다고 오해한 채 며칠을 보낸다.
            _mark_system_stop(
                inst, inst.status, paused_cnt, reason=stop_reason, ended_at=ended_at
            )
            inst.status = "stopped"
            stale.append(inst.id)
        if stale:
            db.commit()
            logger.warning(
                "[InstanceManager] 런타임이 없는데 DB 가 가동중이던 인스턴스 %s → stopped 로 정정",
                stale,
            )
        return stale


# 싱글톤 인스턴스
instance_manager = InstanceManager()
