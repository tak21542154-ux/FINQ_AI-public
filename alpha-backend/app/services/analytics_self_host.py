"""우리 사이트 안에서 옮겨 다닌 것을 «외부 유입» 으로 세지 않는다 (2026-09-17).

── 왜 이 파일이 생겼나(실측) ───────────────────────────────────────────────
어드민 「유입 소스」·「최다 유입」은 `referrer_host` 를 그대로 유입처로 쓴다. 그런데
자기 도메인을 걸러내는 줄이 **한 곳도 없었다**(전수 확인).

브라우저는 같은 사이트 안에서 링크를 눌러도 `Referer` 를 보낸다. 그래서 고객이
핀큐ai.com 첫 화면 → 제품 소개로 한 번만 옮겨도, 그 방문은 **「핀큐ai.com 에서 왔다」**
로 기록된다. 내부 이동은 외부 방문보다 훨씬 잦으므로 결과는 이렇게 된다:

  · 「최다 유입」 타일 — 실제 유입 채널(네이버·구글) 대신 **우리 도메인**이 뜬다.
  · 「유입 소스」 표  — 맨 윗줄이 우리 사이트다.
  · 채널 분류      — 내부 이동이 전부 `referral` 로 쌓여 `direct` 가 실제보다 작아진다.

★2026-09-17 실측이 이 문제를 더 키웠다★ 사이트 **루트**(핀큐ai.com/, 「한국AI투자센터」)
에는 추적 스크립트가 아예 없다. 즉 루트에 처음 닿은 것은 안 세고, 거기서 넘어간
다음 페이지만 세면서 그 유입처를 「우리 도메인」이라고 적는다. 첫 접점을 놓치고
두 번째 걸음을 유입으로 읽는 셈이다.

숫자가 «틀리는» 게 아니라 **뜻이 바뀐다.** 그걸 보고 광고를 어디에 쓸지 정하면
판단이 틀린다(§178).

── 어떻게 가르나 ──────────────────────────────────────────────────────────
★우리 도메인 목록을 «손으로 적지 않는다»★ `settings.CORS_ORIGINS` 가 이미 우리
프런트 전부를 적어 둔 정본이다. 거기서 호스트만 뽑아 쓴다 — 새 도메인이 붙으면
CORS 에 먼저 들어가므로 여기도 자동으로 따라온다. 두 벌로 두면 한쪽만 낡는다.

★거르는 일은 «읽을 때» 한다★ 수집은 `referrer_host` 를 그대로 저장한다. 저장할 때
버리면 「우리 페이지에서 왔다」와 「referrer 가 아예 없다」를 영영 구별할 수 없다.
"""
from __future__ import annotations

from functools import lru_cache
from urllib.parse import urlparse


def _host_of(origin: str) -> str | None:
    """`https://foo.com:443` → `foo.com`. `parse_referrer_host` 와 같은 규칙으로 다듬는다."""
    try:
        netloc = urlparse(origin.strip()).netloc.lower()
        if not netloc:
            netloc = urlparse("//" + origin.strip()).netloc.lower()
    except Exception:
        return None
    if "@" in netloc:
        netloc = netloc.split("@", 1)[1]
    if ":" in netloc:
        netloc = netloc.split(":", 1)[0]
    if netloc.startswith("www."):
        netloc = netloc[4:]
    return netloc or None


def _punycode(host: str) -> str | None:
    """한글 도메인은 브라우저가 **punycode** 로 보낸다 — 둘 다 넣어 둔다.

    `한국ai투자센터.com` 이 CORS 목록에 그 글자 그대로 있지만, `Referer` 헤더에는
    `xn--...` 로 온다. 한쪽만 넣으면 그 도메인의 내부 이동을 못 거른다.
    """
    try:
        encoded = host.encode("idna").decode("ascii")
        return encoded if encoded != host else None
    except Exception:
        return None


@lru_cache(maxsize=1)
def self_hosts() -> frozenset[str]:
    """우리 것으로 볼 호스트 전부(소문자·www 제거·punycode 포함)."""
    from app.core.config import settings

    hosts: set[str] = set()
    for origin in getattr(settings, "CORS_ORIGINS", []) or []:
        h = _host_of(str(origin))
        if not h:
            continue
        hosts.add(h)
        p = _punycode(h)
        if p:
            hosts.add(p)
    return frozenset(hosts)


def is_self_host(host: str | None) -> bool:
    """이 호스트가 우리 것인가. 하위 도메인도 우리 것으로 본다(`app.alpha-system.io`)."""
    h = (host or "").strip().lower()
    if not h:
        return False
    if h.startswith("www."):
        h = h[4:]
    if h in self_hosts():
        return True
    # ★점을 포함해 비교한다★ 그냥 `endswith("alpha-system.io")` 면
    #   `notalpha-system.io` 같은 남의 도메인까지 우리 것으로 삼킨다.
    return any(h.endswith("." + s) for s in self_hosts())


def external_host_expr(host_column):
    """내부 이동이면 «빈 값» 으로 보이게 하는 SQL 식.

    유입처를 고를 때 `coalesce(utm_source, nullif(referrer_host,''), 'direct')` 를
    쓰는 자리들이 이 식을 대신 받으면, 우리 도메인은 자연히 `direct` 로 떨어진다 —
    실제로 그게 맞다. 내부 이동은 **새 유입이 아니다.**
    """
    from sqlalchemy import case, func

    col = func.lower(func.coalesce(host_column, ""))
    conds = []
    for s in sorted(self_hosts()):
        conds.append(col == s)
        conds.append(col == f"www.{s}")
        conds.append(col.like(f"%.{s}"))
    if not conds:
        return host_column
    from sqlalchemy import or_

    return case((or_(*conds), ""), else_=func.coalesce(host_column, ""))


def external_only(host_column):
    """referrer 표에서 «남의 사이트» 만 남기는 조건."""
    from sqlalchemy import func, or_

    col = func.lower(func.coalesce(host_column, ""))
    conds = []
    for s in sorted(self_hosts()):
        conds.append(col == s)
        conds.append(col == f"www.{s}")
        conds.append(col.like(f"%.{s}"))
    if not conds:
        return None
    return ~or_(*conds)
