"""KIS 모의투자 대량 실주문 테스트 (OPUS_ROADMAP Day 3) — 회장님 "오늘 100회".

장중(평일 09:00~15:30 KST)에 KIS 모의투자로 시장가 매수를 N회 넣어 주문 접수·체결·
rate-limit 흡수를 검증한다. 모의키 A/B/C(.env KIS_MOCK_*)를 순환 사용해 초당 거래건수·
토큰 발급 제한을 분산한다. 실자금 아님(모의=가상자금). 실주문 실행은 KIS 모의서버로만.

실행: ALPHA_SKIP_SCHEDULERS=1 .venv/Scripts/python.exe e2e_kis_mock_bulk.py [N]
"""
import sys, os, asyncio
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

BK = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BK)
os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")

# .env 로드
_env = {}
_envf = os.path.join(BK, ".env")
if os.path.exists(_envf):
    for _l in open(_envf, encoding="utf-8"):
        _l = _l.strip()
        if _l and not _l.startswith("#") and "=" in _l:
            _k, _v = _l.split("=", 1)
            _env[_k.strip()] = _v.strip().strip('"').strip("'")

SYMBOL = os.environ.get("KIS_TEST_SYMBOL", "005930")  # 삼성전자
N = int(sys.argv[1]) if len(sys.argv) > 1 else 100
SPACING = float(os.environ.get("KIS_BULK_SPACING", "0.6"))  # 주문 간격(초)


async def main():
    from app.adapters.hantu_broker import HantuBroker

    # 1) 모의계정 A/B/C 연결 (토큰 발급 간격 2s — 발급 rate-limit 회피)
    accts = []
    for tag in ("A", "B", "C"):
        ak = _env.get(f"KIS_MOCK_APP_KEY_{tag}", "")
        sk = _env.get(f"KIS_MOCK_APP_SECRET_{tag}", "")
        no = (_env.get(f"KIS_MOCK_ACCOUNT_{tag}", "") or "").replace("-", "")
        if not (ak and sk and no):
            continue
        b = HantuBroker(is_mock=True)
        ok = await b.connect(ak, sk, no)
        print(f"  계정 {tag} connect = {ok} (base={b.base})")
        if ok:
            accts.append((tag, b))
        await asyncio.sleep(2.0)

    if not accts:
        print("❌ 연결된 모의계정 없음 — 키/모의투자 신청 확인"); return 2

    # 현재가(첫 계정)
    q = await accts[0][1].get_quote(SYMBOL)
    px = int(float(getattr(q, "price", 0) or 0))
    print(f"\n{SYMBOL} 현재가 = {px}")
    if px <= 0:
        print("❌ 시세 0 — 장중/권한 확인"); return 1

    # 2) N회 시장가 매수 (계정 순환, 간격 SPACING)
    print(f"\n── 시장가 매수 {N}회 (계정 {len(accts)}개 순환, 간격 {SPACING}s) ──")
    accepted = 0
    rate_limited = 0
    rejected = 0
    order_nos = []
    reasons = {}
    for i in range(N):
        tag, b = accts[i % len(accts)]
        try:
            r = await b.buy(SYMBOL, 1, float(px), order_type="시장가")
            if r.success and getattr(r, "order_no", ""):
                accepted += 1
                if len(order_nos) < 5:
                    order_nos.append((tag, r.order_no))
            else:
                msg = str(getattr(r, "message", "") or "")
                if "초당 거래건수" in msg or "disconnected" in msg:
                    rate_limited += 1
                else:
                    rejected += 1
                reasons[msg[:40]] = reasons.get(msg[:40], 0) + 1
        except Exception as e:
            rejected += 1
            reasons[f"EXC:{type(e).__name__}"] = reasons.get(f"EXC:{type(e).__name__}", 0) + 1
        if (i + 1) % 20 == 0:
            print(f"  진행 {i+1}/{N} — 접수 {accepted} / 제한 {rate_limited} / 거절 {rejected}")
        await asyncio.sleep(SPACING)

    # 3) 체결 샘플 조회
    print("\n── 체결 조회 샘플 ──")
    for tag, ono in order_nos[:3]:
        b = dict(accts)[tag]
        try:
            f = await b.get_order_fills(ono)
            print(f"  [{tag}] {ono}: 체결 {f.get('filled_qty')}주 @ {f.get('filled_price')} ({f.get('status_name','').strip()})")
        except Exception as e:
            print(f"  [{tag}] {ono}: 조회 예외 {e}")
        await asyncio.sleep(0.6)

    print("\n" + "=" * 50)
    print(f"결과: 총 {N}회 · 접수 {accepted} · rate-limit {rate_limited} · 거절 {rejected}")
    if reasons:
        print("사유 분포:")
        for k, v in sorted(reasons.items(), key=lambda x: -x[1])[:5]:
            print(f"  {v}회: {k}")
    ok = accepted >= max(1, N // 2)  # 절반 이상 접수면 경로 정상
    print("✅ 주문 경로 정상 (과반 접수)" if ok else "⚠️ 접수율 낮음 — rate-limit/시장시간/권한 확인")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
