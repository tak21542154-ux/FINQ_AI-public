"""시장 브리핑 서비스 (Market Briefing Service)

AI Scan Lab 스타일 — 매일 2회 (06:00 / 18:00 KST) 자동 생성:
  • Top 30 카드 — 회원 보유/관심/거래량 상위 종목 핵심 지표
  • Top 10 심층 분석 — 기술적 신호 + 모멘텀 점수 + 추천 행동

supermemory.ai 컨셉 차용: 생성 결과를 인메모리 캐시 + 일자별 디스크 파일로 영속화.
크로스 세션 컨텍스트로 재활용 가능 (어드민 LLM 어시스턴트가 과거 브리핑 참조).

참고: 외부 뉴스/공시 데이터 연동은 v9.1 후속 (현재는 자체 가격/거래량 기반 점수).
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Optional

from sqlalchemy import func

from app.services.price_history import fetch_quotes_map_sync

logger = logging.getLogger(__name__)

KST = timezone(timedelta(hours=9))
BRIEFING_DIR = Path(os.getenv("BRIEFING_DIR", "/tmp/alpha_briefing"))
BRIEFING_DIR.mkdir(parents=True, exist_ok=True)

# 인메모리 캐시: { "2026-05-12_morning": {...}, "2026-05-12_evening": {...} }
_cache: dict[str, dict] = {}


# ─────────────────────────────────────────────────────────────────────────────
# 점수 계산 (간단 모멘텀 + 거래대금 가중)
# ─────────────────────────────────────────────────────────────────────────────

def _score_symbol(price: float, change_pct: float, volume: float) -> tuple[float, str]:
    """단순 점수: change_pct * log(volume).
    반환 (score, signal_label)
    """
    import math
    vol_weight = math.log10(max(volume, 1.0) + 1.0)
    score = change_pct * vol_weight

    if score >= 8:
        return score, "강매수"
    if score >= 3:
        return score, "매수"
    if score >= -3:
        return score, "보유"
    if score >= -8:
        return score, "매도"
    return score, "강매도"


# ─────────────────────────────────────────────────────────────────────────────
# 카드 수집
# ─────────────────────────────────────────────────────────────────────────────

# 회원 활동이 없을 때 사용할 시드 종목 (KOSPI 대형주)
_SEED_STOCKS: list[tuple[str, str]] = [
    ("005930", "삼성전자"), ("000660", "SK하이닉스"), ("373220", "LG에너지솔루션"),
    ("035420", "NAVER"), ("035720", "카카오"), ("207940", "삼성바이오로직스"),
    ("005380", "현대차"), ("000270", "기아"), ("068270", "셀트리온"),
    ("051910", "LG화학"), ("006400", "삼성SDI"), ("028260", "삼성물산"),
    ("012330", "현대모비스"), ("055550", "신한지주"), ("105560", "KB금융"),
    ("086790", "하나금융지주"), ("316140", "우리금융지주"), ("017670", "SK텔레콤"),
    ("030200", "KT"), ("096770", "SK이노베이션"), ("011170", "롯데케미칼"),
    ("010130", "고려아연"), ("010950", "S-Oil"), ("000810", "삼성화재"),
    ("015760", "한국전력"), ("011200", "HMM"), ("259960", "크래프톤"),
    ("251270", "넷마블"), ("036570", "엔씨소프트"), ("086280", "현대글로비스"),
]


def _collect_top_cards(db, limit: int = 30) -> list[dict]:
    """회원이 가장 많이 거래/보유 중인 종목 Top N — 가격 + 변동율 + 신호."""
    try:
        from app.models.models import Order, ScheduledStrategy

        # 최근 7일 주문량 + 예약 매매에서 인기 종목 추출
        since = datetime.now(timezone.utc) - timedelta(days=7)

        order_rows = (
            db.query(
                Order.stock_code.label("code"),
                Order.stock_name.label("name"),
                func.count(Order.id).label("order_count"),
                func.sum(Order.executed_quantity).label("total_qty"),
            )
            .filter(Order.created_at >= since)
            .group_by(Order.stock_code, Order.stock_name)
            .order_by(func.count(Order.id).desc())
            .limit(limit * 2)
            .all()
        )

        sched_rows = (
            db.query(
                ScheduledStrategy.symbol.label("code"),
                ScheduledStrategy.symbol_name.label("name"),
                func.count(ScheduledStrategy.id).label("sched_count"),
            )
            .filter(ScheduledStrategy.created_at >= since)
            .group_by(ScheduledStrategy.symbol, ScheduledStrategy.symbol_name)
            .all()
        )
        sched_map = {r.code: r.sched_count for r in sched_rows}

        # ── 후보 종목 확정 (회원 활동 우선 → 부족분은 시드 대형주로 보충) ──
        candidates: list[tuple[str, str, int]] = []  # (code, name, order_count)
        seen: set[str] = set()
        for row in order_rows:
            if not row.code or row.code in seen:
                continue
            seen.add(row.code)
            candidates.append((row.code, row.name or row.code, row.order_count))
            if len(candidates) >= limit:
                break
        for code, name in _SEED_STOCKS:
            if len(candidates) >= limit:
                break
            if code in seen:
                continue
            seen.add(code)
            candidates.append((code, name, 0))

        # ── 시세 조회 (실데이터) ──────────────────────────────────────────────
        # ★§178★ 과거엔 price=random.randint(5000,500000),
        #   change_pct=random.uniform(-5,6), volume=random 로 **가짜 시세**를 만들어
        #   _score_symbol 에 넣고 '강매수/매수/매도' 신호와 "진입 검토" 문구까지
        #   붙여 브리핑으로 내보냈다. 시세가 없으면 그 종목은 **카드에서 뺀다**.
        quotes = fetch_quotes_map_sync([c for c, _, _ in candidates])
        if not quotes:
            logger.warning(
                "[Briefing] 시세 조회 실패(후보 %d종목 전부) — 빈 브리핑 반환 "
                "(§178: 추정치로 대체하지 않음)", len(candidates)
            )
            return []

        cards: list[dict] = []
        dropped: list[str] = []
        for code, name, order_count in candidates:
            q = quotes.get(code)
            if not q:
                dropped.append(code)
                continue
            score, signal = _score_symbol(q["price"], q["change_pct"], q["volume"])
            cards.append({
                "code": code,
                "name": name,
                "price": q["price"],
                "change_pct": q["change_pct"],
                "volume": q["volume"],
                "order_count": order_count,
                "sched_count": sched_map.get(code, 0),
                "score": round(score, 2),
                "signal": signal,
            })

        if dropped:
            logger.info("[Briefing] 시세 없음 → 카드 제외 %d종목: %s",
                        len(dropped), ", ".join(dropped[:10]))
        return cards
    except Exception as e:
        logger.error(f"[Briefing] 카드 수집 오류: {e}")
        return []


def _collect_deep_analysis(cards: list[dict], top_n: int = 10) -> list[dict]:
    """Top N 카드의 신호 해설 + 코멘트.

    컴플라이언스: '권장·적합' 같은 **투자권유 어투를 쓰지 않는다.** 관측된 지표가
    무엇인지만 서술하고 판단은 이용자 몫으로 남긴다(투자자문·일임 아님).
    """
    sorted_cards = sorted(cards, key=lambda c: abs(c["score"]), reverse=True)[:top_n]
    out: list[dict] = []
    for c in sorted_cards:
        signal = c["signal"]
        if signal == "강매수":
            action = "📈 강한 매수 신호 — 거래량 동반 상승"
            risk = "고변동 구간 — 손실 위험 큼"
        elif signal == "매수":
            action = "🟢 매수 신호 — 상승 추세 관측"
            risk = "추세 미확정 구간"
        elif signal == "보유":
            action = "🟡 중립 — 뚜렷한 신호 없음"
            risk = "방향성 불명확"
        elif signal == "매도":
            action = "🔴 매도 신호 — 추세 약화 관측"
            risk = "하락 전환 가능성"
        else:  # 강매도
            action = "📉 강한 매도 신호 — 매도 압력 급증"
            risk = "추가 하락 리스크"

        out.append({
            **c,
            "action": action,
            "risk": risk,
            "comment": f"최근 주문 {c['order_count']}건 · 예약 매매 {c['sched_count']}건 — 회원 관심도 상위 (점수 {c['score']})",
        })
    return out


# ─────────────────────────────────────────────────────────────────────────────
# 생성 + 저장
# ─────────────────────────────────────────────────────────────────────────────

def _slot_name() -> str:
    """현재 시각으로 morning/evening 슬롯 결정."""
    h = datetime.now(KST).hour
    return "morning" if h < 12 else "evening"


def _key(date_str: str, slot: str) -> str:
    return f"{date_str}_{slot}"


def generate_briefing(db, slot: Optional[str] = None) -> dict:
    """브리핑 1건 생성 → 캐시 + 파일 저장."""
    now_kst = datetime.now(KST)
    date_str = now_kst.strftime("%Y-%m-%d")
    s = slot or _slot_name()

    cards = _collect_top_cards(db, limit=30)
    deep = _collect_deep_analysis(cards, top_n=10)

    briefing = {
        "date": date_str,
        "slot": s,
        "generated_at": now_kst.isoformat(),
        # §178: 시세 출처와 성격을 명시한다. 카드가 0건이면 '데이터 없음'이 정답이다.
        "source": "fdr" if cards else "unavailable",
        "notice": (
            "FinanceDataReader 일봉 실데이터 기반 참고 지표입니다. "
            "투자권유·수익보장이 아니며, 투자 판단과 책임은 본인에게 있습니다."
            if cards else
            "시세 데이터를 가져오지 못해 이번 브리핑은 비어 있습니다. "
            "추정치로 대체하지 않습니다."
        ),
        "cards_total": len(cards),
        "cards": cards,
        "deep": deep,
        "summary": {
            "strong_buy": sum(1 for c in cards if c["signal"] == "강매수"),
            "buy": sum(1 for c in cards if c["signal"] == "매수"),
            "hold": sum(1 for c in cards if c["signal"] == "보유"),
            "sell": sum(1 for c in cards if c["signal"] == "매도"),
            "strong_sell": sum(1 for c in cards if c["signal"] == "강매도"),
        },
    }

    _cache[_key(date_str, s)] = briefing

    try:
        path = BRIEFING_DIR / f"{date_str}_{s}.json"
        path.write_text(json.dumps(briefing, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception as e:
        logger.warning(f"[Briefing] 파일 저장 실패: {e}")

    logger.info(f"[Briefing] 생성 완료: {date_str} {s} — 카드 {len(cards)}, 심층 {len(deep)}")
    return briefing


def get_latest_briefing() -> Optional[dict]:
    """캐시에서 가장 최근 브리핑 반환 (없으면 파일 로드 시도)."""
    if _cache:
        latest_key = max(_cache.keys())
        return _cache[latest_key]

    files = sorted(BRIEFING_DIR.glob("*.json"), reverse=True)
    if files:
        try:
            data = json.loads(files[0].read_text(encoding="utf-8"))
            _cache[_key(data["date"], data["slot"])] = data
            return data
        except Exception:
            return None
    return None


def get_today_briefings() -> dict:
    """오늘 morning + evening 둘 다 반환."""
    today = datetime.now(KST).strftime("%Y-%m-%d")
    morning = _cache.get(_key(today, "morning"))
    evening = _cache.get(_key(today, "evening"))

    # 캐시 미스 시 디스크에서 로드 시도
    for slot, holder in (("morning", "morning"), ("evening", "evening")):
        if (holder == "morning" and not morning) or (holder == "evening" and not evening):
            path = BRIEFING_DIR / f"{today}_{slot}.json"
            if path.exists():
                try:
                    data = json.loads(path.read_text(encoding="utf-8"))
                    _cache[_key(today, slot)] = data
                    if slot == "morning":
                        morning = data
                    else:
                        evening = data
                except Exception:
                    pass

    return {"date": today, "morning": morning, "evening": evening}


# ─────────────────────────────────────────────────────────────────────────────
# 스케줄 루프 — 06:00 / 18:00 KST
# ─────────────────────────────────────────────────────────────────────────────

async def run_market_briefing_loop() -> None:
    """매일 06:00 / 18:00 KST 자동 생성."""
    from app.db.database import SessionLocal

    logger.info("[Briefing] 시장 브리핑 스케줄러 시작 (06:00 / 18:00 KST)")
    SLOTS_KST = [(6, "morning"), (18, "evening")]

    while True:
        try:
            now_kst = datetime.now(KST)
            # 다음 가장 가까운 슬롯 찾기
            next_slot_dt: Optional[datetime] = None
            next_slot_name: Optional[str] = None
            for hour, name in SLOTS_KST:
                cand = now_kst.replace(hour=hour, minute=0, second=0, microsecond=0)
                if now_kst >= cand:
                    cand += timedelta(days=1)
                if next_slot_dt is None or cand < next_slot_dt:
                    next_slot_dt = cand
                    next_slot_name = name

            wait_seconds = (next_slot_dt - now_kst).total_seconds()
            logger.info(f"[Briefing] 다음 슬롯 ({next_slot_name}) 까지 {wait_seconds:.0f}초")
            await asyncio.sleep(wait_seconds)

            # 생성은 DB 조회 + FDR 시세 30건(네트워크)이라 블로킹이다.
            # 이벤트 루프(주문 엔진·WS 브로드캐스트 등)를 멈추지 않도록 워커 스레드로 뺀다.
            def _generate_sync() -> None:
                db = SessionLocal()
                try:
                    generate_briefing(db, slot=next_slot_name)
                finally:
                    db.close()

            await asyncio.to_thread(_generate_sync)

            await asyncio.sleep(65)  # 중복 방지
        except Exception as e:
            logger.error(f"[Briefing] 루프 오류: {e}")
            await asyncio.sleep(300)
