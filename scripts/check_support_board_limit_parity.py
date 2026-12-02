#!/usr/bin/env python
"""고객센터 게시판(오류신고·건의) 글자수 제한이 백엔드·데스크톱·모바일 세 벌에서
같은 숫자인지 대조한다 (2026-10-26, lane:dev 신규 발굴).

★왜 필요한가★ `alpha-backend/app/api/routes/support.py`(`TITLE_MIN/MAX`·
`CONTENT_MIN/MAX`·`REPLY_MIN/MAX`)가 실제 판정 기준이고, 데스크톱·모바일
`supportBoardView.ts`(`SUPPORT_TITLE_MIN/MAX`·`SUPPORT_CONTENT_MIN/MAX`·
`SUPPORT_REPLY_MAX`)는 머리말에서 스스로 "서버와 같은 값. 어긋나면 고객이 여기서
통과하고 서버에서 막힌다" 고 선언한다 — 세 파일이 서로 import 하지 않는 사본이라
`check_support_phone_parity.py`·`check_grade_label_parity.py` 와 같은 drift
위험이 있는데, 지금까지 이 숫자들을 맞대는 검사가 없었다(§178 — 추측 아님, 세
파일 전부 직접 확인).

어긋나면 생기는 일: 한쪽이 숫자를 올리거나 내리면(예: 제목 최대 200→300),
화면에서는 통과한 글이 서버에서 400 으로 튕기거나(프런트가 더 느슨), 화면이
먼저 막아 서버가 실제로는 받아 줄 글을 아예 못 보내게 된다(프런트가 더 엄격).

★무엇을 대조하지 않나★ 백엔드 `REPLY_MIN = 1`은 프런트에 대응하는 하한이 없다
(답글 빈 문자열만 걸러내는 자리라 화면에서 따로 셀 값이 아니다) — 세 파일 모두
머리말이 그렇게 선언하고, 실제로 데스크톱·모바일 어느 쪽도 `SUPPORT_REPLY_MIN`을
내보내지 않는다. 그래서 이 값은 대조 대상에서 뺀다.

실행: python scripts/check_support_board_limit_parity.py
종료코드: 0 = 전부 같음 / 1 = 하나라도 갈라짐
"""
from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]

BACKEND_FILE = ROOT / "alpha-backend" / "app" / "api" / "routes" / "support.py"
DESKTOP_FILE = ROOT / "alpha-desktop" / "src" / "lib" / "supportBoardView.ts"
MOBILE_FILE = ROOT / "alpha-mobile" / "src" / "lib" / "supportBoardView.ts"

# (대조 이름, 백엔드 변수명, 프런트 변수명)
FIELDS = [
    ("제목 최소", "TITLE_MIN", "SUPPORT_TITLE_MIN"),
    ("제목 최대", "TITLE_MAX", "SUPPORT_TITLE_MAX"),
    ("내용 최소", "CONTENT_MIN", "SUPPORT_CONTENT_MIN"),
    ("내용 최대", "CONTENT_MAX", "SUPPORT_CONTENT_MAX"),
    ("답글 최대", "REPLY_MAX", "SUPPORT_REPLY_MAX"),
]


def backend_values() -> dict[str, int]:
    """`A, B = 2, 200` 꼴 튜플 대입을 AST 로 읽는다(주석·순서에 안 깨짐)."""
    src = BACKEND_FILE.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(BACKEND_FILE))
    out: dict[str, int] = {}
    for node in ast.walk(tree):
        if not isinstance(node, ast.Assign) or len(node.targets) != 1:
            continue
        target = node.targets[0]
        value = node.value
        if isinstance(target, ast.Tuple) and isinstance(value, ast.Tuple):
            names = [t.id for t in target.elts if isinstance(t, ast.Name)]
            if len(names) != len(target.elts) or len(names) != len(value.elts):
                continue
            try:
                vals = [ast.literal_eval(v) for v in value.elts]
            except ValueError:
                continue
            out.update(zip(names, vals))
        elif isinstance(target, ast.Name):
            try:
                out[target.id] = ast.literal_eval(value)
            except (ValueError, TypeError):
                continue
    missing = [n for _, n, _ in FIELDS if n not in out]
    if missing:
        raise RuntimeError(f"{BACKEND_FILE}: {missing} 를 못 찾았다")
    return out


def frontend_values(path: Path) -> dict[str, int]:
    text = path.read_text(encoding="utf-8")
    out: dict[str, int] = {}
    for _, _, fe_name in FIELDS:
        m = re.search(rf"export const {fe_name}\s*=\s*(\d+)", text)
        if not m:
            raise RuntimeError(f"{path}: {fe_name} 를 못 찾았다")
        out[fe_name] = int(m.group(1))
    return out


def main() -> int:
    backend = backend_values()
    desktop = frontend_values(DESKTOP_FILE)
    mobile = frontend_values(MOBILE_FILE)

    print("=== 고객센터 게시판 글자수 제한 세 벌 대조 ===\n")

    bad = 0
    for label, be_name, fe_name in FIELDS:
        vals = {
            "백엔드 support." + be_name: backend[be_name],
            "데스크톱 supportBoardView." + fe_name: desktop[fe_name],
            "모바일 supportBoardView." + fe_name: mobile[fe_name],
        }
        distinct = sorted(set(vals.values()))
        if len(distinct) == 1:
            print(f"  ✅ {label}: {distinct[0]}")
            continue
        bad += 1
        print(f"  ❌ {label}: 불일치 — {vals}")

    if bad:
        print(f"\n❌ {bad}개 항목 불일치")
        return 1
    print("\n✅ 전부 일치")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
