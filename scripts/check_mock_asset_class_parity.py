"""백엔드와 데스크톱·모바일이 «DB 에 사는 모의투자 자산군»을 같은 집합으로 아는지 검사한다.

★왜 필요한가(2026-09-20 · 조각 ᵈʳᵛ-a⁴ᵇ)★ 백엔드는 어느 모의 계좌가 `config['mock_state']`
가 아니라 DB(`PaperAccountState`)에 사는지를 `DB_BACKED_MOCK_ASSET_CLASSES`
(`instances.py:2037`, 지금은 `{"crypto"}`) 한 곳에서 정한다. RN 은 데스크톱 소스를
import 할 수 없어 그 판정을 `isDbBackedMockAccount`로 **두 벌** 더 베껴 적었다
(`alpha-desktop/src/lib/mockResetVerdict.ts` · `alpha-mobile/src/lib/mockResetVerdict.ts`).
지금은 셋이 같지만, 백엔드가 둘째 자산군을 그 집합에 넣는 날 프론트 두 벌이 그대로
남으면 **가동 중인 그 계좌에도 「멈춰야 되돌릴 수 있다」는 사실을 반대로 말하게** 된다
(어느 쪽을 믿을지 고객이 고를 수 없다).

고칠 때는 세 자리를 같이 고쳐라. 정말 갈라져야 한다면 이 검사를 지우지 말고
무엇이 왜 다른지 세 자리에 적어라.

실행: python scripts/check_mock_asset_class_parity.py
종료코드 0 = 같음 / 1 = 갈라짐
"""
import pathlib
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parent.parent
BACKEND = ROOT / "alpha-backend/app/api/routes/instances.py"
FRONTENDS = [
    ("데스크톱", ROOT / "alpha-desktop/src/lib/mockResetVerdict.ts"),
    ("모바일", ROOT / "alpha-mobile/src/lib/mockResetVerdict.ts"),
]


def backend_set() -> set[str]:
    text = BACKEND.read_text(encoding="utf-8")
    m = re.search(r"DB_BACKED_MOCK_ASSET_CLASSES\s*=\s*frozenset\(\{([^}]*)\}\)", text)
    if not m:
        print(f"❌ 백엔드 상수를 못 찾았다 — {BACKEND.relative_to(ROOT)}")
        raise SystemExit(1)
    return set(re.findall(r"""["']([^"']+)["']""", m.group(1)))


def frontend_set(path: pathlib.Path) -> set[str]:
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    m = re.search(
        r"export function isDbBackedMockAccount\([^)]*\)[^{]*\{([^}]*)\}", text
    )
    if not m:
        print(f"❌ isDbBackedMockAccount 를 못 찾았다 — {path.relative_to(ROOT)}")
        raise SystemExit(1)
    body = m.group(1)
    return set(re.findall(r"""===\s*["']([^"']+)["']""", body))


def main() -> int:
    if not BACKEND.exists():
        print(f"❌ 없음 — {BACKEND.relative_to(ROOT)}")
        return 1
    backend = backend_set()
    bad = 0
    for label, path in FRONTENDS:
        if not path.exists():
            print(f"❌ {label}: 없음 — {path.relative_to(ROOT)}")
            bad += 1
            continue
        fe = frontend_set(path)
        if fe == backend:
            print(f"✅ {label}: 백엔드와 같다 ({sorted(backend)})")
        else:
            bad += 1
            print(f"❌ {label}: 백엔드 DB_BACKED_MOCK_ASSET_CLASSES 와 다르다")
            print(f"   백엔드: {sorted(backend)}")
            print(f"   {label}: {sorted(fe)}")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
