"""워크플로우 실행기 — LLM 컨텍스트 빌더 + 실행 결과 영속화.

ANTHROPIC_API_KEY 설정 시: Claude 가 워크플로우 본문을 컨텍스트로 결과 생성.
미설정 시: 더미 fallback (스캐폴드 단계).
"""
from __future__ import annotations

import asyncio
import json
import time
import uuid
from pathlib import Path
from typing import Iterable, Optional

from app.ai.workflows.registry import WorkflowDef, get_workflow, RUNS_DIR
from app.ai.workflows.context import collect_inputs, render_context
from app.ai import anthropic_client
from app.monitoring.prometheus_metrics import WORKFLOW_RUNS_TOTAL


def build_context(wf: WorkflowDef, user_id: Optional[int] = None) -> dict:
    """워크플로우 실행에 필요한 사용자/시장 컨텍스트.

    정의가 선언한 `inputs` 만 수집한다(context.collect_inputs). 못 채운 입력은
    사유와 함께 `unavailable` 로 남아 프롬프트에 `데이터 없음` 으로 실린다 —
    빈 값을 0 으로 메우면 "변동 없음"으로 읽히기 때문이다(§178).
    """
    available, unavailable = collect_inputs(wf, user_id)
    return {
        "workflow": wf.name,
        "user_id": user_id,
        "timestamp_kst": time.strftime("%Y-%m-%d %H:%M:%S KST"),
        "available": available,
        "unavailable": unavailable,
        "context_md": render_context(available, unavailable),
    }


def _build_dummy_output(wf: WorkflowDef, ctx: dict) -> str:
    """LLM 키 미설정 시 fallback — 워크플로우 명세 + 면책만 반환."""
    return (
        f"# {wf.emoji} {wf.name}\n\n"
        f"실행 시각: {ctx['timestamp_kst']}\n\n"
        f"{wf.description}\n\n"
        f"---\n"
        f"_ANTHROPIC_API_KEY 미설정 — 실제 LLM 분석 대신 워크플로우 명세를 표시합니다._\n\n"
        f"## 워크플로우 본문 (참고)\n\n"
        f"{wf.body[:500]}{'...' if len(wf.body) > 500 else ''}"
    )


SYSTEM_PROMPT = (
    "당신은 한국 시장 상황에 능통한 트레이딩 워크플로우 어시스턴트입니다. "
    "워크플로우 본문에 정의된 절차를 따라 결과를 마크다운으로 정리하세요. "
    "법적 준수(자본시장법 §6) — 매매 액션 어조 금지, 정보 제공만. "
    "출처 불명 정보는 추정/예시로 명시. 모든 응답 끝에 면책 1줄 부착."
)


async def _run_workflow_async(wf: WorkflowDef, ctx: dict) -> tuple[str, int, int]:
    """LLM 호출 — 키 있으면 Claude, 없으면 더미."""
    if not anthropic_client.is_available():
        return _build_dummy_output(wf, ctx), 0, 0

    data_block = ctx.get("context_md") or "## 수집된 데이터\n(정의가 선언한 입력 없음)"
    user_prompt = (
        f"# 워크플로우: {wf.name}\n"
        f"실행 시각 (KST): {ctx['timestamp_kst']}\n"
        f"사용자 ID: {ctx.get('user_id') or '글로벌'}\n\n"
        f"## 본문 (지시사항)\n\n{wf.body}\n\n"
        f"{data_block}\n\n"
        f"---\n위 지시에 따라 결과를 마크다운으로 작성하세요."
    )
    result = await anthropic_client.complete(user_prompt, system=SYSTEM_PROMPT, max_tokens=2048)
    if result is None:
        return _build_dummy_output(wf, ctx), 0, 0
    return result["text"], result.get("tokens_in", 0), result.get("tokens_out", 0)


def run_workflow(name: str, user_id: Optional[int] = None) -> dict:
    wf = get_workflow(name)
    if wf is None:
        raise ValueError(f"워크플로우 '{name}' 미존재")

    run_id = uuid.uuid4().hex[:12]
    ctx = build_context(wf, user_id)
    started_at = int(time.time())

    # FastAPI sync 라우터는 threadpool 에서 실행 → 새 이벤트 루프 OK
    output_md, tokens_in, tokens_out = asyncio.run(_run_workflow_async(wf, ctx))

    record = {
        "run_id": run_id,
        "workflow": name,
        "user_id": user_id,
        "started_at": started_at,
        "finished_at": int(time.time()),
        "status": "completed",
        "output_md": output_md,
        "tokens_in": tokens_in,
        "tokens_out": tokens_out,
        "tokens_used": tokens_in + tokens_out,
        "error": None,
    }

    log_path = RUNS_DIR / f"{run_id}.json"
    log_path.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    WORKFLOW_RUNS_TOTAL.labels(workflow=name, result=record["status"]).inc()
    return record


def is_run_visible_to(
    rec: dict,
    viewer_id: Optional[int],
    viewer_enabled: Optional[Iterable[str]] = None,
) -> bool:
    """실행 기록 하나를 viewer 가 봐도 되는가.

    ★왜 있나(2026-10-02)★ `/{name}/logs` 는 인증도 소유자 판정도 없이 RUNS_DIR 의
    기록을 **그대로** 돌려줬다. 기록에는 `user_id` 와 `output_md`(그 사용자의
    컨텍스트로 만든 결과)가 들어 있다 — 즉 ★남의 실행 결과가 보였다★.
    판정을 라우트 밖 순수 함수로 꺼내 둔 이유는 시험이 파일 없이 이 규칙만
    못질할 수 있게 하기 위함이다.

    규칙 ::
      · `user_id is None` — 스케줄러가 «정의된 시각» 에 돌린 **전체 공용** 실행이다.
        사용자 컨텍스트가 0건이라(`build_context` 가 user_id 를 그대로 넣을 뿐이고
        None 이면 비운다) 누구에게나 같은 내용 — 보여도 된다.
      · 그 외 — 소유자 본인에게만 보인다.
      · `viewer_id is None`(서버 내부·어드민 집계) — 전체를 본다.

    ★2026-10-02 에 칸이 하나 늘었다 — `viewer_enabled`★
    고객 화면의 스위치(`/{name}/enable`·`/disable`)는 ★아무 일도 하지 않았다★ ::
    `scheduler.list_due_workflows` 는 `list_workflows()`(전부)를 돌 뿐
    `registry.list_enabled_for_user` 를 한 번도 읽지 않고, 그 공용 실행(`user_id`
    None)은 **켜 둔 사람과 꺼 둔 사람에게 똑같이** 보였다. 즉 끈 고객 화면에도
    날마다 새 결과가 쌓였다 — 스위치를 내린 것이 화면에서 0번 반영됐다.

    그래서 ★「정의된 시각」 공용 실행은 그 워크플로우를 켜 둔 고객에게만★ 보인다 ::
      · `viewer_enabled` 를 **주지 않으면 종전과 똑같다**(서버 내부·다른 호출자).
      · 준 회에는 `rec["workflow"]` 가 그 목록에 있어야 공용 실행이 보인다.
      · ★본인이 「지금 실행」 으로 받은 결과는 토글과 무관하게 늘 보인다★ —
        버튼을 직접 누른 결과를 스위치가 가리면 그건 다른 거짓이다.

    ★서버가 그 워크플로우를 **여전히 돌린다는 것**은 이 함수가 바꾸지 않는다★
    (스케줄러 0줄 · 발송 횟수 0줄). 바뀐 것은 «그 결과가 **누구 화면에** 가는가» 다.
    """
    if viewer_id is None:
        return True
    owner = rec.get("user_id")
    if owner == viewer_id:
        return True
    if owner is not None:
        return False
    if viewer_enabled is None:
        return True
    return rec.get("workflow") in set(viewer_enabled)


def list_runs(
    workflow_name: Optional[str] = None,
    limit: int = 20,
    viewer_id: Optional[int] = None,
    viewer_enabled: Optional[Iterable[str]] = None,
) -> list[dict]:
    """실행 기록 최신순. `viewer_id` 를 주면 그 사용자가 봐도 되는 것만 돌려준다.

    `viewer_enabled` 를 주면 「정의된 시각」 공용 실행은 **켜 둔 워크플로우만**
    통과한다(판정은 `is_run_visible_to` 머리주석).
    """
    files = sorted(RUNS_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    out: list[dict] = []
    for p in files:
        if p.name == "user_enables.json":
            continue
        try:
            rec = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        if workflow_name and rec.get("workflow") != workflow_name:
            continue
        if not is_run_visible_to(rec, viewer_id, viewer_enabled):
            continue
        out.append(rec)
        if len(out) >= limit:
            break
    return out
