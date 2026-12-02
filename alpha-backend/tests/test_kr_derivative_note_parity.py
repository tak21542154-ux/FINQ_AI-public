"""국내 선물·옵션 미리보기 거절문 — **서버·PC·폰 세 벌이 같은 말을 하는가** (2026-10-03)

★왜 이 시험이 필요했나 — 적어 두기만 한 「같아야 한다」 는 갈라지는 것을 못 잡았다★
`_kr_derivative_block_reason` 의 독스트링은 「화면 가드와 **같은 말**이어야 한다」 고
적어 두었고, `test_backtest.py` 의 `KR_DERIV_TAIL` 주석도 「**한 글자도 같아야 하는**
사유 본문」 이라고 적어 두었다. 그런데 2026-09-07 에 화면 사본 둘만 고쳐지고
(`c7f39db31`) 서버와 그 상수는 옛 말로 남았는데 **두 시험 다 초록이었다** — 서버
상수와 서버 함수만 서로 비교했기 때문이다. 그 한 달 동안 같은 고객이 같은 계좌를
두 자리에서 보며 서로 어긋난 말을 읽었다.

★이 문장이 고객에게 닿는 길 셋★
  ⒜ 백테스트 미리보기 `POST /api/backtest/simulate` → `reason` (구버전 앱 모달 본문)
  ⒝ 예약매매 미리보기 `POST /api/strategies/scheduled/preview` → `unavailable_reason`
     → **지금 배포된** PC `scheduledPreviewReason.ts` · 폰 `scheduledPreviewGate.ts`
  ⒞ 신버전 등록 폼이 버튼을 누르기 전에 띄우는 붉은 상자 — PC·폰
     `backtestPreviewScope.backtestPreviewBlockNote`
⒝ 와 ⒞ 는 **같은 화면에서 같이 보일 수 있다.** 말이 다르면 둘 중 하나가 거짓말이다.

★무엇을 재는가★ TS 두 파일을 직접 읽어 문장을 뽑고 서버 한 벌과 글자로 대조한다.
파일을 읽지 못하면(백엔드만 체크아웃한 CI) **건너뛰지 않고 실패한다** — 이 대조가
조용히 사라지는 것이 이 시험이 막으려는 바로 그 일이다.
"""
import pathlib
import re

import pytest

from app.api.routes.backtest_engine import (
    _kr_derivative_block_reason,
    _kr_derivative_order_not_sent,
)

ROOT = pathlib.Path(__file__).resolve().parents[2]
TS_COPIES = {
    "PC": ROOT / "alpha-desktop/src/lib/backtestPreviewScope.ts",
    "폰": ROOT / "alpha-mobile/src/lib/backtestPreviewScope.ts",
}

#: 주문 미전송 꼬리 — `noOrder` 가 참인 쪽. 서버도 지금 그 쪽이다.
ORDER_TAIL = (
    " — 다만 이 자산군은 지금 주문이 증권사로 전송되지 않습니다"
    "(모의투자로 켜셔도 같습니다)."
)
LABEL = "국내 선물"


def _ts_text_blob(path: pathlib.Path) -> str:
    """`backtestPreviewBlockNote` 가 이어 붙이는 **문자열 토막만** 순서대로 잇는다.

    TS 는 긴 한국어를 따옴표 토막으로 끊어 적는다. 토막 ★안의★ 공백은 문장이고
    토막 ★밖의★ 공백·`+`·들여쓰기는 코드이므로, 지우개로 밀지 않고 토막을 그대로
    뽑아 잇는다(줄 끝 공백이 어느 쪽에 들어가 있어도 같은 답이 나온다).
    주석 줄은 먼저 버린다 — 거기엔 옛 문구가 설명으로 적혀 있다.
    조건 꼬리(`noOrder ? … : …`)는 두 갈래의 토막이 나란히 실리는데, 꼬리를
    따로 세므로 그대로 두어도 된다.
    """
    src = path.read_text(encoding="utf-8")
    i = src.index("export function backtestPreviewBlockNote")
    seg = "\n".join(
        ln for ln in src[i:].split("\n") if not ln.strip().startswith("//")
    )
    lits = re.findall(r"'([^'\n]*)'|`([^`]*)`", seg)
    return "".join(single or backtick for single, backtick in lits)


class TestTheThreeCopiesSayTheSameThing:
    """세 벌이 글자로 같다."""

    def test_ts_files_exist(self):
        for who, path in TS_COPIES.items():
            assert path.exists(), f"{who} 사본이 없다 — {path}"

    @pytest.mark.parametrize("who", list(TS_COPIES))
    def test_server_sentence_is_in_the_screen_copy(self, who):
        note = _kr_derivative_block_reason("kr_futures", "")
        assert note is not None
        assert note.startswith(LABEL) and note.endswith(ORDER_TAIL)
        # 라벨(`${label}`)과 조건 꼬리(`noOrder ? … : …`)는 TS 쪽에서 식으로 갈라져
        # 있으므로 그 둘을 뺀 본문과 꼬리를 따로 센다.
        body = note[len(LABEL):-len(ORDER_TAIL)]
        blob = _ts_text_blob(TS_COPIES[who])
        assert body in blob, f"{who} 사본과 서버 본문이 갈라졌다\n서버: {body}"
        assert ORDER_TAIL in blob, f"{who} 사본과 주문 미전송 꼬리가 갈라졌다"

    def test_both_screens_are_identical_to_each_other(self):
        pc, phone = (_ts_text_blob(p) for p in TS_COPIES.values())
        note = _kr_derivative_block_reason("kr_futures", "")
        body = note[len(LABEL):-len(ORDER_TAIL)]
        assert (body in pc) == (body in phone)


class TestWhatTheSentenceMustSay:
    """꼬리가 다시 거짓이 되지 않게 ★두 사실★ 을 못 박는다."""

    @pytest.mark.parametrize("ac,sym,label", [
        ("kr_futures", "101W9000", "국내 선물"),
        ("kr_options", "201S3320", "국내 옵션"),
        ("futures", "101S3000", "국내 선물"),   # 자산군이 접혀서 온 구버전 앱
    ])
    def test_it_splits_what_works_from_what_does_not(self, ac, sym, label):
        note = _kr_derivative_block_reason(ac, sym)
        assert note.startswith(label)
        # ① 가격 진입은 등록·감시·기록이 된다 — 멀쩡한 전략을 포기시키지 않는다.
        assert "가격이하·가격이상·즉시 진입은 등록과 조건 감시·기록이 정상적으로 되고" in note
        # ② 지표 진입은 같은 까닭으로 등록이 거절된다(`986f6ccf2`).
        assert "지표 진입(RSI·MACD·이동평균·볼린저)은 같은 까닭으로 등록되지 않습니다" in note
        # ③ 주문은 증권사로 나가지 않는다(`_LIVE_ORDER_ENABLED=False`).
        assert "주문이 증권사로 전송되지 않습니다" in note

    def test_the_two_old_lies_are_gone(self):
        note = _kr_derivative_block_reason("kr_futures", "101W9000")
        assert "등록과 운용은 정상적으로 됩니다" not in note
        assert "등록과 조건 감시·기록은 정상적으로 됩니다" not in note

    def test_it_still_says_it_is_not_the_symbol(self):
        """종전 계약 — 다른 월물로 다시 눌러 보게 만들지 않는다."""
        note = _kr_derivative_block_reason("kr_futures", "101W9000")
        assert "어떤 종목코드를 넣어도" in note
        assert "종목 문제가 아니니" in note
        assert "데이터 부족" not in note

    def test_no_internal_token_leaks(self):
        for ac, sym in (("kr_futures", "101W9000"), ("kr_options", "201S3320")):
            note = _kr_derivative_block_reason(ac, sym)
            assert ac not in note
            assert "mock" not in note


class TestOrderTailFollowsTheRealSwitch:
    """꼬리의 근거는 사본이 아니라 ★어댑터의 그 스위치★ 다."""

    def test_the_switch_is_what_decides(self):
        import app.adapters.kis_derivatives_broker as deriv
        assert _kr_derivative_order_not_sent() is (not deriv._LIVE_ORDER_ENABLED)

    def test_tail_goes_quiet_when_the_switch_opens(self, monkeypatch):
        """실주문이 열리는 날 이 문장도 **같이 조용해진다**(PC 주석이 약속한 동작)."""
        import app.adapters.kis_derivatives_broker as deriv
        monkeypatch.setattr(deriv, "_LIVE_ORDER_ENABLED", True)
        note = _kr_derivative_block_reason("kr_futures", "101W9000")
        assert "주문이 증권사로 전송되지 않습니다" not in note
        assert note.endswith("등록되지 않습니다.")
        # 지표·가격 갈림은 주문 스위치와 무관하다 — 일봉이 없다는 사실은 그대로다.
        assert "지표 진입(RSI·MACD·이동평균·볼린저)은 같은 까닭으로 등록되지 않습니다" in note

    def test_unreadable_module_says_blocked(self, monkeypatch):
        """못 읽은 회는 「전송되지 않는다」 쪽이다 — 넓혀 말하지 않는다(§178)."""
        import builtins
        real = builtins.__import__

        def boom(name, *a, **kw):
            if "kis_derivatives_broker" in name:
                raise ImportError("boom")
            return real(name, *a, **kw)

        monkeypatch.setattr(builtins, "__import__", boom)
        assert _kr_derivative_order_not_sent() is True


class TestDoesNotBlockWhatWorked:
    """되던 자산군은 그대로 간다 — 이 회차는 문구만 바꿨다."""

    @pytest.mark.parametrize("ac,sym", [
        ("futures", "BTC/USDT"),
        ("spot", "ETH/USDT"),
        ("crypto", "KRW-BTC"),
        ("stock", "005930"),
        ("us_stock", "AAPL"),
    ])
    def test_other_asset_classes_get_no_reason(self, ac, sym):
        assert _kr_derivative_block_reason(ac, sym) is None
