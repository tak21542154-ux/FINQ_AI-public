#!/usr/bin/env python
"""조건검색식 진입 가능 자산군 판정(PC `finqConditionEntryScope.ts` ↔ 폰
`finqConditionEntry.ts`)이 데스크톱·모바일 머리말/주석에서 스스로 "한 벌이 갈라져
있었다"·"폰은 이미 등록 전에 같은 말을 한다"·"이름은 PC·`assetClassLabel.ts`와
한 글자도 다르지 않게 옮겼다" 고 선언하는데(§178 — 두 파일 소스 직접 확인, 추측
아님) 대조하는 스크립트가 0곳이었다(lane:dev 2026-10-26, Q-117 이 남긴 "다음
회차 후보" — `finqCondition*` 계열에서 아직 안 걸린 파일을 마저 확인한 결과).

★왜 FAIL 인가 — 세 자리 모두 스스로 "같아야 한다" 라고 선언했다★
  · `FINQ_CONDITION_ASSET_CLASSES` — 두 파일 모두 "서버
    `_FINQ_CONDITION_ASSET_CLASSES` 와 같다"고 주석에 적는다. 서버
    (`scheduled_strategy.py:714`)가 400 으로 거절할 자산군을 화면이 먼저
    막는 목록이라, 갈라지면 화면이 서버보다 헐거워지거나(눌렀는데 400)
    빡빡해진다(되는 걸 막는다).
  · `ASSET_CLASS_LABEL` — 폰 머리말이 "이름은 PC·`assetClassLabel.ts`와
    한 글자도 다르지 않게 옮겼다(새 말을 지어내면 같은 계좌를 두 기기가
    다르게 부른다)"고 선언한다. ★이 표는 공용 모듈 `assetClassLabel.ts`
    의 사본이 아니라 이 두 파일 각자 안에 다시 적어 둔 로컬 사본이다★ —
    `check_asset_class_label_parity.py` 가 보는 자리와는 **다른 자리**다.
  · 자산군 차단 고지(PC `finqConditionAssetBlockNote()` ↔ 폰
    `finqConditionEntryBlockNote()` 의 자산군 분기) — PC 머리말이 "폰은
    이미 등록 전에 같은 말을 한다 ... 한 벌이 갈라져 있었다"고 선언하고,
    두 파일의 반환 문장이 글자까지 같다.

갈라지면 무엇이 깨지는가: 조건검색식 전략을 PC·폰으로 등록하려는 고객이 같은
자산군(국내 선물·옵션·글로벌 현물/선물)에서 다른 안내를 듣거나, 서버가 막을
조합을 한쪽 화면만 통과시켜 "등록은 됐는데 영원히 매수되지 않는" 조용한
무동작(§178)에 빠진다.

두 파일은 서로 import 하지 않는다(RN·Electron 은 서로의 src 를 못 읽는다) — 한쪽만
자산군을 늘리거나 문구를 고치면 나머지가 조용히 옛 값으로 남는다.
(`finqConditionEntryAvailable()` 은 `FINQ_CONDITION_ASSET_CLASSES` 하나로만
판정하는 순수 함수라 배열 대조로 이미 덮인다 — 별도 비교는 추가하지 않는다.
PC `finqConditionPreviewBlockNote()` 는 폰에 같은 개념의 짝이 없다 — 폰
`finqConditionPreviewNote()` 는 전혀 다른 것(entry_condition_type)을 판정해
머리말도 "같다"고 선언하지 않는다 — 대조 대상에서 뺐다. PC 전용
`finqConditionListRetry.ts` 는 머리말이 스스로 "폰엔 이미 `useFocusEpoch` 재조회가
있어 PC 에만 필요했다"고 선언해 짝이 없는 PC 전용 보정이라 뺐다.)

실행: python scripts/check_finq_condition_entry_scope_parity.py
종료코드 0 = 세 자리가 같다 / 1 = 갈라졌다
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parents[1]
DESKTOP = ROOT / "alpha-desktop" / "src" / "lib" / "finqConditionEntryScope.ts"
MOBILE = ROOT / "alpha-mobile" / "src" / "lib" / "finqConditionEntry.ts"

_TS_KV_RE = re.compile(r"^([a-zA-Z_][a-zA-Z0-9_]*):\s*'([^']*)',?\s*$")


def _asset_classes(text: str, path: Path) -> list[str]:
    m = re.search(r"FINQ_CONDITION_ASSET_CLASSES\s*=\s*\[([^\]]*)\]", text)
    if not m:
        raise RuntimeError(f"{path}: FINQ_CONDITION_ASSET_CLASSES 를 못 찾았다")
    return [p.strip().strip("'\"") for p in m.group(1).split(",") if p.strip()]


def _asset_class_label(text: str, path: Path) -> dict[str, str]:
    m = re.search(
        r"ASSET_CLASS_LABEL:\s*Record<string,\s*string>\s*=\s*\{(.*?)\n\s*\}",
        text,
        re.DOTALL,
    )
    if not m:
        raise RuntimeError(f"{path}: ASSET_CLASS_LABEL 블록을 못 찾았다")
    out: dict[str, str] = {}
    for line in m.group(1).splitlines():
        s = line.strip()
        km = _TS_KV_RE.match(s)
        if km:
            out[km.group(1)] = km.group(2)
    return out


def _paren_block(text: str, anchor: str, path: Path) -> str:
    """`anchor` 문자열이 나온 뒤 처음 만나는 `return (` ... `)` 를 깊이 추적으로 뽑는다."""
    anchor_idx = text.find(anchor)
    if anchor_idx < 0:
        raise RuntimeError(f"{path}: {anchor!r} 를 못 찾았다")
    ret_idx = text.find("return (", anchor_idx)
    if ret_idx < 0:
        raise RuntimeError(f"{path}: {anchor!r} 뒤 'return (' 을 못 찾았다")
    start = text.index("(", ret_idx)
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            depth -= 1
            if depth == 0:
                return _normalize(text[start + 1:i])
    raise RuntimeError(f"{path}: {anchor!r} 의 닫는 괄호를 못 찾았다")


def _normalize(block: str) -> str:
    lines = [ln.strip().rstrip(";") for ln in block.splitlines() if ln.strip()]
    return "\n".join(lines)


def main() -> int:
    print("=== 조건검색식 진입 가능 자산군(finqConditionEntryScope.ts ↔ finqConditionEntry.ts) 대조 ===\n")
    bad = 0

    d_text = DESKTOP.read_text(encoding="utf-8")
    m_text = MOBILE.read_text(encoding="utf-8")

    d_classes = _asset_classes(d_text, DESKTOP)
    m_classes = _asset_classes(m_text, MOBILE)
    if d_classes == m_classes:
        print(f"  [OK] FINQ_CONDITION_ASSET_CLASSES 일치 ({d_classes})")
    else:
        bad += 1
        print(f"  [FAIL] FINQ_CONDITION_ASSET_CLASSES 불일치 — 데스크톱={d_classes} / 모바일={m_classes}")

    d_label = _asset_class_label(d_text, DESKTOP)
    m_label = _asset_class_label(m_text, MOBILE)
    if d_label == m_label:
        print(f"  [OK] ASSET_CLASS_LABEL 일치 ({len(d_label)}칸)")
    else:
        bad += 1
        print("  [FAIL] ASSET_CLASS_LABEL 불일치")
        for key in sorted(set(d_label) | set(m_label)):
            a, b = d_label.get(key), m_label.get(key)
            if a != b:
                print(f"       {key}: 데스크톱=「{a}」 / 모바일=「{b}」")

    d_note = _paren_block(d_text, "export function finqConditionAssetBlockNote(", DESKTOP)
    m_note = _paren_block(m_text, "if (!finqConditionEntryAvailable(input.assetClass)) {", MOBILE)
    if d_note == m_note:
        print("  [OK] 자산군 차단 고지 본문 일치")
    else:
        bad += 1
        print("  [FAIL] 자산군 차단 고지 본문 불일치")
        print(f"       데스크톱:\n{d_note}\n       모바일:\n{m_note}")

    if bad == 0:
        print("\n=== 세 자리 모두 같다 ===")
        return 0
    print(f"\n=== 갈라짐 {bad}건 — 두 파일을 같이 고쳐라 ===")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
