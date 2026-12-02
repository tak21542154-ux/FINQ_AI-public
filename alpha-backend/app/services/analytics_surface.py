"""방문 기록이 «어디서» 온 것인지 가른다 — 홈페이지 · 폰 앱 · PC 프로그램 (2026-09-17).

── 왜 이 파일이 생겼나(실측) ───────────────────────────────────────────────
폰·PC 에 「어느 화면을 봤다」 기록을 붙이면서 경로 앞에 `/app/`·`/pc/` 를 달았다.
그 코드의 주석은 이렇게 적혀 있다 — 「홈페이지 방문과 섞이지 않게」.

**그런데 섞이지 않게 만든 것은 보내는 쪽뿐이고, 읽는 쪽은 아무도 안 만들었다.**
`analytics.py` 의 어드민 집계 어디에도 경로를 가르는 줄이 없다(2026-09-17 전수 확인).
그대로 두면 폰 앱이 나가는 순간 이런 일이 벌어진다:

  · 「방문자」  — 앱을 켠 고객이 홈페이지 방문자로 섞인다.
  · 「세션」    — 앱을 다섯 번 켜면 세션 다섯 개다(실행마다 새 `app-…` 세션).
  · 「전환율」  — `가입 / 세션` 인데 분모만 부풀어 **조용히 낮아진다.**
  · 「유입 소스」— 앱에는 referrer·utm 이 없어 전부 `direct` 로 쌓인다.
  · 「상위 페이지」— 앱 화면(`/app/home`)이 홈페이지 인기글 목록에 끼어든다.

숫자가 «틀리는» 게 아니라 **뜻이 조용히 바뀐다.** 그걸 보고 마케팅을 판단하면
판단이 틀린다(§178). 그래서 세는 쪽에도 같은 경계를 둔다.

★지우는 게 아니라 «가른다»★ 앱·PC 사용량도 볼 값어치가 있는 숫자다. 버리지 않고
`surface` 로 나눠서 각각 물어볼 수 있게 한다.
"""
from __future__ import annotations

#: 폰 앱이 보내는 경로 접두어 (`alpha-mobile/src/lib/appTrackPath.ts`)
APP_PREFIX = "/app/"
#: PC 프로그램이 보내는 경로 접두어 (`alpha-desktop/src/lib/appTrackPath.ts`)
PC_PREFIX = "/pc/"

SURFACE_WEB = "web"
SURFACE_APP = "app"
SURFACE_PC = "pc"
#: 「가르지 않고 전부」 — 물어볼 수는 있지만 **기본값이 아니다.**
SURFACE_ALL = "all"

SURFACES = (SURFACE_WEB, SURFACE_APP, SURFACE_PC)
SURFACE_CHOICES = (*SURFACES, SURFACE_ALL)

#: 사람이 읽는 이름 — 어드민 화면이 숫자 옆에 무엇을 센 것인지 적을 수 있게.
SURFACE_LABEL = {
    SURFACE_WEB: "홈페이지",
    SURFACE_APP: "폰 앱",
    SURFACE_PC: "PC 프로그램",
    SURFACE_ALL: "전체(홈페이지+앱+PC)",
}

#: ★기본은 홈페이지★ 이 집계들은 원래 «사이트 트래픽» 을 재려고 만든 것이다.
#: 기본을 `all` 로 두면 옛 화면이 말없이 다른 뜻의 숫자를 보여 주게 된다.
DEFAULT_SURFACE = SURFACE_WEB


def surface_of(path: str | None) -> str:
    """이 경로가 어느 표면의 것인가. 모르면 홈페이지로 본다(그게 원래 값이었다)."""
    p = (path or "").strip()
    if p.startswith(APP_PREFIX):
        return SURFACE_APP
    if p.startswith(PC_PREFIX):
        return SURFACE_PC
    return SURFACE_WEB


def normalize_surface(value: str | None) -> str:
    """쿼리로 들어온 값을 다듬는다. 모르는 값은 **기본값**으로 — 오타로 전체가 나오지 않게."""
    v = (value or "").strip().lower()
    return v if v in SURFACE_CHOICES else DEFAULT_SURFACE


def surface_filter(path_column, surface: str):
    """SQLAlchemy 조건. `all` 이면 `None`(거르지 않음).

    ★`web` 은 «앱도 PC 도 아닌 것»이다★ 홈페이지 경로를 목록으로 적지 않는다 —
    적으면 새 페이지가 생길 때마다 조용히 빠진다.

    ★NULL 을 빈 문자열로 먼저 바꾼다★ SQL 에서 `NOT(NULL LIKE …)` 은 참이 아니라
    **NULL** 이라 그 행이 통째로 빠진다. 경로가 안 실린 옛 기록이 홈페이지 집계에서
    말없이 사라지는 것은 「방문자가 줄었다」로 읽힌다.
    """
    from sqlalchemy import func as _func

    s = normalize_surface(surface)
    if s == SURFACE_ALL:
        return None
    col = _func.coalesce(path_column, "")
    if s == SURFACE_APP:
        return col.like(f"{APP_PREFIX}%")
    if s == SURFACE_PC:
        return col.like(f"{PC_PREFIX}%")
    return ~(col.like(f"{APP_PREFIX}%") | col.like(f"{PC_PREFIX}%"))
