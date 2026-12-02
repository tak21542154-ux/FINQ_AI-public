#!/usr/bin/env python
"""화면 추적 비콘(`/api/track`)의 "보내도 되는 이벤트" 목록(`TRACK_EVENTS`)과
"목록에 없을 때 쓰는 이름"(`OTHER_SCREEN`)이 데스크톱·모바일 두 파일 머리말에서
스스로 "백엔드 VALID_EVENTS 와 같은 집합에서 고른다"고 선언하는데(lane:dev
2026-10-26 — Q-082~Q-108 과 같은 "사본" 계열 탐색 중 발견. §178, 소스 직접
확인 — 추측 아님), 대조하는 스크립트가 0곳이었다:

  · PC `alpha-desktop/src/lib/appTrackPath.ts`
      TRACK_EVENTS = ['pageview', 'app_open', 'signup_start']
      "보내도 되는 이벤트 — 백엔드 `VALID_EVENTS` 와 같은 집합에서 고른다."
  · 폰 `alpha-mobile/src/lib/appTrackPath.ts`
      TRACK_EVENTS = ['pageview', 'app_open', 'signup_start']
      "보내도 되는 이벤트인가 — 백엔드 `VALID_EVENTS` 와 같은 집합."
  · 백엔드 `alpha-backend/app/api/routes/analytics.py`
      VALID_EVENTS = {"pageview", "signup_start", "app_open", "custom"}
      (`/api/track` 라우트: event not in VALID_EVENTS 이면 "custom" 으로 접는다)

`TRACKED_SCREENS`(화면 이름 목록)·`trackPath()` 의 `/pc/`·`/app/` 접두어는 두
파일 머리말이 스스로 "다른 것은 이것 하나뿐이다" 라며 **의도적으로 다르다**고
선언한 자리라 대조 대상에서 뺀다 — PC 는 라우터가 없고(화면 둘 + 모달), 폰은
expo-router 경로라 같은 모양일 수 없다.

갈라지면 무엇이 깨지는가: ① PC·폰 `TRACK_EVENTS` 가 갈리면 한쪽 앱만 특정
이벤트를 "보내도 된다"고 믿고 보내는데, 그 이벤트가 상대 앱의 허용 목록에는
없어 **어드민 집계 모양이 기기마다 달라진다**(사람이 "왜 폰에서만 저 이벤트가
없지" 로 오판하게 된다). ② `TRACK_EVENTS` 에 있는 값이 백엔드 `VALID_EVENTS`
에는 없으면, 클라이언트는 "보내도 되는 이벤트" 라고 믿고 보내지만 서버가 그
사건을 조용히 `custom` 으로 접어 **원래 사건명이 영영 사라진다**(§178 — 서버
로그는 "custom" 만 남고 그게 무엇이었는지 추적 불가). ③ `OTHER_SCREEN` 값이
갈리면 어드민 「상위 페이지」 표에 "other" 와 다른 문자열이 같은 뜻으로 섞여
들어간다.

실행: python scripts/check_track_event_parity.py
종료코드 0 = 같다(또는 건너뜀) / 1 = 갈라졌다
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "appTrackPath.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "appTrackPath.ts"
BACKEND_FILE = ROOT / "alpha-backend" / "app" / "api" / "routes" / "analytics.py"

_TRACK_EVENTS_RE = re.compile(
    r"export const TRACK_EVENTS\s*=\s*\[([^\]]*)\]"
)
_OTHER_SCREEN_RE = re.compile(
    r"export const OTHER_SCREEN\s*=\s*'([^']*)'"
)
_VALID_EVENTS_RE = re.compile(
    r"^VALID_EVENTS\s*=\s*\{([^}]*)\}", re.MULTILINE
)
_STR_ITEM_RE = re.compile(r"'([^']*)'|\"([^\"]*)\"")


def _str_list(blob: str) -> list[str]:
    out: list[str] = []
    for m in _STR_ITEM_RE.finditer(blob):
        out.append(m.group(1) if m.group(1) is not None else m.group(2))
    return out


def read_frontend(path: Path) -> tuple[list[str], str]:
    text = path.read_text(encoding="utf-8")
    m_events = _TRACK_EVENTS_RE.search(text)
    m_other = _OTHER_SCREEN_RE.search(text)
    if not m_events:
        raise RuntimeError(f"{path}: TRACK_EVENTS 를 못 찾았다")
    if not m_other:
        raise RuntimeError(f"{path}: OTHER_SCREEN 를 못 찾았다")
    return _str_list(m_events.group(1)), m_other.group(1)


def read_backend_valid_events(path: Path) -> set[str]:
    text = path.read_text(encoding="utf-8")
    m = _VALID_EVENTS_RE.search(text)
    if not m:
        raise RuntimeError(f"{path}: VALID_EVENTS 를 못 찾았다")
    return set(_str_list(m.group(1)))


def main() -> int:
    if not DESKTOP_FILE.exists() or not MOBILE_FILE.exists() or not BACKEND_FILE.exists():
        print("건너뜀 — appTrackPath.ts(PC/폰) 또는 analytics.py 가 없다")
        return 0

    desktop_events, desktop_other = read_frontend(DESKTOP_FILE)
    mobile_events, mobile_other = read_frontend(MOBILE_FILE)
    backend_valid = read_backend_valid_events(BACKEND_FILE)

    print("=== 추적 이벤트(TRACK_EVENTS)·기타 화면 이름(OTHER_SCREEN) 대조 ===\n")

    bad = 0

    if desktop_events != mobile_events:
        bad += 1
        print("  ❌ TRACK_EVENTS 가 PC·폰 사이에서 갈라졌다")
        print(f"       데스크톱={desktop_events!r}")
        print(f"       모바일 ={mobile_events!r}")

    if desktop_other != mobile_other:
        bad += 1
        print("  ❌ OTHER_SCREEN 이 PC·폰 사이에서 갈라졌다")
        print(f"       데스크톱={desktop_other!r}")
        print(f"       모바일 ={mobile_other!r}")

    for label, events in (("데스크톱", desktop_events), ("모바일", mobile_events)):
        missing = [e for e in events if e not in backend_valid]
        if missing:
            bad += 1
            print(f"  ❌ {label} TRACK_EVENTS 중 백엔드 VALID_EVENTS 에 없는 값: {missing!r}")
            print(f"       (서버가 이 값을 받으면 조용히 'custom' 으로 접어 원래 사건명을 잃는다)")
            print(f"       백엔드 VALID_EVENTS={sorted(backend_valid)!r}")

    if bad == 0:
        print(f"  ✅ 같다 (TRACK_EVENTS={desktop_events!r}, OTHER_SCREEN={desktop_other!r}, "
              f"백엔드 VALID_EVENTS 포함)")
        return 0
    print(f"\n=== 갈라짐 {bad}건 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
