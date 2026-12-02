"""AI 포트폴리오 인사이트 라우터 — 통합 대시보드(#10) 실보유 기반 성향 분석·배분 조언.

★ 실데이터 정책 (2026-07-04, 테마 insight 정책과 동일 원칙):
- 근거 데이터는 오직 프론트가 넘긴 실보유(holdings: 투자처·자산군·평가금액·손익률).
  프론트는 useAppStore 의 instances(실데이터)에서 값을 채운다 — 서버가 지어내지 않는다.
- LLM(Claude) 사용: ANTHROPIC_API_KEY 가 있으면 실보유를 컨텍스트로 성향/요약/제안을
  생성 → source='ai'. 키 미설정/호출 실패/JSON 파싱 실패 시 실데이터 규칙 요약으로
  폴백 → source='data'.
- 어떤 경우에도 가짜 수익예측/목표수익률/투자자문 오인 생성 금지(자본시장법 §178).
  '현재 실보유 구조가 어떤 성향인가 + 참고용 배분 관점'만. 투자자문 아님.
- holdings 가 비면 tendency="데이터 부족" (가짜로 채우지 않는다).
"""
from __future__ import annotations

import json
import logging
import re
from collections import defaultdict
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.models.models import User
from app.schemas.schemas import (
    PortfolioAdviceReq,
    PortfolioAdviceResponse,
    PortfolioHolding,
)
# ★자체 환율표를 두지 않는다★ 자산군 → 표기통화 매핑은 fx_rate 한 곳뿐이고
# 포트폴리오 합산·수익차트·일일 다이제스트가 모두 그것을 쓴다. 여기서 따로
# 목록을 만들면 자산군이 하나 늘 때 이 화면만 조용히 틀린다.
from app.services.fx_rate import detect_currency, get_usd_krw_with_source

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/ai", tags=["AI"])

# ★자체 자산군 이름표를 두지 않는다 (2026-10-01 · BACKLOG ᵈʳᵛ-ᵃⁱᵃᶜˡᵃᵇᵉˡ)★
#   종전에는 여기에 **다섯 칸** 짜리 표(`_AC_LABEL`)가 따로 있었다. 그래서
#   국내 선물·국내 옵션 계좌를 가진 고객의 AI 조언 카드가 그 자산군을
#   ★영문 키 그대로★ 불렀다 — 「자산군 비중은 **kr_futures** 100.0% 이며 …」.
#   같은 화면 바로 옆 도넛 범례는 같은 계좌를 「국내 선물」 이라고 적는다
#   (PC `ASSET_CLASS_NAMES` — 요청 payload 의 `name` 칸이 그 글자다).
#   `crypto` 도 두 말이었다 — 이 표는 「코인(KR)」, 화면은 「코인 KR」.
#   ★새 어휘 0글자★ 이름은 `asset_class_label` 한 벌만 읽는다(PC·폰
#   `ASSET_CLASS_NAMES` 와 글자까지 같은 일곱 칸).
#   ★모르는 값은 지어내지 않는다(§178)★ 그 함수가 받은 값을 그대로 돌려준다.
from app.services.asset_class_label import asset_class_label
# ── [사실] / [해석] 표기 ──────────────────────────────────────────────────────
# ★왜 나누나★ 지금까지 요약 한 문단 안에 "국내주식 60%" 처럼 **홀딩에서 그대로
# 읽은 값**과 "공격형으로 분류됩니다" 처럼 **우리가 규칙으로 판단한 것**이 섞여
# 나갔다. 고객은 어디까지가 확인된 사실인지 알 수 없었다.
# 컴플라이언스에도 맞는다 — 해석을 해석이라고 이름 붙이면 투자자문 오인이 줄고,
# §178(가짜 데이터 금지)의 "확인된 것만 확인됐다고 말한다" 와 같은 방향이다.
# ★섞인 문장은 라벨 하나로 덮지 않는다★ 사실절과 판단절이 한 제안에 같이 있으면
# 두 라벨을 각각 붙인다. 판단을 [사실] 로 덮는 것이 이 항목이 없애려는 결함이다.
_FACT = "[사실]"
_INTERP = "[해석]"


def _fact(text: str) -> str:
    return f"{_FACT} {text}"


def _interp(text: str) -> str:
    return f"{_INTERP} {text}"


def _fact_then_interp(fact: str, interp: str) -> str:
    """한 줄 안에 사실절 + 판단절 — 각각 라벨을 단다."""
    return f"{_FACT} {fact} {_INTERP} {interp}"


def _ensure_labeled(text: str) -> str:
    """LLM 이 라벨을 안 달고 왔을 때의 안전판.

    ★모르면 [해석] 쪽으로 기운다★ 모델이 쓴 문장은 우리가 홀딩과 대조한 적이 없다.
    검증하지 않은 문장을 [사실] 로 덮는 것이 이 항목이 없애려는 결함 그 자체다.
    반대 방향(사실을 해석이라 부르는 것)은 고객이 덜 믿게 만들 뿐 거짓이 아니다.
    """
    t = text.strip()
    if not t or _FACT in t or _INTERP in t:
        return t
    return _interp(t)


# 자산군 위험 가중치 (집중도·위험도 규칙 판정용 — 예측이 아니라 자산군 성격 분류)
_AC_RISK: Dict[str, float] = {
    "stock": 0.5,
    "us_stock": 0.5,
    "crypto": 0.8,
    "spot": 0.8,
    "futures": 1.0,
}


def _ac_label(ac: str) -> str:
    """자산군 이름. 부르는 자리 여덟 곳이 이 한 줄을 지난다.

    ★칸을 비우지 않는다★ `asset_class_label` 은 값이 **아예 없으면** 빈 문자열을
    준다(줄을 안 세울 수 있게). 그런데 여기는 「{이름} {비중}%」 처럼 **문장 안에
    박히는** 자리라 비면 「 100.0%」 가 된다 — 무엇의 비중인지 사라진다.
    그래서 빈 값일 때만 종전 그대로 받은 값을 돌려준다.
    """
    return asset_class_label(ac) or ac


# 투자처(종목) 단위 집중도 판정선 — HHI(허핀달-허시만 지수, 0~10,000).
#
# ★자산군 비중만 보면 안 보이는 쏠림이 있다★ 여기서 쓰는 집계는 원래 `_aggregate`
# 하나뿐이었고, 그건 `h.asset_class` 로만 묶는다. 그래서 국내주식 60%(한 종목) +
# 해외주식 40%(한 종목) 인 고객은 최대 자산군 비중이 60% 라 '쏠리지 않았다'로 판정돼
# "자산군이 2개로 분산되어 있습니다" 라는 말을 들었다 — **전 재산이 두 종목에 있는데도**
# 방어형·위험도 낮음으로 분류됐다. 자산군이 갈릴수록 종목 쏠림이 더 잘 숨는다.
#
# ★최대 하나만 보지 않는 이유★ `top_pct` 처럼 1위만 보면 2·3위 쏠림(예: 35/33/32)을
# 통째로 놓친다. HHI 는 전 종목의 비중을 제곱해 더하므로 순위와 무관하게 반영된다.
# 기준선 2,500 은 미국 DOJ·FTC 수평결합 심사지침의 '고집중(highly concentrated)'
# 경계와 같은 값이고, 동일비중 기준 **4곳 미만**(4 × 25² = 2,500)에 해당한다.
#
# ★컴플라이언스★ 이 값으로 '몇 %로 줄여라' 를 말하지 않는다. 지금 구조가 어떤
# 모양인지 계산해 보여 주는 데까지다(투자자문·일임 아님).
_HHI_CONCENTRATED = 2500.0

# 종목 집중도가 위험도 판정에 실리는 몫 — 자산군 가중치만으로는 안 보이는 단일종목 위험.
#
# ★2026-08-28 실측한 결함★ `risk_score` 는 `_AC_RISK` 의 비중 가중평균 하나뿐이라
# **자산군이 같으면 종목이 몇 곳이든 같은 값**이 나왔다. 실제로 두 고객이 구분되지
# 않았다(아래 숫자는 이 파일의 규칙을 그대로 계산한 것이다):
#   · 전 재산을 국내주식 **한 종목**에: risk_score 0.50 · HHI 10,000 → 균형형·보통
#   · 국내주식 **20종목**에 고르게:    risk_score 0.50 · HHI    500 → 균형형·보통
# 단일종목 100% 는 이 지표가 낼 수 있는 **최대 집중**인데 화면은 20종목 분산과
# 같은 위험도를 말했다. `concentrated` 로는 잡히지만 그건 성향 분기의 보조 조건이라
# 위 두 사람에게는 같은 결과를 냈다.
#
# ★임의 가중치가 아니다★ HHI 는 역수가 곧 **유효 투자처 수**다(10,000/HHI —
# 10,000이면 1곳, 2,500이면 4곳, 500이면 20곳). 그래서 가산은 이 파일이 이미 쓰는
# 판정선 2,500(=4곳)에서 **0** 으로 시작해 HHI 가 낼 수 있는 최대값 10,000(=1곳)에서
# 최대가 되도록 선형으로 잇는다. 새 판정선을 만들지 않았다.
#
# ★최대치 0.25 의 근거★ 위험도 '보통' 자산군의 가중치(0.5)와 '높음' 판정선(0.75)의
# 차다. 즉 **한 투자처에 100% 이면 자산군이 무엇이든 위험도 '높음'** 이 되고, 그
# 아래에서는 자산군 성격이 그대로 지배한다. 분산된 고객(HHI < 2,500)은 가산이 0 이라
# 종전과 한 글자도 달라지지 않는다.
#
# ★컴플라이언스★ 이 값으로 '몇 종목으로 늘려라' 를 말하지 않는다. 지금 구조를
# 분류하는 데까지다(투자자문·일임 아님).
_CONC_UPLIFT_MAX = 0.25
_HHI_MAX = 10000.0


def _concentration_uplift(hhi: float) -> float:
    """종목 집중도(HHI) → 위험 지표에 더할 몫(0 ~ _CONC_UPLIFT_MAX)."""
    if hhi <= _HHI_CONCENTRATED:
        return 0.0
    ratio = (hhi - _HHI_CONCENTRATED) / (_HHI_MAX - _HHI_CONCENTRATED)
    return _CONC_UPLIFT_MAX * min(1.0, max(0.0, ratio))


# ── LLM 이 돌려준 위험도 라벨을 고객 화면에 그대로 내보내지 않는다 ──────────────
#
# ★2026-08-28 확인한 결함★ 조각 ㊼ 은 "키가 켜진 환경에서 규칙 경로와 답이 갈리는지
# 재라" 였다. 이 PC 에 키가 없어 모델 응답은 못 쟀지만, **갈릴 수 있는지는 코드로
# 확인된다** — `portfolio_advice` 는 파싱한 `risk_level` 을 아무 검사 없이
# `risk_level or "보통"` 으로 응답에 실었다. 즉 모델이 무엇을 적어 보내든 그대로
# 고객 배지가 된다. 갈릴 여지가 '있다/없다'가 아니라 **아무 제약이 없다**.
# 그래서 실측 없이도 닫을 수 있는 두 구멍만 여기서 닫는다.
#
# ① **읽을 수 없는 라벨** — 데스크톱 `UnifiedDashboard.tsx:427` 은 '높음'·'낮음'만
#    색으로 갈라 본다. 모델이 "High"·"매우 높음"·"중간" 을 보내면 배지에 그 글자가
#    그대로 찍히고 색은 기본값(보통)이 된다. 같은 고객이 키 유무에 따라 다른 형식을
#    본다 — 라벨을 우리 세 단계로 되돌린다.
# ② **규칙보다 낮은 위험도** — 못 읽는 값일 때의 기존 기본값 `"보통"` 은 홀딩을
#    한 번도 보지 않고 정한 숫자다(§178: 확인되지 않은 것을 확인된 것처럼 말한다).
#    규칙 판정을 쓴다. 나아가 모델이 규칙보다 **낮은** 위험도를 말하면 규칙을 따른다.
#
# ★왜 한쪽 방향으로만 막는가★ 규칙 판정은 홀딩에서 계산된 값이다(자산군 가중평균 +
# 종목 집중도 가산). 전 재산을 한 종목에 넣은 고객에게 '위험도 낮음' 이라고 말하는
# 것은 계산으로 확인되는 위험을 낮춰 말하는 것이라 §178 과 정면으로 어긋난다.
# 반대로 모델이 더 높게 보는 것은 막지 않는다 — 우리 규칙이 못 보는 것을 모델이
# 볼 수 있고, 높게 말하는 쪽은 고객을 보수적으로만 만든다.
# ★가리지 않는다★ 규칙을 따를 때는 모델이 뭐라 했는지 요약에 [해석] 로 남긴다.
_RISK_RANK: Dict[str, int] = {"낮음": 0, "보통": 1, "높음": 2}


def _normalize_risk_level(raw: str) -> Optional[str]:
    """모델이 돌려준 위험도 문자열 → '낮음'/'보통'/'높음'. 못 읽으면 None."""
    t = (raw or "").strip()
    if not t:
        return None
    if t in _RISK_RANK:
        return t
    low = t.lower()
    # 한글 표기 흔들림 — '매우 높음'·'다소 높은'·'상' 등.
    if "높" in t or t == "상":
        return "높음"
    if "낮" in t or t == "하":
        return "낮음"
    if "보통" in t or "중간" in t or t == "중":
        return "보통"
    # 영문 표기 흔들림 — 프롬프트는 한글을 시키지만 모델이 늘 따르지는 않는다.
    if "high" in low:
        return "높음"
    if "low" in low:
        return "낮음"
    if "medium" in low or "moderate" in low or "mid" in low:
        return "보통"
    return None


def _reconcile_risk_level(raw: str, rule_level: str) -> tuple[str, Optional[str]]:
    """(고객에게 보일 위험도, 요약에 덧붙일 [해석] 한 줄 or None)."""
    normalized = _normalize_risk_level(raw)
    if normalized is None:
        # 못 읽는 값 — 모델이 무엇을 주장했는지 알 수 없으니 덧붙일 말도 없다.
        return rule_level, None
    if _RISK_RANK[normalized] < _RISK_RANK[rule_level]:
        return rule_level, _interp(
            f"위험도는 보유 구조 규칙 판정 '{rule_level}'으로 표시합니다. "
            f"AI 응답은 '{normalized}'이었지만, 자산군 위험도와 투자처 집중도 계산으로 "
            "확인되는 위험보다 낮은 위험도는 표시하지 않습니다."
        )
    return normalized, None


def _symbol_concentration(
    holdings: List[PortfolioHolding], total_val: float
) -> tuple[str, str, float, float, float, int]:
    """투자처 단위 집중도 → (종목명, 자산군, 최대비중%, 상위3합계%, HHI, 종목수).

    ★같은 종목을 여러 계좌에서 들고 있으면 하나로 합친다★ holdings 한 줄은 '투자처'라
    같은 삼성전자가 실계좌·모의로 두 줄 올 수 있다. 합치지 않으면 비중이 반으로 쪼개져
    보여 쏠림이 실제보다 작게 나온다 — 집중도를 **과소평가**하는 쪽이라 위험하다.
    """
    merged: Dict[tuple, float] = defaultdict(float)
    for h in holdings:
        merged[(h.name, h.asset_class)] += max(0.0, float(h.value))
    ranked = sorted(
        (((name, ac), v / total_val * 100.0) for (name, ac), v in merged.items()),
        key=lambda x: x[1],
        reverse=True,
    )
    (top_name, top_ac), top_pct = ranked[0]
    top3_pct = sum(p for _, p in ranked[:3])
    hhi = sum(p * p for _, p in ranked)
    return top_name, top_ac, top_pct, top3_pct, hhi, len(ranked)


# 해외통화 노출 판정선 — **과반**.
#
# ★왜 이 화면에 필요한가(2026-08-28 실측)★ 코드 전체에 `환율 노출`·`fx_exposure`
# 가 0건이다. 해외 손익을 원화로 환산하고 적용 환율을 밝히는 데까지는 했지만
# (`d83ecbc2`·`c451f4c6`), **원화 환산 평가액이 환율에 얼마나 흔들리는지**는
# 어느 화면도 말하지 않았다. 해외주식·코인선물 비중이 큰 고객은 종목이 올라도
# 환율로 까먹을 수 있는데, 조언은 종목 손익만 이야기했다.
#
# ★과반(50%)인 이유★ 해외통화 표기 자산이 절반을 넘으면, 보유 종목 가격이
# 한 푼도 안 움직여도 **원화 환산 평가액 변동의 절반 이상이 환율에서 온다.**
# 임의로 고른 숫자가 아니라 '어느 쪽이 더 큰가' 의 경계다.
_FX_EXPOSED_MAJORITY = 50.0


def _fx_exposure(
    holdings: List[PortfolioHolding], total_val: float
) -> tuple[float, float, List[str]]:
    """해외통화로 값이 매겨지는 자산 → (비중%, 평가액, 통화 목록).

    ★전제(2026-09-04 ㋿¹¹⁴ 에 바로잡음)★ 프론트가 넘기는 `value` 는 원화가 아니라
    **계좌 정산 통화 그대로**다(㋿¹¹³ 이 실측). 종전 주석은 「이미 원화로 환산된
    평가액」이라 못박아 두었는데 거짓이었다 — 그 전제 위에서 「1% 움직이면 N원」을
    말해 왔다. 지금은 호출 **전에** `_to_common_basis` 가 기준을 맞춘다:
    통화가 하나면 그 통화 그대로, 섞였고 실측 환율이 있으면 KRW 로 환산된 값이 온다.
    어느 쪽이든 **여기 들어온 값들은 서로 같은 단위**라 비중을 그대로 계산해도 된다.
    여기서 환율을 다시 곱하지 않는다 — 곱하면 두 번 환산된다.

    ★코인(KR)은 해외통화가 아니다★ 업비트 원화마켓은 KRW 로 값이 매겨진다.
    `detect_currency` 가 `crypto` 를 KRW 로, `spot`·`futures` 를 USDT 로,
    `us_stock` 을 USD 로 가른다 — 그 판정을 그대로 따른다.
    """
    exposed = 0.0
    currencies: set = set()
    for h in holdings:
        cur = detect_currency(h.asset_class)
        if cur == "KRW":
            continue
        exposed += max(0.0, float(h.value))
        currencies.add(cur)
    pct = (exposed / total_val * 100.0) if total_val > 0 else 0.0
    return pct, exposed, sorted(currencies)


def _fx_sentence(
    fx_pct: float, fx_krw: float, currencies: List[str], currency: Optional[str] = None
) -> str:
    """환율 노출 한 줄. ★비중을 정해 주지 않는다★ 지금 구조의 산수만 말한다.

    `currency` 는 보유 전체가 한 통화일 때의 그 통화(`_holdings_currency`).
    모르면(=섞였으면) 종전 문장 그대로다.
    """
    if fx_krw <= 0:
        # ★'영향이 없다' 라고 잘라 말하지 않는다★ 원화로 값이 매겨져 있어도
        # 가격 자체가 환율에 반응할 수 있다. 환산으로 인한 변동이 없다는 뜻이다.
        return (
            "보유가 모두 원화로 값이 매겨져 있어, 환율에 따른 원화 환산 평가액 변동은 "
            "없습니다(가격 자체에 미치는 간접 영향은 별개입니다)."
        )
    if currency in ("USD", "USDT"):
        # ★이 금액은 원화가 아니다★ 그러니 「1% 움직이면 N원 달라진다」 고 말할 수 없다 —
        #   말하려면 환율을 지어내야 하고, 그러면 폴백 상수가 섞인다(조각 ㋿¹⁰²).
        #   대신 산수만 말한다: 평가액 전액이 해외통화 표기면 원화 환산액은 환율과
        #   **같은 비율**로 움직인다. 금액을 빼는 것이 아니라 참인 만큼만 말하는 것이다.
        return (
            f"보유가 모두 해외통화({'·'.join(currencies)})로 값이 매겨져 있습니다"
            f"({fmt_money(fx_krw, currency)}) — 보유 종목 가격이 그대로여도 환율이 1% "
            "움직이면 원화 환산 평가액도 약 1% 달라집니다."
        )
    return (
        f"해외통화({'·'.join(currencies)})로 값이 매겨지는 자산이 {fx_pct:.1f}%"
        f"({fmt_won(fx_krw)})입니다 — 보유 종목 가격이 그대로여도 환율이 1% 움직이면 "
        f"원화 환산 평가액이 약 {fmt_won(fx_krw * 0.01)} 달라집니다."
    )


def fmt_pct(v: float) -> str:
    """손익률 표시(+1.23% / -0.50%) — 프론트와 동일 규약."""
    return f"{'+' if v > 0 else ''}{v:.2f}%"


# ── 금액의 단위 — 프론트가 넘기는 `value` 는 **계좌 정산 통화 그대로**다 ─────────
#
# ★2026-09-04 실측한 결함(조각 ㋿¹¹³)★ 이 라우터는 금액을 말하는 자리 9곳에서 전부
# `원` 을 붙였다(`fmt_won`). 그런데 데스크톱이 넘기는 `holdings[].value` 는
# `UnifiedDashboard.tsx:589` → `acDonut.slices[].value` → `effAsset` 이고, 그 값은
# **브로커 잔고를 그대로 실은 정산 통화**다(미국주식=USD · 글로벌 현물/선물=USDT ·
# 국내주식·코인 원화마켓=KRW). 그 사실은 같은 파일 `:268~277` 주석이 이미 못박았고,
# 화면 쪽은 조각 ㋿¹⁷ᵃ(타일)·㋿¹⁰⁰(도넛 중앙)·㋿¹⁰⁸(비중)이 통화별로 갈라 놓았다.
# **AI 조언만 남아 있었다** — 바이낸스만/미국주식만 쓰는 고객은 $12,345 를
# 「12,345원」이라 들었다(§178: 확인되지 않은 것을 확인된 것처럼 말한 것).
#
# ★통화가 섞인 고객(조각 ㋿¹¹⁴)★ 단위뿐 아니라 **비중·HHI·위험도까지 함께 틀렸다** —
# 키움 1,000만원 + 바이낸스 선물 $10,000 이 `10,000,000` 과 `10,000` 으로 와서 선물이
# 0.1% 로 보이고 위험도가 '낮음'·성향이 '방어형' 으로 나왔다. 실제 선물 노출은 절반이
# 넘는다. **계산으로 확인되는 위험을 낮춰 말한 것**이라 §178 과 정면으로 어긋난다.
# 아래 `_to_common_basis` 가 «실측 환율이 있을 때만» 한 기준(KRW)으로 맞춰 고친다.
def _holdings_currency(holdings: List[PortfolioHolding]) -> Optional[str]:
    """보유 전체가 한 통화로 값이 매겨져 있으면 그 통화 코드, 섞였으면 None.

    판정은 `fx_rate.detect_currency` 한 곳뿐이다 — `_fx_exposure` 와 같은 벌이라
    자산군이 하나 늘어도 두 곳이 갈라지지 않는다.
    ★평가액 0 인 줄은 통화를 정하지 않는다★ 그 줄은 어떤 금액도 화면에 못 만들면서
    묶음만 '섞였다' 로 밀어 종전(원) 표기로 되돌린다.
    """
    curs = {detect_currency(h.asset_class) for h in holdings if float(h.value) > 0}
    return curs.pop() if len(curs) == 1 else None


# 환율 출처 → 고객에게 보일 말. ★상수를 시세라고 부르지 않는다★(조각 ㋿¹⁰²)
_FX_SOURCE_LABEL: Dict[str, str] = {
    "live": "실시간 시세",
    "cache": "실시간 시세(1시간 이내)",
    "env": "운영에 설정된 고정 환율",
}


def _to_common_basis(
    holdings: List[PortfolioHolding],
) -> tuple[List[PortfolioHolding], Optional[str], Optional[float], Optional[str]]:
    """비교의 기준을 하나로 맞춘다 → (보유, 그 보유의 통화, 적용환율, 환율출처).

    ★왜 필요한가(2026-09-04 조각 ㋿¹¹⁴ — 실측한 결함)★ 프론트가 넘기는 `value` 는
    **계좌 정산 통화 그대로**다(㋿¹¹³). 그래서 통화가 섞인 고객은 `10,000,000`(원)과
    `10,000`(USDT)이 그냥 더해져 ① 총액 ② 자산군 비중 ③ HHI ④ `_AC_RISK` 가중평균이
    전부 틀렸다 — 실제로 절반이 넘는 선물 노출이 0.1% 로 잡혀 위험도가 '낮음' 으로
    나갔다. **위험을 낮춰 말하는 방향의 오류**라 그냥 둘 수 없다(§178).

    ★단위만 고치지 않는다★ 틀린 값에 맞는 단위를 붙이는 꼴이 된다. 값을 먼저 맞춘다.

    ★환율을 지어내지 않는다★ `get_usd_krw_with_source()` 가 실측(live·cache·env)과
    폴백 상수를 갈라 준다. **폴백뿐이면 환산하지 않고** 종전 그대로 돌려준다 —
    1,350.0 이라는 상수로 비중·위험도를 만들면 그것이야말로 지어낸 값이다.
    (그 경우 고객은 종전과 똑같은 화면을 본다. 나빠지지는 않는다.)

    환산이 필요 없는 고객은 **한 번도 건드리지 않는다** — 통화가 하나면(원화 전용 ·
    달러 전용) 그 통화 그대로가 이미 참이고, 환율 조회도 하지 않는다.
    """
    cur = _holdings_currency(holdings)
    if cur is not None:
        return holdings, cur, None, None

    curs = {detect_currency(h.asset_class) for h in holdings if float(h.value) > 0}
    if len(curs) < 2:
        # 금액이 있는 줄이 하나도 없다 — 맞출 것이 없다(종전 갈래 그대로).
        return holdings, None, None, None

    rate, source = get_usd_krw_with_source()
    if source == "fallback" or rate <= 0:
        return holdings, None, None, source

    converted = [
        h.model_copy(
            update={
                "value": float(h.value)
                * (1.0 if detect_currency(h.asset_class) == "KRW" else rate)
            }
        )
        for h in holdings
    ]
    return converted, "KRW", rate, source


def _basis_sentence(rate: float, source: Optional[str]) -> str:
    """환산했다는 사실과 **무슨 환율을 썼는지**를 밝힌다. 밝히지 않으면 고객은
    자기 달러 잔고가 어떻게 원화 비중이 됐는지 검증할 수 없다(§178)."""
    label = _FX_SOURCE_LABEL.get(source or "", "적용 환율")
    return (
        f"보유 통화가 섞여 있어 1 USD = {rate:,.2f}원({label})으로 환산해 "
        "같은 기준에서 비교했습니다."
    )


def _is_unconverted_mix(
    currency: Optional[str], fx_used: Optional[float], fx_src: Optional[str]
) -> bool:
    """`_to_common_basis` 가 «섞였는데 기준을 못 맞췄다» 로 돌아왔는가.

    셋 다 그 함수의 반환값이다. `fx_src` 는 **통화가 섞인 갈래에서만** 채워진다 —
    통화가 하나면 환율을 조회조차 하지 않으므로 `None` 이고, 금액 있는 줄이 하나도
    없어도 `None` 이다. 그래서 이 셋만 보면 «환율이 없어 환산을 포기한 경우» 만
    정확히 걸린다(폴백 상수뿐인 경우 · 출처는 실측인데 값이 0 이하인 경우 둘 다).
    """
    return currency is None and fx_used is None and fx_src is not None


# 통화 코드 → 고객이 읽을 말. 데스크톱 표의 통화 묶음 머리 행(조각 ㋿¹¹¹)과 같은 갈래다.
_CURRENCY_LABEL: Dict[str, str] = {"KRW": "원화", "USD": "달러(USD)", "USDT": "USDT"}


def _currency_subtotals(holdings: List[PortfolioHolding]) -> List[tuple[str, float, int]]:
    """통화별 소계 → [(통화, 평가액 합, 투자처 수)] 큰 순.

    ★통화가 다른 금액을 더하지 않는다★ 환율이 없으면 '합계' 라는 것이 아예 없다.
    소계는 각 통화 **안에서만** 더한 값이라 환율과 무관하게 참이다.
    """
    agg: Dict[str, list] = {}
    for h in holdings:
        bucket = agg.setdefault(detect_currency(h.asset_class), [0.0, 0])
        bucket[0] += max(0.0, float(h.value))
        bucket[1] += 1
    return sorted(
        ((cur, b[0], int(b[1])) for cur, b in agg.items()),
        key=lambda x: x[1],
        reverse=True,
    )


def _no_fx_rate_advice(holdings: List[PortfolioHolding]) -> PortfolioAdviceResponse:
    """통화가 섞였는데 환율이 없다 — 비중·집중도·위험도·성향을 **내지 않는다**.

    ★왜(2026-09-04 조각 ㋿¹¹⁵)★ ㋿¹¹⁴ 가 실측 환율이 있을 때만 기준을 맞추고,
    폴백 상수뿐인 시간대는 **종전 갈래로 돌려보냈다**. 그 갈래가 바로 결함 그 자체다 —
    키움 1,000만원 + 바이낸스 선물 $10,000 이 `10,010,000` 으로 더해져 선물이 0.1%,
    위험도 '낮음', 성향 '방어형' 으로 나갔다. 환율 API 가 죽은 시간대의 고객만
    **위험을 낮춰 말한 화면**을 보는 셈이라 §178 과 어긋난다.

    ★그래서 말할 수 있는 것까지만 말한다★ 통화별 소계와 손익 종목 수는 환율과
    무관하게 참이다. 비중·HHI·`_AC_RISK` 가중평균·총액은 환율 없이는 존재하지 않는다.
    ★왜 지금은 말할 수 없는지 반드시 밝힌다★ 밝히지 않으면 고객은 화면이 고장 난
    줄로 읽는다(성향·위험도 배지·집중도 문장·제안이 통째로 빠지기 때문이다).
    """
    subs = _currency_subtotals(holdings)
    sub_txt = " · ".join(
        f"{_CURRENCY_LABEL.get(cur, cur)} {fmt_money(v, cur)}({n}곳)" for cur, v, n in subs
    )
    up = len([h for h in holdings if h.pnl_pct > 0])
    down = len([h for h in holdings if h.pnl_pct < 0])
    summary = _fact(
        f"보유가 {len(subs)}개 통화로 나뉘어 있습니다 — {sub_txt}. "
        f"수익 {up}·손실 {down}(종목 수는 환율과 무관합니다). "
        "지금은 환율을 구하지 못해(환율 조회 실패 · 최근 1시간 이내 조회값 없음) "
        "이 금액들을 한 기준으로 맞출 수 없어, 총 평가금액·자산군 비중·집중도·"
        "위험도·성향을 이번에는 계산하지 않았습니다. 환율 없이 더하면 달러 1만이 "
        "원화 1만과 같은 크기로 잡혀 위험이 실제보다 낮게 나옵니다. "
        "환율 조회가 복구되면 같은 화면에서 다시 나옵니다."
    )
    return PortfolioAdviceResponse(
        tendency="판정 보류",
        summary=summary,
        suggestions=[
            _fact_then_interp(
                f"통화별 소계는 {sub_txt} 입니다.",
                "통화가 다른 금액은 환율 없이 비교할 수 없으므로, 지금은 각 통화 안에서만 "
                "확인하세요.",
            ),
            "이 내용은 실보유 구조 요약이며 참고용입니다. 투자 판단·주문은 본인 책임입니다.",
        ],
        risk_level="-",
        source="data",
    )


def fmt_money(v: float, currency: Optional[str]) -> str:
    """금액 + 단위. 표기 규약은 데스크톱 `paperMoney`(`backend.ts:3181`) 와 같은 벌이다
    — USD·USDT 는 `$12,345.00`, KRW 는 `12,345원`. 통화를 모르면 종전 표기(원)."""
    if currency in ("USD", "USDT"):
        return f"${v:,.2f}"
    return f"{int(round(v)):,}원"


def fmt_won(v: float) -> str:
    """천단위 콤마 원화 — 통화를 모를 때의 종전 표기(`fmt_money(v, None)` 과 같다)."""
    return fmt_money(v, None)


def _empty_advice() -> PortfolioAdviceResponse:
    """holdings 가 없거나 총액 0 — 가짜로 채우지 않는다(§178)."""
    return PortfolioAdviceResponse(
        tendency="데이터 부족",
        summary="",
        suggestions=[],
        risk_level="-",
        source="data",
    )


def _aggregate(holdings: List[PortfolioHolding]) -> Dict[str, dict]:
    """자산군별 평가금액·손익 집계 (규칙 요약·LLM 컨텍스트 공용)."""
    agg: Dict[str, dict] = defaultdict(lambda: {"value": 0.0, "pnl_won": 0.0, "count": 0})
    for h in holdings:
        v = max(0.0, float(h.value))
        bucket = agg[h.asset_class]
        bucket["value"] += v
        # pnl_pct → 대략적 평가손익 금액(원): 원금 = value/(1+pnl) 가정 근사
        rate = float(h.pnl_pct) / 100.0
        principal = v / (1 + rate) if (1 + rate) != 0 else v
        bucket["pnl_won"] += (v - principal)
        bucket["count"] += 1
    return agg


def _data_advice(holdings: List[PortfolioHolding], total: float) -> PortfolioAdviceResponse:
    """LLM 없이(또는 실패 시) 실데이터만으로 규칙 기반 성향/조언. 예측·전망 없음(§178)."""
    if not holdings or total <= 0:
        return _empty_advice()

    # ★값을 먼저 맞추고 집계한다★ 아래 비중·HHI·위험 가중평균·환율 노출이 전부 이
    # 값에서 나온다 — 통화가 섞인 채로 더하면 그 넷이 한꺼번에 틀린다(조각 ㋿¹¹⁴).
    # 실측 환율이 없으면 종전 그대로 돌아오므로 이 고객의 화면은 어제와 같다.
    holdings, currency, fx_used, fx_src = _to_common_basis(holdings)
    # ★맞출 수 없으면 계산하지 않는다★ 환율이 없어 섞인 채로 남은 보유로 아래를
    # 계산하면 비중·HHI·위험 가중평균이 한꺼번에 틀린다 — 그것도 **위험을 낮추는
    # 방향으로** 틀린다(조각 ㋿¹¹⁵).
    if _is_unconverted_mix(currency, fx_used, fx_src):
        return _no_fx_rate_advice(holdings)
    agg = _aggregate(holdings)
    total_val = sum(b["value"] for b in agg.values()) or total

    # 자산군별 비중 (내림차순)
    weights = sorted(
        ((ac, b["value"] / total_val * 100.0, b) for ac, b in agg.items()),
        key=lambda x: x[1],
        reverse=True,
    )
    top_ac, top_pct, _top_b = weights[0]

    # 자산군 위험 가중평균(0~1) — 자산군 위험 가중치의 비중 가중 평균.
    # ★이름을 갈라 둔다★ 아래 `risk_score` 는 여기에 종목 집중도 가산이 얹힌 값이라
    # 더 이상 '가중평균' 이 아니다. 같은 이름으로 두면 화면 문구가 거짓이 된다(§178).
    ac_risk_score = sum(_AC_RISK.get(ac, 0.5) * (b["value"] / total_val) for ac, b in agg.items())

    # 집중도 — ① 최대 비중 자산군 ② 투자처(종목) 단위 HHI. 둘 중 하나면 '쏠렸다'.
    # 자산군만 보면 '국내주식 60%(한 종목) + 해외주식 40%(한 종목)' 이 분산으로 잡힌다.
    ac_concentrated = top_pct >= 70.0
    sym_name, sym_ac, sym_pct, sym_top3_pct, sym_hhi, sym_count = _symbol_concentration(
        holdings, total_val
    )
    sym_concentrated = sym_hhi >= _HHI_CONCENTRATED
    concentrated = ac_concentrated or sym_concentrated

    # 위험 지표 = 자산군 가중평균 + 종목 집중도 가산. HHI 2,500(=유효 4곳) 아래에서는
    # 가산이 0 이라 분산된 고객의 판정은 종전과 같다.
    conc_uplift = _concentration_uplift(sym_hhi)
    risk_score = min(1.0, ac_risk_score + conc_uplift)

    # 성향 판정 (자산군 위험 성격 + 집중도) — 예측이 아니라 '현재 구조' 분류
    if risk_score >= 0.75 or (concentrated and _AC_RISK.get(top_ac, 0.5) >= 0.8):
        tendency = "공격형"
        risk_level = "높음"
    elif risk_score <= 0.55 and not concentrated:
        tendency = "방어형"
        risk_level = "낮음"
    else:
        tendency = "균형형"
        risk_level = "보통"

    # 손익 분포 (매수적/매도청 = 수익/손실 종목 수)
    up = [h for h in holdings if h.pnl_pct > 0]
    down = [h for h in holdings if h.pnl_pct < 0]
    total_pnl_won = sum(b["pnl_won"] for b in agg.values())

    # 환율 노출 — 종목 손익과 별개로 원화 환산 평가액을 움직이는 부분.
    fx_pct, fx_krw, fx_currencies = _fx_exposure(holdings, total_val)

    # 자산군 비중 텍스트
    weight_txt = ", ".join(f"{_ac_label(ac)} {pct:.1f}%" for ac, pct, _ in weights)

    # ★사실과 해석을 갈라 놓는다★ 아래 숫자는 전부 홀딩에서 그대로 읽었거나 산수만
    # 한 값이다. 반면 성향·위험도는 **우리 규칙이 내린 판단**이라 같은 보유를 두고도
    # 판정선을 바꾸면 달라진다. 한 문단에 섞여 있는 동안 고객은 둘을 구분할 수 없었다.
    facts = (
        (_basis_sentence(fx_used, fx_src) + " " if fx_used else "")
        + f"현재 {len(holdings)}개 투자처, 총 {fmt_money(total_val, currency)} 규모입니다. "
        f"자산군 비중은 {weight_txt} 이며, 최대 비중은 {_ac_label(top_ac)}({top_pct:.1f}%)입니다. "
        f"투자처 단위로는 {sym_count}곳 가운데 「{sym_name}」({_ac_label(sym_ac)})이 "
        f"{sym_pct:.1f}%로 가장 크고, 상위 3곳이 {sym_top3_pct:.1f}%입니다 "
        f"(종목 집중도 HHI {sym_hhi:,.0f} — 2,500 이상이면 고집중). "
        f"수익 {len(up)}·손실 {len(down)}, 전체 평가손익은 약 {fmt_money(total_pnl_won, currency)}입니다. "
        + _fx_sentence(fx_pct, fx_krw, fx_currencies, currency)
    )
    # ★판단의 근거를 같이 낸다★ "공격형입니다" 만 던지면 고객이 검증할 수 없다.
    # 무엇을 보고 그렇게 갈랐는지(위험 가중평균·집중도)와, 그것이 예측이 아니라는 것까지.
    judgment = (
        f"보유 구조상 위험 성격은 '{tendency}'(위험도 {risk_level})으로 분류됩니다. "
        f"자산군 위험 가중평균 {ac_risk_score:.2f}"
        + (f"에 종목 집중도 가산 +{conc_uplift:.2f} 를 더한 위험 지표 {risk_score:.2f}" if conc_uplift > 0 else "")
        + f", 자산군 최대 비중 {top_pct:.1f}%, "
        + f"종목 집중도 HHI {sym_hhi:,.0f} 를 판정선에 대어 현재 구조를 분류한 것이며, "
        "앞으로의 수익·손실을 예측한 것이 아닙니다."
    )
    summary = _fact(facts) + "\n" + _interp(judgment)

    # 참고용 제안 (배분 관점 — 목표수익/예측 없음, §178)
    suggestions: List[str] = []
    if ac_concentrated:
        suggestions.append(
            _fact_then_interp(
                f"{_ac_label(top_ac)} 비중이 {top_pct:.1f}%입니다.",
                "한 자산군이 70% 이상이면 쏠린 구조로 봅니다. "
                "분산 관점에서 비중 점검을 고려해볼 수 있습니다.",
            )
        )
    elif not sym_concentrated:
        suggestions.append(
            _fact_then_interp(
                f"자산군은 {len(agg)}개, 최대 비중 {top_pct:.1f}%, 종목 집중도 HHI {sym_hhi:,.0f} 입니다.",
                f"자산군이 {len(agg)}개로 분산되어 있습니다. "
                "현재 배분의 비중 균형을 주기적으로 점검하세요.",
            )
        )
    # ★자산군이 갈려 있어도 종목이 쏠려 있으면 그 사실을 따로 말한다★ 위 두 문장은
    # 자산군만 보고 말하므로, 종목 쏠림은 여기서 이름과 함께 낸다. 자산군까지 쏠린
    # 고객에게는 두 문장이 함께 나가는데 서로 다른 사실이라 겹치지 않는다.
    if sym_concentrated:
        where = (
            f"자산군은 {len(agg)}개로 갈려 있지만 "
            if not ac_concentrated and len(agg) > 1
            else ""
        )
        suggestions.append(
            _fact_then_interp(
                f"{where}투자처 단위로는 {sym_count}곳 중 「{sym_name}」 한 곳이 {sym_pct:.1f}%, "
                f"상위 3곳이 {sym_top3_pct:.1f}%를 차지합니다(종목 집중도 HHI {sym_hhi:,.0f}).",
                f"HHI {_HHI_CONCENTRATED:,.0f} 이상이면 고집중으로 봅니다. "
                "분산 관점에서 비중 점검을 고려해볼 수 있습니다.",
            )
        )
    # ★가산이 아니라 자산군 값으로 판정한다★ 이 문장은 "고위험 자산군 비중이 크다" 고
    # 말한다. 종목 집중도 가산으로 넘어선 고객(예: 국내주식 한 종목 100%)에게 이 말을
    # 하면 거짓이다 — 그 사람의 근거는 바로 위 종목 집중도 문장이 이미 낸다.
    if ac_risk_score >= 0.75:
        suggestions.append(
            _fact_then_interp(
                f"자산군 위험 가중평균이 {ac_risk_score:.2f} 입니다(판정선 0.75).",
                "고위험 자산군(코인/선물) 비중이 큽니다. 감당 가능한 손실 범위 내인지 점검을 권합니다.",
            )
        )
    # ★환헤지를 하라고 말하지 않는다★ 그건 투자자문이다. 지금 구조에서 환율이
    # 차지하는 몫이 종목 손익만큼 크다는 '사실'까지만 말한다.
    if fx_pct >= _FX_EXPOSED_MAJORITY:
        suggestions.append(
            _fact_then_interp(
                f"평가액의 {fx_pct:.1f}%가 해외통화({'·'.join(fx_currencies)}) 표기이며, "
                "원화 환산 손익에는 종목 등락과 환율 변동이 함께 반영됩니다.",
                "수익률을 볼 때 두 가지가 섞여 있다는 점을 함께 확인하세요.",
            )
        )
    if down:
        worst = min(down, key=lambda h: h.pnl_pct)
        suggestions.append(
            _fact_then_interp(
                f"손실 중인 투자처 {len(down)}개(최대 {_ac_label(worst.asset_class)} {worst.name} "
                f"{fmt_pct(worst.pnl_pct)})가 있습니다.",
                "보유 사유를 재점검해볼 수 있습니다.",
            )
        )
    # ★고지는 사실도 해석도 아니다★ 라벨을 붙이지 않는다. 붙이면 "이 문장이 확인된
    # 사실인가" 를 묻게 되는데, 이건 우리가 지키는 약속이지 관측값이 아니다.
    suggestions.append("이 내용은 실보유 구조 요약이며 참고용입니다. 투자 판단·주문은 본인 책임입니다.")

    return PortfolioAdviceResponse(
        tendency=tendency,
        summary=summary,
        suggestions=suggestions,
        risk_level=risk_level,
        source="data",
    )


_ADVICE_SYSTEM = (
    "당신은 한국 개인투자자의 포트폴리오 구조 분석가입니다. 제공된 '실보유'(투자처·자산군·"
    "평가금액·평가손익률)만을 근거로, 현재 보유 구조가 어떤 투자 성향인지 분석하고 "
    "'참고용' 배분 관점을 제시하세요. "
    "규칙: (1) 미래 수익률·목표수익·수익예측 절대 금지. (2) 제공되지 않은 종목·수치를 "
    "지어내지 말 것. (3) 특정 종목 매수/매도 지시(투자자문)로 오인될 표현 금지 — "
    "'분산 관점에서 점검을 고려' 같은 일반 원칙만. (4) 근거 있는 관찰만. "
    "(5) ★문장마다 근거의 종류를 밝힐 것★ 제공된 수치를 그대로 읽거나 산수만 한 "
    "문장은 '[사실] ' 로, 그것을 근거로 당신이 내린 판단·분류·권유는 '[해석] ' 로 "
    "시작하세요. 한 문장에 둘이 섞이면 두 문장으로 나누세요. "
    "성향은 공격형/균형형/방어형 중 하나, 위험도는 낮음/보통/높음 중 하나. "
    '출력은 반드시 JSON 한 개: {"tendency": string, "summary": string(한국어 1~2문단), '
    '"suggestions": string[](참고용 3~5개), "risk_level": string}.'
)


def _build_advice_prompt(holdings: List[PortfolioHolding], total: float) -> str:
    """LLM 컨텍스트 — 실보유를 표 형태 텍스트로 직렬화 (평가금액 큰 순 최대 20개)."""
    # ★모델에게도 같은 기준·같은 단위를 먹인다★ 규칙 요약과 갈리면 같은 고객이
    #   키가 켜졌는지 여부에 따라 다른 숫자를 본다. 환산도 여기서 함께 한다.
    holdings, currency, fx_used, fx_src = _to_common_basis(holdings)
    agg = _aggregate(holdings)
    total_val = sum(b["value"] for b in agg.values()) or total
    lines = []
    if fx_used:
        # 환산했다는 사실을 안 주면 모델이 「선물 55%」 를 보고도 근거를 못 밝힌다.
        lines.append(f"※ {_basis_sentence(fx_used, fx_src)} 아래 금액은 모두 원화 환산액이다.")
        lines.append("")
    lines += [
        f"총 평가금액: {fmt_money(total_val, currency)}",
        f"투자처 수: {len(holdings)}",
        "",
        "자산군별 비중:",
    ]
    for ac, b in sorted(agg.items(), key=lambda x: x[1]["value"], reverse=True):
        pct = b["value"] / total_val * 100.0 if total_val else 0.0
        lines.append(f"- {_ac_label(ac)}: {fmt_money(b['value'], currency)} ({pct:.1f}%), {b['count']}개")
    # ★LLM 에게도 종목 단위 집중도를 먹인다★ 자산군 표만 주면 LLM 도 규칙 요약과 똑같이
    # '2개 자산군으로 분산' 이라고 읽는다. 아래 투자처 목록은 상위 20개로 잘려 나가므로
    # 전 종목을 반영한 HHI 는 여기서 계산해 숫자로 줘야 한다(모델이 세게 두지 않는다).
    sym_name, sym_ac, sym_pct, sym_top3_pct, sym_hhi, sym_count = _symbol_concentration(
        holdings, total_val
    )
    lines.append("")
    lines.append(
        f"투자처 단위 집중도: 총 {sym_count}곳 · 최대 「{sym_name}」({_ac_label(sym_ac)}) "
        f"{sym_pct:.1f}% · 상위 3곳 {sym_top3_pct:.1f}% · HHI {sym_hhi:,.0f}"
        f" ({'고집중' if sym_hhi >= _HHI_CONCENTRATED else '고집중 아님'} — 기준 2,500)"
        f" · 유효 투자처 수 약 {(_HHI_MAX / sym_hhi if sym_hhi > 0 else 0):.1f}곳"
        f" (HHI 의 역수 — 규칙 판정은 여기에 위험 가산 +{_concentration_uplift(sym_hhi):.2f} 를 쓴다)"
    )
    # ★LLM 에게도 환율 노출을 먹인다★ 자산군 표에는 통화가 없어서, 주지 않으면
    # 모델은 해외주식 40% 를 '지역 분산' 으로만 읽고 환율은 한 마디도 하지 않는다.
    fx_pct, fx_krw, fx_currencies = _fx_exposure(holdings, total_val)
    lines.append("")
    if currency in ("USD", "USDT"):
        # 전액이 해외통화 표기 — 규칙 요약(`_fx_sentence`)과 **같은 말**을 준다.
        # 환율을 지어내 원화 금액을 만들지 않는다(조각 ㋿¹⁰²).
        lines.append(
            f"환율 노출: 해외통화 표기 자산 {fx_pct:.1f}%"
            f" ({fmt_money(fx_krw, currency)} · {'·'.join(fx_currencies)})"
            " · 환율 1% 변동 시 원화 환산 평가액도 약 1% 변동"
            f" (금액은 {'·'.join(fx_currencies)} 표기다 — 원화로 환산해 말하지 말 것)"
        )
    else:
        lines.append(
            f"환율 노출: 해외통화 표기 자산 {fx_pct:.1f}% ({fmt_won(fx_krw)}"
            f"{' · ' + '·'.join(fx_currencies) if fx_currencies else ''})"
            f" · 환율 1% 변동 시 원화 환산 평가액 약 {fmt_won(fx_krw * 0.01)} 변동"
            " (금액은 이미 원화 환산된 값이다 — 다시 환산하지 말 것)"
        )
    lines.append("")
    lines.append("보유 투자처 (이름 | 자산군 | 평가금액 | 평가손익률):")
    ordered = sorted(holdings, key=lambda h: h.value, reverse=True)[:20]
    for h in ordered:
        lines.append(
            f"- {h.name} | {_ac_label(h.asset_class)} | {fmt_money(h.value, currency)} | {fmt_pct(h.pnl_pct)}"
        )
    lines.append("")
    if currency in ("USD", "USDT"):
        # ★단위를 문장으로도 못박는다★ 표만 바꾸면 모델이 「$12,345」 를 읽고도 요약에는
        #   습관대로 「12,345원」 이라 쓴다(프롬프트는 한국 개인투자자 분석가다).
        lines.append(
            f"※ 이 고객의 금액은 전부 {'·'.join(fx_currencies)} 표기다. 원화로 환산해 말하지 말고, "
            "금액을 적을 때는 표에 적힌 단위를 그대로 쓸 것."
        )
        lines.append("")
    lines.append("위 실보유만으로 현재 투자 성향과 참고용 배분 관점을 JSON 으로 답하세요.")
    return "\n".join(lines)


@router.post(
    "/portfolio-advice",
    response_model=PortfolioAdviceResponse,
    summary="포트폴리오 AI 조언 (실보유 기반 성향 분석·배분 조언)",
)
async def portfolio_advice(
    body: PortfolioAdviceReq,
    current_user: User = Depends(get_current_user),
) -> PortfolioAdviceResponse:
    """실보유(holdings) 기반 투자 성향 분석 + 참고용 배분 조언.
    LLM(Claude) 가능 시 자연어 생성(source='ai'), 아니면 규칙 요약(source='data').
    가짜 수익예측/투자자문 오인 금지(§178). holdings 없으면 '데이터 부족'.
    """
    holdings = list(body.holdings or [])
    total = float(body.total or 0)

    # 1) 데이터 자체가 없으면 빈 분석 (가짜 생성 금지 §178)
    if not holdings or total <= 0:
        return _empty_advice()

    # 2) 통화가 섞였는데 환율을 못 구했다 — 비중·위험도를 내지 않는다(조각 ㋿¹¹⁵).
    #    ★LLM 갈래도 여기서 막는다★ 아래로 내려가면 `_build_advice_prompt` 가 섞인
    #    합을 그대로 프롬프트에 실어, **키가 켜진 고객만** 선물 0.1%·위험도 '낮음' 이
    #    적힌 조언을 받는다. 규칙 요약만 고치면 같은 결함이 한쪽에 남는다.
    _, _basis_cur, _basis_rate, _basis_src = _to_common_basis(holdings)
    if _is_unconverted_mix(_basis_cur, _basis_rate, _basis_src):
        return _no_fx_rate_advice(holdings)

    # 3) LLM 미설정이면 곧장 데이터 규칙 요약
    from app.ai import anthropic_client
    if not anthropic_client.is_available():
        return _data_advice(holdings, total)

    # 4) LLM 호출 — 실보유를 컨텍스트로 성향/조언 생성
    try:
        result = await anthropic_client.complete(
            _build_advice_prompt(holdings, total),
            system=_ADVICE_SYSTEM,
            max_tokens=1000,
            temperature=0.3,
        )
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[ai_insights] portfolio advice LLM 호출 실패: {e}")
        result = None

    if not result or not result.get("text"):
        return _data_advice(holdings, total)  # 실패 시 데이터 폴백

    # 5) LLM JSON 파싱 — 실패하면 데이터 폴백(가짜 텍스트 방지)
    text = result["text"].strip()
    try:
        m = re.search(r"\{.*\}", text, re.DOTALL)  # 앞뒤 설명문 제거
        parsed = json.loads(m.group() if m else text)
        tendency = str(parsed.get("tendency", "")).strip()
        summary = str(parsed.get("summary", "")).strip()
        risk_level = str(parsed.get("risk_level", "")).strip()
        sug_raw = parsed.get("suggestions", [])
        suggestions = [str(s).strip() for s in sug_raw if str(s).strip()] if isinstance(sug_raw, list) else []
    except (json.JSONDecodeError, AttributeError, TypeError) as e:
        logger.warning(f"[ai_insights] portfolio advice LLM JSON 파싱 실패: {e}")
        return _data_advice(holdings, total)

    # 필수 필드가 비면 데이터 폴백 (가짜 방지)
    if not tendency or not summary:
        return _data_advice(holdings, total)

    # ★라벨이 없으면 우리가 붙인다★ 프롬프트로 시켰다고 모델이 늘 따르지는 않는다.
    # 규칙 요약(source='data')은 이미 갈라 놓았는데 LLM 응답만 섞여 나가면, 같은 고객이
    # 키가 켜졌는지 여부에 따라 다른 형식을 본다. 고지 문구는 라벨 대상이 아니다.
    summary = _ensure_labeled(summary)
    suggestions = [
        s if ("참고용" in s or "본인 책임" in s) else _ensure_labeled(s)
        for s in suggestions
    ]

    # ★위험도 배지는 모델 문자열을 그대로 내보내지 않는다★ 우리 세 단계로 되돌리고,
    # 규칙 판정보다 낮으면 규칙을 따른다(위 `_reconcile_risk_level` 주석 참조).
    # 규칙 판정은 폴백에서 쓰는 것과 같은 계산이라 두 경로가 같은 값을 본다.
    rule_level = _data_advice(holdings, total).risk_level
    risk_level, risk_note = _reconcile_risk_level(risk_level, rule_level)
    if risk_note:
        summary = f"{summary}\n{risk_note}"

    # 투자자문 오인 방지 — 항상 참고용 고지 1건 보강
    if not any("참고용" in s or "본인 책임" in s for s in suggestions):
        suggestions.append("이 내용은 참고용 인사이트이며 투자자문이 아닙니다. 투자 판단·주문은 본인 책임입니다.")

    return PortfolioAdviceResponse(
        tendency=tendency,
        summary=summary,
        suggestions=suggestions,
        risk_level=risk_level,
        source="ai",
    )
