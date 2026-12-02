"""텔레그램 [예] 등록이 「목표선 › 보유수량」(절반익절)을 싣는지.

★왜 이 파일이 생겼나 — 같은 창의 ⟪두 [예]⟫ 가 다른 전략을 만들었다★
「AI 이미지 전략등록(배치)」 의 인앱 [예] 는 2026-10-09 부터 `half_sell_pct` 를
싣는데(`alpha-desktop/src/lib/envHalfSellEntry.ts`), 같은 창 아래 [텔레그램 발송]
의 [예] 는 백엔드가 등록하고 그 사슬에 그 칸이 ★0건★ 이었다. 엔진은
`if strategy.half_sell_pct and …` 라 `None` 이면 절반매도 판정을 아예 하지 않는다
⟹ 환경설정에 「보유수량 50%」 를 둔 고객이 텔레그램으로 등록한 전략은 목표선에서
★전량이 팔렸다★(조각 `ᵈʳᵛ-ʰˢᵗᵉˡᵉᵍ`).

여기서 못박는 것:
  · 보유수량 100(기본값)·없음·깨진 값 → `None` ⟹ ★종전과 똑같은 전량 청산★
    (회귀 방지 — 설정을 안 올린 고객의 전략이 한 글자도 안 바뀐다).
  · 100 미만 → 그 등록이 ⟪실제로 싣는 목표선⟫ 이 트리거다(설정의 원값이 아니다).
  · 서버가 거절할 범위(`ge=0.1, le=100`) 밖이면 깎지 않고 ★조용히 뺀다★.
  · 값을 읽는 쪽은 ⟪발송자⟫ 가 아니라 ⟪등록하는 그 회원⟫ 이다 — 등록 함수가
    `uid` 로 묻는다(운영자가 전체·세그먼트로 쏘는 배치라 섞이면 고객이 고른 적
    없는 방식으로 판다).
"""
import json

import pytest

from app.services import proposal_half_sell as phs


# ── 보유수량 읽기 — PC `envHoldQtyPct` 와 같은 식 ─────────────────────────────

@pytest.mark.parametrize("data", [None, {}, {"holdQtyPct": None}, {"holdQtyPct": ""},
                                  {"holdQtyPct": "  "}, {"holdQtyPct": "반"},
                                  {"holdQtyPct": 0}, {"holdQtyPct": "0"}])
def test_missing_or_broken_reads_as_full(data):
    """없음·빈칸·숫자아님·0 은 ★100(전량)★ — PC 폼의 `Number(holdQty) || 100` 과 같다."""
    assert phs.settings_hold_qty_pct(data) == 100.0


@pytest.mark.parametrize("raw,want", [("100", 100.0), ("75", 75.0), ("50", 50.0),
                                      ("25", 25.0), (50, 50.0), (50.0, 50.0)])
def test_select_four_values(raw, want):
    """PC select 의 네 값(`100|75|50|25`)을 문자열·숫자 둘 다로 읽는다."""
    assert phs.settings_hold_qty_pct({"holdQtyPct": raw}) == want


# ── 적용 여부 — PC `envHalfSellApplies` 와 같은 판정 ──────────────────────────

@pytest.mark.parametrize("raw", ["25", "50", "75"])
def test_applies_under_100(raw):
    assert phs.settings_half_sell_applies({"holdQtyPct": raw}) is True


@pytest.mark.parametrize("data", [None, {}, {"holdQtyPct": "100"}, {"holdQtyPct": "0"}])
def test_not_applies_when_full_or_absent(data):
    assert phs.settings_half_sell_applies(data) is False


def test_auto_hold_line_turns_it_off():
    """「자동보유선」 이면 백엔드 자동보유선이 절반매도를 대신한다 — 폼과 같은 규약."""
    assert phs.settings_half_sell_applies(
        {"holdQtyPct": "50", "holdLineMode": "자동보유선"}
    ) is False


# ── 싣는 값 — 트리거는 ⟪그 등록이 싣는 목표선⟫ 이다 ─────────────────────────

def test_trigger_is_the_sent_take_profit_not_the_setting():
    """설정은 50% 인데 목표선이 7% 면 트리거는 ★7★ 이다(화면이 적은 그 선)."""
    assert phs.proposal_half_sell_pct({"holdQtyPct": "50"}, 7.0) == 7.0


@pytest.mark.parametrize("tp", [None, "", "삼", float("nan"), float("inf")])
def test_unusable_take_profit_drops_it(tp):
    assert phs.proposal_half_sell_pct({"holdQtyPct": "50"}, tp) is None


@pytest.mark.parametrize("tp", [0.0, 0.05, 100.1, 1000.0, -3.0])
def test_out_of_server_range_is_dropped_not_clamped(tp):
    """서버가 거절할 값을 만들지 않는다 — 깎아서 싣으면 화면과 다른 전략이 등록된다."""
    assert phs.proposal_half_sell_pct({"holdQtyPct": "50"}, tp) is None


@pytest.mark.parametrize("tp", [0.1, 3.0, 100.0])
def test_in_range_boundaries_are_sent(tp):
    assert phs.proposal_half_sell_pct({"holdQtyPct": "25"}, tp) == tp


def test_full_hold_qty_sends_nothing():
    """★회귀 방지★ 기본값(100)인 고객의 등록은 종전 그대로 `half_sell_pct=None` 이다."""
    assert phs.proposal_half_sell_pct({"holdQtyPct": "100"}, 3.0) is None
    assert phs.proposal_half_sell_pct({}, 3.0) is None


def test_server_range_copy_matches_route():
    """범위는 `api/routes/scheduled_strategy.py` 의 `ge=0.1, le=100` 사본이다."""
    import re
    from pathlib import Path

    src = Path(__file__).resolve().parents[1] / "app/api/routes/scheduled_strategy.py"
    text = src.read_text(encoding="utf-8")
    m = re.search(r"half_sell_pct:\s*Optional\[float\]\s*=\s*Field\(default=None,\s*"
                  r"ge=([0-9.]+),\s*le=([0-9.]+)\)", text)
    assert m, "라우트의 half_sell_pct 범위를 못 찾았다 — 사본이 갈라졌는지 확인하라"
    assert float(m.group(1)) == phs.HALF_SELL_MIN_PCT
    assert float(m.group(2)) == phs.HALF_SELL_MAX_PCT


# ── 누구의 값인가 — ⟪등록하는 회원⟫ 이다 ────────────────────────────────────

class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows
        self._uid = None

    def filter(self, crit):
        # `UserSettings.user_id == uid` 의 우변만 꺼낸다(SQLAlchemy 표현식).
        self._uid = crit.right.value
        return self

    def first(self):
        return self._rows.get(self._uid)


class _FakeRow:
    def __init__(self, data):
        self.data = data


class _FakeDB:
    def __init__(self, rows):
        self._rows = rows
        self.asked = []

    def query(self, _model):
        return _FakeQuery(self._rows)


def test_reads_the_registering_member_not_the_sender():
    """운영자(1)가 쏜 배치를 회원(2)이 누르면 ★회원의 값★ 이 실린다."""
    db = _FakeDB({
        1: _FakeRow(json.dumps({"holdQtyPct": "100"})),   # 발송자 — 전량
        2: _FakeRow(json.dumps({"holdQtyPct": "50"})),    # 누르는 사람 — 절반
    })
    assert phs.user_proposal_half_sell_pct(db, 2, 4.0) == 4.0
    assert phs.user_proposal_half_sell_pct(db, 1, 4.0) is None


def test_member_without_settings_keeps_today_behavior():
    """PC 를 한 번도 안 켠 회원은 서버에 칸이 없다 ⟹ 종전과 같은 전량 청산."""
    db = _FakeDB({})
    assert phs.user_proposal_half_sell_pct(db, 9, 4.0) is None


def test_dict_blob_and_broken_json_do_not_break_registration():
    db = _FakeDB({3: _FakeRow({"holdQtyPct": "25"}), 4: _FakeRow("{깨진")})
    assert phs.user_proposal_half_sell_pct(db, 3, 4.0) == 4.0
    assert phs.user_proposal_half_sell_pct(db, 4, 4.0) is None  # 등록을 막지 않는다


def test_no_user_id_reads_nothing():
    assert phs.user_proposal_half_sell_pct(_FakeDB({}), None, 4.0) is None


# ── 배선 — 등록 함수가 실제로 그 칸을 싣는가(소스로 센다) ───────────────────

def test_register_from_proposal_sends_the_field():
    from pathlib import Path

    src = (Path(__file__).resolve().parents[1]
           / "app/services/strategy_proposal_bot.py").read_text(encoding="utf-8")
    # ⟪등록하는 회원(uid)⟫ 의 설정으로 묻는다 — 발송자가 아니다.
    assert "half_sell = user_proposal_half_sell_pct(db, uid, tp)" in src
    # 그 값이 ScheduledStrategy 에 실린다.
    assert "half_sell_pct=half_sell," in src


def test_single_proposal_shares_the_same_registration():
    """★㊁ 단건 제안(`/api/ai/telegram-propose`)도 같이 고쳐진다 — 세어 적는다(§178)★

    단건 [예] 콜백도 배치와 ⟪같은 `register_from_proposal`⟫ 을 탄다. 그래서
    등록 함수 한 자리를 고치면 두 경로가 같이 보유수량을 싣는다 — 따로 고칠 자리는
    0곳이다. 이 시험은 그 사실이 조용히 갈라지는 날 빨개진다.
    """
    import re
    from pathlib import Path

    src = (Path(__file__).resolve().parents[1]
           / "app/services/strategy_proposal_bot.py").read_text(encoding="utf-8")
    # 등록 함수는 하나다(배치는 이것을 종목마다 부른다).
    assert len(re.findall(r"^def register_from_proposal\(", src, re.M)) == 1
    # `half_sell_pct=` 를 싣는 자리도 하나다 — 두 벌로 갈라져 있지 않다.
    assert src.count("half_sell_pct=half_sell,") == 1
    # ScheduledStrategy 를 직접 만드는 자리가 이 파일에 둘이면 한쪽이 빠질 수 있다.
    assert src.count("strategy = ScheduledStrategy(") == 1
