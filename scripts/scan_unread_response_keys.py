"""백엔드가 응답에 실어 보내는데 **읽는 화면이 0곳인** 칸을 센다.

★왜 있나(2026-09-27 · BACKLOG `ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᵇ` 가 적어 둔 그 되짚개)★
  그 항목이 「조각이 «백엔드에 칸을 더하면» 그 칸을 읽는 화면을 같은 회차에 세야
  한다 … 되짚개를 만든다면 «직전 회차가 새로 만든 응답 키를 읽는 자리 수» 를
  세는 것이 값이 크다」고 남겼다. 이 파일이 그것이다.

★무엇을 세나★ `app/api/routes/*.py` 의 **줄 맨 앞에 오는** `"키": ` 꼴(= dict
  리터럴의 키)을 모아, PC(`alpha-desktop/src`)·폰(`alpha-mobile/src`·`app`) 소스에
  그 글자가 한 번도 안 나오는 것만 남긴다.

★이것은 «결함 목록» 이 아니다(§178)★ 어드민 전용 라우트·서버 내부 셈·요청 본문
  파싱도 같이 걸린다. 걸린 칸은 **사람이 자리마다 갈라야** 한다 — 이 도구는
  「어디를 볼지」만 좁힌다. 판정을 여기서 짓지 않는다.

쓰는 법:
    python scripts/scan_unread_response_keys.py            # 고객 라우트만
    python scripts/scan_unread_response_keys.py --all      # 어드민까지 전부
"""
from __future__ import annotations

import io
import os
import re
import subprocess
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

#: 어드민·내부·홈페이지 전용 라우트 — 고객 앱이 안 부르는 것이 정상이다.
ADMIN_ONLY = (
    "admin", "v10_", "crm_", "gnuboard", "ai_team", "content_sync",
    "analytics", "trial.py", "rule_interest", "bridge_internal",
    "license_reminder",
)

ROUTES_DIR = os.path.join("alpha-backend", "app", "api", "routes")
FRONTEND_DIRS = ["alpha-desktop/src", "alpha-mobile/src", "alpha-mobile/app"]

#: dict 리터럴의 키로 읽히는 꼴만 본다(줄 맨 앞 + 콜론). 너무 짧은 이름은 글자가
#  우연히 다른 곳에 섞여 «읽는다» 로 잘못 세지므로 4자 이상만 본다.
KEY_RE = re.compile(r'^\s*"([a-z][a-z0-9_]{3,})"\s*:', re.M)


def route_files(include_admin: bool) -> list[str]:
    out = []
    for fn in sorted(os.listdir(ROUTES_DIR)):
        if not fn.endswith(".py"):
            continue
        if not include_admin and any(x in fn for x in ADMIN_ONLY):
            continue
        out.append(os.path.join(ROUTES_DIR, fn))
    return out


def frontend_blob() -> str:
    listed = subprocess.run(
        ["git", "ls-files", *FRONTEND_DIRS], capture_output=True, text=True,
    ).stdout.split()
    chunks = []
    for f in listed:
        if not f.endswith((".ts", ".tsx")) or ".test." in f:
            continue
        try:
            chunks.append(io.open(f, encoding="utf-8").read())
        except OSError:
            pass
    return "\n".join(chunks)


def main() -> int:
    include_admin = "--all" in sys.argv[1:]
    keys: dict[str, set[str]] = {}
    for path in route_files(include_admin):
        src = io.open(path, encoding="utf-8").read()
        for m in KEY_RE.finditer(src):
            keys.setdefault(m.group(1), set()).add(os.path.basename(path))

    blob = frontend_blob()
    unread = [(k, sorted(v)) for k, v in sorted(keys.items()) if k not in blob]

    print(f"라우트 dict 키 {len(keys)}개 · 그중 PC·폰 소스에 0건인 것 {len(unread)}개")
    print("(어드민 전용·서버 내부 셈이 섞여 있다 — 자리마다 사람이 갈라야 한다)")
    for k, files in unread:
        print(f"  {k:34s} <- {','.join(files)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
