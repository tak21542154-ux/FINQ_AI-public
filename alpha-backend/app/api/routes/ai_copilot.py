"""AI 코파일럿 — 양방향 채팅 (v10.5 — 2026-05-14)

사용자가 자연어로 종목/시장/포트폴리오를 질문 → Claude가 사용자의 실제
포트폴리오/예약매매 컨텍스트를 받아 응답.

- POST /api/ai/copilot/ask     단일 질문 (with multi-turn history)

ANTHROPIC_API_KEY 가 없으면 mock 응답 (개발/E2E 안전).

법적 안내: AI 응답은 투자 자문이 아니며, 모든 매매는 사용자 본인의
사전 동의 기반 ScheduledStrategy 로만 실행됩니다.
"""
from __future__ import annotations

import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.ai import anthropic_client
from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User
from app.services.portfolio_aggregator import build_user_portfolio
from app.services.portfolio_class_text import CLASS_ASSET_UNKNOWN, class_asset_known
from app.services.portfolio_pnl_text import (
    today_pnl_pct_text,
    today_pnl_unconfirmed_note,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/ai/copilot", tags=["AI 코파일럿"])


# 명세서 4.1.1 — AI 정책 필터 (입력측): 매매 지시/추천 요청을 탐지해 거부
# 한글/영어 키워드 + 패턴 매칭
TRADE_INSTRUCTION_PATTERNS: tuple[str, ...] = (
    # 직접 매수/매도 지시
    "매수해", "매수 해", "사주세요", "사줘", "사라", "삽니까",
    "매도해", "매도 해", "팔아주", "팔아줘", "팔아라",
    "buy now", "sell now", "buy it", "sell it",
    # 추천 요청
    "추천해", "추천 좀", "추천종목", "추천 종목", "추천주",
    "어떤 종목", "뭐 사", "뭐사", "무슨 종목 사",
    "종목 추천", "코인 추천",
    "recommend stock", "recommend coin", "what to buy",
    # 시그널/예측 단정
    "오를까", "내릴까", "오를거", "내릴거",
    "지금 사도 돼", "지금 팔아도 돼",
    # 시스템 트레이딩 지시
    "자동으로 사", "자동으로 팔",
)


def detect_trade_instruction(text: str) -> Optional[str]:
    """매매 지시 요청 탐지. 발견 시 매칭된 키워드 반환, 없으면 None."""
    if not text:
        return None
    norm = text.lower()
    for kw in TRADE_INSTRUCTION_PATTERNS:
        if kw.lower() in norm:
            return kw
    return None


POLICY_REFUSAL_REPLY = (
    "죄송하지만 핀큐AI은 한국 자본시장법 §6 에 따라 직접적인 매매 지시나 "
    "종목 추천을 제공할 수 없습니다.\n\n"
    "대신 도와드릴 수 있는 것:\n"
    "• 종목별 차트/지표/뉴스 분석 (예: \"삼성전자 최근 흐름 알려줘\")\n"
    "• 사용자 포트폴리오 진단 (예: \"내 보유 종목 비중 분석해줘\")\n"
    "• 시장 상황 요약 (예: \"오늘 KOSPI 어땠어?\")\n"
    "• 예약매매(ScheduledStrategy) 조건 작성 도움\n\n"
    "매매는 사용자가 직접 ScheduledStrategy 로 사전 등록해야 실행됩니다.\n"
    "※ 본 서비스는 투자 자문이 아니며, 모든 투자 판단은 사용자 본인의 책임입니다."
)


COPILOT_SYSTEM_PROMPT = """당신은 핀큐AI의 AI 매매 코파일럿입니다.

역할:
- 사용자 포트폴리오 + 시장 현황 + 예약 매매를 분석하여 통찰 제공
- 한국어 자연스러운 대화체 답변
- 짧고 명확한 답변 (3-5문장 이내가 이상적)
- 사용자가 데이터를 빠르게 이해하도록 숫자 + 비교 강조

★ 절대 금지:
- "지금 사세요/파세요" 같은 직접적 매매 지시 (한국 자본시장법 §6)
- "확실히 오를 것입니다" 같은 보장성 표현
- 본인 책임 면제 표현

✓ 권장:
- "과거 데이터로 보면…", "리스크는…", "다음 시나리오를 고려하세요…"
- 사용자 본인이 판단하도록 정보 + 옵션 제시
- 법적 안내: 모든 매매는 사용자 사전 동의 ScheduledStrategy 만 실행됨

답변 마지막에 짧은 면책 한 줄 권장:
"※ 본 분석은 정보 제공이며, 투자 판단은 본인이 합니다."
"""


class CopilotMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str


class CopilotAskBody(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    history: list[CopilotMessage] = Field(default_factory=list, max_length=20)
    include_portfolio: bool = True


def _build_context_block(db: Session, user: User) -> str:
    """사용자 포트폴리오 요약을 context 로 prepend."""
    try:
        snap = build_user_portfolio(db, user)
        s = snap["summary"]
        by = snap["by_asset_class"]
        lines = [
            "## 사용자 현재 컨텍스트",
            f"- 총평가: {s['total_krw']:,.0f} KRW (자산 {s['asset_krw']:,.0f} + 현금 {s['cash_krw']:,.0f})",
            # ★모델에게 「0.00%」 를 먹이지 않는다★ (2026-10-08) 이 비율의
            #  분모(`total_asset`)는 어느 고객에게도 0 보다 커지지 않아 수는
            #  **언제나 `+0.00%`** 였다. 컨텍스트에 그 0 이 들어가면 코파일럿이
            #  고객에게 「오늘 수익률은 0% 입니다」 라고 ★확정해서 말한다★ —
            #  사람이 보는 화면의 거짓말보다 더 멀리 간다(§178).
            #  글자는 텔레그램 `/잔고`·`/수익` 과 같은 한 벌이다.
            f"- 오늘 PnL: {s['today_pnl_krw']:+,.0f} "
            f"{today_pnl_pct_text(s['today_pnl_pct'], s.get('today_pnl_pct_known'))}",
            f"- 인스턴스: {s['instance_count']}개 (가동 {s['running_count']})",
            f"- 예약 매매: 대기 {snap['scheduled']['pending']}, 보유 {snap['scheduled']['entered']}, 오늘 청산 {snap['scheduled']['exited_today']}",
            "자산군별 비중:",
        ]
        # ★모델에게 ⟪못 읽은 0원⟫ 을 금액으로 먹이지 않는다★ (2026-10-08)
        #  집계가 자산군 금액을 더하는 자리는 **모의계좌 상태뿐**이라
        #  ⑴ 실계좌만 가진 자산군 ⑵ 현재가를 못 가져온 자산군 은 `asset_krw` 가
        #  0 으로 남는다. 여태 이 줄은 그 0 을 그대로 실어
        #  「- stock: 0 KRW (0.0%, 1개)」 라고 적었고, 5천만원이 들어 있는 국내주식
        #  고객에게 코파일럿이 ★「국내주식은 0원입니다」 라고 확정해서 답했다★ —
        #  사람이 보는 화면의 거짓말보다 더 멀리 간다(§178).
        #  폰 「통합 포트폴리오」·텔레그램 `/잔고` 는 `cc097edfb` 로 이미 고쳤고
        #  이 자리만 남아 있었다. 판정·글자는 `portfolio_class_text` 한 벌이 쥔다.
        for k, v in by.items():
            if v["count"] > 0:
                if class_asset_known(v):
                    amount = f"{v['asset_krw']:,.0f} KRW ({v['pct']:.1f}%, {v['count']}개)"
                else:
                    amount = f"{CLASS_ASSET_UNKNOWN} ({v['count']}개)"
                lines.append(f"- {k}: {amount}")
        # ★「총평가」 가 ⟪무엇을 빼고 센 수인가⟫ 를 말한다★ (2026-10-08)
        #  집계는 금액을 못 읽은 계좌를 세어 `summary.notice` 로 보낸다. 폰은 그
        #  문장을 총평가 카드 아래에 ⚠ 로 그리는데(`app/portfolio.tsx:190`),
        #  이 컨텍스트는 ★0글자★ 였다 — 모델은 위 「총평가」 를 **전액**으로 읽고
        #  「자산이 전혀 없으시네요」 같은 답을 지었다. 서버가 이미 만든 문장을
        #  그대로 싣는다(새 문구 0단어).
        # ★모델에게 ⟪확정 전 실현손익⟫ 을 확정된 수로 먹이지 않는다★ (2026-10-08)
        #  엔진은 매도가 **접수(ack)만 된** 회에도 행을 청산으로 닫고
        #  `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 계산해 넣는다 — 재폴링·대사가
        #  진짜 체결가로 되쓰면 그 수가 말없이 바뀐다. 사람은 화면에서 「청산
        #  체결 확인 중」 을 읽을 수 있지만(PC·폰 전략 한 줄이 2026-09-26 부터
        #  적는다), ★컨텍스트에 들어간 합계는 모델이 「오늘 50만원 버셨네요」 로
        #  확정해서 되돌려 준다★ — 뒤에 수가 바뀌면 그 말은 거짓이 된다(§178).
        #  집계가 세어 보낸 문장을 그대로 싣는다(새 문구 0단어).
        pnl_note = today_pnl_unconfirmed_note(s.get("unconfirmed_exits"))
        if pnl_note:
            lines.append(f"- ⚠ {pnl_note}")
        if s.get("notice"):
            lines.append(f"- ⚠ {s['notice']}")
        return "\n".join(lines)
    except Exception as exc:  # noqa: BLE001
        logger.debug("copilot context build 실패: %s", exc)
        return ""


def _mock_response(message: str) -> str:
    """API 키 없을 때 — 안전한 mock 응답."""
    return (
        "🤖 AI 코파일럿 (mock 모드 — ANTHROPIC_API_KEY 미설정)\n\n"
        f"질문: {message[:100]}...\n\n"
        "실제 답변을 받으려면 어드민에 ANTHROPIC_API_KEY 등록을 요청하세요.\n"
        "(개발 환경에서는 mock 응답이 정상)\n\n"
        "※ 본 서비스는 투자 자문이 아닙니다. 모든 매매는 사용자 사전 동의 ScheduledStrategy 기반."
    )


def _record_copilot_usage(db: Session, user_id: int) -> None:
    """고객이 **AI 의 답을 실제로 받은** 회차 하나를 적는다.

    두 가지를 한자리에서 적는다 — 둘 다 「받지 못한 답」으로 움직여선 안 되는
    수·표시이기 때문이다 ::
      ⑴ 월 사용량(`ai_copilot_call`) — 위 429 한도 검증과 「내 라이선스 ›
         AI 코파일럿 (최근 30일)」 막대가 **같은 수**를 읽는다.
      ⑵ 온보딩 `ai_used` 단계 — 캔드 문장이나 500 을 받은 고객의 진행률에
         「AI 코파일럿 사용 ✓」이 켜지면 그것이 곧 안 한 일을 한 것처럼
         보이는 것이다(§178).
    둘 다 실패를 스스로 삼킨다 — 받은 답을 기록 때문에 잃지 않는다.
    """
    from app.services.ai_usage import record_ai_copilot_call

    record_ai_copilot_call(db, user_id)
    try:
        from app.services.onboarding_service import record_step
        record_step(db, user_id, "ai_used", feature="copilot")
    except Exception:  # noqa: BLE001
        pass


@router.post("/ask", summary="AI 코파일럿에게 질문")
async def ask(
    body: CopilotAskBody,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # 명세서 4.1.1 — 입력측 정책 필터: 매매 지시/추천 탐지 시 거부 (LLM 호출 전)
    matched = detect_trade_instruction(body.message)
    if matched:
        logger.info(
            "[copilot] policy refusal: user=%s matched=%r message=%r",
            current_user.id, matched, body.message[:100],
        )
        return {
            "reply": POLICY_REFUSAL_REPLY,
            "mock": False,
            "context_used": False,
            "policy_refused": True,
            "matched_pattern": matched,
        }

    # 등급별 AI 한도 검증 (명세서 5.1.1 · 창은 굴러가는 30일이다)
    try:
        from app.services.instance_manager import (
            get_user_license_type,
            get_ai_monthly_limit,
            # ★돈을 낸 고객에게 «등급을 올려 주세요» 라고 말하지 않는다★
            #   `"paid"` 처럼 권한표에 없는 등급은 `get_ai_monthly_limit` 의
            #   **기본값 100**(=체험 한도)을 받는다. 그 원인을 말하는 문장은
            #   인스턴스 생성 거부·PC·폰 「내 라이선스」와 **같은 함수**에서 온다.
            unknown_grade_tier_note,
        )
        from app.services.ai_usage import (
            AI_COPILOT_CALL_EVENT,
            AI_USAGE_WINDOW_DAYS,
            ai_limit_exceeded_detail,
            ai_limit_release_index,
        )
        from app.models.models import UserActivityEvent
        from datetime import datetime, timezone, timedelta
        from sqlalchemy import func as _f
        lic_type = get_user_license_type(db, current_user.id)
        limit = get_ai_monthly_limit(lic_type)
        if limit is not None:
            window = timedelta(days=AI_USAGE_WINDOW_DAYS)
            since = datetime.now(timezone.utc) - window
            used = (
                db.query(_f.count(UserActivityEvent.id))
                .filter(
                    UserActivityEvent.user_id == current_user.id,
                    UserActivityEvent.event_type == AI_COPILOT_CALL_EVENT,
                    UserActivityEvent.occurred_at >= since,
                )
                .scalar() or 0
            )
            if used >= limit:
                # ★언제 풀리는지 말한다 — 종전에는 「다음 달까지 대기」라고 **틀린**
                #   안내를 했다(창이 달력 달이 아니다). 까닭과 센 자리는
                #   `app/services/ai_usage.py` 아래쪽에 적었다.
                #   ★막는 판정은 0줄 안 바꿨다★ — 위 `used >= limit` 그대로다.
                nth = ai_limit_release_index(used, limit)
                oldest = (
                    db.query(UserActivityEvent.occurred_at)
                    .filter(
                        UserActivityEvent.user_id == current_user.id,
                        UserActivityEvent.event_type == AI_COPILOT_CALL_EVENT,
                        UserActivityEvent.occurred_at >= since,
                    )
                    .order_by(UserActivityEvent.occurred_at.asc())
                    .offset(nth - 1)
                    .limit(1)
                    .scalar()
                )
                # 못 찾은 회는 날짜를 지어내지 않는다(§178).
                release_at = (oldest + window) if oldest is not None else None
                # ★사유 문장을 짓다 실패해도 **막는 것은 막는다**★ 이 블록 전체가
                #   `except Exception: pass` 로 감싸여 있어, 여기서 터지면 429 가
                #   조용히 건너뛰어져 **한도가 풀린다**. 문장은 덧붙이는 말이고
                #   한도는 아니다 — 못 지으면 종전 문장으로 간다.
                try:
                    unknown_note = unknown_grade_tier_note(lic_type)
                except Exception:  # noqa: BLE001
                    unknown_note = ""
                raise HTTPException(
                    status_code=429,
                    detail=ai_limit_exceeded_detail(used, limit, release_at, unknown_grade_note=unknown_note),
                )
    except HTTPException:
        raise
    except Exception:
        pass  # 한도 체크 실패해도 메인 흐름 진행

    # ★사용량·온보딩 기록은 «답이 실제로 나간 뒤» 로 옮겼다(2026-09-30)★
    #   여태 이 자리에서 LLM 을 부르기 **전에** 적었다. 그래서 키가 없어 캔드
    #   문장이 나간 회차·`complete()` 가 빈 값을 준 회차·500 으로 터진 회차까지
    #   고객의 월 한도에서 깎였고, 그 수가 바로 아래 429 판정과 「내 라이선스 ›
    #   AI 코파일럿 (최근 30일)」 막대를 **동시에** 움직였다.
    #   까닭과 센 자리는 `app/services/ai_usage.py` 머리글에 적었다.

    # 컨텍스트 (포트폴리오) prepend
    context = _build_context_block(db, current_user) if body.include_portfolio else ""

    # API 키 없으면 mock
    if not anthropic_client.is_available():
        return {
            "reply": _mock_response(body.message),
            "mock": True,
            "context_used": bool(context),
        }

    # 히스토리 + 현재 메시지를 단일 prompt 로 직렬화 (간단 패턴)
    parts: list[str] = []
    if context:
        parts.append(context)
        parts.append("---")
    for m in body.history[-10:]:
        prefix = "사용자" if m.role == "user" else "AI"
        parts.append(f"{prefix}: {m.content}")
    parts.append(f"사용자: {body.message}")
    parts.append("AI:")

    prompt = "\n\n".join(parts)

    try:
        result = await anthropic_client.complete(
            prompt,
            system=COPILOT_SYSTEM_PROMPT,
            max_tokens=1024,
            temperature=0.5,
        )
        if not result:
            return {
                "reply": _mock_response(body.message),
                "mock": True,
                "context_used": bool(context),
            }
        # ★여기까지 온 회차만 «고객이 AI 의 답을 받은 회차» 다★ 위 두 조기반환
        #   (`mock: True`)과 아래 500 갈래는 답이 0글자이므로 세지 않는다(§178).
        _record_copilot_usage(db, current_user.id)
        return {
            "reply": result.get("text", ""),
            "tokens_in": result.get("tokens_in", 0),
            "tokens_out": result.get("tokens_out", 0),
            "mock": False,
            "context_used": bool(context),
        }
    except Exception as exc:  # noqa: BLE001
        logger.warning("copilot Claude 호출 실패: %s", exc)
        raise HTTPException(500, f"AI 응답 실패: {exc}")
