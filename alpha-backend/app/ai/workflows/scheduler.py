"""워크플로우 스케줄러 — Korean 자연어 schedule 문자열 파싱 + asyncio 틱.

지원 패턴 예시:
  "평일 08:30 KST"
  "평일 09:00, 12:00, 15:00 KST"
  "금 18:00 KST"
  "매일 07:00"
  "월 09:00"
  "1일 09:00"          (매월 1일)
  "08:30, 18:00"

매분 1회 깨어나 due 한 워크플로우만 실행. 동일 분 중복 실행 방지.
LLM 호출은 executor.run_workflow 가 담당 (key 없으면 더미).
"""
from __future__ import annotations

import asyncio
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

from app.ai.workflows.registry import list_workflows, WorkflowDef
from app.ai.workflows.executor import run_workflow

logger = logging.getLogger(__name__)

KST = timezone(timedelta(hours=9))

WEEKDAY_KR = {
    "월": 0, "화": 1, "수": 2, "목": 3, "금": 4, "토": 5, "일": 6,
}
WEEKDAY_ALIASES = {
    "평일": {0, 1, 2, 3, 4},
    "주말": {5, 6},
    "매일": {0, 1, 2, 3, 4, 5, 6},
}


@dataclass(frozen=True)
class ScheduleSlot:
    """단일 시간 슬롯 — weekdays(0=월) + hour + minute + 매월 day_of_month (옵션)."""
    weekdays: frozenset[int]
    hour: int
    minute: int
    day_of_month: Optional[int] = None

    def is_due(self, now: datetime) -> bool:
        if self.day_of_month is not None and now.day != self.day_of_month:
            return False
        if now.weekday() not in self.weekdays:
            return False
        return now.hour == self.hour and now.minute == self.minute


_TIME_RE = re.compile(r"\b(\d{1,2}):(\d{2})\b")
_DAY_OF_MONTH_RE = re.compile(r"(\d+)일")


def parse_schedule(text: str) -> list[ScheduleSlot]:
    """schedule 문자열 → ScheduleSlot 리스트."""
    if not text:
        return []
    s = text.strip()

    # 요일 부분 결정
    weekdays: set[int] = set()
    day_of_month: Optional[int] = None
    leading = s
    # '매월'·'매달' 은 "월요일"이 아니라 주기다 — 먼저 지우지 않으면 매월 N일 스케줄이
    # '1일 AND 월요일' 로 좁혀져 사실상 영원히 실행되지 않는다(2026-11-15 발견).
    for word in ("매월", "매달"):
        leading = leading.replace(word, "")
    for alias, days in WEEKDAY_ALIASES.items():
        if alias in s:
            weekdays |= days
            leading = leading.replace(alias, "")
    for kr, idx in WEEKDAY_KR.items():
        # 단어 경계 — '월요일' 같은 표현도 잡되 '12월' 처럼은 잡지 않음
        if re.search(rf"(^|[^0-9]){kr}(요일)?(\s|$|,)", leading):
            weekdays.add(idx)
            leading = re.sub(rf"(^|[^0-9]){kr}(요일)?", r"\1", leading)

    # 매월 N일 패턴
    dom = _DAY_OF_MONTH_RE.search(leading)
    if dom:
        day_of_month = int(dom.group(1))
        leading = _DAY_OF_MONTH_RE.sub("", leading)

    if not weekdays:
        weekdays = WEEKDAY_ALIASES["매일"]  # 디폴트 — 매일

    # 시각 추출 — 한 줄에 여러 개 가능
    slots: list[ScheduleSlot] = []
    for m in _TIME_RE.finditer(leading):
        h = int(m.group(1))
        mn = int(m.group(2))
        if not (0 <= h <= 23 and 0 <= mn <= 59):
            continue
        slots.append(ScheduleSlot(
            weekdays=frozenset(weekdays),
            hour=h, minute=mn,
            day_of_month=day_of_month,
        ))
    return slots


def is_workflow_due(wf: WorkflowDef, now: datetime) -> bool:
    if wf.on_demand_only:
        return False
    for slot in parse_schedule(wf.schedule):
        if slot.is_due(now):
            return True
    return False


def list_due_workflows(now: Optional[datetime] = None) -> list[WorkflowDef]:
    n = now or datetime.now(KST)
    return [wf for wf in list_workflows() if is_workflow_due(wf, n)]


# ───────────────────────────────────────────────────────────────────
# Telegram 발송 — 결과 자동 전송
# ───────────────────────────────────────────────────────────────────
def _push_to_telegram(wf: WorkflowDef, output_md: str) -> bool:
    try:
        from app.services.telegram_alert import send_telegram_alert
    except ImportError:
        return False
    # 텔레그램은 HTML 일부만 지원 — 마크다운 헤더는 굵게 변환
    text = output_md
    # 너무 길면 자르기 (Telegram 4096 자 제한)
    if len(text) > 3800:
        text = text[:3800] + "\n\n... (생략)"
    header = f"<b>{wf.emoji} {wf.name}</b>\n\n"
    return send_telegram_alert(header + text)


# ───────────────────────────────────────────────────────────────────
# 메인 루프
# ───────────────────────────────────────────────────────────────────
async def run_workflow_scheduler_loop(*, push_to_telegram: bool = True) -> None:
    """매분 1회 due 워크플로우 실행. main.py lifespan 에서 asyncio.create_task 로 시작."""
    logger.info("[workflow_scheduler] 시작 — 매분 점검")

    # 동일 분 중복 실행 방지: 키 = (workflow_name, yyyy-mm-dd HH:MM KST)
    last_fired: set[str] = set()

    while True:
        try:
            now = datetime.now(KST)
            minute_key_base = now.strftime("%Y-%m-%d %H:%M")
            due = list_due_workflows(now)
            for wf in due:
                key = f"{wf.name}@{minute_key_base}"
                if key in last_fired:
                    continue
                last_fired.add(key)
                logger.info(f"[workflow_scheduler] {wf.name} 트리거 ({minute_key_base} KST)")
                try:
                    # FastAPI 외부 — 별도 스레드 풀로 sync run_workflow 호출
                    rec = await asyncio.to_thread(run_workflow, wf.name, None)
                    if push_to_telegram:
                        _push_to_telegram(wf, rec.get("output_md", ""))
                except Exception as e:
                    logger.error(f"[workflow_scheduler] {wf.name} 실패: {e}")

            # 메모리 보호 — 25시간 이상 된 키 제거 (set size 무한 증가 방지)
            if len(last_fired) > 1500:
                cutoff = (now - timedelta(hours=25)).strftime("%Y-%m-%d %H:%M")
                last_fired = {k for k in last_fired if k.split("@", 1)[1] >= cutoff}

            # 다음 정시 분까지 대기 (드리프트 방지)
            now2 = datetime.now(KST)
            wait_s = max(1.0, 60 - now2.second - now2.microsecond / 1_000_000)
            await asyncio.sleep(wait_s)
        except Exception as e:
            logger.error(f"[workflow_scheduler] 루프 오류: {e}")
            await asyncio.sleep(60)
