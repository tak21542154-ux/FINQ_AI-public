#!/usr/bin/env python3
"""배포된 데스크톱 버전과 로컬 버전이 같은데 변경이 쌓였는지 검사한다.

★왜 필요한가★ 같은 일이 두 번 있었다.
  · 서버 7/19 · 로컬 8/9 둘 다 '1.0.30' → 35커밋이 묻혀 있었다
  · 배포판·로컬 둘 다 '1.0.34' → 19커밋이 쌓여 있었다(2026-08-25 발견)

버전이 같으면 electron-updater 가 **새 빌드를 업데이트로 보지 않는다.** 빌드해서
올려도 고객은 옛 버전을 그대로 쓴다. 빌드도 게이트도 전부 통과하므로 아무도
모른 채 지나간다 — 그래서 따로 본다.

★네트워크가 없으면 건너뛴다★ 배포 버전은 카페24에서 받아온다. 못 받으면 판정할
근거가 없으므로 '검사 못 함' 이라고 말하고 통과시킨다(막지 않는다).

실행: python scripts/check_desktop_version.py
종료코드 0 = 문제 없음 / 1 = 버전을 올려야 함
"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import sys
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parent.parent
LATEST_YML = "https://alphakai.cafe24.com/downloads/latest.yml"


def local_version() -> str:
    p = ROOT / "alpha-desktop" / "package.json"
    return json.loads(p.read_text(encoding="utf-8"))["version"]


def released_version() -> str | None:
    """배포된 버전. 못 가져오면 None — 추측하지 않는다."""
    try:
        with urllib.request.urlopen(LATEST_YML, timeout=20) as r:
            body = r.read().decode("utf-8", "replace")
    except Exception:  # noqa: BLE001
        return None
    m = re.search(r"^version:\s*(\S+)", body, re.M)
    return m.group(1) if m else None


def commits_touching_desktop(since_ref: str = "") -> int:
    """데스크톱을 건드린 커밋 수. 기준이 없으면 최근 200커밋에서 센다."""
    cmd = ["git", "log", "--oneline", "-200", "--", "alpha-desktop"]
    if since_ref:
        cmd = ["git", "log", "--oneline", f"{since_ref}..HEAD", "--", "alpha-desktop"]
    try:
        out = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True,
                             encoding="utf-8", errors="replace",
                             check=True).stdout
    except Exception:  # noqa: BLE001
        return -1
    return len([l for l in (out or "").splitlines() if l.strip()])


def _git_first_line(cmd: list[str]) -> str:
    out = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True,
                         encoding="utf-8", errors="replace").stdout or ""
    return out.strip().splitlines()[0] if out.strip() else ""


def main() -> int:
    local = local_version()
    released = released_version()
    print(f"  로컬 버전   {local}")
    if released is None:
        print("  배포 버전   가져오지 못함 — 검사 못 함(막지 않는다)")
        return 0
    print(f"  배포 버전   {released}")

    if local != released:
        print(f"\n  OK — 버전이 다르다({released} → {local}). 배포하면 업데이트가 걸린다.")
        return 0

    # 같은 버전인데 변경이 쌓였는가 — 버전 태그가 없으므로 «version 줄이 그 값이 된 커밋»을
    # 찾는다. 커밋 메시지(`→ 1.0.43`)로 찾던 시절엔 `chore(desktop): 1.0.43 — …` 형식의
    # 릴리스(0884b78)를 못 찾아 「최근 200커밋」으로 넘어가 오탐했다(2026-11-06).
    bump = _git_first_line(["git", "log", "--format=%H", "-1", "-S", f'"version": "{local}"',
                            "--", "alpha-desktop/package.json"])
    if not bump:
        bump = _git_first_line(["git", "log", "--format=%H", "-1", "--grep", f"→ {local}",
                                "--", "alpha-desktop"])
    n = commits_touching_desktop(bump)
    if n < 0:
        # 셀 수 없으면 단정하지 않는다 — 막지도 통과시키지도 말고 사실만 알린다.
        print("\n변경 건수를 세지 못했다 — 버전이 같으니 직접 확인할 것.")
        return 1
    if n == 0:
        print(f"\n  OK — 버전이 같지만 그 뒤 데스크톱 변경이 없다.")
        return 0

    if bump:
        scope = f"데스크톱 변경이 {n}건 쌓였다"
    else:
        # 버전 올린 커밋을 못 찾으면 기준이 없다 — 숫자를 단정하지 않는다.
        scope = f"최근 200커밋에 데스크톱 변경이 {n}건 있다(정확한 기준을 못 찾았다)"
    print(f"\n  ★버전을 올려야 한다★ 배포판과 같은 {local} 인데 {scope}.")
    print("     이대로 빌드해 올리면 electron-updater 가 새 빌드를 업데이트로 보지 않아,")
    print("     고객은 옛 버전을 그대로 쓴다. package.json 의 version 을 올릴 것.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
