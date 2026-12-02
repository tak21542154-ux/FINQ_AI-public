"""backtest_usage — 「내 라이선스 › 백테스트 (최근 30일)」이 읽는 그 한 칸을 적는다.

★왜 이 파일이 생겼나(2026-09-30 · 소스로 셌다 · 추측 0건)★
  · `GET /api/account/license` 는 `usage.backtest_used_30d` 를 **세어 준다** —
    `app/api/routes/account.py:243` 이 `UserActivityEvent.event_type ==
    "backtest_run"` 을 30일치 센다.
  · 그 칸을 **두 기기가 이미 그린다**. 폰 `app/my-license.tsx:239`
    (`formatLimit(limits.backtest_monthly_limit, usage.backtest_used_30d)` →
    「백테스트 (최근 30일) 0회 / 10회」 + 진행 막대) · PC
    `src/lib/myLicenseView.ts:86`(`ROW_META` 의 `backtest` 줄 · 막대와 「초과」까지).
  · ★그런데 `"backtest_run"` 을 **적는 곳이 서버 전체에 0곳이었다**★
    (`grep -rn 'backtest_run' app/` → `account.py:247` **읽는 자리 하나뿐**).
    그래서 그 수는 고객이 백테스트를 몇 번 돌려도 **영원히 0** 이다. 무료체험
    고객은 한도가 10회라고 적힌 줄(`LICENSE_TIERS['trial']
    ['backtest_monthly_limit'] = 10`)에서 늘 「0회 / 10회」만 보므로 **몇 번
    남았는지 알 자리가 0곳**이었다.
  · 형제 칸 `ai_used_30d` 는 `ai_copilot.py:198` 이 진작 적고 있었다 —
    `record_activity(db, uid, "ai_copilot_call", feature="copilot.ask")`.
    두 칸을 같은 화면이 나란히 그리는데 **한쪽만 살아 있었다.**

★§178 — 안 돌아간 백테스트를 돌아간 것처럼 세지 않는다★
  · 이 기록은 **엔진이 실제로 성과를 낸 회차에만** 남긴다. 캔들을 못 받아
    `insufficient_data` 로 끝난 회차, 국내 선물·옵션처럼 나가기 전에 걸러진 회차,
    400/504 로 끊긴 회차는 **세지 않는다** — 고객이 결과를 못 받은 것을 한도에서
    깎으면 그것이 곧 없는 사용량을 지어내는 것이다.
  · 실패해도 본 흐름을 막지 않는다(`record_activity` 가 silent 다). 백테스트
    결과를 사용량 기록 때문에 잃는 일은 없어야 한다.

★한도는 여기서 막지 않는다★ `backtest_monthly_limit` 을 **강제하는 코드는 서버에
  0곳**이다(`get_backtest_monthly_limit` 호출부는 `account.py:280` 응답 한 곳뿐).
  이 조각은 「몇 번 썼나」를 참으로 만드는 것까지다 — 막을지 말지는 제품 결정이라
  여기서 조용히 정하지 않는다(`.ai-team/BACKLOG.md` 의 다음 조각).
"""
from __future__ import annotations

import logging
from typing import Any, Optional

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

#: `account.py` 가 세는 이름과 **한 글자도 달라선 안 된다**. 여기 한 곳에만 둔다.
BACKTEST_RUN_EVENT = "backtest_run"

#: `UserActivityEvent.feature` 는 `String(80)` 이라 `record_activity` 가 80자에서
#: 자른다. 어느 경로에서 돌린 것인지 알아볼 수 있을 만큼만 적는다.
FEATURE_MAX = 80


def backtest_run_feature(route: str, symbol: str | None = None) -> str:
    """`feature` 칸에 적을 한 줄 — `'backtest.simulate · 005930'` 꼴.

    ★어느 경로에서 돌았는지를 남긴다★ 백테스트 경로가 여럿이라(조건식·저장된
    전략·코인) 수만 세면 나중에 「어느 화면이 한도를 먹는가」를 못 가른다.
    종목을 모르는 회차에는 경로만 적는다(빈 값을 ` · ` 로 이어 붙이지 않는다).
    """
    head = (route or "").strip()
    tail = (symbol or "").strip()
    text = f"{head} · {tail}" if head and tail else head or tail
    return text[:FEATURE_MAX]


def record_backtest_run(
    db: Session,
    user_id: int,
    *,
    route: str,
    symbol: str | None = None,
    metadata: Optional[dict[str, Any]] = None,
) -> None:
    """백테스트 **한 회차가 실제로 성과를 냈을 때** 부른다.

    부르는 쪽이 「돌았는가」를 이미 판정한 뒤에 부르는 것이 규칙이다 — 이 함수는
    결과를 다시 들여다보지 않는다(경로마다 성공의 꼴이 달라, 여기서 다시 재면
    한 곳을 고칠 때 다른 곳이 조용히 어긋난다).
    """
    try:
        from app.services.user_activity import record_activity

        record_activity(
            db,
            user_id,
            BACKTEST_RUN_EVENT,
            feature=backtest_run_feature(route, symbol),
            metadata=metadata or None,
        )
    except Exception as exc:  # noqa: BLE001
        # `record_activity` 자체도 silent 지만 import 까지 감싼다 — 백테스트 결과를
        # 사용량 기록 때문에 잃는 일은 없어야 한다.
        logger.debug("backtest_run 기록 실패 (silent): %s", exc)
