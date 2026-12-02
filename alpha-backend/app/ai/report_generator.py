"""
AI 리포트 생성기

두 종류의 리포트:
1. 장전 브리핑 (08:30) — 추천 종목 + 근거 + 시장 전망
2. 장 마감 요약 (15:30) — 수익률 + 내일 전망
"""

import logging
from datetime import datetime, date
from typing import List, Dict, Any, Optional, Tuple
from dataclasses import dataclass, field, asdict

from app.services.kr_stock_search import resolve_name

logger = logging.getLogger(__name__)

# 한국 거래일 기준 장중 시간
MARKET_OPEN = "09:00"
MARKET_CLOSE = "15:30"


@dataclass
class MorningBriefing:
    """장전 브리핑"""
    report_date: str
    generated_at: str
    market_sentiment: str           # BULLISH | NEUTRAL | BEARISH
    sentiment_reason: str
    top_recommendations: List[Dict[str, Any]] = field(default_factory=list)
    sector_highlights: List[str] = field(default_factory=list)
    risk_notes: List[str] = field(default_factory=list)
    summary: str = ""


@dataclass
class ClosingReport:
    """장 마감 요약"""
    report_date: str
    generated_at: str
    #: ★손익도 마찬가지다★ 계좌 손익 집계가 안 붙은 회차에 0.0 을 넣으면
    #: 「오늘 본전이었다」 로 읽힌다. `ai.py` 도 이 값을 None 으로 비우고 있었다.
    portfolio_return_pct: Optional[float]
    #: ★안 잰 지수는 None 이다★ 0.0 을 채우면 「오늘 지수는 0% 였다」는 «측정 결과»
    #: 로 읽힌다. 재지 않은 것을 잰 것처럼 적지 않는다(§178).
    kospi_return_pct: Optional[float]
    kosdaq_return_pct: Optional[float]
    top_winners: List[Dict[str, Any]] = field(default_factory=list)
    top_losers: List[Dict[str, Any]] = field(default_factory=list)
    ai_optimization_result: Optional[str] = None
    tomorrow_outlook: str = ""
    key_events_tomorrow: List[str] = field(default_factory=list)
    summary: str = ""


class ReportGenerator:
    """
    AI 리포트 생성기 — 순수 Python 기반 (LLM 선택적)
    기술적 데이터를 바탕으로 구조화된 리포트 생성
    """

    # 지수 키와 고객에게 적는 이름. 한 곳에 둔다 — 요약 한 줄(`index_summary_line`)과
    # 감성 보정(`_index_sentiment_adjustment`)이 다른 지수를 보면 같은 알림 안에서
    # 말이 갈린다.
    _INDEX_NAMES: Tuple[Tuple[str, str], ...] = (("kospi", "코스피"), ("kosdaq", "코스닥"))

    # ── 장전 브리핑 ──────────────────────────────────────────────────────────

    def generate_morning_briefing(
        self,
        recommendations: List[Dict[str, Any]],
        market_data: Optional[Dict[str, Any]] = None,
        anomalies: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """
        Args:
            recommendations: stock_recommender.recommend_batch() 결과
            market_data: {"kospi": float, "kosdaq": float, "as_of": "YYYY-MM-DD"}
                         — `price_history.fetch_last_index_changes()` 가 **잰 것만**
                         담아 준다. 없는 키 = 실데이터 없음이다(0.0 아님).
            anomalies: anomaly_detector.detect_batch() 결과

        Returns:
            MorningBriefing dict
        """
        today = date.today().strftime("%Y-%m-%d")
        now = datetime.now().isoformat()

        # 추천 종목 필터링 — BUY만 상위 5개
        buy_list = [r for r in recommendations if r.get("action") == "BUY"]
        buy_list = sorted(buy_list, key=lambda x: -x.get("confidence", 0))[:5]

        # 시장 감성 판단
        sentiment, sentiment_reason = self._judge_market_sentiment(
            recommendations, market_data
        )

        # 섹터 하이라이트 (추천 종목 기반 요약)
        sector_highlights = self._build_sector_highlights(buy_list, market_data)

        # 리스크 노트 (이상 감지 기반)
        risk_notes = self._build_risk_notes(anomalies or [])

        # 요약 텍스트
        summary = self._build_morning_summary(
            buy_list, sentiment, sentiment_reason, risk_notes,
            index_line=self.index_summary_line(market_data),
        )

        briefing = MorningBriefing(
            report_date=today,
            generated_at=now,
            market_sentiment=sentiment,
            sentiment_reason=sentiment_reason,
            top_recommendations=buy_list,
            sector_highlights=sector_highlights,
            risk_notes=risk_notes,
            summary=summary,
        )

        logger.info(f"[리포트] 장전 브리핑 생성 — {today} | 추천 {len(buy_list)}개 | 감성: {sentiment}")
        return asdict(briefing)

    def _judge_market_sentiment(
        self,
        recommendations: List[Dict[str, Any]],
        market_data: Optional[Dict[str, Any]],
    ) -> tuple:
        """추천 종목 비율 + 시장 데이터로 감성 판단"""
        if not recommendations:
            return "NEUTRAL", "데이터 부족"

        buy_count = sum(1 for r in recommendations if r.get("action") == "BUY")
        sell_count = sum(1 for r in recommendations if r.get("action") == "SELL")
        total = len(recommendations)

        buy_ratio = buy_count / total if total > 0 else 0

        # ★「선물」을 버리고 **잰 지수**를 본다(2026-09-17 · BACKLOG ʷʳᵈ-c¹ᵇ)★
        #   종전 코드는 `market_data["futures"]` 로 ±0.15 를 더하게 돼 있었는데
        #   그 키를 **채우는 곳이 코드 전체에 0곳**이었다(소스로 셌다). 즉 보정은
        #   언제나 0 이었고, 시장 감성은 «우리 추천의 매수 비율» 하나로만 정해졌다
        #   — 같은 푸시 한 줄에 「🟢 상승 | 9월 16일 마감 — 코스피 -3.00%」 가
        #   나란히 찍힐 수 있었다. 여기 들어오는 `market_data` 에는 이미 **실제로
        #   잰** 코스피·코스닥이 담겨 있으므로 그것을 본다. 못 잰 날은 보정 0 이고
        #   근거 문구에도 지수를 적지 않는다(§178 — 안 잰 것을 말하지 않는다).
        index_adj, index_reason = self._index_sentiment_adjustment(market_data)
        score = buy_ratio + index_adj

        if score >= 0.6:
            reason = f"종목 {buy_count}/{total}개 매수 시그널 ({buy_ratio:.0%})"
        elif score <= 0.35:
            reason = f"종목 {sell_count}/{total}개 매도 시그널"
        else:
            reason = f"매수/매도 균형 (매수 {buy_ratio:.0%})"
        if index_reason:
            reason = f"{reason} · {index_reason}"

        if score >= 0.6:
            return "BULLISH", reason
        elif score <= 0.35:
            return "BEARISH", reason
        return "NEUTRAL", reason

    # 지수가 감성을 뒤집는 기준. 종전 선물 보정이 쓰던 값(±0.5% → ±0.15)을
    # 그대로 옮겼다 — 보는 대상만 바뀌었지 판정의 세기는 바꾸지 않았다.
    _INDEX_MOVE_PCT = 0.5
    _INDEX_ADJ = 0.15

    @classmethod
    def _index_sentiment_adjustment(
        cls, market_data: Optional[Dict[str, Any]]
    ) -> Tuple[float, Optional[str]]:
        """잰 지수 등락률로 감성 점수를 ±0.15 보정. 못 쟀으면 ``(0.0, None)``.

        두 지수가 다 있으면 **평균**을 보고, 그 사실을 문구에도 「평균」이라고
        적는다 — 합성한 수를 지수 하나인 양 보이지 않기 위해서다. 날짜(`as_of`)도
        함께 적는다. 장전 브리핑에 담기는 값은 **직전 거래일 마감**이라, 날짜를
        숨기면 연휴 뒤에 나흘 전 값이 오늘 것으로 읽힌다(§178).
        """
        if not market_data:
            return 0.0, None
        measured: List[Tuple[str, float]] = []
        for key, name in cls._INDEX_NAMES:
            val = market_data.get(key)
            # bool 은 int 의 하위형이다 — 실수로 들어오면 0/1 로 더해진다.
            if isinstance(val, bool) or not isinstance(val, (int, float)):
                continue
            measured.append((name, float(val)))
        if not measured:
            return 0.0, None

        avg = sum(v for _, v in measured) / len(measured)
        label = cls._index_label(market_data.get("as_of"))
        names = "·".join(n for n, _ in measured)
        if len(measured) == 1:
            text = f"{names} {label} {avg:+.2f}%"
        else:
            text = f"{names} {label} 평균 {avg:+.2f}%"

        if avg > cls._INDEX_MOVE_PCT:
            return cls._INDEX_ADJ, text
        if avg < -cls._INDEX_MOVE_PCT:
            return -cls._INDEX_ADJ, text
        return 0.0, text

    def _build_sector_highlights(
        self,
        buy_list: List[Dict[str, Any]],
        market_data: Optional[Dict[str, Any]],
    ) -> List[str]:
        highlights = []
        if buy_list:
            codes = [r["stock_code"] for r in buy_list]
            highlights.append(f"AI 추천 BUY: {', '.join(codes)} ({len(codes)}개)")
        if market_data:
            # ★「전일대비」 라는 말을 버렸다(2026-09-17)★ 이 글은 08:30 장전에
            #   나간다 — 그 시각엔 「오늘 지수」가 없고, 여기 담기는 값은 **직전
            #   거래일 마감**이다. 날짜를 밝히지 않으면 연휴 뒤 브리핑에서 나흘
            #   전 값이 「전일대비」로 읽힌다(§178). `as_of` 가 오면 날짜를 적고,
            #   없으면(장 마감 요약처럼 당일 값) 종전 표기를 유지한다.
            as_of = market_data.get("as_of")
            label = self._index_label(as_of)
            kospi = market_data.get("kospi")
            kosdaq = market_data.get("kosdaq")
            # ★`if kospi:` 가 아니다★ 보합(0.00%)은 **잰 값**인데 falsy 라서
            #   통째로 사라졌다 — 못 잰 것과 구별이 안 됐다.
            if kospi is not None:
                highlights.append(f"KOSPI {label} {kospi:+.2f}%")
            if kosdaq is not None:
                highlights.append(f"KOSDAQ {label} {kosdaq:+.2f}%")
        return highlights

    @staticmethod
    def _index_label(as_of: Optional[str]) -> str:
        """지수 등락률 앞에 붙일 말 — 언제 잰 값인지."""
        if not as_of:
            return "전일대비"
        try:
            y, m, d = as_of.split("-")
            return f"{int(m)}월 {int(d)}일 마감"
        except Exception:  # noqa: BLE001 — 형식이 다르면 날짜를 그대로 적는다
            return f"{as_of} 마감"

    def _build_risk_notes(self, anomalies: List[Dict[str, Any]]) -> List[str]:
        notes = []
        high = [a for a in anomalies if a.get("severity") == "HIGH"]
        medium = [a for a in anomalies if a.get("severity") == "MEDIUM"]
        for a in high[:3]:
            notes.append(f"⚠️ {a['message']}")
        for a in medium[:2]:
            notes.append(f"ℹ️ {a['message']}")
        return notes

    @staticmethod
    def index_summary_line(market_data: Optional[Dict[str, Any]]) -> Optional[str]:
        """「9월 16일 마감 — 코스피 +1.20% · 코스닥 -0.31%」 한 줄. 못 잰 값은 빼고,
        하나도 못 쟀으면 ``None``.

        ★호출부가 각자 조립하지 않게 여기 둔다★ 장전 브리핑은 요약 글(텔레그램)과
        푸시 본문(앱 알림함) 두 곳에 같은 사실을 적어야 한다. 따로 만들면 한쪽만
        고쳐진다 — `fetch_last_index_changes` 를 한 곳에 둔 것과 같은 이유다.
        """
        if not market_data:
            return None
        parts = []
        for key, name in ReportGenerator._INDEX_NAMES:
            val = market_data.get(key)
            if val is not None:
                parts.append(f"{name} {val:+.2f}%")
        if not parts:
            return None
        as_of = market_data.get("as_of")
        head = ReportGenerator._index_label(as_of)
        return f"{head} — {' · '.join(parts)}"

    def _build_morning_summary(
        self,
        buy_list: List[Dict[str, Any]],
        sentiment: str,
        sentiment_reason: str,
        risk_notes: List[str],
        index_line: Optional[str] = None,
    ) -> str:
        today = date.today().strftime("%m월 %d일")
        sentiment_kor = {"BULLISH": "강세 📈", "BEARISH": "약세 📉", "NEUTRAL": "중립 ➡️"}.get(sentiment, sentiment)

        lines = [
            f"📊 [{today} 장전 AI 브리핑]",
            f"시장 감성: {sentiment_kor}",
            f"근거: {sentiment_reason}",
        ]
        # ★지수를 적는다(2026-09-17)★ 종전 장전 브리핑은 지수를 **한 글자도**
        #   말하지 않았다(`market_data=None` 고정). 못 잰 날은 지어내지 않고
        #   줄 자체를 빼므로, 이 자리가 0% 로 채워질 일은 없다(§178).
        if index_line:
            lines.append(f"📌 {index_line}")
        lines.append("")
        if buy_list:
            lines.append(f"🎯 오늘의 AI 추천 ({len(buy_list)}개):")
            for r in buy_list:
                conf_pct = int(r.get("confidence", 0) * 100)
                code = r["stock_code"]
                name = resolve_name(code)
                label = f"{name}({code})" if name else code
                lines.append(
                    f"  • {label} — {r.get('action', 'N/A')} "
                    # ★이 값은 «동의율» 이다★ 여섯 신호 중 이긴 쪽 표 비율이지
                    #   「맞을 확률」이 아니다(`stock_recommender`).
                    f"(동의율 {conf_pct}%, {r.get('vote_count', 0)}/6 시그널)"
                )
        if risk_notes:
            lines.append("")
            lines.append("⚠️ 주의 종목:")
            lines.extend(f"  {n}" for n in risk_notes)

        return "\n".join(lines)

    # ── 장 마감 요약 ──────────────────────────────────────────────────────────

    def generate_closing_report(
        self,
        portfolio_data: Optional[Dict[str, Any]] = None,
        market_data: Optional[Dict[str, Any]] = None,
        optimization_result: Optional[Dict[str, Any]] = None,
        tomorrow_events: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """
        Args:
            portfolio_data: {
                "return_pct": float,
                "winners": [{"code": str, "return_pct": float}, ...],
                "losers": [{"code": str, "return_pct": float}, ...],
            }
            market_data: {"kospi": float, "kosdaq": float}
            optimization_result: strategy_optimizer.optimize() 결과
            tomorrow_events: 내일 주요 이벤트 리스트

        Returns:
            ClosingReport dict
        """
        today = date.today().strftime("%Y-%m-%d")
        now = datetime.now().isoformat()

        pf = portfolio_data or {}
        md = market_data or {}

        port_return = pf.get("return_pct")
        # ★기본값을 0.0 에서 None 으로 바꿨다(2026-09-17)★ 운영 스케줄러는 이 함수를
        #   `market_data=None` 로 부른다(`ai_scheduler.default_closing_handler`).
        #   그때 0.0 이 들어가면 고객 텔레그램에 **「KOSPI: +0.00% | KOSDAQ: +0.00%」**
        #   가 찍혔다 — 조회한 적 없는 지수를 «0% 로 마감했다» 고 단정한 것이다.
        #   `ai.py` 는 이미 응답에서 이 값들을 None 으로 비우고 있었는데(그리고
        #   `test_ai_reports_honesty` 가 그걸 못 박고 있었는데), 글로 나가는 쪽만
        #   0.0 을 그대로 썼다.
        kospi = md.get("kospi")
        kosdaq = md.get("kosdaq")

        # 내일 전망
        outlook = self._build_tomorrow_outlook(port_return, kospi, optimization_result)

        # AI 최적화 결과 요약
        optim_str = None
        if optimization_result:
            if optimization_result.get("improved"):
                delta = optimization_result.get("delta_sharpe", 0)
                optim_str = f"✅ AI가 전략을 최적화했습니다 — 샤프 +{delta:.4f} 개선"
            else:
                optim_str = "↩️ 최적화 시도했으나 기존 전략이 우수 — 유지"

        # 요약 텍스트
        summary = self._build_closing_summary(
            today, port_return, kospi, kosdaq, pf, optim_str, outlook
        )

        report = ClosingReport(
            report_date=today,
            generated_at=now,
            portfolio_return_pct=port_return,
            kospi_return_pct=kospi,
            kosdaq_return_pct=kosdaq,
            top_winners=pf.get("winners", [])[:3],
            top_losers=pf.get("losers", [])[:3],
            ai_optimization_result=optim_str,
            tomorrow_outlook=outlook,
            key_events_tomorrow=tomorrow_events or [],
            summary=summary,
        )

        _ret = "미연동" if port_return is None else f"{port_return:+.2f}%"
        logger.info(f"[리포트] 장 마감 요약 생성 — {today} | 수익률: {_ret}")
        return asdict(report)

    def _build_tomorrow_outlook(
        self,
        today_return: Optional[float],
        kospi_change: Optional[float],
        optim_result: Optional[Dict[str, Any]],
    ) -> str:
        # ★투자자문 표현을 걷어냈다(2026-09-17)★ 종전 문구는 이랬다 —
        #   「글로벌 강세 지속 시 추가 상승 기대」 · 「단기 조정 국면, **분할 매수
        #   기회 모색**」 · 「개별 종목 선별 대응 **권장**」.
        #   앞의 것은 «예측», 뒤의 둘은 **매수·대응 권유**다. CLAUDE.md 절대 원칙이
        #   금하는 투자자문 표현이고, 이 글은 푸시 알림으로 고객 폰에 그대로 떴다
        #   (2026-09-17 실측 — 알림 목록에서 눈으로 봤다).
        #
        # ★대신 «잰 것» 만 적는다★ 코스피가 얼마나 움직였는지는 사실이고, 그걸로
        #   무엇을 할지는 고객이 정한다. 없는 예측력을 있는 척하지 않는다(§178).
        #
        # ★그리고 «재지 않았으면 적지 않는다»★ 잰 것만 적기로 했으면, 안 잰 회차에는
        #   할 말이 없는 것이 맞다. 여기서 0.00% 를 적으면 걷어낸 자리에 새 거짓말이
        #   들어앉는다.
        if kospi_change is None:
            # ★짧게 쓴다★ 이 글은 푸시에서 앞 30자만 잘려 나간다. 길게 쓰면
            #   「… 추정치로 대」 처럼 끊긴 채로 고객 폰에 뜬다.
            base = "지수 등락률이 아직 연동되지 않았습니다"
        elif abs(kospi_change) > 1.0:
            base = f"코스피가 전일 대비 {kospi_change:+.2f}% 마감했습니다"
        else:
            base = f"코스피 등락이 전일 대비 {kospi_change:+.2f}% 로 제한적이었습니다"

        if optim_result and optim_result.get("improved"):
            base += " (AI 전략 업데이트 적용)"

        return base

    def _build_closing_summary(
        self,
        today: str,
        port_return: Optional[float],
        kospi: Optional[float],
        kosdaq: Optional[float],
        pf: Dict,
        optim_str: Optional[str],
        outlook: str,
    ) -> str:
        month_day = today[5:]  # MM-DD

        # ★「±0.00%」 를 실적으로 적지 않는다★ 이 요약은 텔레그램으로 고객에게
        #   그대로 나간다. 종전에는 한 통 안에서 「💰 오늘 수익률: 산출 미연동」 이라고
        #   해 놓고 바로 아래 「포트폴리오: 📈 +0.00%」 를 적어, 앞 문장이 막으려던
        #   바로 그 오해를 뒤 문장이 만들었다.
        if port_return is None:
            port_line = "포트폴리오: 손익 집계 미연동"
        else:
            port_emoji = "📈" if port_return >= 0 else "📉"
            port_line = f"포트폴리오: {port_emoji} {port_return:+.2f}%"

        lines = [
            f"📊 [{month_day} 장 마감 AI 요약]",
            port_line,
            # ★안 받은 지수를 0% 로 적지 않는다★ 이 줄은 텔레그램으로 고객에게 나간다.
            (
                f"KOSPI: {kospi:+.2f}% | KOSDAQ: {kosdaq:+.2f}%"
                if kospi is not None and kosdaq is not None
                else "KOSPI·KOSDAQ: 지수 등락률 미연동"
            ),
            "",
        ]

        winners = pf.get("winners", [])[:3]
        if winners:
            lines.append("🏆 오늘의 수익 종목:")
            for w in winners:
                w_code = w.get("code", "")
                w_name = resolve_name(w_code)
                w_label = f"{w_name}({w_code})" if w_name else w_code
                lines.append(f"  • {w_label} +{w.get('return_pct', 0):.2f}%")

        losers = pf.get("losers", [])[:3]
        if losers:
            lines.append("⬇️ 오늘의 손실 종목:")
            for l in losers:
                l_code = l.get("code", "")
                l_name = resolve_name(l_code)
                l_label = f"{l_name}({l_code})" if l_name else l_code
                lines.append(f"  • {l_label} {l.get('return_pct', 0):+.2f}%")

        if optim_str:
            lines.append("")
            lines.append(f"🧠 AI 최적화: {optim_str}")

        # ★빈 줄을 겹치지 않게★ 수익 종목·손실 종목·최적화가 모두 없는 회차(=지금
        #   운영이 도는 회차)에는 위에서 넣은 빈 줄 하나가 그대로 남아 있다.
        if lines and lines[-1] != "":
            lines.append("")
        # ★「전망」이라 부르지 않는다★ 위에서 예측을 걷어냈으므로 이름도 사실에
        #   맞춘다. 이름만 남겨 두면 고객은 여전히 «내일을 맞힌 말» 로 읽는다.
        lines.append(f"📌 오늘 지수: {outlook}")

        return "\n".join(lines)
