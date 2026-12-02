"""저장소 안(`app.*`)에서 가져다 부르는 함수를 **그 함수가 받지 못하는 모양**으로
부르는 자리를 센다.

Why(2026-09-19 · 근거 있는 시험이다):
`test_no_dead_intra_app_imports` 는 «이름이 없는» 자리를 센다. 그런데 이름이 **있어도**
호출 모양이 어긋나면 결과는 똑같다 — `TypeError` 가 나고, 이 저장소가 알림·연동을
감싸는 관용구(`try: ... except Exception: pass`)가 그것을 삼켜 기능이 **조용히** 죽는다.

이 훑개를 만든 근거는 실제로 나온 결함이다:

  `app/api/routes/trial.py:493` 이 `send_welcome_notification(...)` 을 부르며
  ⑴ 그 함수에 없는 `investment_amount=` 를 넘기고 ⑵ 필수 인자 `email=` 을 빠뜨렸다.
  호출부는 한 곳뿐이고 바로 아래가 `except Exception: pass` 라, 무료체험 환영
  메일(라이센스 키)·푸시가 **한 통도** 나가지 않았고 `welcome_sent` 도 영영 False 였다.
  시험들은 이 함수를 전부 `patch` 로 갈아끼워 이 결함을 한 번도 못 봤다.

★정적으로 확실한 것만 센다★ 애매하면 세지 않는다:
  - 같은 파일에서 한 이름이 **여러 모듈**에서 들어오면(스코프마다 다른 것을 가리킨다)
    건너뛴다. `public_candles.py` 의 `resolve_name` 이 그런 자리다.
  - 파일 안에서 같은 이름을 다시 정의/대입하면 건너뛴다.
  - 호출에 `*args`·`**kwargs` 를 펼치면 «빠진 인자» 는 세지 않는다.
  - 데코레이터가 붙은 함수는 시그니처가 바뀔 수 있어 건너뛴다.
"""
from __future__ import annotations

import ast
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "app"

# (부르는 파일, 대상 모듈, 이름) — 살아 있는 결함이지만 이 레인이 못 고치는 자리.
# ★비우려고 두는 목록이 아니다★ 새 항목을 더하려면 «왜 그대로 두는지» 를 적어라.
KNOWN_BAD: dict[tuple[str, str, str], str] = {}


def _module_map() -> dict[str, Path]:
    mods: dict[str, Path] = {}
    for p in APP.rglob("*.py"):
        parts = list(p.relative_to(APP.parent).with_suffix("").parts)
        if parts[-1] == "__init__":
            parts = parts[:-1]
        mods[".".join(parts)] = p
    return mods


def _signatures(path: Path) -> dict[str, dict]:
    """모듈 최상위 `def` 의 시그니처. 데코레이터가 붙은 것은 담지 않는다."""
    try:
        tree = ast.parse(path.read_text(encoding="utf-8"))
    except (SyntaxError, UnicodeDecodeError):
        return {}
    out: dict[str, dict] = {}
    for node in tree.body:
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        if node.decorator_list:
            continue
        a = node.args
        positional = [x.arg for x in a.posonlyargs] + [x.arg for x in a.args]
        ndefault = len(a.defaults)
        out[node.name] = {
            "positional": positional,
            "required_positional": positional[: len(positional) - ndefault],
            "kwonly": [x.arg for x in a.kwonlyargs],
            "required_kwonly": [
                x.arg for x, d in zip(a.kwonlyargs, a.kw_defaults) if d is None
            ],
            "vararg": a.vararg is not None,
            "kwarg": a.kwarg is not None,
        }
    return out


def _resolve(modname: str, node: ast.ImportFrom) -> str:
    if not node.level:
        return node.module or ""
    base = modname.rsplit(".", 1)[0] if "." in modname else modname
    for _ in range(node.level - 1):
        base = base.rsplit(".", 1)[0] if "." in base else base
    return f"{base}.{node.module}" if node.module else base


def _bindings(
    modname: str, tree: ast.AST, mods: dict[str, Path]
) -> dict[str, tuple[str, str]]:
    """이 파일 안에서 «한 곳만» 가리키는 `app.*` import 이름."""
    seen: dict[str, set[tuple[str, str]]] = {}
    shadowed: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            target = _resolve(modname, node)
            for alias in node.names:
                if alias.name == "*":
                    continue
                local = alias.asname or alias.name
                if target.startswith("app") and target in mods:
                    seen.setdefault(local, set()).add((target, alias.name))
                else:
                    shadowed.add(local)
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            shadowed.add(node.name)
        elif isinstance(node, ast.Assign):
            shadowed.update(t.id for t in node.targets if isinstance(t, ast.Name))
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            shadowed.add(node.target.id)
    return {
        name: next(iter(pair))
        for name, pair in seen.items()
        if len(pair) == 1 and name not in shadowed
    }


def find_bad_intra_app_calls() -> list[tuple[str, int, str, str, str]]:
    mods = _module_map()
    sig_cache: dict[str, dict[str, dict]] = {}
    bad: list[tuple[str, int, str, str, str]] = []
    for modname, path in sorted(mods.items()):
        try:
            tree = ast.parse(path.read_text(encoding="utf-8"))
        except (SyntaxError, UnicodeDecodeError):
            continue
        binding = _bindings(modname, tree, mods)
        if not binding:
            continue
        rel = path.relative_to(APP.parent).as_posix()
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call) or not isinstance(node.func, ast.Name):
                continue
            got = binding.get(node.func.id)
            if got is None:
                continue
            target, orig = got
            if target not in sig_cache:
                sig_cache[target] = _signatures(mods[target])
            sig = sig_cache[target].get(orig)
            if sig is None:
                continue

            starred = any(isinstance(a, ast.Starred) for a in node.args)
            double_starred = any(k.arg is None for k in node.keywords)
            given_kw = [k.arg for k in node.keywords if k.arg]
            npos = len(node.args)

            for name in given_kw:
                if name in sig["positional"] or name in sig["kwonly"]:
                    continue
                if sig["kwarg"]:
                    continue
                bad.append((rel, node.lineno, target, orig, f"받지 않는 인자 `{name}=`"))

            if not starred and not sig["vararg"] and npos > len(sig["positional"]):
                bad.append(
                    (
                        rel,
                        node.lineno,
                        target,
                        orig,
                        f"위치 인자 {npos}개 — 받는 것은 {len(sig['positional'])}개",
                    )
                )

            if not starred and not double_starred:
                filled = set(sig["positional"][:npos]) | set(given_kw)
                missing = [
                    n
                    for n in sig["required_positional"] + sig["required_kwonly"]
                    if n not in filled
                ]
                if missing:
                    bad.append(
                        (
                            rel,
                            node.lineno,
                            target,
                            orig,
                            "필수 인자가 빠졌다: " + ", ".join(f"`{m}`" for m in missing),
                        )
                    )
    return bad


def test_no_new_bad_intra_app_calls():
    found = find_bad_intra_app_calls()
    unexpected = [b for b in found if (b[0], b[2], b[3]) not in KNOWN_BAD]
    assert not unexpected, (
        "저장소 안의 함수를 **그 함수가 받지 못하는 모양**으로 부르는 자리가 있다 — "
        "감싼 `except Exception` 이 TypeError 를 삼키면 그 기능은 조용히 죽는다:\n"
        + "\n".join(f"  {f}:{ln}  {m}.{n}() — {why}" for f, ln, m, n, why in unexpected)
    )


def test_known_bad_list_is_not_stale():
    """허용목록이 헛돌지 않게 — 이미 고쳐진 자리를 계속 «깨졌다» 고 적어 두지 않는다."""
    found = {(b[0], b[2], b[3]) for b in find_bad_intra_app_calls()}
    stale = [k for k in KNOWN_BAD if k not in found]
    assert not stale, f"이미 고쳐진 자리가 허용목록에 남아 있다: {stale}"


def test_sweeper_catches_a_planted_mismatch(tmp_path, monkeypatch):
    """훑개가 정말 무는지 — 일부러 어긋나게 부른 자리를 심어 본다."""
    import sys

    mod = sys.modules[__name__]  # 이 파일이 실린 모듈 객체 그대로여야 APP 교체가 먹는다

    pkg = tmp_path / "app"
    pkg.mkdir()
    (pkg / "__init__.py").write_text("", encoding="utf-8")
    (pkg / "svc.py").write_text(
        "def send(db, user_id, email):\n    return (db, user_id, email)\n",
        encoding="utf-8",
    )
    (pkg / "caller.py").write_text(
        "from app.svc import send\n\n\ndef go():\n"
        "    try:\n"
        "        send(db=1, user_id=2, amount='500')\n"
        "    except Exception:\n"
        "        pass\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(mod, "APP", pkg)
    whys = {b[4] for b in find_bad_intra_app_calls()}
    assert "받지 않는 인자 `amount=`" in whys, whys
    assert any("email" in w and "필수" in w for w in whys), whys


def test_welcome_notification_call_matches_its_signature():
    """이 회차가 고친 자리 — 무료체험 환영 알림을 부르는 모양이 함수와 맞는지 못질한다."""
    bad_here = [
        b for b in find_bad_intra_app_calls() if b[3] == "send_welcome_notification"
    ]
    assert not bad_here, bad_here
