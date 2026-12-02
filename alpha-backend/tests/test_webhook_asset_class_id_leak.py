"""웹훅 등록 거절 사유가 자산군을 내부 id 로 적지 않는다.

★결함(2026-10-02 · 소스로 셌다 · 추측 0건)★ `POST /api/webhooks` 의 자산군 정합
400 은 ★두 칸 모두★ 내부 id 를 f-string 으로 박고 있었다 ::
    「전략 자산군(us_stock)이 인스턴스 자산군(stock)과 다릅니다.」

읽는 사람이 ★100% 영문 토큰★ 을 읽었다 — 두 칸 다 「이름이 있는 값」만 올라온다:
  · `parsed.asset_class` = `ScheduledStrategyCreate` 스키마 pattern 이 일곱으로 묶는다
    (`scheduled_strategy.py:82`)
  · `inst_ac` = `TradingInstance.asset_class` · 계좌 생성·수정이 같은 일곱으로 묶는다
    (`instances.py:228` `VALID_ASSET_CLASSES`)
그리고 ★같은 화면★ 이 같은 값을 한국어로 부른다 — 등록 폼의 「종목 코드 *(…)」 칸과
웹훅 목록 줄이 `assetLabel()` 을 쓴다(`WebhookPanel.tsx:386`·`:758`·`:762`).
그 패널은 서버 `detail` 을 글자 그대로 싣는다(`:194` 「등록 실패: …」).

★판정은 한 줄도 안 바뀐다★ 거절 여부·HTTP 400·자산군 집합은 종전 그대로다.
바뀐 것은 ★자산군 이름 두 칸★ 뿐이다.

형제 경로(`POST /api/strategies/scheduled`)는 같은 문장을 `775c66fed` 에서 이미
고쳤다 — 이 파일은 ★웹훅 경로에 남아 있던 같은 결함★ 을 못박는다.
"""
import re

import pytest

from tests.test_webhook_triggers import api_ctx, _register, VALID_CONFIG  # noqa: F401
from app.services.asset_class_label import ASSET_CLASS_NAMES

#: 사유문에 **절대** 서면 안 되는 내부 id — 일곱 전부.
_IDS = tuple(ASSET_CLASS_NAMES.keys())


def _mismatch_detail(ctx, strategy_ac, inst_ac="stock"):
    """인스턴스 자산군을 `inst_ac` 로 두고 `strategy_ac` 전략을 등록 → 400 사유문."""
    if inst_ac != "stock":
        db = ctx["Session"]()
        from app.models.models import TradingInstance
        inst = db.get(TradingInstance, ctx["inst1"].id)
        inst.asset_class = inst_ac
        db.commit()
        db.close()
    cfg = dict(VALID_CONFIG, asset_class=strategy_ac)
    r = _register(ctx, config=cfg)
    assert r.status_code == 400, r.text
    return r.json()["detail"]


class TestNoInternalIdInRejection:
    @pytest.mark.parametrize("strategy_ac", [a for a in _IDS if a != "stock"])
    def test_every_mismatch_names_both_asset_classes(self, api_ctx, strategy_ac):
        """일곱 중 어느 것으로 틀려도 ★영문 토큰이 0건★ 이고 두 이름이 다 선다."""
        detail = _mismatch_detail(api_ctx, strategy_ac)

        # ⑴ 두 칸 다 한국어 이름이다.
        assert ASSET_CLASS_NAMES[strategy_ac] in detail
        assert ASSET_CLASS_NAMES["stock"] in detail

        # ⑵ 괄호 안에 내부 id 가 **한 건도** 없다.
        for tok in re.findall(r"\(([^)]*)\)", detail):
            assert tok not in _IDS, f"내부 id 가 사유문에 남았다: {tok!r} ← {detail!r}"

    def test_instance_side_is_named_too(self, api_ctx):
        """★인스턴스 칸★ 도 이름이다 — 종전에는 이쪽만 id 로 남기 쉬웠다."""
        detail = _mismatch_detail(api_ctx, "stock", inst_ac="us_stock")
        assert ASSET_CLASS_NAMES["us_stock"] in detail      # 인스턴스 = 해외주식
        assert ASSET_CLASS_NAMES["stock"] in detail          # 전략 = 국내주식
        assert "us_stock" not in detail

    def test_sentence_tail_unchanged(self, api_ctx):
        """문장의 나머지는 ★한 글자도 안 바뀐다★ (고객이 외운 문구다)."""
        detail = _mismatch_detail(api_ctx, "crypto")
        assert detail.startswith("전략 자산군(")
        assert "인스턴스 자산군(" in detail
        assert detail.endswith("과 다릅니다.")

    def test_unknown_legacy_value_is_echoed_not_invented(self, api_ctx):
        """★모르는 값은 지어내지 않는다(§178)★ 한 벌에 없는 레거시 값은 그대로 적는다.

        '기타'·'주식' 으로 뭉개면 고객이 무엇을 보고 있는지 알 수 없게 된다.
        """
        detail = _mismatch_detail(api_ctx, "stock", inst_ac="bond_kr")
        assert "bond_kr" in detail
        assert "기타" not in detail


class TestRejectionItselfUnchanged:
    def test_matching_asset_class_still_registers(self, api_ctx):
        """★고객이 잃는 것이 0건★ — 자산군이 맞으면 종전처럼 등록된다."""
        r = _register(api_ctx, config=dict(VALID_CONFIG, asset_class="stock"))
        assert r.status_code == 200, r.text
        assert r.json()["instance_id"] == api_ctx["inst1"].id

    def test_route_keeps_no_private_korean_copy(self):
        """라우트가 제 한글 사본을 갖지 않는다 — 이름 한 벌만 부른다."""
        import io
        src = io.open("app/api/routes/webhooks.py", encoding="utf-8").read()
        for name in ASSET_CLASS_NAMES.values():
            assert name not in src, f"라우트에 한글 자산군 이름 사본이 생겼다: {name}"
