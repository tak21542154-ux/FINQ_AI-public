"""워크플로우 레지스트리 — clawflows 패턴의 서버측 이식.

YAML 프론트매터 + 마크다운 본문을 `definitions/*.yaml` 에 저장.

프론트매터는 표시용 메타데이터가 아니라 **계약**이다(2026-11-15). 이름·이모지·설명만
있으면 "이 워크플로가 무엇을 받아 무엇을 내는지"를 기계가 검사할 수 없고, 정의가
썩어도 아무도 모른다. 그래서 정의마다 `schema_version` · `inputs` · `outputs` ·
`when_not_to_run` 을 요구하고 `validate_definition` 이 그것을 못질한다.

검증 함수는 두 곳에서 같은 것을 쓴다 — `scripts/validate_workflows.py`(수동·CI)와
`tests/test_ai_workflow_spec.py`(회귀). 규칙이 두 벌이 되지 않게 여기에만 둔다.

파서는 외부 의존성 없이 YAML **부분집합**만 읽는다 — 스칼라, 인라인 리스트
(`[a, b]`), 블록 리스트(`- a`). 중첩 매핑은 의도적으로 지원하지 않는다: 계약은
평평할 때만 검증 가능하고, 평평하지 않으면 계약이 아니다.
"""
from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass, asdict, field
from pathlib import Path
from typing import Optional

from app.ai.workflows.context import KNOWN_INPUTS

logger = logging.getLogger(__name__)

# 사용자 enable 상태는 가벼운 JSON 영속화 (DB 모델 도입 전 단계)
DEFINITIONS_DIR = Path(__file__).parent / "definitions"
RUNS_DIR = Path(os.getenv("WORKFLOW_RUNS_DIR", "/tmp/alpha_workflows"))
RUNS_DIR.mkdir(parents=True, exist_ok=True)
ENABLE_FILE = RUNS_DIR / "user_enables.json"

#: 정의 스키마 버전. 필드를 더할 때는 올리지 않고(새 필드는 항상 추가형),
#: 의미가 바뀔 때만 올린다.
SPEC_VERSION = 1

#: 프론트매터에서 허용하는 키. 여기 없는 키는 오타로 간주하고 검증에서 걸린다
#: (조용히 무시하면 `output` 처럼 한 글자 틀린 계약이 통과한다).
KNOWN_KEYS = frozenset({
    "schema_version", "name", "emoji", "description", "schedule",
    "category", "on_demand_only", "author",
    "inputs", "outputs", "optional_outputs",
    "decision_gate", "decision_question", "when_not_to_run",
})


@dataclass
class WorkflowDef:
    name: str
    emoji: str
    description: str
    schedule: str          # "08:30 KST" or "0 8 * * 1-5" — 자유 문자열, 스케줄러가 파싱
    body: str              # 자연어 지시 (LLM 컨텍스트)
    category: str = "trading"
    on_demand_only: bool = False
    author: str = "alpha-system"
    schema_version: int = SPEC_VERSION
    inputs: list[str] = field(default_factory=list)          # 실행에 필요한 입력
    outputs: list[str] = field(default_factory=list)         # 반드시 나와야 하는 산출물
    optional_outputs: list[str] = field(default_factory=list)  # 없으면 신뢰도만 낮아지는 산출물
    decision_gate: bool = False                              # 사람 결정 지점에서 멈추는가
    decision_question: str = ""                              # 게이트에서 사람이 답할 질문
    when_not_to_run: str = ""                                # 쓰면 안 되는 조건
    unknown_keys: list[str] = field(default_factory=list)    # 검증용 — 파싱은 하되 통과시키지 않음

    def to_dict(self) -> dict:
        return asdict(self)


_FRONT_RE = re.compile(r"^---\n(.*?)\n---\n(.*)$", re.DOTALL)


def _unquote(v: str) -> str:
    v = v.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        return v[1:-1]
    return v


def _parse_frontmatter(block: str) -> dict[str, object]:
    """YAML 부분집합 파서 — 스칼라 / 인라인 리스트 / 블록 리스트."""
    fields: dict[str, object] = {}
    key: Optional[str] = None
    for raw in block.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("- "):
            if key is None:
                raise ValueError(f"목록 항목이 키 없이 나옴: {line!r}")
            cur = fields.get(key)
            if not isinstance(cur, list):
                raise ValueError(f"'{key}' 는 목록이 아님")
            cur.append(_unquote(line[2:]))
            continue
        if ":" not in line:
            raise ValueError(f"'키: 값' 형식이 아님: {line!r}")
        k, v = line.split(":", 1)
        key = k.strip()
        v = v.strip()
        if not v:
            fields[key] = []          # 블록 목록의 시작
        elif v.startswith("[") and v.endswith("]"):
            inner = v[1:-1].strip()
            fields[key] = [_unquote(x) for x in inner.split(",")] if inner else []
        else:
            fields[key] = _unquote(v)
    return fields


def _as_bool(v: object) -> bool:
    if isinstance(v, list):
        return False
    return str(v).strip().lower() in {"true", "yes", "1"}


def _as_list(v: object) -> list[str]:
    if isinstance(v, list):
        return [str(x) for x in v if str(x).strip()]
    if isinstance(v, str) and v.strip():
        return [v.strip()]
    return []


def _as_int(v: object, default: int = 0) -> int:
    if isinstance(v, list):
        return default
    try:
        return int(str(v).strip())
    except (TypeError, ValueError):
        return default


def _parse_workflow(text: str) -> WorkflowDef:
    m = _FRONT_RE.match(text)
    if not m:
        raise ValueError("프론트매터 형식 오류 — '---' 블록 누락")
    fields = _parse_frontmatter(m.group(1))
    body = m.group(2).strip()

    name = fields.get("name")
    if not isinstance(name, str) or not name:
        raise ValueError("name 누락 또는 형식 오류")

    return WorkflowDef(
        name=name,
        emoji=str(fields.get("emoji") or "⚡"),
        description=str(fields.get("description") or ""),
        schedule=str(fields.get("schedule") or ""),
        body=body,
        category=str(fields.get("category") or "trading"),
        on_demand_only=_as_bool(fields.get("on_demand_only", False)),
        author=str(fields.get("author") or "alpha-system"),
        schema_version=_as_int(fields.get("schema_version"), default=0),
        inputs=_as_list(fields.get("inputs", [])),
        outputs=_as_list(fields.get("outputs", [])),
        optional_outputs=_as_list(fields.get("optional_outputs", [])),
        decision_gate=_as_bool(fields.get("decision_gate", False)),
        decision_question=str(fields.get("decision_question") or ""),
        when_not_to_run=str(fields.get("when_not_to_run") or ""),
        unknown_keys=sorted(set(fields) - KNOWN_KEYS),
    )


def validate_definition(wf: WorkflowDef, filename: Optional[str] = None) -> list[str]:
    """정의 하나가 계약을 지키는가 — 문제 목록을 돌려준다(비어 있으면 통과)."""
    errs: list[str] = []

    if wf.schema_version != SPEC_VERSION:
        errs.append(f"schema_version: {SPEC_VERSION} 필요 (현재 {wf.schema_version})")
    if filename is not None and Path(filename).stem != wf.name:
        errs.append(f"name '{wf.name}' 이 파일명 '{Path(filename).stem}' 과 불일치")
    if not wf.description.strip():
        errs.append("description 누락")
    if not wf.body.strip():
        errs.append("본문(LLM 지시) 누락 — 프론트매터만으로는 실행할 수 없다")

    for field_name in ("inputs", "outputs"):
        items = getattr(wf, field_name)
        if not items:
            errs.append(f"{field_name} 누락 — 무엇을 받고 무엇을 내는지 밝혀야 한다")
        dupes = sorted({x for x in items if items.count(x) > 1})
        if dupes:
            errs.append(f"{field_name} 중복: {', '.join(dupes)}")

    unknown_inputs = sorted(set(wf.inputs) - KNOWN_INPUTS)
    if unknown_inputs:
        errs.append(
            "알 수 없는 입력: "
            + ", ".join(unknown_inputs)
            + " — context.py KNOWN_INPUTS 에 수집기(또는 미배선 사유)를 등록해야 한다"
        )

    overlap = sorted(set(wf.outputs) & set(wf.optional_outputs))
    if overlap:
        errs.append(f"outputs 와 optional_outputs 가 겹침: {', '.join(overlap)}")
    if wf.decision_gate and not wf.decision_question.strip():
        errs.append("decision_gate: true 인데 decision_question 누락")
    if not wf.when_not_to_run.strip():
        errs.append("when_not_to_run 누락 — 이 워크플로를 쓰면 안 되는 조건을 밝혀야 한다")
    if wf.unknown_keys:
        errs.append(f"알 수 없는 키: {', '.join(wf.unknown_keys)}")

    return errs


def list_workflows() -> list[WorkflowDef]:
    out: list[WorkflowDef] = []
    if not DEFINITIONS_DIR.exists():
        return out
    for p in sorted(DEFINITIONS_DIR.glob("*.yaml")):
        try:
            out.append(_parse_workflow(p.read_text(encoding="utf-8")))
        except Exception as e:
            logger.warning("[workflows] parse error %s: %s", p.name, e)
    return out


def list_definition_errors() -> dict[str, str]:
    """읽지 못한 정의 파일 → 사유. 조용히 사라지는 워크플로를 만들지 않기 위한 창구."""
    errs: dict[str, str] = {}
    if not DEFINITIONS_DIR.exists():
        return errs
    for p in sorted(DEFINITIONS_DIR.glob("*.yaml")):
        try:
            _parse_workflow(p.read_text(encoding="utf-8"))
        except Exception as e:
            errs[p.name] = str(e)
    return errs


def validate_all() -> list[str]:
    """`definitions/` 전체 검증 — "<파일>: <사유>" 목록. 비어 있으면 통과."""
    problems: list[str] = []
    seen: dict[str, str] = {}
    if not DEFINITIONS_DIR.exists():
        return [f"정의 디렉터리 없음: {DEFINITIONS_DIR}"]
    for p in sorted(DEFINITIONS_DIR.glob("*.yaml")):
        try:
            wf = _parse_workflow(p.read_text(encoding="utf-8"))
        except Exception as e:
            problems.append(f"{p.name}: 파싱 실패 — {e}")
            continue
        problems.extend(f"{p.name}: {msg}" for msg in validate_definition(wf, p.name))
        if wf.name in seen:
            problems.append(f"{p.name}: name '{wf.name}' 이 {seen[wf.name]} 과 중복")
        else:
            seen[wf.name] = p.name
    return problems


def get_workflow(name: str) -> Optional[WorkflowDef]:
    for wf in list_workflows():
        if wf.name == name:
            return wf
    return None


# ─── 사용자 enable 상태 ─────────────────────────────────────────────────────
def _load_enables() -> dict:
    if not ENABLE_FILE.exists():
        return {}
    try:
        return json.loads(ENABLE_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _save_enables(data: dict) -> None:
    ENABLE_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def list_enabled_for_user(user_id: int) -> list[str]:
    data = _load_enables()
    return data.get(str(user_id), [])


def enable_for_user(user_id: int, name: str) -> list[str]:
    data = _load_enables()
    key = str(user_id)
    cur = set(data.get(key, []))
    cur.add(name)
    data[key] = sorted(cur)
    _save_enables(data)
    return data[key]


def disable_for_user(user_id: int, name: str) -> list[str]:
    data = _load_enables()
    key = str(user_id)
    cur = set(data.get(key, []))
    cur.discard(name)
    data[key] = sorted(cur)
    _save_enables(data)
    return data[key]
