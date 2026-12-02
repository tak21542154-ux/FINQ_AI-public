# -*- coding: utf-8 -*-
"""계좌를 «멈추라» 는 서버 안내가 두 기기에 실재하는 버튼 이름을 적는가.

★고객이 겪던 일(2026-09-20 · BACKLOG ᵈʳᵛ-o¹)★ 가동중인 계좌의 자산군을 바꾸려다
거절당하거나(400), 계좌를 지우려다 「멈췄는지 확인하지 못했습니다」로 막히면(409)
서버가 **[정지] 를 누르라**고 적어 보냈다. 그런데 계좌를 멈추는 버튼에 실제로 적힌
글자는 PC `⏹ 중지`(`UnifiedDashboard.tsx`) · 폰 `중지`(`app/(tabs)/instances.tsx`) 다 —
«정지» 라고 적힌 계좌 버튼은 **두 기기 어디에도 없다.** 고객은 안내가 가리키는
이름을 화면에서 찾지 못한 채 계좌를 멈추지도, 지우지도 못했다.

★스나이퍼 화면은 다르다★ 봇을 멈추는 버튼은 PC `⏹ 정지` · 폰 `봇 정지` 라
`SNIPER_STOP_FAILED_REASON` 의 「[정지]」는 **맞는 이름**이다 — 여기서 재지 않는다.
"""
import re

from app.engine import scheduler as sch
from app.api.routes import instances as instances_route
from app.services import instance_manager as im

#: 계좌 버튼에 없는 글자. 이 이름으로 적으면 고객이 화면에서 못 찾는다.
ABSENT_ACCOUNT_STOP_LABEL = "[정지]"


def _customer_stop_notices() -> dict:
    """계좌를 멈추라고 말하며 고객에게 그대로 나가는 문장들."""
    return {
        # 400 — 가동중 계좌의 자산군 변경 거절(`instances.py` `_update_instance`).
        "asset_class_running": instances_route.ASSET_CLASS_RUNNING_DETAIL.format(
            current="kr_stock", wanted="crypto"
        ),
        # 409 — 멈췄는지 모르는 계좌의 삭제 거절(`instances.py` `delete_instance`).
        "delete_stop_unknown": im.DELETE_STOP_UNKNOWN_REASON,
    }


def test_계좌_안내는_화면에_없는_이름을_적지_않는다():
    for name, text in _customer_stop_notices().items():
        assert ABSENT_ACCOUNT_STOP_LABEL not in text, (
            f"{name}: 계좌 버튼에 없는 이름 {ABSENT_ACCOUNT_STOP_LABEL} 을 적는다 — "
            "PC 는 `⏹ 중지`, 폰은 `중지` 라 고객이 그 이름을 못 찾는다"
        )


def test_계좌_안내는_두_기기에_다_있는_이름을_적는다():
    for name, text in _customer_stop_notices().items():
        assert sch.STOP_BUTTON in text, f"{name}: 누를 버튼 이름이 빠졌다"


def test_멈춤_버튼_이름_상수는_기기별_장식을_담지_않는다():
    # `⏹`·`⏸` 는 PC 버튼에만 있다. 서버 상수에 들어가면 다시 새 나간다.
    assert not re.search(r"[▶⏹⏸■●]", sch.STOP_BUTTON)
    assert "중지" in sch.STOP_BUTTON
    assert "정지" not in sch.STOP_BUTTON


def test_스나이퍼_안내는_그대로_정지를_쓴다():
    """봇 버튼은 PC `⏹ 정지` · 폰 `봇 정지` 라 이름이 맞다 — 같이 바꾸지 않는다."""
    assert "[정지]" in im.SNIPER_STOP_FAILED_REASON


# ── 버튼 이름은 맞았지만 «그 버튼이 있는 화면» 이름이 틀렸다(2026-10-01) ──────────
#
# 위 세 시험은 **버튼**만 쟀다. 그래서 `SNIPER_STOP_FAILED_REASON` 이
# 「스나이퍼 화면에서 [정지]」라고 적는 것을 아무도 못 잡았다 — 「[정지]」는 맞는데
# 「스나이퍼」는 ★두 기기 어디에도 렌더되지 않는 글자★ 다. 돈이 계속 나가는 갈래라
# 고객이 그 화면을 못 찾으면 봇을 못 멈춘다.
#
# 두 클라이언트가 제 기기 이름을 들고 있는 자리(글자를 여기 옮겨 적어 맞댄다) ::
#   · PC `alpha-desktop/src/lib/instanceSniperHalt.ts` `SNIPER_SCREEN_NAME`
#   · 폰 `alpha-mobile/src/lib/instanceSniperHalt.ts` `SNIPER_SCREEN_NAME`

#: 두 기기 **어디에도** 렌더되지 않는 이름.
ABSENT_SNIPER_SCREEN_NAME = "스나이퍼"

#: 두 기기가 실제로 그리는 글자 — 서버 문장은 이것만 적어야 한다.
SNIPER_SCREEN_RENDERED_NAMES = (
    "SNIPER 시그널",   # PC 탭줄(TradingScreen) · 폰 시스템 탭 카드/화면 머리글
    "WILD_SNIPER",     # PC 그 탭 안 패널 제목(WildSniperPanel)
    "시스템",          # 폰에서 그 화면으로 들어가는 탭(SYSTEM_TAB_LABEL)
)


def test_스나이퍼_안내는_화면에_없는_이름을_적지_않는다():
    assert ABSENT_SNIPER_SCREEN_NAME not in im.SNIPER_SCREEN_PLACE, (
        f"{ABSENT_SNIPER_SCREEN_NAME} 은 PC·폰 어디에도 렌더되지 않는다 — "
        "고객이 그 화면을 못 찾아 봇을 못 멈춘다"
    )
    assert ABSENT_SNIPER_SCREEN_NAME not in im.SNIPER_STOP_FAILED_REASON


def test_스나이퍼_안내는_두_기기의_실재하는_이름을_적는다():
    for name in SNIPER_SCREEN_RENDERED_NAMES:
        assert name in im.SNIPER_SCREEN_PLACE, f"{name} 이 빠졌다 — 한 기기가 길을 잃는다"
    assert im.SNIPER_SCREEN_PLACE in im.SNIPER_STOP_FAILED_REASON


def test_스나이퍼_화면_이름은_한_벌이다():
    """사유 문장이 자기 리터럴로 또 적지 않는다 — 두 벌이면 한쪽만 낡는다."""
    assert im.SNIPER_STOP_FAILED_REASON.count("SNIPER 시그널") == 1
