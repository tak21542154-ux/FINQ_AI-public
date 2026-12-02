"""저장소 안(`app.*`)을 가리키는 import 중 «없는 이름» 을 부르는 자리를 센다.

Why(2026-09-19 · 근거 있는 시험이다):
같은 병이 이 저장소에서 **네 번** 나왔다 —

  1. `scheduled_strategy_engine.py:3790`   (2026-07-09 에 고침, 사유 주석이 남아 있다)
  2. `wild_sniper._notify`                  (`06e6aab17` — 코인 봇 알림이 한 통도 안 나갔다)
  3. `record_audit` 다섯 자리                (이 회차 — 고객 타임라인에 한 줄도 안 남았다)
  4. `AnthropicClient`                      (이 회차 — 어드민 모니터가 늘 「없음」 이라 적었다)

모두 함수 안에서 import 하고 바로 아래 `except Exception` 이 그 **ImportError 를
삼켜** 기능이 조용히 죽어 있었다. 터지지도 찍히지도 않으므로 사람이 볼 길이 없다 —
그래서 파서로 센다.

찾는 것은 **정적으로 확실한 것만**이다: 대상 모듈이 이 저장소 안에 있고, `import *`
가 없고, 그 이름이 모듈 어디에도 (def/class/대입/재수출) 없을 때만 센다. 동적으로
만들어 붙이는 이름은 이 잣대로 잴 수 없으므로 아래 허용목록에 **사유와 함께** 적는다.
"""
from __future__ import annotations

import ast
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "app"

# (import 하는 파일, 대상 모듈, 이름) — 살아 있는 결함이지만 이 레인이 못 고치는 자리.
# ★비우려고 두는 목록이 아니다★ 새 항목을 더하려면 «왜 없는 것이 맞는지» 를 적어라.
KNOWN_DEAD = {
    (
        "app/api/routes/admin_strategy.py",
        "app.services",
        "strategy_engine_singleton",
    ): "일부러 없는 모듈 — 바로 옆 줄이 「singleton manager 가 없을 수 있음 — 안전 처리」 라 적고 "
       "engines=[] 로 떨어진다. 없는 것이 정상 동작이다.",
    (
        "app/services/market_ai_agent.py",
        "app.services",
        "gnuboard_writer",
    ): "일부러 없는 모듈 — 「있으면 사용」 이고 없으면 게시판 등록을 건너뛰며 그 사유를 "
       "logger.info 로 **남긴다**(조용히 죽지 않는다).",
    (
        "app/services/toss_payment_service.py",
        "app.services.telegram_alert",
        "send_billing_alert",
    ): "★살아 있는 결함 — 돈이 오가는 경로라 이 레인이 고치지 않는다★ 이 이름이 없어 "
       "`_run_scheduled_billing()` 은 첫 줄에서 ImportError 로 끝난다. 다만 `run_billing_loop` "
       "를 **부르는 곳이 0곳**이라 지금 정기결제는 애초에 돌지 않는다. 살리면 고객 카드가 "
       "실제로 결제되므로 회장님 판단이 필요하다(BACKLOG `ᵈᵈⁱ-a`).",
}


def _module_map() -> dict[str, Path]:
    mods: dict[str, Path] = {}
    for p in APP.rglob("*.py"):
        parts = list(p.relative_to(APP.parent).with_suffix("").parts)
        if parts[-1] == "__init__":
            parts = parts[:-1]
        mods[".".join(parts)] = p
    return mods


def _exported(path: Path) -> tuple[set[str], bool] | None:
    try:
        tree = ast.parse(path.read_text(encoding="utf-8"))
    except (SyntaxError, UnicodeDecodeError):
        return None
    names: set[str] = set()
    star = False
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            names.add(node.name)
        elif isinstance(node, ast.Assign):
            names.update(t.id for t in node.targets if isinstance(t, ast.Name))
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            names.add(node.target.id)
        elif isinstance(node, ast.Import):
            names.update(a.asname or a.name.split(".")[0] for a in node.names)
        elif isinstance(node, ast.ImportFrom):
            for a in node.names:
                if a.name == "*":
                    star = True
                else:
                    names.add(a.asname or a.name)
    return names, star


def _resolve(modname: str, node: ast.ImportFrom) -> str:
    if not node.level:
        return node.module or ""
    base = modname.rsplit(".", 1)[0] if "." in modname else modname
    for _ in range(node.level - 1):
        base = base.rsplit(".", 1)[0] if "." in base else base
    return f"{base}.{node.module}" if node.module else base


def find_dead_intra_app_imports() -> list[tuple[str, int, str, str]]:
    mods = _module_map()
    cache: dict[str, tuple[set[str], bool] | None] = {}
    dead: list[tuple[str, int, str, str]] = []
    for modname, path in sorted(mods.items()):
        try:
            tree = ast.parse(path.read_text(encoding="utf-8"))
        except (SyntaxError, UnicodeDecodeError):
            continue
        rel = path.relative_to(APP.parent).as_posix()
        for node in ast.walk(tree):
            if not isinstance(node, ast.ImportFrom):
                continue
            target = _resolve(modname, node)
            if not target.startswith("app") or target not in mods:
                continue
            if target not in cache:
                cache[target] = _exported(mods[target])
            got = cache[target]
            if got is None:
                continue
            names, star = got
            if star:
                continue
            is_pkg = mods[target].name == "__init__.py"
            for alias in node.names:
                if alias.name == "*" or alias.name in names:
                    continue
                if is_pkg and f"{target}.{alias.name}" in mods:
                    continue
                dead.append((rel, node.lineno, target, alias.name))
    return dead


def test_no_new_dead_intra_app_imports():
    found = find_dead_intra_app_imports()
    unexpected = [d for d in found if (d[0], d[2], d[3]) not in KNOWN_DEAD]
    assert not unexpected, (
        "저장소 안을 가리키는데 **없는 이름**을 부르는 import 가 있다 — 함수 안 import 라면 "
        "바로 아래 except 가 이 ImportError 를 삼켜 그 기능이 조용히 죽는다:\n"
        + "\n".join(f"  {f}:{ln}  from {m} import {n}" for f, ln, m, n in unexpected)
    )


def test_known_dead_list_is_not_stale():
    """허용목록이 헛돌지 않게 — 이미 고쳐진 자리를 계속 «죽었다» 고 적어 두지 않는다."""
    found = {(d[0], d[2], d[3]) for d in find_dead_intra_app_imports()}
    stale = [k for k in KNOWN_DEAD if k not in found]
    assert not stale, f"이미 살아난 자리가 허용목록에 남아 있다: {stale}"


def test_record_audit_is_importable():
    """이 회차가 고친 자리 — 다섯 호출부가 부르는 이름이 실제로 있는지 못질한다."""
    from app.services.audit_service import record_audit  # noqa: F401

    assert callable(record_audit)
