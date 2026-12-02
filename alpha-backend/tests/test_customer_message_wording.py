"""고객에게 «나가는 글» 이 지켜야 할 두 가지를 못질한다 (2026-09-17).

── 어쩌다 봤나 ─────────────────────────────────────────────────────────────
폰 알림 목록을 눈으로 열었더니(에뮬레이터 · 실계정) 이렇게 떠 있었다.

    📊 **[알파시스템]** 2026-09-17 08:30 장전 브리핑
    📉 **[알파시스템]** 2026-09-17 15:30 장 마감 요약
       오늘 수익률: 산출 미연동 | 내일: 박스권 흐름, 개별 종목 선별 대응 **권장**

둘 다 문제였다.

⑴ **제품 이름이 옛것이다.** 제품은 **핀큐AI** 다(`app.config.ts` 의 `name`).
   백엔드는 이미 절반 넘어와 있었는데(「핀큐AI」 14곳 · 「[알파시스템]」 18곳)
   **하다 만 상태**였다. 남은 18곳에는 **비밀번호 재설정 SMS·이메일**, 라이선스
   만료 안내, 이메일 인증이 들어 있다 — 핀큐AI 로 가입한 고객이 모르는 브랜드
   이름의 인증 문자를 받는다. 그건 피싱처럼 읽힌다.
   관례는 이미 정해져 있었다 — `auth.py` 가 `[핀큐AI]` 를 쓴다.

⑵ **투자자문 표현이 섞여 있다.** CLAUDE.md 절대 원칙 — 「수익보장·투자자문·일임
   표현 금지」. 그런데 고객 글에 이런 말이 있었다:
     · 「단기 조정 국면, **분할 매수 기회 모색**」 ← 매수 권유
     · 「개별 종목 선별 대응 **권장**」
     · 「글로벌 강세 지속 시 추가 상승 기대」 ← 없는 예측력
     · 「변동성 확대 구간 — **분할 대응 권장**」·「관망 우위」·「**규율 대응하세요**」
   ★고친 방향★ **잰 것만 적는다.** 코스피가 얼마 움직였는지는 사실이고, 그걸로
   무엇을 할지는 고객이 정한다. 「내일 전망」이라는 이름도 뗐다 — 예측을 걷어냈으면
   이름도 사실에 맞춰야 한다(이름만 남으면 여전히 «내일을 맞힌 말» 로 읽힌다).
"""
from __future__ import annotations

import inspect
import re
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
APP = BACKEND / "app"

#: 고객이 읽는 글에 있으면 안 되는 말. CLAUDE.md 「절대 원칙」에서 온다.
BANNED_ADVICE = [
    ("분할 매수 기회", "매수 권유"),
    ("대응 권장", "무엇을 하라는 말"),
    ("분할 대응", "무엇을 하라는 말"),
    ("관망 우위", "판단을 대신해 준다"),
    ("규율 대응", "무엇을 하라는 말"),
    ("추가 상승 기대", "없는 예측력"),
    # ★2026-09-19 — 면책 문구가 제 손으로 「추천」 이라고 적고 있었다★
    #   `ai_autoresearch.best()` 의 `disclaimer` 는 폰 「AI 리서치」 화면 맨 아래
    #   ⚠️ 줄로 **그대로** 나간다(`alpha-mobile/app/ai-research.tsx` — 서버 값을
    #   먼저 쓰고 없으면 같은 글자의 사본을 쓴다). 그런데 그 문장은
    #   「본 정보는 백테스트 기반 **추천**이며 …」 였다 — 자문이 아니라고 밝히려고
    #   있는 자리가 스스로 매수추천이라고 적은 꼴이다(CLAUDE.md 절대 원칙).
    ("기반 추천", "우리 쪽 산출물을 «추천» 이라고 부른다"),
    ("추천드립니다", "투자 권유"),
    ("추천합니다", "투자 권유"),
    ("권장드립니다", "투자 권유"),
]
#: ★「매수 추천」·「매도 추천」은 목록에 안 넣는다★ 처음에 넣었다가 배웠다 —
#: 그 낱말이 나오는 자리는 전부 LLM 프롬프트가 **「특정 종목 매수 추천 금지(법적)」**
#: 라고 «금지하는» 문장이었다(`stock_analysis_ai.py:369` · `community_ai.py:79` ·
#: `market_ai_agent.py:54`). 금지문을 위반으로 세면 잘 지키는 자리를 벌하는 셈이다.
#: 여기 적는 것은 **실제로 고객에게 나갔던 말**뿐이다.

#: 옛 제품 이름. 제품은 핀큐AI 다.
#: ★대괄호 있는 꼴만 막았더니 바로 옆 줄이 빠져나갔다(2026-09-17 2회차)★
#: `multi_notification.tpl_signup_welcome` 은 SMS 를 「[핀큐AI] …가입을 환영합니다」
#: 로 보내면서 **같은 함수가 돌려주는 메일 제목**은 「🎉 알파시스템 무료체험이
#: 시작되었습니다!」 였다 — 한 고객이 문자와 메일에서 **다른 회사 이름** 둘을 봤다.
#: 그래서 이제 대괄호 없는 꼴까지 센다.
OLD_BRAND = "알파시스템"

#: ★고객에게 안 나가는 자리는 뺀다(§178 — 안 고친 것을 고쳤다고 하지 않는다)★
#: 아래는 **운영자·관리자 채널로만** 나가는 글이라 이 회차가 손대지 않았다.
#: 고객 화면에 아무 변화가 없으므로 회차 규칙상 「유의미한 개발」이 아니다 —
#: 브랜드를 한 벌로 맞추는 일 자체는 남아 있고, 그건 별도 판단거리다.
ADMIN_ONLY = {
    "api/routes/admin_config.py": "어드민 OpenAPI summary — 고객은 못 본다",
    "services/daily_report.py": "관리자 일일 리포트(총 회원·CPU·디스크)",
    "services/deposit_telegram_bot.py": "관리자 입금 봇",
    "services/discord_alert.py": "운영 웹훅 표시 이름",
    "services/healthcheck.py": "운영 CRITICAL 알림",
    "services/telegram_alert.py": "운영 텔레그램(무료체험 신청 접수 알림)",
    "services/trial_expiry_scheduler.py": "운영 텔레그램 만료체크 요약",
}


def _py_files() -> list[Path]:
    return sorted(p for p in APP.rglob("*.py") if "__pycache__" not in p.parts)


def _live(src: str) -> str:
    """주석을 뺀 본문 — 경위를 적은 주석에도 그 낱말이 나오므로 세면 안 된다."""
    src = re.sub(r'"""[\s\S]*?"""', "", src)
    return re.sub(r"^\s*#.*$", "", src, flags=re.M)


FILES = _py_files()


def test_시험이_헛돌지_않는다():
    """파일을 못 읽었으면 아래 「0곳」은 거짓이다."""
    assert len(FILES) > 100, f"읽은 파일 {len(FILES)}개 — 경로가 바뀌었나?"


# ── ⑴ 옛 제품 이름 ──────────────────────────────────────────────────────────
def test_고객_문구에_옛_제품_이름이_없다():
    hits = []
    for f in FILES:
        if f.relative_to(APP).as_posix() in ADMIN_ONLY:
            continue
        for n, line in enumerate(_live(f.read_text(encoding="utf-8")).split("\n"), 1):
            if OLD_BRAND in line:
                hits.append(f"  {f.relative_to(BACKEND)}:{n}  {line.strip()[:80]}")
    assert not hits, (
        f"고객에게 나가는 글에 옛 제품 이름 {OLD_BRAND} 이 있다 — 제품은 «핀큐AI» 다.\n"
        "인증 문자·메일에 모르는 브랜드 이름이 찍히면 고객은 피싱으로 읽는다.\n" + "\n".join(hits)
    )


def test_쓰는_이름이_하나다():
    """★관례는 이미 있었다★ `auth.py` 가 `[핀큐AI]` 를 쓴다 — 두 벌로 두지 않는다."""
    auth = (APP / "api" / "routes" / "auth.py").read_text(encoding="utf-8")
    assert "[핀큐AI]" in auth


# ── ⑵ 투자자문 표현 ─────────────────────────────────────────────────────────
@pytest.mark.parametrize("phrase, why", BANNED_ADVICE)
def test_고객_문구에_투자자문_표현이_없다(phrase, why):
    hits = []
    for f in FILES:
        for n, line in enumerate(_live(f.read_text(encoding="utf-8")).split("\n"), 1):
            if phrase in line:
                hits.append(f"  {f.relative_to(BACKEND)}:{n}  {line.strip()[:80]}")
    assert not hits, (
        f"「{phrase}」 — {why}. CLAUDE.md 절대 원칙이 금한다.\n"
        "잰 것만 적고 무엇을 할지는 고객이 정하게 하라.\n" + "\n".join(hits)
    )


# ── 고친 두 함수가 «사실만» 말하는지 직접 태운다 ────────────────────────────
@pytest.mark.parametrize("kospi", [3.5, 1.5, 0.4, 0.0, -0.4, -1.5, -3.5])
def test_장마감_요약이_예측도_권유도_안_한다(kospi):
    from app.ai.report_generator import ReportGenerator

    gen = ReportGenerator.__new__(ReportGenerator)   # __init__ 의존성 없이 순수 함수만
    out = ReportGenerator._build_tomorrow_outlook(gen, 0.0, kospi, None)
    assert "코스피" in out
    assert f"{kospi:+.2f}%" in out, "잰 값을 그대로 적어야 한다"
    for phrase, _ in BANNED_ADVICE:
        assert phrase not in out, f"「{phrase}」 가 되살아났다: {out}"


@pytest.mark.parametrize("kospi", [2.0, 0.5, 0.0, -0.5, -2.0])
def test_AI_코멘터리가_무엇을_하라고_하지_않는다(kospi):
    from app.services.market_ai_agent import _rule_comment

    out = _rule_comment({"kospi_change_pct": kospi})
    assert "코스피" in out
    for phrase, _ in BANNED_ADVICE:
        assert phrase not in out, f"「{phrase}」 가 되살아났다: {out}"
    assert "하세요" not in out, f"지시형이 남아 있다: {out}"


def test_예측을_걷어냈으면_이름도_전망이_아니다():
    """★이름만 남으면 여전히 «내일을 맞힌 말» 로 읽힌다★"""
    from app.ai import report_generator as rg

    live = _live(inspect.getsource(rg))
    assert "내일 전망:" not in live, "예측은 걷어냈는데 라벨이 아직 「내일 전망」이다"
    assert "오늘 지수:" in live


def test_라벨을_붙이는_쪽도_같이_봤다():
    """★처음에 여기를 놓쳤다★

    `report_generator` 의 라벨만 고치고 통과시켰는데, 고객 폰에 실제로 뜬 글을
    만드는 것은 **`ai_scheduler`** 였다 — 푸시는 `「… | 내일: {outlook}」`,
    텔레그램은 `「🔭 내일 전망: {outlook}」` 였다. 글을 «짓는» 쪽과 «라벨을
    붙이는» 쪽이 다른 파일이면, 한쪽만 고치고 초록을 볼 수 있다.
    """
    from app.ai import ai_scheduler as sch

    live = _live(inspect.getsource(sch))
    assert "내일 전망:" not in live, "텔레그램 라벨이 아직 「내일 전망」이다"
    assert "| 내일:" not in live, "푸시가 오늘 잰 지수를 「내일:」 이라고 소개한다"
    assert "오늘 지수:" in live


def test_장마감_글이_안_잰_값을_0으로_적지_않는다():
    """★§178★ 운영은 이 리포트를 `market_data=None`·`portfolio_data=None` 로 만든다.

    종전에는 그때 지수와 손익이 **둘 다 0.0** 으로 채워져, 텔레그램 한 통 안에서
    「💰 오늘 수익률: 산출 미연동」 바로 아래 「포트폴리오: 📈 +0.00%」 와
    「KOSPI: +0.00% | KOSDAQ: +0.00%」 가 찍혔다 — 앞 문장이 막으려던 오해를
    뒤 문장이 만들었다.
    """
    from app.ai.report_generator import ReportGenerator

    r = ReportGenerator().generate_closing_report(
        portfolio_data=None, market_data=None, optimization_result=None
    )
    assert r["portfolio_return_pct"] is None
    assert r["kospi_return_pct"] is None
    assert r["kosdaq_return_pct"] is None
    for field in ("summary", "tomorrow_outlook"):
        assert "+0.00%" not in r[field], f"{field} 가 재지 않은 값을 0% 로 적는다: {r[field]}"
    assert "미연동" in r["summary"], "빈 상태면 사유를 적어야 한다(§178)"


def test_푸시가_문장_중간에서_잘리지_않는다():
    """★푸시는 앞 30자만 나간다★ 빈 상태 문구가 길면 「… 추정치로 대」 로 끊긴다."""
    from app.ai.report_generator import ReportGenerator

    r = ReportGenerator().generate_closing_report(
        portfolio_data=None, market_data=None, optimization_result=None
    )
    note = r["tomorrow_outlook"]
    assert len(note) <= 30, f"푸시에서 잘린다({len(note)}자): {note}"


def test_뺀_자리를_적어_둔_목록이_헛돌지_않는다():
    """★빼 둔 파일이 사라지거나 이미 깨끗해졌으면 목록에서 지워야 한다★

    목록에 이름만 남아 있으면, 나중에 그 파일에 **고객 문구가 새로 들어와도**
    시험이 조용히 통과한다. 그래서 「지금도 정말 옛 이름이 있는가」를 되짚는다.
    """
    for rel, why in ADMIN_ONLY.items():
        f = APP / rel
        assert f.exists(), f"{rel} — 파일이 없다. 목록에서 지워라({why})"
        assert OLD_BRAND in _live(f.read_text(encoding="utf-8")), (
            f"{rel} — 이제 옛 이름이 없다. 목록에서 지워라({why})"
        )


def test_고객이_돈을_내는_자리는_새_이름이다():
    """★결제창·입금 통장에 찍히는 주문명★ 고객이 돈을 낼 때 직접 읽는 글이다.

    여기가 옛 이름이면 「핀큐AI 에 결제했는데 카드 내역엔 모르는 회사」가 된다.
    """
    from app.services.toss_payment_service import PLAN_NAMES

    for key, name in PLAN_NAMES.items():
        assert name.startswith("핀큐AI"), f"{key} 주문명이 아직 옛 이름이다: {name}"


# ── ⑶ 면책 문구가 제 손으로 「추천」 이라 적지 않는다 ────────────────────────
def test_AI리서치_면책이_스스로_추천이라_하지_않는다():
    """★이 문장은 폰 화면 맨 아래 ⚠️ 줄로 그대로 나간다★

    `alpha-mobile/app/ai-research.tsx` 가 `best.disclaimer` 를 그 자리에 찍는다.
    자문이 아님을 밝히는 자리라 **부정형**이어야 한다 — 「…이며」로 단정하면
    그 줄이 곧 매수추천 고지가 된다.
    """
    from app.api.routes import ai_autoresearch

    out = ai_autoresearch.best(asset_class="kospi")
    d = out["disclaimer"]
    assert "추천" in d, "「매수추천이 아니다」 라는 말 자체는 남아 있어야 한다"
    assert "아닙니다" in d or "아니며" in d, f"부정형이 아니다: {d}"
    for phrase, _ in BANNED_ADVICE:
        assert phrase not in d, f"「{phrase}」 가 되살아났다: {d}"


# ── ⑷ 고객에게 내보내는 링크가 «남의 도메인» 이 아니다 ──────────────────────
#: 우리 것이 아닌 도메인. 2026-09-20 실측 — `https://alphasystem.kr/` 은 200 이지만
#: `<title>ALPHA LASER - 알파레이저 | 정밀 레이저 가공 전문기업</title>` 인 **남의**
#: **회사 사이트**이고, 우리가 안내 메일·문자에서 보내던 `/download`·`/upgrade`·
#: `/renew`·`/dashboard` 는 거기서 전부 404 다.
FOREIGN_DOMAIN = "alphasystem.kr"

#: 이 자리의 `alphasystem.kr` 은 고객이 누르는 링크가 아니라 **발신·운영 설정**이다.
#: 발신 도메인은 DNS·SPF 가 걸려 코드가 정할 일이 아니라 사람이 정한다(BACKLOG `ʷʳᵈ-a¹`).
LINK_CHECK_SKIP = {
    "services/notification_service.py": "SENDGRID_FROM_EMAIL 기본값(발신 도메인 — DNS·SPF 사안)",
    "services/email_verification.py": "SMTP_FROM 기본값(발신 도메인 — DNS·SPF 사안)",
    "api/routes/password_reset.py": "SMTP_FROM 기본값(발신 도메인 — DNS·SPF 사안)",
    "api/public_api.py": "documentation_url(운영자·개발자 문서)",
    # 고객이 닿는 자리가 아니다 — `NotificationTemplates` 를 부르는 곳이 0곳이고
    # (`git grep`: 같은 파일 docstring 예시뿐) 그 안의 t.me 핸들도 실재를 못 쟀다.
    "services/multi_notification.py": "NotificationTemplates — 부르는 곳 0곳(BACKLOG ʷʳᵈ-a³)",
}


def test_고객이_누르는_링크가_남의_사이트로_안_간다():
    """★가입 환영·만료 예고·결제 확인 메일의 CTA 가 남의 회사로 갔다★

    고객이 「앱 다운로드 →」를 누르면 레이저 가공 회사 사이트의 404 로 떨어졌다.
    링크 자리에 저 도메인이 다시 들어오면 여기서 막는다.
    """
    hits = []
    for f in FILES:
        rel = f.relative_to(APP).as_posix()
        if rel in LINK_CHECK_SKIP:
            continue
        for n, line in enumerate(_live(f.read_text(encoding="utf-8")).split("\n"), 1):
            if FOREIGN_DOMAIN in line:
                hits.append(f"  {f.relative_to(BACKEND)}:{n}  {line.strip()[:90]}")
    assert not hits, (
        f"고객에게 나가는 글에 «남의 도메인» {FOREIGN_DOMAIN} 이 있다.\n"
        "그 사이트는 우리 것이 아니라 알파레이저(레이저 가공) 사이트다 — "
        "고객이 누르면 남의 회사 404 로 간다.\n"
        "링크는 app/services/customer_links.py 한 벌에서 가져다 쓴다.\n" + "\n".join(hits)
    )


def test_링크를_뺀_자리를_적어_둔_목록이_헛돌지_않는다():
    """★사유와 함께 뺀 자리에 정말 그 도메인이 남아 있는가★

    고쳐지고도 목록에 남으면, 나중에 그 파일이 링크를 잘못 적어도 안 걸린다.
    """
    stale = []
    for rel, why in LINK_CHECK_SKIP.items():
        p = APP / rel
        if not p.exists():
            stale.append(f"  {rel} — 파일이 없다 ({why})")
        elif FOREIGN_DOMAIN not in _live(p.read_text(encoding="utf-8")):
            stale.append(f"  {rel} — 이제 그 도메인이 없다 ({why})")
    assert not stale, "LINK_CHECK_SKIP 이 낡았다 — 지워라:\n" + "\n".join(stale)


def test_고객_링크는_실제로_눌러_본_주소만_쓴다():
    """★2026-09-20 에 200 을 확인한 주소만 상수로 둔다★(§178)

    운영 실측은 네트워크가 필요하므로 여기서는 «형태» 만 못질한다 —
    핀큐AI 홈페이지(퓨니코드) 아래이고, 실재를 확인한 페이지 이름이어야 한다.
    """
    from app.services import customer_links as cl

    assert cl.SITE_URL == "https://xn--ai-ro2im86dohhp4oltbovl.com"
    for url in (cl.DOWNLOAD_URL, cl.TRIAL_URL, cl.SUPPORT_URL,
                cl.UPGRADE_URL, cl.RENEW_URL):
        assert url.startswith(cl.SITE_URL + "/"), url
        page = url[len(cl.SITE_URL) + 1:].split("?")[0]
        assert page in {"download.php", "trial.php", "consult.php"}, (
            f"실측하지 않은 페이지다: {page}"
        )
    # 문의 줄에 남의 도메인 메일 주소를 다시 적지 않는다.
    assert FOREIGN_DOMAIN not in cl.support_line_html()
    assert FOREIGN_DOMAIN not in cl.support_line_text()
    # ★대표번호를 적지 않는다(2026-10-18 · 토니 지시)★ 제품 전역의 옛 대표번호를
    # 치웠다 — 이 자리는 법적으로 번호가 필요한 자리가 아니라 문의 URL 로 충분하다.
    assert "1833-2018" not in cl.support_line_html()
    assert not hasattr(cl, "SUPPORT_PHONE")
