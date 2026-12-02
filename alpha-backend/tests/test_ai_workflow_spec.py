"""워크플로우 정의 **계약**을 못질한다 (2026-11-15).

★왜 이 시험이 있나★
`definitions/*.yaml` 의 프론트매터는 실행 계약인데, 종전 파서는 빠진 필드를
기본값으로 메우고 읽지 못한 파일은 stdout 한 줄만 남기고 사라졌다. 그래서
정의를 늘리는 만큼 "무슨 입력을 받고 무엇을 내는지" 아무도 모르는 워크플로우가
생길 수 있었다. 여기서 못 박는 것은 세 가지다:

  ⑴ 실제 정의 전부가 계약(스키마 버전·입출력·미실행 조건·스케줄)을 지킨다.
  ⑵ 검증기가 **비어 있지 않다** — 위반을 실제로 잡는다(no-op 검증기 방지).
  ⑶ 읽지 못한 정의는 목록에서 조용히 사라지지 않고 사유와 함께 드러난다.
"""
from __future__ import annotations

import asyncio

from app.ai.workflows import registry
from app.ai.workflows import executor
from app.ai.workflows.context import render_context
from app.ai.workflows.scheduler import parse_schedule
from app.ai.workflows.registry import (
    SPEC_VERSION,
    WorkflowDef,
    list_definition_errors,
    list_workflows,
    validate_all,
    validate_definition,
)


def _wf(**kw) -> WorkflowDef:
    """계약을 **모두** 지키는 기준 정의 — 각 시험이 한 군데만 망가뜨린다."""
    base = dict(
        name="demo",
        emoji="⚡",
        description="시험용",
        schedule="평일 09:00 KST",
        body="절차",
        schema_version=SPEC_VERSION,
        inputs=["champion_params"],
        outputs=["report_markdown"],
        when_not_to_run="휴장일에는 실행하지 않는다.",
    )
    base.update(kw)
    return WorkflowDef(**base)


def test_정의_전부가_계약을_지킨다():
    assert validate_all() == [], validate_all()
    wfs = list_workflows()
    names = {wf.name for wf in wfs}
    # 최초 5개는 이름이 바뀌면 사용자의 enable 설정이 끊긴다 — 존재를 못질한다.
    assert names >= {
        "pre-market-briefing", "post-market-debrief", "weekly-portfolio-review",
        "signal-scan", "news-watch",
    }
    # 스케줄은 실행 조건이다. 파싱이 안 되면 그 워크플로우는 «영원히» 안 돈다.
    for wf in wfs:
        if not wf.on_demand_only:
            assert parse_schedule(wf.schedule), f"{wf.name}: 스케줄 해석 불가 — {wf.schedule!r}"


def test_수집기_어휘에_없는_입력은_위반이다():
    """정의가 받는다고 선언한 입력은 실행기가 실제로 채울 수 있어야 한다.

    ★왜★ 종전에는 `inputs: [night_futures, fx_rates]` 처럼 아무 이름이나 적혀도
    통과했고, 실행기는 그 키를 프롬프트에 넣지 않았다 — 정의와 실행이 서로 다른
    계약을 들고 조용히 어긋났다.
    """
    errs = validate_definition(_wf(inputs=["quotes"]))
    assert any("알 수 없는 입력" in e and "quotes" in e for e in errs), errs


def test_매월_N일_스케줄이_월요일로_좁혀지지_않는다():
    """'매월 1일' 의 '월' 을 요일 월요일로 읽으면 1일이면서 월요일인 날만 돌아간다."""
    slots = parse_schedule("매월 1일 09:00 KST")
    assert len(slots) == 1
    assert slots[0].day_of_month == 1
    assert slots[0].weekdays == frozenset(range(7)), slots[0].weekdays


def test_미수신_입력은_없다고_적힌다():
    """빈 값을 0 이나 '변동 없음' 으로 메우면 그게 거짓 보고의 시작이다(§178)."""
    block = render_context({"user_holdings": []}, {"night_futures": "야간 선물 수집기 미배선"})
    assert "### user_holdings" in block
    assert "### night_futures" in block
    assert "데이터 없음 — 야간 선물 수집기 미배선" in block
    assert "추정·창작하지 마세요" in block


def test_실행_프롬프트에_데이터_블록이_실린다(monkeypatch):
    """컨텍스트를 모아도 프롬프트에 안 실리면 LLM 은 여전히 본문만 읽는다."""
    captured: dict[str, str] = {}

    async def fake_complete(prompt, system=None, max_tokens=None):
        captured["prompt"] = prompt
        return {"text": "결과", "tokens_in": 1, "tokens_out": 1}

    monkeypatch.setattr(executor.anthropic_client, "is_available", lambda: True)
    monkeypatch.setattr(executor.anthropic_client, "complete", fake_complete)

    wf = _wf(inputs=["night_futures"])
    asyncio.run(executor._run_workflow_async(wf, executor.build_context(wf, None)))

    assert "## 수집된 데이터" in captured["prompt"]
    assert "데이터 없음 — 야간 선물 수집기 미배선" in captured["prompt"]


def test_입출력이_비면_위반이다():
    errs = validate_definition(_wf(outputs=[]))
    assert any("outputs 누락" in e for e in errs), errs

    errs = validate_definition(_wf(inputs=[]))
    assert any("inputs 누락" in e for e in errs), errs


def test_미실행_조건이_비면_위반이다():
    errs = validate_definition(_wf(when_not_to_run="  "))
    assert any("when_not_to_run" in e for e in errs), errs


def test_결정게이트는_질문없이_통과하지_못한다():
    assert validate_definition(_wf(decision_gate=True, decision_question="")) != []
    assert validate_definition(_wf(decision_gate=True, decision_question="조정할 것인가?")) == []


def test_스키마_버전과_파일명_불일치를_잡는다():
    errs = validate_definition(_wf(schema_version=0), filename="other-name.yaml")
    assert any("schema_version" in e for e in errs), errs
    assert any("파일명" in e for e in errs), errs


def test_출력과_선택출력이_겹치면_위반이다():
    errs = validate_definition(_wf(optional_outputs=["report_markdown"]))
    assert any("겹침" in e for e in errs), errs


def test_오타난_키는_조용히_무시되지_않는다():
    """`output` 처럼 한 글자 틀린 키가 통과하면 계약이 없는 것과 같다."""
    text = (
        "---\n"
        "schema_version: 1\n"
        "name: typo\n"
        "description: 오타 시험\n"
        "inputs: [quotes]\n"
        "output: [report_markdown]\n"
        "when_not_to_run: 휴장일에는 실행하지 않는다.\n"
        "---\n"
        "절차\n"
    )
    wf = registry._parse_workflow(text)
    errs = validate_definition(wf)
    assert any("알 수 없는 키" in e and "output" in e for e in errs), errs
    assert any("outputs 누락" in e for e in errs), errs


def test_블록_리스트도_읽는다():
    text = (
        "---\n"
        "schema_version: 1\n"
        "name: block\n"
        "description: 블록 목록 시험\n"
        "inputs:\n"
        "  - champion_params\n"
        "  - fx_rates\n"
        "outputs:\n"
        "  - report_markdown\n"
        "when_not_to_run: 휴장일에는 실행하지 않는다.\n"
        "---\n"
        "절차\n"
    )
    wf = registry._parse_workflow(text)
    assert wf.inputs == ["champion_params", "fx_rates"]
    assert wf.outputs == ["report_markdown"]
    assert validate_definition(wf) == []


def test_읽지_못한_정의는_사유와_함께_드러난다(tmp_path, monkeypatch):
    """깨진 파일 하나가 목록에서 «조용히» 빠지면 원인을 찾을 수 없다."""
    (tmp_path / "ok.yaml").write_text(
        "---\nschema_version: 1\nname: ok\ndescription: 정상\n"
        "inputs: [quotes]\noutputs: [report_markdown]\n"
        "when_not_to_run: 휴장일에는 실행하지 않는다.\n---\n절차\n",
        encoding="utf-8",
    )
    (tmp_path / "broken.yaml").write_text("이건 프론트매터가 없다\n", encoding="utf-8")
    monkeypatch.setattr(registry, "DEFINITIONS_DIR", tmp_path)

    assert {wf.name for wf in list_workflows()} == {"ok"}
    errors = list_definition_errors()
    assert set(errors) == {"broken.yaml"}
    assert "프론트매터" in errors["broken.yaml"]
