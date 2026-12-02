"""디벨롭 알림이 **조용히 멎지 않는지** 못질한다 (2026-09-17).

── 왜 ──────────────────────────────────────────────────────────────────────
회장님 지시는 「새 커밋은 텔레그램으로 보고」다. 그런데 이 알림기는 커밋 제목이
**알아본 모양일 때만** 보고하는 허용목록이었다. 그래서 레인이 제목 관습을 바꿀
때마다 보고가 통째로 멎었고 — **멎은 줄 아무도 몰랐다.** 알림기는 조용히
「새 업데이트 없음」이라고 말할 뿐이다. 같은 병이 두 번 났다:

  · 2026-09-06 — 한글 접두어(`고침:`)로 옮겨감 → `fix` 4건만 인식.
    회장님이 「왜 텔레그램으로 안 오지」 하고 물어서야 알았다.
  · 2026-09-17 — **접두어를 아예 안 쓰는 평문 제목**으로 옮겨감.
    실측: 09-16 이후 커밋 191건 중 **121건이 한 번도 안 갔다.**
    덤으로 `PC:` 4건은 「소문자 영단어면 개발용」이라는 눈치 규칙에 걸려 버려졌다.

★그래서 이 시험은 규칙을 외우지 않는다★ **지금 저장소에 실제로 쌓인 커밋**을 대고
「제품 변경이 보고되는가」를 잰다. 세 번째 관습 변화가 와도 여기서 먼저 걸린다.
"""
from __future__ import annotations

import importlib.util
import re
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPT = REPO_ROOT / "scripts" / "notify_dev_updates.py"


@pytest.fixture(scope="module")
def n():
    spec = importlib.util.spec_from_file_location("_notify_dev_updates", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture(scope="module")
def subjects(n) -> list[str]:
    """최근 400커밋의 제목. ★실제 저장소를 대고 잰다★"""
    out = subprocess.run(
        ["git", "log", "-400", "--format=%s"],
        cwd=n.REPO, capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    return [s for s in out.splitlines() if s.strip() and not s.startswith("Merge ")]


def _is_bookkeeping(n, subject: str) -> bool:
    """장부·개발용 — 안 가는 것이 «맞는» 것들.

    ★접두어를 ⟪알림기와 같은 한 벌⟫ 로 뗀다(`n.SUBJECT_RE`)★ 종전에는 여기서만
    `split(":")` 로 떼서 범위 괄호가 붙은 `docs(backlog):` 의 접두어를
    `docs` 가 아니라 `docs(backlog)` 로 읽었다 ⇒ 장부 커밋 193건을
    ⟪제품 변경인데 보고되지 않았다⟫ 로 세어 「보고율 51%」 라는 ★없는 침묵★ 을
    만들었다(2026-10-17 전수 빨강 · 알림기는 그 커밋을 ⟪맞게⟫ 걸러내고 있었다).
    """
    m = re.match(n.SUBJECT_RE, subject)
    if not m:
        return False
    head = m.group(1).strip()
    return bool(head) and (head in n.KO_SKIP or head.lower() in n.SKIP_TYPES)


# ── ★핵심★ 제품 변경이 실제로 보고되는가 ────────────────────────────────────
def test_시험이_헛돌지_않는다(subjects, n):
    """커밋을 못 읽었으면 아래 「100%」는 거짓이다.

    ★50 은 고정값이 아니다★ 2026-10-23 저장소 단독화(`8ea4192`)로 저장소 전체
    역사가 30커밋으로 재출발했다 — git log 는 정상 동작했는데 고정 50 과 비교해
    거짓 회귀로 보였다. 저장소 전체 커밋 수를 바닥으로 삼아 "덜 읽었다" 와
    "원래 그만큼뿐이다" 를 구분한다.

    ★바닥값도 `subjects` 와 같은 필터를 써야 한다★ 2026-10-23 첫 수정은 바닥을
    `git rev-list --count`(병합 커밋 포함)로 재고 `subjects`(병합 커밋 제외)와
    비교해, 디벨롭 루프 워크트리를 본체로 merge-back 할 때마다 늘어나는 병합
    커밋 수만큼 거짓 회귀가 났다(병합 1건 → 바닥 36 vs 읽은 35). 바닥도 병합을
    뺀 수로 재서 "덜 읽었다" 판정이 병합 횟수에 흔들리지 않게 한다.
    """
    raw = subprocess.run(
        ["git", "log", "--format=%s", "HEAD"],
        cwd=n.REPO, capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stdout
    total_product = len([
        s for s in raw.splitlines() if s.strip() and not s.startswith("Merge ")
    ])
    floor = min(50, total_product)
    assert len(subjects) >= floor, (
        f"읽은 커밋 {len(subjects)}건(병합 제외 저장소 전체 {total_product}건) — git log 가 안 돌았다"
    )


def test_장부가_아닌_커밋은_거의_다_보고된다(n, subjects):
    """★여기가 침묵을 잡는 자리★ 제목 관습이 또 바뀌면 이 단언이 먼저 깨진다."""
    product = [s for s in subjects if not _is_bookkeeping(n, s)]
    assert product, "장부가 아닌 커밋이 한 건도 없다 — 표본이 이상하다"
    missed = [s for s in product if not n.humanize(s)]
    ratio = 1 - len(missed) / len(product)
    assert ratio >= 0.9, (
        f"제품 변경 {len(product)}건 중 {len(missed)}건이 보고되지 않는다"
        f"(보고율 {ratio:.0%}). 커밋 제목 관습이 바뀐 것은 아닌가?\n"
        + "\n".join(f"  · {s}" for s in missed[:10])
    )


def test_장부_커밋은_보고되지_않는다(n, subjects):
    """반대쪽도 못질한다 — 다 보내면 소음이 되어 회장님이 안 읽는다."""
    book = [s for s in subjects if _is_bookkeeping(n, s)]
    assert book, "장부 커밋이 한 건도 없다 — 표본이 이상하다"
    leaked = [s for s in book if n.humanize(s)]
    assert not leaked, "장부 커밋이 보고에 샜다:\n" + "\n".join(f"  · {s}" for s in leaked[:5])


# ── 겪은 회귀 셋을 각각 못질한다 ─────────────────────────────────────────────
def test_평문_제목이_보고된다(n):
    """2026-09-17 침묵의 본체. 접두어 없는 제목이 지금 저장소의 관습이다."""
    s = "폰 로그인 화면의 「Google 로그인」이 라벨 없는 빈 회색 상자로 찍히고 있었다"
    assert n.humanize(s) == s


def test_한글_접두어도_여전히_보고된다(n):
    """2026-09-06 에 고친 것이 되돌아가지 않았는지."""
    assert n.humanize("고침(핀큐AI): 무언가를 고친다") == "무언가를 고친다 수정"
    assert n.humanize("붙임: 없던 것을 붙였다")


def test_PC_접두어를_개발용으로_오해하지_않는다(n):
    """★눈치 규칙이 버린 것★ `PC` 를 소문자로 만든 `pc` 가 영단어라는 이유였다."""
    got = n.humanize("PC: 코인 주문이 「걸려 있는지」를 이 프로그램 안에서 볼 수 있게 한다")
    assert got and "코인 주문" in got


@pytest.mark.parametrize(
    "subject",
    [
        "docs: 문서 정리",
        "chore: 의존성 올림",
        "ci: 워크플로 수정",
        "test: 시험 추가",
        "BACKLOG: 위 항목(①)의 커밋 해시를 적는다(abc1234)",
        "장부: 진행 기록",
        "claim: 이 조각을 맡는다",
    ],
)
def test_개발용_접두어는_제외된다(n, subject):
    assert n.humanize(subject) is None


# ── 기존 동작을 안 깼는지 ───────────────────────────────────────────────────
def test_release_는_사람_말로_바뀐다(n):
    got = n.humanize("release: 1.0.31 — 무엇무엇")
    assert got and "새 버전 1.0.31" in got


def test_문장_한가운데의_대시를_자르지_않는다(n):
    """2026-09-06 실측 사례 — 자르면 뜻이 잘린 채 나갔다."""
    s = "주식 계좌의 '평가금액' — 가 왜 비었는지 말한다"
    assert n.humanize(s) == s


def test_조문번호는_지운다(n):
    assert "§" not in (n.humanize("가짜 데이터를 지운다 (§178)") or "")


# ── 목록 자체가 비어 버리는 사고를 막는다 ────────────────────────────────────
def test_제외_목록이_비어_있지_않다(n):
    assert n.SKIP_TYPES and "backlog" in n.SKIP_TYPES and "docs" in n.SKIP_TYPES


def test_보고가_기본값이다(n):
    """★설계 못질★ 모르는 접두어는 «빼는» 게 아니라 «보내는» 쪽이어야 한다."""
    assert n.humanize("듣도보도못한접두어: 무언가를 했다")
