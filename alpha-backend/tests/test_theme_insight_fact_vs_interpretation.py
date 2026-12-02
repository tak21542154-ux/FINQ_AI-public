"""테마 AI 분석 사유 — [사실]/[해석] 구분 회귀.

★왜★ `_data_insight()` 요약이 "전일 대비 +2.10% 강세입니다 … 상승을 A(+9.00%) 등이
주도하고 있습니다" 처럼 **크롤링에서 그대로 읽은 값**과 **우리가 붙인 이름**('강세',
'주도주')을 한 문장에 같은 톤으로 섞어 내보내고 있었다. '주도' 는 인과 주장인데
우리가 가진 것은 등락률 순위뿐이다.

라벨 한 벌은 `ai_insights` 것을 그대로 쓴다(두 벌로 두면 조용히 갈린다).
"""
from app.api.routes.ai_insights import _FACT, _INTERP
from app.api.routes.market import _data_insight
from app.schemas.schemas import ThemeDetailResponse, ThemeStock


def _stock(code: str, name: str, pct: float, price: int = 10_000, volume: int = 1_000) -> ThemeStock:
    return ThemeStock(code=code, name=name, price=price, change_pct=pct, volume=volume)


def _detail(pct: float, stocks) -> ThemeDetailResponse:
    return ThemeDetailResponse(no=7, name="2차전지", change_pct=pct, stocks=stocks)


def _up_theme() -> ThemeDetailResponse:
    return _detail(
        2.10,
        [
            _stock("000001", "에이", 9.0, 50_000, 1_200_000),
            _stock("000002", "비", 3.5),
            _stock("000003", "씨", 1.2),
            _stock("000004", "디", -2.0),
        ],
    )


# ── 사실 블록 ────────────────────────────────────────────────────────────────

def test_summary_starts_with_fact_label():
    out = _data_insight(_up_theme())
    assert out.summary.startswith(_FACT)


def test_measured_numbers_are_in_the_fact_block():
    """등락률·종목 수·상승/하락 수는 크롤링값 그대로 — 사실 블록 안에 있어야 한다."""
    out = _data_insight(_up_theme())
    fact_block = out.summary.split(_INTERP)[0]
    assert "+2.10%" in fact_block
    assert "소속 4개 종목" in fact_block
    assert "상승 3" in fact_block and "하락 1" in fact_block


def test_leader_names_are_facts_but_the_word_leading_is_not():
    """종목명·등락률은 사실, '주도' 라는 판단은 해석 블록으로."""
    out = _data_insight(_up_theme())
    fact_block, interp_block = out.summary.split(_INTERP)
    assert "에이(+9.00%)" in fact_block
    assert "주도" not in fact_block
    assert "주도" in interp_block


# ── 해석 블록 ────────────────────────────────────────────────────────────────

def test_summary_has_interpretation_label():
    out = _data_insight(_up_theme())
    assert _INTERP in out.summary


def test_trend_word_is_interpretation_not_fact():
    """'강세/약세/보합' 은 등락률에 우리가 붙인 이름이다."""
    for pct, word in ((2.10, "강세"), (-2.10, "약세"), (0.0, "보합")):
        out = _data_insight(_detail(pct, [_stock("000001", "에이", pct)]))
        fact_block, interp_block = out.summary.split(_INTERP)
        assert word not in fact_block, f"{word} 가 사실 블록에 있다"
        assert word in interp_block


def test_causation_is_disclaimed():
    """등락률 순위로 인과를 확인한 적이 없다는 것을 화면이 말해야 한다."""
    out = _data_insight(_up_theme())
    assert "인과를 확인한 것은 아닙니다" in out.summary


def test_no_leaders_case_is_labeled_too():
    out = _data_insight(_detail(-1.5, [_stock("000004", "디", -2.0)]))
    assert out.summary.startswith(_FACT)
    assert _INTERP in out.summary
    assert "주도주는 없다고 봤습니다" in out.summary


# ── reasons 불릿 ─────────────────────────────────────────────────────────────

def test_every_reason_is_labeled():
    out = _data_insight(_up_theme())
    assert out.reasons
    for r in out.reasons:
        assert r.startswith(_FACT) or r.startswith(_INTERP), r


def test_mixed_reason_carries_both_labels_not_one():
    """★섞인 줄을 라벨 하나로 덮지 않는다★ — 이 조각이 없애려는 결함 그 자체다."""
    out = _data_insight(_up_theme())
    trend_reason = next(r for r in out.reasons if "테마 등락률" in r)
    assert trend_reason.startswith(_FACT)
    assert _INTERP in trend_reason
    assert trend_reason.index(_FACT) < trend_reason.index("강세")

    leader_reason = next(r for r in out.reasons if "등락률 상위:" in r)
    assert leader_reason.startswith(_FACT)
    assert _INTERP in leader_reason


def test_pure_count_reason_has_no_interpretation_label():
    """산수만 한 줄에 [해석] 을 달면 사실까지 덜 믿게 된다."""
    out = _data_insight(_up_theme())
    counts = next(r for r in out.reasons if "상승 3종목" in r)
    assert counts.startswith(_FACT)
    assert _INTERP not in counts


def test_volume_reason_is_fact_only():
    out = _data_insight(_up_theme())
    vol = next(r for r in out.reasons if "거래량 상위" in r)
    assert vol.startswith(_FACT)
    assert _INTERP not in vol


# ── 없는 값에는 라벨도 안 붙인다 ──────────────────────────────────────────────

def test_empty_theme_stays_empty():
    """데이터가 없으면 빈 분석 그대로 — 라벨만 늘리지 않는다(§178)."""
    out = _data_insight(_detail(0.0, []))
    assert out.summary == ""
    assert out.reasons == []
    assert out.source == "data"


# ── 되던 말을 뺏지 않았다 ────────────────────────────────────────────────────

def test_existing_numbers_are_unchanged():
    """라벨과 근거만 얹었다 — 숫자 표기는 한 글자도 안 바뀐다."""
    out = _data_insight(_up_theme())
    assert "+2.10%" in out.summary
    assert "1,000,000" not in out.summary  # 요약에 거래량을 새로 넣지 않았다
    vol = next(r for r in out.reasons if "거래량 상위" in r)
    assert "1,200,000주" in vol
    assert out.source == "data"


# ── 컴플라이언스 ─────────────────────────────────────────────────────────────

def test_no_prescriptive_wording():
    """매수/매도 권유·목표가·수익 예측 표현 0건(CLAUDE.md 금지)."""
    out = _data_insight(_up_theme())
    text = out.summary + " " + " ".join(out.reasons)
    for banned in ("매수", "매도", "목표가", "수익률 전망", "추천", "자동매매", "수익 보장"):
        assert banned not in text, banned
