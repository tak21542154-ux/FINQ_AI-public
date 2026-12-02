#!/usr/bin/env python3
"""빌드된 데스크톱 설치파일이 electron-builder 가 적어 둔 sha512 와 실제로 같은지 검사한다.

★왜 필요한가★ `release/latest.yml` 의 sha512 는 **빌드 시점에 한 번** 적힌다. 그 뒤
파일이 디스크 오류·중간에 끊긴 복사·수동 교체로 바뀌면 electron-updater 는 내려받은
파일의 해시가 latest.yml 과 다르다며 **조용히 업데이트를 버린다** — 고객은 에러 하나
못 보고 그냥 옛 버전에 머문다. 직접 내려받는 설치파일(exe)이 손상되면 서명 검증이나
실행 자체가 깨진다. 빌드·tsc·vitest 는 이 불일치를 보지 않는다 — 셈도 서명도 다 지나간
"파일 하나"만 어긋나는 문제라서다.

★무엇을 보는가★ `alpha-desktop/release/latest.yml` 의 sha512·size 를 같은 폴더의 실제
NSIS 설치파일을 다시 해시해 대조한다. 포터블 exe 는 latest.yml 이 안 다루므로 PE
헤더(MZ)·최소 크기만 본다 — 자동 배포 전 점검이라 **실행은 하지 않는다**(그 자체가
이 PC 에서는 위험하다).

★빌드가 없으면 건너뛴다★ `release/` 는 git 추적 밖이고 이 PC 에 아직 안 빌드돼
있을 수 있다. latest.yml 이나 설치파일이 없으면 판정할 근거가 없으므로 '건너뜀' 이다
(막지 않는다) — `check_desktop_version.py` 가 네트워크 없을 때 쓰는 것과 같은 원칙.

실행: python scripts/check_desktop_release_integrity.py
종료코드 0 = 문제 없음(또는 건너뜀) / 1 = 해시·크기 불일치 또는 손상
"""
from __future__ import annotations

import base64
import hashlib
import pathlib
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parent.parent
RELEASE_DIR = ROOT / "alpha-desktop" / "release"
LATEST_YML = RELEASE_DIR / "latest.yml"


def _sha512_b64(path: pathlib.Path) -> str:
    h = hashlib.sha512()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return base64.b64encode(h.digest()).decode("ascii")


def _parse_latest_yml(text: str) -> dict[str, str]:
    """electron-builder 가 적는 꼴은 단순해 전용 YAML 파서 없이 정규식으로 충분하다.

    `size` 는 top-level 이 아니라 `files:` 밑에 들여써 있다(sha512 는 둘 다에 있고
    같은 값이다) — 그래서 줄머리의 들여쓰기는 허용한다(`[ \\t]*`).
    """
    out: dict[str, str] = {}
    for key in ("version", "path", "sha512", "size"):
        m = re.search(rf"^[ \t]*{key}:\s*(\S+)", text, re.M)
        if m:
            out[key] = m.group(1)
    return out


def check_installer() -> int:
    if not LATEST_YML.exists():
        print("  latest.yml 없음 — 아직 NSIS 빌드를 안 했다(건너뜀)")
        return 0
    meta = _parse_latest_yml(LATEST_YML.read_text(encoding="utf-8"))
    name, declared_sha, declared_size = (
        meta.get("path"), meta.get("sha512"), meta.get("size"))
    if not (name and declared_sha and declared_size):
        print(f"  latest.yml 을 못 읽었다({meta}) — 판정 근거 없음(건너뜀)")
        return 0

    installer = RELEASE_DIR / name
    if not installer.exists():
        print(f"  ★{name} 이 release/ 에 없다★ — latest.yml 이 가리키는 파일이 사라졌다.")
        print("    이대로 올리면 다운로드가 404 가 된다.")
        return 1

    actual_size = installer.stat().st_size
    if str(actual_size) != declared_size:
        print(f"  ★크기 불일치★ {name}: latest.yml={declared_size} · 실제={actual_size}")
        return 1

    actual_sha = _sha512_b64(installer)
    if actual_sha != declared_sha:
        print(f"  ★sha512 불일치★ {name}")
        print(f"    latest.yml  {declared_sha}")
        print(f"    실제 파일   {actual_sha}")
        print("    이대로 올리면 electron-updater 가 손상으로 보고 업데이트를 버린다.")
        return 1

    print(f"  OK — {name} ({actual_size:,} bytes) sha512 가 latest.yml 과 일치")
    return 0


def check_portable_exe() -> int:
    """포터블 exe 는 latest.yml 이 안 다룬다 — PE 머리·크기만 본다(실행은 안 한다)."""
    candidates = list(RELEASE_DIR.glob("FINQ-AI-Portable-*.exe"))
    if not candidates:
        print("  포터블 exe 없음 — 아직 안 빌드했다(건너뜀)")
        return 0
    exe = max(candidates, key=lambda p: p.stat().st_mtime)

    size = exe.stat().st_size
    if size < 10_000_000:
        print(f"  ★{exe.name} 이 너무 작다★ {size:,} bytes — 잘렸을 수 있다")
        return 1

    with exe.open("rb") as f:
        head = f.read(2)
    if head != b"MZ":
        print(f"  ★{exe.name} 의 머리가 PE 실행파일이 아니다★ (처음 2바이트={head!r})")
        return 1

    print(f"  OK — {exe.name} ({size:,} bytes) PE 머리·크기 정상")
    return 0


def main() -> int:
    print("── 설치파일(NSIS) sha512 대조 ──")
    r1 = check_installer()
    print("\n── 포터블 exe 머리·크기 ──")
    r2 = check_portable_exe()
    return 1 if (r1 or r2) else 0


if __name__ == "__main__":
    raise SystemExit(main())
