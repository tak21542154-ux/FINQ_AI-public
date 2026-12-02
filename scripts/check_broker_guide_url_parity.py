"""데스크톱과 모바일이 같은 거래소 "API 키 발급 페이지" 주소를 말하는지 검사한다.

★왜 필요한가★ 발급 페이지 주소표가 데스크톱(`brokerCatalog.ts` `BROKER_GUIDE_URL`,
24곳)과 모바일(`brokerGuideUrl.ts` `BROKER_GUIDE_URL`, 21곳)에 각자 따로 들어 있다.
모바일 쪽 머리말은 "값은 PC 표에서 그대로 옮겼다 — 같은 곳을 두 앱이 다른 데로
보내면 안 된다"고 적어 두었지만, 둘을 자동으로 대조하는 코드는 0건이었다
(`check_qty_text_parity.py` 가 이미 잡아낸 "두 벌로 든 로직이 갈라지는" 같은 패턴).
앞으로 한쪽만 고쳐지면(예: 죽은 주소를 PC 만 교체) 조용히 갈라져도 아무 게이트도
못 잡는다 — 같은 거래소를 고른 고객이 PC 와 폰에서 다른 발급 페이지로 보내진다.

★두 표의 id 집합이 다른 것은 정상이다★ PC 만 가진 `kb`·`yuanta`·`kis` 세 곳은
모바일 `BROKERS` 목록에 그 브로커 자체가 없다(국내 선물옵션 전용·국내주식 전용
등). 그래서 이 검사는 **두 표에 공통으로 있는 id** 만 URL 문자열을 견준다 — 한쪽에만
있는 id 는 "폰/PC 전용 — 정상" 으로 구분해 출력하고 실패로 세지 않는다.

실행: python scripts/check_broker_guide_url_parity.py
종료코드 0 = 공통 id 전부 일치 / 1 = 하나라도 갈라짐
"""
import pathlib
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parent.parent

DESKTOP_PATH = ROOT / "alpha-desktop/src/lib/brokerCatalog.ts"
MOBILE_PATH = ROOT / "alpha-mobile/src/lib/brokerGuideUrl.ts"
DECL = "export const BROKER_GUIDE_URL"

_ENTRY_RE = re.compile(r"^(\w+):\s*'([^']*)',?(?:\s*//.*)?$")


def extract_broker_guide_url(path: pathlib.Path) -> dict[str, str] | None:
    """`BROKER_GUIDE_URL` 객체 리터럴의 'id: 주소' 를 사전으로 뽑는다.

    선언을 못 찾거나 닫는 줄(`}`/`};`) 앞에서 끝나면 `None`.
    """
    lines = path.read_text(encoding="utf-8").replace("\r\n", "\n").split("\n")
    table: dict[str, str] = {}
    in_block = False
    for line in lines:
        s = line.strip()
        if not in_block:
            if s.startswith(DECL):
                in_block = True
            continue
        if s in ("}", "};"):
            return table
        if not s or s.startswith("//"):
            continue
        m = _ENTRY_RE.match(s)
        if m:
            table[m.group(1)] = m.group(2)
    return None


def main() -> int:
    for path in (DESKTOP_PATH, MOBILE_PATH):
        if not path.exists():
            print(f"❌ 파일 없음 — {path.relative_to(ROOT)}")
            return 1

    desktop = extract_broker_guide_url(DESKTOP_PATH)
    mobile = extract_broker_guide_url(MOBILE_PATH)
    if desktop is None:
        print(f"❌ `{DECL}` 표를 못 찾았다 — {DESKTOP_PATH.relative_to(ROOT)}")
        print("   (이름을 바꿨다면 이 검사도 함께 바꿔라. 지우지 마라.)")
        return 1
    if mobile is None:
        print(f"❌ `{DECL}` 표를 못 찾았다 — {MOBILE_PATH.relative_to(ROOT)}")
        print("   (이름을 바꿨다면 이 검사도 함께 바꿔라. 지우지 마라.)")
        return 1

    desktop_only = sorted(set(desktop) - set(mobile))
    mobile_only = sorted(set(mobile) - set(desktop))
    common = sorted(set(desktop) & set(mobile))

    bad = 0
    for broker_id in common:
        if desktop[broker_id] == mobile[broker_id]:
            print(f"✅ {broker_id}: 같다 ({desktop[broker_id]})")
        else:
            bad += 1
            print(f"❌ {broker_id}: 갈라졌다")
            print(f"   {DESKTOP_PATH.relative_to(ROOT)}: {desktop[broker_id]}")
            print(f"   {MOBILE_PATH.relative_to(ROOT)}: {mobile[broker_id]}")

    for broker_id in desktop_only:
        print(f"· {broker_id}: PC 전용 — 정상 ({desktop[broker_id]})")
    for broker_id in mobile_only:
        print(f"· {broker_id}: 폰 전용 — 정상 ({mobile[broker_id]})")

    print(f"\n공통 {len(common)}개 중 일치 {len(common) - bad} · 불일치 {bad}"
          f" · PC 전용 {len(desktop_only)} · 폰 전용 {len(mobile_only)}")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
