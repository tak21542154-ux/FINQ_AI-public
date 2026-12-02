"""텔레그램 봇이 「가서 누르라」고 짚는 앱 화면 이름이 **그 기기에 실재하는가**.

★왜 있나(2026-09-20 · 조각 ᵈʳᵛ-p²)★ 텔레그램 말풍선은 **PC 고객에게도 폰 고객에게도
똑같이** 간다 — 봇은 상대가 어느 기기를 쓰는지 모른다. 그런데 이 파일이 짚던 두
이름은 **폰에만** 있었다.

⑴ 「설정 → 텔레그램」 — 미등록 안내다. 폰에는 실재하지만 PC 의 [⚙ 설정] 은
   «화면 배치 · 접근성» 창(`LayoutModal`)이라 그 안에 「텔레그램」 이 0건이다.
   PC 에서 연동하는 자리는 상단 타이틀바 [👤 마이페이지] → [✈ 텔레그램 알림 설정] 이다.
   이 안내는 **아직 연동을 못 끝낸** 사람에게만 가므로, PC 고객은 시킨 대로 [⚙ 설정] 을
   열었다가 코드를 못 받고 봇 전체(잔고·수익·예약·긴급정지)에 영영 못 닿았다.
⑵ 「라이브 신호」 — `/신호` 의 답이다. 폰 `(tabs)/system.tsx` 한 곳뿐이고 **PC 소스
   전체에 0건**이다. PC 고객은 없는 메뉴를 뒤졌다.

`ᵈʳᵛ-n²`·`ᵈʳᵛ-o`·`ᵈʳᵛ-p`·`ᵈʳᵛ-q¹` 이 못 박은 규약 — **화면에 없는 이름을 대지
않는다, 한 기기에만 있으면 어느 기기인지 밝힌다** — 을 텔레그램 말풍선에도 건다.
"""

from __future__ import annotations

import io
import pathlib
import re

from app.services.telegram_chatbot import (
    LIVE_SIGNAL_PLACE,
    TELEGRAM_LINK_PLACE,
    _try_consume_link_code,
    handle_command,
)
from app.services.scheduled_place import SCHEDULED_PLACE

_ROOT = pathlib.Path(__file__).resolve().parents[2]
_PC = _ROOT / "alpha-desktop/src"
_PHONE = _ROOT / "alpha-mobile"
#: 폰이 그 줄에 그릴 글자를 **한 곳에서만** 적어 두는 파일(조각 `ᵈʳᵛ-o¹ᵇ⁷`).
_PHONE_GUIDE = _PHONE / "src/lib/telegramLinkGuide.ts"


def _read(path: pathlib.Path) -> str:
    return io.open(path, encoding="utf-8").read()


def _phone_row_label() -> str:
    """폰 설정 화면의 그 줄에 **실제로 그려지는 글자**를 상수 한 벌에서 조립한다.

    ★왜 날글자를 안 찾는가(2026-09-27 · 조각 ᵍᵃᵗᵉ-ᵗᵍˢᶜʳⁿ)★ 여태 이 시험은
    `label="텔레그램 연동 (6자리 코드)"` 라는 **날글자**를 `app/settings.tsx` 에서
    찾았다. 그런데 그 줄은 `label={TELEGRAM_LINK_ROW_LABEL}` 로 바뀌었다 —
    **글자는 한 자도 안 바뀌었고 자리도 그대로인데** 시험만 빨갛게 됐다(고객이
    겪는 일은 0건 달라지지 않았다). 반대로 진짜 위험한 회 — 누가 저 상수를
    「텔레그램 계정 연결」로 **개명**하는 회 — 는 날글자 찾기로는 잡히지도 않는다
    (봇 말풍선은 옛 이름을 그대로 외치고, 고객은 없는 줄을 찾는다).
    그래서 **상수를 풀어서** 실제 글자를 만들고, 봇이 외치는 이름과 맞춰 본다.
    """
    src = _read(_PHONE_GUIDE)
    title = re.search(r"TELEGRAM_LINK_SCREEN_TITLE\s*=\s*'([^']*)'", src)
    row = re.search(r"TELEGRAM_LINK_ROW_LABEL\s*=\s*`([^`]*)`", src)
    assert title is not None and row is not None, (
        f"{_PHONE_GUIDE.name} 의 상수 한 벌이 기대한 꼴이 아니다 — 꼴이 바뀌었으면 "
        "이 해석기를 먼저 맞춰라(시험을 지워서 닫지 마라)."
    )
    return row.group(1).replace("${TELEGRAM_LINK_SCREEN_TITLE}", title.group(1))


def _pc_sources() -> list[pathlib.Path]:
    return [p for p in _PC.rglob("*.ts*") if ".test." not in p.name]


# ── ⑴ 연동 안내 ──────────────────────────────────────────────────────────


def test_연동_안내는_두_기기의_길을_모두_적는다():
    """폰만 적고 끝내지 않는다 — PC 고객도 같은 말풍선을 받는다."""
    assert "폰 앱 [설정] → [텔레그램 연동 (6자리 코드)]" in TELEGRAM_LINK_PLACE
    assert "PC 프로그램 상단 타이틀바 [👤 마이페이지] → [✈ 텔레그램 알림 설정]" in (
        TELEGRAM_LINK_PLACE
    )
    # 기기를 안 밝힌 채 «가라»고 시키던 옛 꼴은 0건이다.
    assert "앱의 [설정 → 텔레그램]" not in TELEGRAM_LINK_PLACE


def test_연동_안내가_가리키는_두_자리가_실제로_있다():
    """폰 홈 → [설정] → [텔레그램 연동 …] · PC 타이틀바 → 마이페이지 → 텔레그램."""
    assert 'label="설정"' in _read(_PHONE / "app/(tabs)/index.tsx")
    # 그 줄이 **정말 서 있는가**(자리) — 화면은 상수 한 벌을 그린다.
    assert "label={TELEGRAM_LINK_ROW_LABEL}" in _read(_PHONE / "app/settings.tsx")
    # 그 줄에 **그려지는 글자**가 봇이 외치는 이름과 같은가(이름).
    assert f"[{_phone_row_label()}]" in TELEGRAM_LINK_PLACE
    assert "👤 마이페이지" in _read(_PC / "components/TitleBar.tsx")
    assert "✈ 텔레그램 알림 설정" in _read(_PC / "components/modals/MyPageModal.tsx")


def test_PC_의_설정창에는_텔레그램이_없다():
    """이 시험이 지키는 전제 자체를 못 박는다 — 생기면 여기서 알린다.

    PC [⚙ 설정] 은 `LayoutModal`(화면 배치 · 접근성)이다. 거기에 텔레그램 연동이
    생기면 안내를 그쪽으로 줄여도 되므로, 그때 이 시험이 먼저 깨져야 한다.
    """
    assert "텔레그램" not in _read(_PC / "components/modals/LayoutModal.tsx")


# ── ⑵ 라이브 신호 ────────────────────────────────────────────────────────


def test_라이브_신호는_폰에만_있다고_밝힌다():
    assert "폰 앱 [시스템] 탭 → [라이브 신호]" in LIVE_SIGNAL_PLACE
    assert "PC 프로그램에는 이 메뉴가 없습니다" in LIVE_SIGNAL_PLACE


def test_신호_명령의_답이_그_자리를_쓴다():
    reply = handle_command(None, object(), "/신호")
    assert LIVE_SIGNAL_PLACE in reply
    assert "앱의 [라이브 신호] 메뉴" not in reply


def test_라이브_신호가_폰에_실재하고_PC_에는_0건이다():
    assert 'title="라이브 신호"' in _read(_PHONE / "app/(tabs)/system.tsx")
    assert [p.name for p in _pc_sources() if "라이브 신호" in _read(p)] == []


# ── ⑷ 「예약 매매」 — 이름은 맞았고 ★찾아가는 길이 틀렸다★ ──────────────────
#
# ★여기 적혀 있던 결론이 낡은 것이었다(2026-10-01 · 조각 ᵈʳᵛ-ˢᶜʰᵈᵖˡᶜ)★ 2026-09-20
# 에 이 자리에는 「예약 매매는 PC·폰 양쪽에 실재한다 — 쟀고, 결함이 아니다」 라고
# 적혀 있었다. 그때 센 것은 **그 이름이 있는가** 였고 그 답은 맞았다. 그러나 폰에서
# 그것은 **탭이 아니다** — 하단 탭은 「홈 · 시스템 · 계좌 · 정보 · 시세」 다섯뿐이고
# `scheduled` 는 `href: null` 이라 탭바에 안 뜬다. 그 한 걸음은 사흘 뒤 폰 쪽에서야
# 측정됐고(`scheduledResumeGuide.SCHEDULED_WHERE`), 서버 문장만 「메뉴」 라고 남았다.


def test_예약_매매가_가리키는_자리가_두_기기의_길을_적는다():
    """이름 하나로 끝내지 않는다 — 폰에는 그 이름의 탭이 없다."""
    assert "「예약 매매」" in SCHEDULED_PLACE
    assert "PC 프로그램은 탭" in SCHEDULED_PLACE
    assert "폰 앱은 「시스템」 탭 안" in SCHEDULED_PLACE
    # 기기를 안 밝힌 채 «메뉴» 라고만 하던 옛 꼴은 0건이다.
    assert "[예약 매매] 메뉴" not in SCHEDULED_PLACE


#: `/예약` 의 «진행 중 0건» 갈래만 타는 최소 대역(같은 꼴이 `test_telegram_chatbot.py`
#: 에 이미 있다 — 그 파일은 조건 문구를, 이 파일은 «가리키는 자리» 를 지킨다).
class _NoRowsQuery:
    def filter(self, *a, **k):
        return self

    def order_by(self, *a, **k):
        return self

    def limit(self, *a, **k):
        return self

    def all(self):
        return []


class _NoRowsDb:
    def query(self, *a, **k):
        return _NoRowsQuery()


class _Me:
    id = 1


def _no_scheduled_reply() -> str:
    return handle_command(db=_NoRowsDb(), user=_Me(), text="/예약")  # type: ignore


def test_예약_명령의_답이_그_자리를_쓴다():
    """`/예약` 의 «진행 중 0건» 답이 등록할 자리를 제대로 짚는다."""
    reply = _no_scheduled_reply()
    assert SCHEDULED_PLACE in reply
    assert "앱의 [예약 매매] 메뉴" not in reply


def test_예약_매매_라는_이름은_두_기기에_실재한다():
    """이름 자체는 09-20 에 잰 그대로다 — 지어낸 글자가 아니다."""
    assert "'예약 매매'" in _read(_PC / "screens/TradingScreen.tsx")
    assert "SCHEDULED_SCREEN_TITLE = '예약 매매'" in _read(
        _PHONE / "src/lib/scheduledResumeGuide.ts"
    )


def test_폰_하단_탭에는_예약_매매가_없다():
    """이 조각의 근거 자체를 못 박는다 — 탭이 생기면 여기서 먼저 알린다."""
    layout = _read(_PHONE / "app/(tabs)/_layout.tsx")
    assert 'name="scheduled" options={{ href: null }}' in layout
    # 탭바에 **그려지는 글자**는 `title:` 뿐이다 — 주석은 화면에 안 나온다.
    titles = re.findall(r"title:\s*(?:'([^']*)'|([A-Za-z_]+))", layout)
    drawn = [a or b for a, b in titles]
    assert drawn == ["홈", "SYSTEM_TAB_LABEL", "계좌", "INFO_TAB_LABEL", "시세"], drawn
    assert not [t for t in drawn if "예약" in t]
    # 들어가는 길은 「시스템」 탭 안의 카드다.
    assert "title={SCHEDULED_SCREEN_TITLE}" in _read(
        _PHONE / "app/(tabs)/system.tsx"
    )


def test_상수에_기기별_장식을_섞어_짓지_않는다():
    """폰 행 이름은 `label` 그대로다 — 아이콘(⚙️)은 별도 prop 이라 글자가 아니다."""
    assert "[⚙️ 설정]" not in TELEGRAM_LINK_PLACE


# ── ⑶ 코드가 틀렸을 때의 답도 «같은 자리» 를 짚는다 ──────────────────────
#
# ★2026-09-20 · 조각 ᵈʳᵛ-p³★ 위 ⑴ 이 고친 것은 «미등록» 갈래뿐이었고, **같은 파일의
# «코드 만료·오타» 갈래**는 `[텔레그램 연결]` 이라는 두 기기 어디에도 없는 이름을
# 그대로 짚고 있었다. 이 갈래는 «연동을 하다가 실패한» 사람에게만 가므로 ⑴ 보다
# 오히려 더 급했다.


def test_코드가_틀렸을_때의_답이_두_기기의_길을_적는다():
    reply = _try_consume_link_code(None, "999999", "000000")
    assert reply is not None
    assert "유효하지 않거나 만료된 코드" in reply
    assert TELEGRAM_LINK_PLACE in reply
    # 두 기기 어디에도 없던 옛 이름은 0건이다.
    assert "[텔레그램 연결]" not in reply


def test_코드_꼴이_아니면_이_갈래를_안_탄다():
    """일반 명령이 연동 안내로 새지 않는다(이 시험이 지키는 전제)."""
    assert _try_consume_link_code(None, "000000", "/잔고") is None


def test_텔레그램_연결_이라는_버튼은_두_기기_어디에도_없다():
    """이 조각의 근거 자체를 못 박는다 — 그런 버튼이 생기면 여기서 먼저 알린다."""
    assert [p.name for p in _pc_sources() if "'텔레그램 연결'" in _read(p)] == []
    phone = [
        p
        for p in (_PHONE / "app").rglob("*.tsx")
        if "텔레그램 연결" in _read(p)
    ]
    assert phone == []
