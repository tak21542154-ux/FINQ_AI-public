"""무료 AI 시황 에이전트 (2026-07, Fable5)

llm_router(무료 우선: OpenRouter→Ollama→Anthropic→규칙)로 시황 코멘트를 생성해
① 텔레그램 발송 ② 그누보드 게시판 자동 등록 ③ 앱 /api/ai/commentary 조회 로 전달.

핵심: 유료 키가 하나도 없어도 규칙기반으로 "항상" 코멘트가 나온다(고객 경험 무중단).
키를 넣으면(사장이 무료 AI 로그인 후 OPENROUTER_API_KEY) 자동으로 품질이 올라간다.

설정:
  MARKET_AI_ENABLED=1        주기 발송 루프 기동(기본 0 — 수동 트리거만)
  MARKET_AI_INTERVAL_SEC     기본 21600(6시간)
  MARKET_AI_TELEGRAM=1       텔레그램 발송
  MARKET_AI_BOARD=alpha_news 그누보드 게시판 bo_table (미설정 시 게시판 스킵)
"""
from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timezone, timedelta

import httpx

from app.ai.llm_router import ai_text

logger = logging.getLogger(__name__)
KST = timezone(timedelta(hours=9))

# 최신 코멘트 캐시 (앱 /api/ai/commentary 가 읽음 — DB 불필요한 경량 전달)
_LATEST: dict = {"text": "", "provider": "", "at": None, "title": ""}


def _rule_comment(idx: dict) -> str:
    """규칙기반 폴백 — LLM 없이도 지수/등락으로 한국어 코멘트 구성."""
    kospi = idx.get("kospi_change_pct", 0.0)
    tone = "상승" if kospi > 0.3 else ("하락" if kospi < -0.3 else "보합")
    # ★투자자문 표현을 걷어냈다(2026-09-17)★ 종전에는 「분할 대응 **권장**」·
    #   「관망 우위」·「…으로 **규율 대응하세요**」였다 — 셋 다 무엇을 하라는 말이다.
    #   CLAUDE.md 절대 원칙이 금하는 투자자문 표현이고, 이 글은 고객 화면
    #   (`api/routes/ai_commentary`)으로 나간다. 잰 것만 적고 판단은 고객이 한다.
    risk = "변동성이 컸습니다." if abs(kospi) > 1.0 else "등락이 제한적이었습니다."
    regime = _regime_sentence(idx, for_prompt=False)
    events = idx.get("event_sentence_past") or ""
    return (f"코스피 {tone}({kospi:+.2f}%). {risk} "
            + (f"{regime} " if regime else "")
            + (f"{events} " if events else "")
            + "예약해 두신 매매 조건(익절/보유선)은 설정하신 대로 실행됩니다.")


async def _fetch_market_context() -> dict:
    """지수/등락 등 간단한 시장 컨텍스트. 실패해도 기본값으로 진행."""
    ctx = {"kospi_change_pct": 0.0, "kosdaq_change_pct": 0.0}
    try:
        import FinanceDataReader as fdr
        for key, sym in (("kospi_change_pct", "KS11"), ("kosdaq_change_pct", "KQ11")):
            df = fdr.DataReader(sym)
            if len(df) >= 2:
                prev, cur = float(df["Close"].iloc[-2]), float(df["Close"].iloc[-1])
                if prev > 0:
                    ctx[key] = round((cur - prev) / prev * 100, 2)
    except Exception as e:  # noqa: BLE001
        logger.info("[market-ai] 지수 조회 실패(기본값 사용): %s", e)
    # 매크로 국면(VIX·금리·달러·유가) — 실패하면 싣지 않는다(가짜 값 금지).
    try:
        from app.services.market_regime import get_regime_async
        payload = await get_regime_async()
        if payload.get("available"):
            ctx["regime"] = payload["regime"]
            ctx["indicators"] = {row["key"]: row["value"] for row in payload.get("indicators", [])}
    except Exception as e:  # noqa: BLE001
        logger.info("[market-ai] 국면 조회 실패(생략): %s", e)
    # 경제지표 일정(고중요도) — 발표 앞두고 변동성이 커지는 구간을 사실로만 적는다.
    try:
        from app.services.economic_calendar import event_risk, get_calendar_async
        cal = await get_calendar_async()
        if cal.get("available"):
            ctx["events"] = event_risk(cal)
            ctx["event_sentence"] = _event_sentence(cal, for_prompt=True)
            ctx["event_sentence_past"] = _event_sentence(cal, for_prompt=False)
    except Exception as e:  # noqa: BLE001
        logger.info("[market-ai] 일정 조회 실패(생략): %s", e)
    return ctx


def _event_sentence(cal: dict, *, for_prompt: bool) -> str:
    """고중요도 일정을 사실 문장으로. 없으면 빈 문자열(지어내지 않는다)."""
    nexts = (cal or {}).get("next") or []
    if not nexts:
        return ""
    items = [
        f"{e['title']}({e['kst']}{'' if (e.get('country_kr') or '미국') == '미국' else ' ' + str(e.get('country_kr'))})"
        for e in nexts[:3]
    ]
    verb = "예정입니다" if for_prompt else "예정이었습니다"
    return f"72시간 내 주요 지표 발표 {len(items)}건이 {verb}: " + ", ".join(items) + "."


def _regime_sentence(ctx: dict, *, for_prompt: bool) -> str:
    """국면 지표를 **사실 문장**으로. 투자권유 어휘는 넣지 않는다."""
    reg = ctx.get("regime") or {}
    if reg.get("score") is None:
        return ""
    ind = ctx.get("indicators") or {}
    parts = []
    for key, label, unit in (
        ("vix", "VIX", ""), ("us10y", "미 10년물", "%"), ("usdkrw", "원/달러", "원"),
        ("dxy", "달러인덱스", ""), ("wti", "WTI", "$"),
    ):
        value = ind.get(key)
        if value is not None:
            parts.append(f"{label} {value}{unit}")
    head = f"시장 국면은 {reg.get('label')}({reg.get('score')}/100)"
    if for_prompt:
        head += "입니다."
        return head + ((" " + ", ".join(parts) + "입니다. ") if parts else " ")
    return head + (", " + ", ".join(parts) if parts else "") + "였습니다."


async def generate_market_comment() -> dict:
    """무료 우선 LLM 으로 시황 코멘트 생성 → {text, provider, title}."""
    ctx = await _fetch_market_context()
    now = datetime.now(KST)
    title = f"[AI 시황] {now:%m/%d %H:%M} 시장 코멘트"
    system = ("너는 한국 주식/코인 시황 애널리스트다. 과장/투자권유 없이 사실 기반으로 "
              "3~4문장, 존댓말, 리스크 언급 포함. 특정 종목 매수 추천 금지(법적).")
    prompt = (_regime_sentence(ctx, for_prompt=True)
              + (ctx.get("event_sentence", "") + " " if ctx.get("event_sentence") else "")
              + f"코스피 {ctx['kospi_change_pct']:+.2f}%, 코스닥 {ctx['kosdaq_change_pct']:+.2f}%. "
              f"오늘 시장 분위기와 대응 원칙을 간결히 코멘트해줘.")
    r = await ai_text(prompt, system=system, max_tokens=350,
                      rule_fallback=lambda: _rule_comment(ctx))
    _LATEST.update({"text": r["text"], "provider": r["provider"],
                    "at": now.isoformat(), "title": title})
    return {"title": title, **r}


def latest_commentary() -> dict:
    """앱/어드민 조회용 — 마지막 생성 코멘트."""
    return dict(_LATEST)


async def _post_telegram(title: str, text: str, provider: str) -> bool:
    token = os.environ.get("TELEGRAM_DEPOSIT_BOT_TOKEN", "") or os.environ.get("TELEGRAM_BOT_TOKEN", "")
    chat = (os.environ.get("TELEGRAM_ADMIN_CHAT_IDS", "") or os.environ.get("TELEGRAM_ALERT_CHAT_ID", "")).split(",")[0].strip()
    if not (token and chat):
        return False
    body = f"📰 <b>{title}</b>\n\n{text}\n\n<i>· AI: {provider}</i>"
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.post(f"https://api.telegram.org/bot{token}/sendMessage",
                             json={"chat_id": chat, "text": body, "parse_mode": "HTML"})
            return r.status_code == 200
    except Exception:  # noqa: BLE001
        return False


async def _post_board(title: str, text: str) -> bool:
    """그누보드 게시판 등록 (GNUBOARD_DB_URL + MARKET_AI_BOARD 설정 시)."""
    bo_table = os.environ.get("MARKET_AI_BOARD", "").strip()
    if not bo_table:
        return False
    try:
        from app.services import gnuboard_writer  # 있으면 사용
        return bool(await gnuboard_writer.write_post(bo_table, title, text, writer="AI"))
    except Exception as e:  # noqa: BLE001
        logger.info("[market-ai] 게시판 등록 스킵(gnuboard_writer 미구성): %s", e)
        return False


async def post_daily_commentary() -> dict:
    """생성 + 텔레그램/게시판 발송. 수동 트리거(/api/ai/commentary/run)와 루프가 공용."""
    c = await generate_market_comment()
    tg = brd = False
    if os.environ.get("MARKET_AI_TELEGRAM", "1").lower() not in ("0", "false", "no"):
        tg = await _post_telegram(c["title"], c["text"], c["provider"])
    brd = await _post_board(c["title"], c["text"])
    logger.info("[market-ai] 코멘트 생성(provider=%s) 텔레그램=%s 게시판=%s", c["provider"], tg, brd)
    return {**c, "telegram": tg, "board": brd}


async def market_ai_loop() -> None:
    """주기 시황 발송 — main.py lifespan. MARKET_AI_ENABLED=1 일 때만."""
    if os.environ.get("MARKET_AI_ENABLED", "").lower() not in ("1", "true", "yes"):
        logger.info("[market-ai] 비활성 (MARKET_AI_ENABLED=0) — 수동 트리거만 사용")
        return
    interval = int(os.environ.get("MARKET_AI_INTERVAL_SEC", "21600"))
    while True:
        try:
            await post_daily_commentary()
        except Exception as e:  # noqa: BLE001
            logger.warning("[market-ai] 루프 오류: %s", e)
        await asyncio.sleep(interval)
