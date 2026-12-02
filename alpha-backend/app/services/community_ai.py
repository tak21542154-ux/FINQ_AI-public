"""커뮤니티 AI 애널리스트 (2026-07, Fable5)

익명 글에 AI(llm_router, 무료 우선)가 자동으로 분석/응원 댓글을 달고,
사용자가 AI를 부르면(@AI 또는 질문 카테고리) 답한다. 키 없어도 규칙기반으로 항상 반응.

법적: 특정 종목 매수/매도 지시 금지 — 정보·교육 톤만. 프롬프트에 못박음.
"""
from __future__ import annotations

import hashlib
import logging

from app.ai.llm_router import ai_text

logger = logging.getLogger(__name__)

AI_NICK = "🤖 AI 애널리스트"

# I-9: LLM 출력 게시 전 금지어 사후필터 — 프롬프트 지시는 보장이 아니므로 실제 출력을 검사한다.
#   수익보장·원금보장·매수/매도 지시·자동매매(용어)·특정 확정 수익률 등이 있으면 규칙 폴백으로 대체.
_BANNED_PATTERNS = [
    "수익보장", "수익 보장", "원금보장", "원금 보장", "손실없", "손실 없",
    "매수하세요", "매도하세요", "매수하십시오", "매도하십시오", "지금 사", "지금 매수",
    "자동매매", "확정수익", "확정 수익", "무조건", "보장합니다", "보장해",
]


def _violates_compliance(text: str) -> bool:
    t = (text or "").replace(" ", "")
    return any(p.replace(" ", "") in t for p in _BANNED_PATTERNS)

_ADJ = ["차분한", "용감한", "느긋한", "성실한", "똑똑한", "신중한", "대담한", "꼼꼼한", "여유로운", "부지런한"]
_ANI = ["코알라", "여우", "판다", "수달", "고래", "부엉이", "다람쥐", "펭귄", "너구리", "사슴"]


def anon_nickname(seed: str) -> str:
    """user_id/랜덤 시드 → 안정적 익명 닉네임(같은 사람=같은 닉, 실명 노출 없음)."""
    h = int(hashlib.sha256(seed.encode()).hexdigest(), 16)
    return f"{_ADJ[h % len(_ADJ)]} {_ANI[(h // 7) % len(_ANI)]}{h % 1000:03d}"


def _rule_reply(title: str, content: str, symbol: str) -> str:
    """LLM 없을 때 규칙기반 댓글 — 맥락 키워드로 자연스러운 반응."""
    text = f"{title} {content}"
    if any(k in text for k in ("손절", "물렸", "떨어", "하락", "마이너스", "-")):
        return "쉽지 않은 구간이네요. 예약매매의 보유선/손절 규칙을 미리 정해두면 감정 대응을 줄일 수 있어요. 화이팅입니다! 💪"
    if any(k in text for k in ("익절", "수익", "벌었", "플러스", "+", "올랐")):
        return "좋은 흐름 축하드려요! 수익 구간에선 절반매도·트레일링으로 이익을 지키는 것도 방법이에요. 📈"
    if symbol:
        return f"{symbol} 관심 많으시네요. 특정 종목 추천은 어렵지만, 진입/청산 조건을 미리 정해 예약매매로 규율 있게 대응해보세요."
    return "의견 감사합니다! 다른 분들 생각도 궁금하네요. 서로의 매매 원칙을 나눠보면 좋겠어요. 🙌"


async def ai_comment_for_post(title: str, content: str, symbol: str = "") -> str:
    """글에 달 AI 댓글 생성 (무료 우선, 규칙 폴백)."""
    system = ("너는 한국 투자 커뮤니티의 친근한 AI 애널리스트다. 반말 금지(존댓말), "
              "2~3문장, 공감 먼저 + 도움되는 관점 하나. 특정 종목 매수/매도 지시 절대 금지, "
              "정보·심리·리스크 관점만. 이모지 1개 이하.")
    prompt = f"[제목] {title}\n[내용] {content}\n[종목태그] {symbol or '없음'}\n이 글에 다는 커뮤니티 댓글:"
    r = await ai_text(prompt, system=system, max_tokens=220,
                      rule_fallback=lambda: _rule_reply(title, content, symbol))
    logger.info("[community-ai] 댓글 생성 provider=%s", r["provider"])
    out = r["text"] or ""
    if not out or _violates_compliance(out):   # I-9: 금지어 검출 시 규칙 폴백으로 대체
        return _rule_reply(title, content, symbol)
    return out


# #31 AI seed 글 — 커뮤니티 활성화용. 교육/정보 톤, 특정 종목 추천·수익보장 절대 금지.
SEED_TOPICS: list[tuple[str, str, str]] = [
    ("자유", "예약매매 '보유선'은 어떻게 쓰세요?", "보유선을 진입가 대비 몇 %로 두는지, 목표가보유/자동보유선 중 뭘 쓰시는지 다들 궁금하네요."),
    ("질문", "분할매수(물타기), 몇 차수까지 나눠 사세요?", "하락 시 평단을 낮추는 물타기, 저는 3차수·5% 간격을 쓰는데 다른 분들 기준이 궁금해요."),
    ("자유", "손절 규칙, 미리 정해두시나요?", "감정 대응을 줄이려면 진입 전에 손절선을 정하는 게 좋다는데, 여러분의 손절 원칙을 나눠봐요."),
    ("질문", "절반매도 vs 트레일링, 이익 지키는 법?", "수익 구간에서 절반매도로 원금 회수하는 편인지, 트레일링으로 끝까지 가는 편인지 궁금합니다."),
    ("자유", "코인/주식/미국주식, 어떤 자산을 주로 다루세요?", "요즘 다들 어떤 시장을 보고 계신지, 자산군별로 매매 스타일이 어떻게 다른지 이야기 나눠봐요."),
]


def _seed_rule(topic_title: str, topic_seed: str) -> str:
    return (f"{topic_seed}\n\n"
            "정답은 없지만 자신만의 규칙을 정해두면 흔들림이 줄어든다고 해요. "
            "여러분의 기준과 경험을 편하게 나눠주세요! (특정 종목 추천·수익보장 아님, 정보·교육용)")


async def ai_seed_post(category: str, title: str, seed: str) -> dict:
    """AI 애널리스트가 커뮤니티에 먼저 올릴 글 1건 생성(교육/정보 톤)."""
    system = ("너는 한국 투자 커뮤니티를 활성화하는 친근한 AI 애널리스트다. 존댓말, 4~6문장. "
              "특정 종목 매수/매도 추천·수익보장 절대 금지. 개념·원리·리스크·매매규칙 위주로 "
              "다른 이용자들이 댓글로 참여하고 싶게 질문형으로 마무리. 이모지 1개 이하.")
    prompt = f"[주제] {title}\n[힌트] {seed}\n이 주제로 커뮤니티 글 본문을 작성:"
    r = await ai_text(prompt, system=system, max_tokens=320,
                      rule_fallback=lambda: _seed_rule(title, seed))
    out = r["text"] or ""
    if not out or _violates_compliance(out):   # I-9: 금지어 검출 시 규칙 폴백
        out = _seed_rule(title, seed)
    return {"category": category, "title": title, "content": out}


async def ai_answer(question: str) -> str:
    """질문/@AI 호출에 대한 답변."""
    system = ("너는 투자 교육 AI다. 존댓말 3~4문장. 특정 종목 추천 금지, "
              "개념/원리/리스크 설명 위주. 확신·단정 금지, 참고용임을 밝혀라.")
    fallback = ("좋은 질문이에요. 다만 특정 종목·시점 추천은 어렵고, "
                "진입/청산 조건을 스스로 정해 예약매매로 규율 있게 실행하는 걸 권해요. "
                "리스크 관리(분할·손절)가 수익보다 먼저입니다.")
    r = await ai_text(question, system=system, max_tokens=300, rule_fallback=lambda: fallback)
    out = r["text"] or ""
    return fallback if (not out or _violates_compliance(out)) else out   # I-9 금지어 필터
