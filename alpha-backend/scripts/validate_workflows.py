"""워크플로우 정의 계약 검증 — `definitions/*.yaml` (2026-11-15).

★왜 필요한가★ 정의 파일의 프론트매터는 표시용 메타데이터가 아니라 **계약**이다.
그런데 종전 파서는 필드가 없으면 `fields.get(...)` 로 조용히 기본값을 채우고,
아예 읽지 못한 파일은 stdout 한 줄만 남긴 채 목록에서 사라졌다. 그 상태로 정의를
늘리면 "왜 이 워크플로우만 화면에 없지"를 로그에서 찾아야 한다.

규칙의 정본은 `app/ai/workflows/registry.py::validate_definition` 하나다 —
이 스크립트는 그 함수를 부르는 얇은 껍데기다(규칙을 두 벌로 두면 반드시 갈라진다).

사용::

    python scripts/validate_workflows.py          # 위반 있으면 exit 1
    python scripts/validate_workflows.py -v       # 통과한 정의도 한 줄씩 출력
"""
from __future__ import annotations

import argparse
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


def main() -> int:
    ap = argparse.ArgumentParser(description="워크플로우 정의 계약 검증")
    ap.add_argument("-v", "--verbose", action="store_true", help="통과한 정의도 출력")
    args = ap.parse_args()

    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))

    from app.ai.workflows.registry import DEFINITIONS_DIR, list_workflows, validate_all

    defs = list_workflows()
    problems = validate_all()

    if args.verbose:
        for wf in defs:
            gate = " [decision_gate]" if wf.decision_gate else ""
            print(f"ok  {wf.name}{gate}  in={len(wf.inputs)} out={len(wf.outputs)}")

    if problems:
        print(f"\n계약 위반 {len(problems)}건:")
        for p in problems:
            print(f"  - {p}")
        return 1

    print(f"통과 — {len(defs)}개 정의 ({DEFINITIONS_DIR})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
