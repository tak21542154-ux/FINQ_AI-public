#!/usr/bin/env python3
"""tracked 소스의 상대경로 import 가 실제 tracked 파일을 가리키는지 검사한다.

★왜 이 검사가 필요한가★ 새 파일을 만들고 `git add` 를 빠뜨리면 **내 디스크에는
있으니** tsc 도 build 도 vitest 도 전부 통과한다. 게이트가 전부 초록불인데
clone 한 사람은 빌드가 깨진다. 실제로 그렇게 깨진 적이 있다 —
`app/paper-performance.tsx` 가 커밋됐는데 그게 import 하는
`src/ui/PaperPerformanceCurve.tsx` 는 커밋되지 않았다.

★이 스크립트를 처음 짰을 때 스스로 틀렸던 것★ `git ls-files` 는 **현재
디렉터리 기준** 상대경로를 낸다. repo 루트 기준이라고 착각하고 접두사를 붙여
비교했더니 전부 걸러져 "0건 통과" 가 나왔다. **검사를 안 한 것이 통과처럼
보였다.** 그래서 아래에 '탐색한 파일 수' 를 항상 찍는다 — 0 이면 그 자체로 실패다.

실행: python scripts/check_tracked_imports.py
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parent.parent

# 빌드 산출물은 검사 대상이 아니다 — 번들러가 만든 `./${n}` 같은 동적 경로가 있다.
SKIP = ("/static_app/", "/dist/", "/build/", "/node_modules/", "/.expo/",
        "/coverage/", ".min.js")
SRC_EXT = (".ts", ".tsx", ".js", ".jsx")
RESOLVE = ["", ".ts", ".tsx", ".js", ".jsx", ".json", ".mjs", ".cjs",
           "/index.ts", "/index.tsx", "/index.js"]
# ★모듈 지정자는 «문 문맥» 에서만 센다★ 종전에는 `from '…'` 꼴을 정규식으로 통째로
# 줍는 바람에 **문자열 리터럴 안에 적힌 글자**까지 import 로 셌다. 이 저장소의 시험은
# 배선을 소스에서 읽어 못박으므로(`expect(src).toContain("from './x'")`) 그 오탐이
# 회차마다 새로 났고, 피하려고 **시험 쪽을 비트는** 일이 반복됐다(BACKLOG ᵍᵃᵗᵉ-ᶜᵏ²).
# 오탐으로 무뎌진 게이트는 ★진짜 깨진 import 를 「원래 그렇다」로 통과시킨다★.
#
# JS 문자열은 같은 종류끼리 겹칠 수 없으므로, **깊이 0 의 리터럴** 만 모으면
# `"from './x'"` 는 ‹내용이 from './x' 인 한 덩이› 로 잡히고 그 안의 `'./x'` 는
# 따로 잡히지 않는다. 그 덩이 앞에 `from`·`import`·`require(` 가 붙은 것만 지정자다.
_SPEC_PREFIX = re.compile(r"(?:\bfrom|\bimport|\brequire|\bexport)\s*\(?\s*$")
# 정규식 리터럴(`/['\"]/`)의 따옴표에 상태가 끌려가지 않게, `/` 앞 토큰으로 가른다.
_REGEX_PREV = set("(,=:[!&|?{};+-*%~^<>") | {""}


def module_specifiers(src: str) -> list[str]:
    """`src` 안에서 **실제 import/export/require 문** 이 가리키는 상대경로만 낸다."""
    out: list[str] = []
    i, n, prev = 0, len(src), ""
    while i < n:
        c = src[i]
        if c == "/" and i + 1 < n:
            nxt = src[i + 1]
            if nxt == "/":                       # 줄 주석
                j = src.find("\n", i)
                i = n if j < 0 else j
                continue
            if nxt == "*":                       # 블록 주석
                j = src.find("*/", i + 2)
                i = n if j < 0 else j + 2
                continue
            if prev in _REGEX_PREV:              # 정규식 리터럴
                j, in_class = i + 1, False
                while j < n and src[j] != "\n":
                    d = src[j]
                    if d == "\\":
                        j += 2
                        continue
                    if d == "[":
                        in_class = True
                    elif d == "]":
                        in_class = False
                    elif d == "/" and not in_class:
                        break
                    j += 1
                if j < n and src[j] == "/":
                    prev, i = "/", j + 1
                    continue
            prev, i = "/", i + 1
            continue
        if c in "'\"`":
            quote, j, buf = c, i + 1, []
            while j < n:
                d = src[j]
                if d == "\\":
                    buf.append(src[j:j + 2])
                    j += 2
                    continue
                if quote == "`" and d == "$" and j + 1 < n and src[j + 1] == "{":
                    k, depth = j + 2, 1          # `${…}` 안은 다시 코드다 — 건너뛴다
                    while k < n and depth:
                        if src[k] == "{":
                            depth += 1
                        elif src[k] == "}":
                            depth -= 1
                        k += 1
                    buf.append("${}")
                    j = k
                    continue
                if d == quote or (d == "\n" and quote != "`"):
                    break
                buf.append(d)
                j += 1
            spec = "".join(buf)
            # 앞머리는 창으로만 본다(전체를 매번 되훑으면 O(n^2) 다) — 창 머리가
            # 낱말을 자르면 `` 가 거짓으로 서므로 낱말 끝까지 뒤로 늘린다.
            lo = max(0, i - 48)
            while lo > 0 and (src[lo - 1].isalnum() or src[lo - 1] == "_"):
                lo -= 1
            if spec.startswith(".") and _SPEC_PREFIX.search(src[lo:i]):
                out.append(spec)
            prev, i = quote, j + 1
            continue
        if not c.isspace():
            prev = c
        i += 1
    return out


def main() -> int:
    # ★encoding 을 못 박는다★ `core.quotepath=off` 인 체크아웃에서는 한글·기호 파일명이
    #   그대로 나오는데, Windows 기본(cp949) 로 읽으면 UnicodeDecodeError 로 죽어
    #   check_all 이 이 항목을 「실패」로 센다(2026-10-28). 단독 `-X utf8` 실행과 같게 한다.
    out = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True,
                         text=True, encoding="utf-8", errors="replace", check=True).stdout
    tracked = set(out.splitlines())

    scanned = 0
    bad: list[tuple[str, str, str]] = []
    for rel in sorted(tracked):
        if not rel.endswith(SRC_EXT) or any(s in "/" + rel for s in SKIP):
            continue
        p = ROOT / rel
        try:
            src = p.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        scanned += 1
        for spec in module_specifiers(src):
            if "${" in spec:      # 번들러가 만든 동적 경로
                continue
            target = os.path.normpath(
                (Path(rel).parent / spec).as_posix()).replace("\\", "/")
            if any(target + e in tracked for e in RESOLVE):
                continue
            on_disk = any((ROOT / (target + e)).exists() for e in RESOLVE)
            bad.append((rel, spec, "git add 누락" if on_disk else "없는 경로"))

    for f, s, why in bad:
        print(f"  [{why}] {f}  ->  {s}")

    print(f"\n  탐색 {scanned}개 파일 · 깨진 import {len(bad)}건")
    if scanned == 0:
        print("  실패: 탐색한 파일이 0개다 — 검사가 동작하지 않았다.")
        return 2
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
