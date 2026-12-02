"""백엔드와 PC·모바일·웹이 «두 접속 방식이 모두 벽인 증권사 여덟 개» 를 같은 집합으로
아는지 검사한다.

★왜 필요한가(2026-10-24 · 조각 ᵈʳᵛ-ʷᵉᵇᵇʳᵏⁿᵒᵉⁿᵈ ㊃ 조사 중 발견)★ 백엔드
`unified_registry.UnifiedBrokerRegistry.STOCK_NO_ENDPOINT`(`:153`)가 어댑터를
만들 수 없는 여덟 id(삼성·미래에셋·대신·NH 와 별칭)를 정한다. RN·Electron·웹 셋 다
백엔드 소스를 import 할 수 없어 그 집합을 **세 벌** 더 베껴 적었다 — 데스크톱
`alpha-desktop/src/lib/brokerSupport.ts` `OCX_KIWOOM_ONLY_BROKER_IDS`, 모바일
`alpha-mobile/src/lib/brokerSupport.ts` `OCX_KIWOOM_ONLY_IDS`, 웹
`alpha-web-trading/src/lib/brokerConnectSupport.ts` `OCX_KIWOOM_ONLY_BROKER_IDS`.
세 파일 모두 주석에 "이 표가 어긋나면 백엔드는 막는데 화면은 초록이다" 라고 스스로
적어 두었는데, 그 어긋남을 실제로 잡는 검사가 하나도 없었다. 백엔드가 아홉째 증권사를
넣거나 여덟 중 하나를 빼는 날(어댑터 추가·호스트 복구), 세 벌 중 하나라도 안 맞추면
그 화면만 "닿을 곳이 없다" 를 계속 거짓으로 말하거나(어댑터가 붙었는데 계속 막음),
반대로 닿지 않는 증권사를 "붙습니다" 로 보여 고객이 헛걸음을 한다.

고칠 때는 네 자리를 같이 고쳐라. 정말 갈라져야 한다면 이 검사를 지우지 말고
무엇이 왜 다른지 네 자리에 적어라.

실행: python scripts/check_broker_noendpoint_parity.py
종료코드 0 = 전부 같음 / 1 = 하나라도 갈라짐
"""
import pathlib
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parent.parent
BACKEND = ROOT / "alpha-backend/app/adapters/unified_registry.py"
FRONTENDS = [
    ("데스크톱", ROOT / "alpha-desktop/src/lib/brokerSupport.ts", "OCX_KIWOOM_ONLY_BROKER_IDS"),
    ("모바일", ROOT / "alpha-mobile/src/lib/brokerSupport.ts", "OCX_KIWOOM_ONLY_IDS"),
    ("웹", ROOT / "alpha-web-trading/src/lib/brokerConnectSupport.ts", "OCX_KIWOOM_ONLY_BROKER_IDS"),
]


def backend_set() -> set[str]:
    text = BACKEND.read_text(encoding="utf-8")
    m = re.search(r"STOCK_NO_ENDPOINT\s*=\s*\{([^}]*)\}", text)
    if not m:
        print(f"❌ 백엔드 상수를 못 찾았다 — {BACKEND.relative_to(ROOT)}")
        raise SystemExit(1)
    return set(re.findall(r"""["']([^"']+)["']""", m.group(1)))


def frontend_set(path: pathlib.Path, const_name: str) -> set[str]:
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    m = re.search(
        re.escape(const_name) + r"\s*:\s*readonly string\[\]\s*=\s*\[([^\]]*)\]",
        text,
    )
    if not m:
        print(f"❌ {const_name} 를 못 찾았다 — {path.relative_to(ROOT)}")
        raise SystemExit(1)
    return set(re.findall(r"""["']([^"']+)["']""", m.group(1)))


def main() -> int:
    if not BACKEND.exists():
        print(f"❌ 없음 — {BACKEND.relative_to(ROOT)}")
        return 1
    backend = backend_set()
    bad = 0
    for label, path, const_name in FRONTENDS:
        if not path.exists():
            print(f"❌ {label}: 없음 — {path.relative_to(ROOT)}")
            bad += 1
            continue
        fe = frontend_set(path, const_name)
        if fe == backend:
            print(f"✅ {label}: 백엔드와 같다 ({sorted(backend)})")
        else:
            bad += 1
            print(f"❌ {label}: 백엔드 STOCK_NO_ENDPOINT 와 다르다")
            print(f"   백엔드: {sorted(backend)}")
            print(f"   {label}: {sorted(fe)}")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
