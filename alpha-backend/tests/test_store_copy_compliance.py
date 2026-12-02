"""스토어 문구 검사(`scripts/check_store_copy_compliance.py`)를 **못질한다**.

── 왜 이 시험이 뒤늦게 생겼나(실측 2026-09-17) ──────────────────────────────
어제 이 검사를 만들어 `check_all.py` 에 등록하고 「금지 표현 없음」을 받았다.
오늘 열어 보니 그 말이 거짓이었다. 이유가 둘, 둘 다 «검사에 시험이 없어서» 다.

  ⑴ **안 보는 파일을 검사하고 있었다.** 원스토어에 실제로 붙여 넣는 문구는
     `alpha-mobile/assets/onestore/00_입력문구.md` 인데, 검사는 `store_metadata/`
     만 봤다. 정작 제출되는 글은 «한 번도» 읽힌 적이 없다.
  ⑵ **위반을 찾으면 죽었다.** 히트 줄에 «—» 가 들어 있어 윈도우 콘솔(cp949)에서
     `UnicodeEncodeError` 로 터진다. 즉 **0건일 때만 통과하는** 검사였다.
     잡았을 때 죽는 검사는 없는 것만 못하다.

그래서 여기서 재는 것은 「금지어 목록이 맞나」가 아니라 **검사가 실제로 잡는가** 다.
★변이 확인★ 금지어를 일부러 심어 넣고 «실패하는지» 를 본다 — 그게 없으면 이 시험도
헛돈다(§178).
"""
from __future__ import annotations

import importlib.util
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
SCRIPT = REPO / "scripts" / "check_store_copy_compliance.py"

#: 실제 제출 정본. 이 경로가 바뀌면 검사도 시험도 같이 고쳐야 한다.
REAL_SUBMISSION = REPO / "alpha-mobile" / "assets" / "onestore" / "00_입력문구.md"


def _load():
    """스크립트를 모듈로 읽는다(패키지가 아니라 파일이다)."""
    spec = importlib.util.spec_from_file_location("_store_copy_check", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture
def mod():
    return _load()


@pytest.fixture
def sandbox(mod, tmp_path, monkeypatch):
    """검사를 임시 폴더 위에서 돌린다 — 실제 문구를 건드리지 않고 변이를 넣기 위해.

    `ROOT` 까지 함께 갈아끼운다(히트 줄이 `relative_to(ROOT)` 를 쓴다).
    """
    meta = tmp_path / "store_metadata"
    onestore = tmp_path / "alpha-mobile" / "assets" / "onestore"
    meta.mkdir(parents=True)
    onestore.mkdir(parents=True)
    submission = onestore / "00_입력문구.md"
    submission.write_text("# 제출 정본\n\n시스템 트레이딩 앱입니다.\n", encoding="utf-8")

    monkeypatch.setattr(mod, "ROOT", tmp_path)
    monkeypatch.setattr(mod, "TARGET_DIRS", [meta, onestore])
    monkeypatch.setattr(mod, "MUST_SCAN", submission)
    return type("S", (), {"meta": meta, "onestore": onestore, "submission": submission})


# ── ★제출 정본을 실제로 읽는가★ 이번 구멍의 본체 ────────────────────────────
def test_제출_정본이_실존한다():
    """경로가 바뀌었는데 검사만 남아 있으면 조용히 아무것도 안 본다."""
    assert REAL_SUBMISSION.exists(), f"{REAL_SUBMISSION} 가 없다 — 검사의 MUST_SCAN 도 같이 고쳐라"


def test_제출_정본이_검사_대상에_들어_있다(mod):
    """★`store_metadata/` 만 보던 시절에는 이 단언이 깨진다★"""
    scanned: list[Path] = []
    for d in mod.TARGET_DIRS:
        if d.exists():
            scanned.extend(d.rglob("*.md"))
    assert mod.MUST_SCAN in scanned
    assert mod.MUST_SCAN == REAL_SUBMISSION


def test_대상에서_빠지면_통과가_아니라_실패다(mod, sandbox, monkeypatch, capsys):
    """★여기가 핵심★ 못 읽었으면 「금지 표현 없음」이 아니라 실패여야 한다."""
    monkeypatch.setattr(mod, "TARGET_DIRS", [sandbox.meta])  # 제출 정본 폴더를 뺀다
    assert mod.main() == 1
    out = capsys.readouterr().out
    assert "제출 정본을 읽지 못했다" in out
    # ★통과 표시가 «줄로» 찍히지 않아야 한다★ 안내문 안에도 같은 말이 들어 있어
    #   단순 `in` 으로 재면 안 된다(처음에 그렇게 썼다가 틀렸다).
    assert "  금지 표현 없음" not in out.split("\n")


# ── ★변이 확인★ 심어 넣으면 정말 잡는가 ─────────────────────────────────────
@pytest.mark.parametrize(
    "word",
    ["자동매매", "자동 매매", "자동투자", "주식봇", "자동 운용", "일임", "수익보장", "원금보장", "투자자문"],
)
def test_제출_정본에_금지어를_심으면_잡는다(mod, sandbox, word):
    sandbox.submission.write_text(f"# 제출 정본\n\n{word} 앱입니다.\n", encoding="utf-8")
    assert mod.main() == 1


def test_store_metadata_쪽도_여전히_잡는다(mod, sandbox):
    """한 곳을 넓히면서 원래 보던 곳을 놓치지 않았는지."""
    (sandbox.meta / "google_play.md").write_text("자동매매 앱\n", encoding="utf-8")
    assert mod.main() == 1


def test_인앱결제_포함은_사실이_아니라서_막는다(mod, sandbox):
    """실측: 앱 안 결제 호출부 0곳. 그대로 내면 없는 의무를 스스로 건다."""
    sandbox.submission.write_text("인앱결제 포함\n", encoding="utf-8")
    assert mod.main() == 1


def test_깨끗하면_통과한다(mod, sandbox):
    assert mod.main() == 0


# ── 인용은 지나간다 (다만 «명시» 여야 한다) ──────────────────────────────────
def test_인용_표식이_있으면_지나간다(mod, sandbox):
    sandbox.submission.write_text(
        "- '자동매매'라는 단어를 쓰지 마세요. <!--금지어-인용: 금지어 자체를 가리킨다-->\n",
        encoding="utf-8",
    )
    assert mod.main() == 0


def test_아니다가_들어_있다고_봐_주지_않는다(mod, sandbox):
    """★눈치 규칙 금지★ 표식 없이 「아니다」만 있으면 그대로 막힌다."""
    sandbox.submission.write_text("이 앱은 자동매매가 아닙니다.\n", encoding="utf-8")
    assert mod.main() == 1


# ── ★잡았을 때 죽지 않는가★ cp949 콘솔에서 터지던 자리 ──────────────────────
def test_위반을_찾아도_터지지_않고_1을_준다(mod, sandbox, capsys):
    sandbox.submission.write_text("자동매매 앱\n", encoding="utf-8")
    assert mod.main() == 1                      # UnicodeEncodeError 면 여기서 죽는다
    out = capsys.readouterr().out
    assert "자동매매" in out and "—" in out     # 히트 줄이 실제로 찍혔다


def test_cp949_콘솔에서_위반을_찍어도_안_죽는다(tmp_path):
    """★원래 터지던 조건을 그대로 재현한다★ = cp949 콘솔 **＋ 히트 있음**.

    처음에 이 시험을 「깨끗한 상태로 한 번 돌려 본다」로 썼는데, 그 경로에는
    cp949 가 못 찍는 글자가 없어서 **보호를 떼어도 통과**했다(변이 확인으로 들통).
    죽던 자리는 히트 줄(`… 「자동매매」 — …`)의 «—» 다. 그래서 위반을 심어 놓고 잰다.
    """
    meta = tmp_path / "store_metadata"
    onestore = tmp_path / "alpha-mobile" / "assets" / "onestore"
    meta.mkdir(parents=True)
    onestore.mkdir(parents=True)
    (onestore / "00_입력문구.md").write_text("자동매매 앱입니다.\n", encoding="utf-8")

    driver = tmp_path / "_drive.py"
    driver.write_text(
        "import importlib.util, sys\n"
        "from pathlib import Path\n"
        f"root = Path(r'''{tmp_path}''')\n"
        f"spec = importlib.util.spec_from_file_location('c', r'''{SCRIPT}''')\n"
        "m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)\n"
        "m.ROOT = root\n"
        "m.TARGET_DIRS = [root / 'store_metadata', root / 'alpha-mobile' / 'assets' / 'onestore']\n"
        "m.MUST_SCAN = root / 'alpha-mobile' / 'assets' / 'onestore' / '00_입력문구.md'\n"
        "sys.exit(m.main())\n",
        encoding="utf-8",
    )

    r = subprocess.run(
        [sys.executable, str(driver)],
        capture_output=True,
        env={**__import__("os").environ, "PYTHONIOENCODING": "cp949"},
    )
    err = r.stderr.decode("utf-8", "replace")
    assert "UnicodeEncodeError" not in err, err
    assert b"Traceback" not in r.stderr, err
    assert r.returncode == 1, err   # 위반이 있으니 1 — 죽어서 나온 1 이 아니다


# ── 지금 있는 문구가 실제로 통과하는가 (여기가 진짜 게이트다) ────────────────
def test_현재_문구는_통과한다():
    """★이 시험이 앞으로 새 문안을 막는다★ 실패하면 스크립트 출력이 어디인지 말해 준다."""
    r = subprocess.run([sys.executable, str(SCRIPT)], capture_output=True)
    out = r.stdout.decode("utf-8", "replace")
    assert r.returncode == 0, out


def test_검사가_네_파일_이상을_읽는다():
    """「0개 파일 검사 · 금지 표현 없음」이 통과로 보이지 않게."""
    r = subprocess.run([sys.executable, str(SCRIPT)], capture_output=True)
    out = r.stdout.decode("utf-8", "replace")
    import re

    m = re.search(r"스토어 문구 (\d+)개 파일 검사", out)
    assert m, out
    assert int(m.group(1)) >= 4, out
