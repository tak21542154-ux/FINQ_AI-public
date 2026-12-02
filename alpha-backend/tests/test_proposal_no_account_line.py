"""단건·배치 제안 머리줄이 «계좌가 하나도 없다» 를 그대로 말하는가 (조각 ⓐ-3ᵖ³²).

★왜 있나 — 2026-09-07 실측★ 종전에는 계좌를 못 잡으면 언제나
「[예] 를 누를 때 **기본 계좌로 정해집니다**」였다. 그런데 고객에게
`TradingInstance` 가 한 행도 없으면 [예] 는 `register_from_proposal` 에서
「등록할 활성 인스턴스가 없습니다」로 거절된다 — 있지도 않은 «기본 계좌»를
약속하는 줄이었다(§178).

여기서 못 박는 것은 셋이다:
  · 계좌가 0개일 때(`has_account=False`)만 새 문구가 나간다.
  · 이름 조회만 실패한 경우(`has_account=True`)는 종전 문구 그대로다.
  · 안 알려 준 호출부(`None`)는 동작이 한 글자도 안 바뀐다.
"""

from app.services import strategy_proposal_bot as bot


KR = {"code": "005930", "name": "삼성전자"}


class TestNoAccountLine:
    def test_계좌가_없으면_없다고_말한다(self):
        lines = bot.proposal_target_lines(KR, None, None, None, has_account=False)
        assert lines[0] == bot.NO_ACCOUNT_TARGET_LINE
        assert "없습니다" in lines[0]
        # 있지도 않은 기본 계좌를 약속하지 않는다.
        assert "기본 계좌로 정해집니다" not in lines[0]

    def test_할_일을_함께_적는다(self):
        # 「없다」만 적으면 고객은 무엇을 해야 하는지 모른다.
        assert "앱에서 계좌를 먼저" in bot.NO_ACCOUNT_TARGET_LINE
        # ★단정하지 않는다★ 발송과 클릭 사이에 계좌를 만들면 등록은 된다.
        assert "실패" not in bot.NO_ACCOUNT_TARGET_LINE

    def test_이름만_모르는_것은_종전_문구다(self):
        # 계좌는 있고 이름 조회만 실패한 경우 — 종전 문구가 여전히 참이다.
        lines = bot.proposal_target_lines(KR, None, None, None, has_account=True)
        assert "기본 계좌로 정해집니다" in lines[0]
        assert lines[0] != bot.NO_ACCOUNT_TARGET_LINE

    def test_안_알려_주면_동작이_종전과_같다(self):
        assert (
            bot.proposal_target_lines(KR, None, None, None)
            == bot.proposal_target_lines(KR, None, None, None, has_account=None)
        )
        assert "기본 계좌로 정해집니다" in bot.proposal_target_lines(KR, None, None, None)[0]

    def test_계좌_이름을_알면_없다고_하지_않는다(self):
        # has_account 는 이름이 **빈** 경우에만 쓰인다 — 이름이 있으면 무관하다.
        lines = bot.proposal_target_lines(KR, "메인계좌", "stock", False, has_account=False)
        assert "메인계좌" in lines[0]
        assert lines[0] != bot.NO_ACCOUNT_TARGET_LINE

    def test_배치도_같은_말로_부른다(self):
        # 단건과 배치가 같은 사정을 다르게 부르면 고객은 같은 것인지 알 수 없다.
        single = bot.proposal_target_lines(KR, None, None, None, has_account=False)[0]
        batch = bot.batch_target_lines([KR], None, None, None, None, has_account=False)[0]
        assert single == batch == bot.NO_ACCOUNT_TARGET_LINE

    def test_배치도_안_알려_주면_종전_그대로다(self):
        assert (
            bot.batch_target_lines([KR], None, None, None, None)
            == bot.batch_target_lines([KR], None, None, None, None, has_account=None)
        )

    def test_자산군_어긋남_고지는_그대로다(self):
        # 계좌가 있는 갈래(⛔)는 이 조각이 한 줄도 안 건드렸다.
        lines = bot.proposal_target_lines(KR, "코인계좌", "crypto", False, has_account=True)
        assert any("등록되지 않습니다" in ln for ln in lines)
