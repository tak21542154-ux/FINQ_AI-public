"""백엔드가 보내는 '알려야 할 것' 을 모바일 화면이 버리고 있지 않은지 검사한다.

★왜 필요한가★ 백엔드가 내려보내고 데스크톱은 표시하는데 **모바일만 타입에
정의해 두고 화면에서 버리는** 패턴이 하루에 네 번 나왔다(2026-08-24):
  · liquidated          강제청산 — 증거금 전액을 잃었는데 화면이 조용했다
  · newly_filled        예약주문 체결 — 조용히 보유 종목에 나타났다
  · live_order_supported 국내 선물·옵션은 주문이 안 나가는데 '실행중' 으로만 보였다
  · notice_mdd 외 2     최대낙폭 표본 한계·거래내역 잘림
전부 §178 고지 항목이다. 타입만 있고 안 쓰면 '받았지만 안 보여준다' 가 된다.

이름이 알림성인 응답 필드(notice/reason/delayed/partial/halted/truncated ...)를
추려 화면·컴포넌트에서 참조되는지 본다. 요청 바디(*Body/*Create/*Update)는 화면
표시 대상이 아니라 제외한다.

★한계★ 이름으로만 고른다. 이름이 평범한 고지 필드(예: `caution`)는 놓칠 수 있고,
반대로 표시할 필요가 없는 필드가 걸릴 수도 있다. 걸린 것을 사람이 판단하면 된다 —
0 건이 '완벽' 이라는 뜻은 아니다.

실행: python scripts/check_unused_disclosures.py
"""
import re, pathlib, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ROOT = pathlib.Path(__file__).resolve().parent.parent / "alpha-mobile"
src = (ROOT / "src/api/client.ts").read_text(encoding="utf-8")

PAT = re.compile(r"(notice|reason|delayed|partial|halted|unsupported|supported"
                 r"|blocked|failed|fail_|truncated|sampled|stale|caution"
                 r"|warning|unavailable|available|liquidat|expired)", re.I)
SKIP_IFACE = re.compile(r"(Body|Update|Create|Payload|Req|Request)$")

found = []
for m in re.finditer(r"export interface (\w+)\s*\{(.*?)\n\}", src, re.S):
    iface, body = m.group(1), m.group(2)
    if SKIP_IFACE.search(iface):
        continue
    for fm in re.finditer(r"^\s{2}(\w+)\??\s*:", body, re.M):
        f = fm.group(1)
        if PAT.search(f):
            found.append((f, iface))

# ★`src/lib` 도 화면이다★ 화면이 쓰는 순수 로직을 이리로 빼는 중이고(vitest 가
# 여기만 돈다), 고지 문구를 고르는 판정도 여기 산다(`scheduledPreviewGate`).
# 빼놓으면 tsx 밖으로 옮긴 순간 '화면이 버렸다' 는 거짓 실패가 난다.
targets = (list(ROOT.glob("app/**/*.tsx")) + list(ROOT.glob("src/ui/**/*.tsx"))
           + list(ROOT.glob("src/hooks/**/*.ts")) + list(ROOT.glob("src/components/**/*.tsx"))
           + list(ROOT.glob("src/lib/**/*.ts")))
blob = "\n".join(p.read_text(encoding="utf-8", errors="replace") for p in targets)

#: 화면에서 **일부러** 안 쓰는 필드 — 이유를 함께 적는다.
#: ★예외를 숨기지 않는다★ 이유 없이 빼면 탐지기가 양치기 소년이 되고,
#: 진짜 누락도 같이 묻힌다. 아래 목록은 출력에 그대로 찍힌다.
ALLOWED = {
    "equity_truncated":
        "문구를 백엔드가 notice_mdd 에 합쳐 보낸다 — 화면이 조건별로 조립하면 "
        "말이 갈리고 백엔드가 바뀌어도 옛말이 남는다.",
}

unused, allowed_hits = [], []
for f, iface in sorted(set(found)):
    if re.search(rf"[.\[]{re.escape(f)}\b", blob) or f'"{f}"' in blob:
        continue
    (allowed_hits if f in ALLOWED else unused).append((f, iface))

print(f"알림성 이름 필드 {len(set(found))}개 · 화면 미사용 {len(unused)}개"
      f" · 의도적 제외 {len(allowed_hits)}개")
print()
for f, iface in allowed_hits:
    print(f"  [제외] {f:24} {iface} — {ALLOWED[f]}")
for f, iface in unused:
    print(f"  [누락] {f:24} {iface}")

sys.exit(1 if unused else 0)
