#!/usr/bin/env python3
"""라이브 어드민(static_admin)이 로컬 빌드(alpha-admin-web/dist)와 같은지 검사한다.

★왜 필요한가★ 백엔드는 `/admin` 을 두 후보 중 먼저 있는 쪽에 올린다
(`alpha-backend/main.py`) — `static_admin/`(커밋된 빌드, 배포용) 우선, 없으면
`alpha-admin-web/dist`(로컬 빌드, 개발용). Render 는 pip 만 돌리고 노드 빌드를
안 하므로 **static_admin 은 사람(또는 레인)이 직접 빌드해 git 에 커밋**해야 한다.
`alpha-admin-web/src` 를 고치고 로컬에서 `npm run build` 로 확인한 뒤 static_admin
을 다시 빌드해 커밋하는 걸 잊으면, 로컬에선 고쳐진 화면을 보고도 **운영에
올라가는 건 옛 화면**이다 — tsc·vite build 가 둘 다 통과하므로 아무도 모른 채
지나간다.

★무엇을 보는가★ `alpha-admin-web/dist`(있으면)와 `alpha-backend/static_admin`
의 파일 목록·내용을 대조한다. vite 산출물은 파일명에 콘텐츠 해시가 박히므로
(`index-<hash>.js`) 내용이 달라지면 파일명도 달라진다 — 그래서 "파일명 집합이
같은가"만으로도 대부분의 드리프트가 잡힌다. 같은 이름인데 내용이 다르면(해시
충돌이 아니라 커밋 누락 중간에 끼어든 경우 등) 그것도 잡는다.

★줄바꿈은 정규화한다★ 이 저장소는 `core.autocrlf=true` 라 git 이 체크아웃할 때
텍스트 파일을 CRLF 로 바꾼다. vite 는 항상 LF 로 쓰므로, 같은 내용이어도 **매번
CRLF/LF 차이만으로 다르다고 오탐**한다(실측: 2026-10-24, 현재 소스 기준 두 파일
모두 trailing CRLF 차이 하나뿐 — 내용은 완전히 같았다). `check_countdown_parity.py`
와 같은 원칙으로 `\r\n` → `\n` 치환 뒤 비교한다.

★dist 가 없으면 건너뛴다★ `alpha-admin-web/dist` 는 git 추적 밖이고 이 PC 에
아직 안 빌드돼 있을 수 있다. 근거가 없으면 '건너뜀' 이다(막지 않는다) —
`check_desktop_release_integrity.py` 와 같은 원칙. 로컬에서 바로 보려면
`cd alpha-admin-web && npm install && npm run build`.

실행: python scripts/check_admin_static_parity.py
종료코드 0 = 일치(또는 건너뜀) / 1 = 불일치
"""
from __future__ import annotations

import hashlib
import pathlib
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "alpha-admin-web" / "dist"
STATIC_ADMIN = ROOT / "alpha-backend" / "static_admin"


def _hash_tree(base: pathlib.Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for p in base.rglob("*"):
        if not p.is_file():
            continue
        data = p.read_bytes().replace(b"\r\n", b"\n")
        out[p.relative_to(base).as_posix()] = hashlib.sha256(data).hexdigest()
    return out


def main() -> int:
    if not DIST.is_dir() or not (DIST / "index.html").exists():
        print("  alpha-admin-web/dist 없음 — 아직 로컬 빌드를 안 했다(건너뜀)")
        print("    대조하려면: cd alpha-admin-web && npm install && npm run build")
        return 0
    if not STATIC_ADMIN.is_dir() or not (STATIC_ADMIN / "index.html").exists():
        print("  ★alpha-backend/static_admin 이 없다★ — 운영 /admin 라우트가 뜨지 않는다.")
        return 1

    local = _hash_tree(DIST)
    live = _hash_tree(STATIC_ADMIN)

    only_local = sorted(set(local) - set(live))
    only_live = sorted(set(live) - set(local))
    changed = sorted(p for p in (set(local) & set(live)) if local[p] != live[p])

    if not only_local and not only_live and not changed:
        print(f"  OK — static_admin 이 로컬 빌드(dist)와 같다({len(live)}개 파일, 줄바꿈 정규화 대조)")
        return 0

    print("  ★라이브 어드민(static_admin)이 로컬 빌드(dist)와 다르다★")
    if only_local:
        print(f"    로컬 빌드에만 있음({len(only_local)}개): {', '.join(only_local)}")
    if only_live:
        print(f"    static_admin 에만 있음({len(only_live)}개, 삭제분이 안 지워졌을 수 있다): {', '.join(only_live)}")
    if changed:
        print(f"    같은 이름인데 내용이 다름({len(changed)}개): {', '.join(changed)}")
    print("    static_admin 을 dist 로 덮어써 다시 커밋할 것 — 예:")
    print("    rm -rf alpha-backend/static_admin/* && cp -r alpha-admin-web/dist/. alpha-backend/static_admin/")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
