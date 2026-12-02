"""데스크톱과 모바일이 **같은 말**을 하는지 검사한다 — 개장 카운트다운.

★왜 필요한가★ RN 은 데스크톱 소스를 import 할 수 없어 `marketCountdown` 로직을
그대로 옮겨 두 벌로 갖고 있다. 사본은 반드시 갈라진다. 갈라지면 같은 계좌를
PC 와 폰으로 보는 고객이 **다른 말**을 듣는다 — 한쪽은 "3일 13시간 뒤 개장",
다른 쪽은 침묵하거나 다른 숫자를 낸다. 그건 화면이 틀린 것보다 고르기 어렵다.

두 파일은 순수 TS(임포트 0개)라 **한 글자도 다르지 않게** 유지할 수 있다.
모바일 사본 맨 위의 '사본이다' 안내 주석(`// ★이 파일은` 로 시작하는 연속된
줄)만 빼고 나머지를 그대로 비교한다. 줄바꿈(CRLF/LF)은 정규화한다.

고칠 때는 두 파일을 같이 고쳐라. 로직이 정말 갈라져야 한다면 이 검사를 지우지
말고, 무엇이 왜 다른지 두 파일에 적고 비교 범위를 좁혀라.

실행: python scripts/check_countdown_parity.py
종료코드 0 = 같음 / 1 = 갈라짐
"""
import difflib
import pathlib
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAIRS = [
    ("개장 카운트다운",
     ROOT / "alpha-desktop/src/lib/marketCountdown.ts",
     ROOT / "alpha-mobile/src/lib/marketCountdown.ts"),
]


def body(path: pathlib.Path) -> list[str]:
    """사본 안내 주석(파일 맨 위 `//` 연속 줄)을 뺀 본문."""
    lines = path.read_text(encoding="utf-8").replace("\r\n", "\n").split("\n")
    i = 0
    while i < len(lines) and lines[i].startswith("//"):
        i += 1
    return lines[i:]


def main() -> int:
    bad = 0
    for label, origin, mirror in PAIRS:
        missing = [p for p in (origin, mirror) if not p.exists()]
        if missing:
            for p in missing:
                print(f"❌ {label}: 없음 — {p.relative_to(ROOT)}")
            bad += 1
            continue
        a, b = body(origin), body(mirror)
        if a == b:
            print(f"✅ {label}: 데스크톱·모바일 사본이 같다")
            continue
        bad += 1
        print(f"❌ {label}: 사본이 갈라졌다 — 두 화면이 다른 말을 한다")
        diff = difflib.unified_diff(
            a, b, fromfile=str(origin.relative_to(ROOT)),
            tofile=str(mirror.relative_to(ROOT)), lineterm="",
        )
        for line in list(diff)[:40]:
            print("   " + line)
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
