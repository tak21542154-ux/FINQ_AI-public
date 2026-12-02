#!/usr/bin/env python3
"""
payment.db (746건 + reparse 274건 = 1,020건) + refunds 9건 → cafe24 alpha_payment 동기화
2026-05-21 v17.5

각 결제건을 alpha_payment 행으로 insert.
환불은 status='refund' 로.
첫 호출 시 clear=true 로 기존 데이터 비우고 재적재 (중복 방지).
"""
import sqlite3, json, urllib.request, urllib.parse, os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / 'payment-bot/payment.db'

API_URL = os.environ.get('CAFE24_API_URL', 'https://alphakai.cafe24.com/adm/alpha_license_api.php')
# ★보안감사(2026-11-15)★ 종전 기본값은 소스에 박힌 실제 키였다 → 레거시 폴백 제거.
# ★보안감사(2026-11-15)★ 종전 기본값은 **소스에 박힌 실제 키**였다.
# 이제 환경변수 필수 — 없으면 아래에서 즉시 실패한다.
API_KEY = os.environ.get("CAFE24_API_KEY", "").strip()
if not API_KEY:
    raise SystemExit("CAFE24_API_KEY 환경변수가 필요합니다 - 저장소에 키를 커밋하지 않습니다.")
BATCH = 200


def grade_from_amount(manwon: int) -> str:
    """단건 결제 금액으로 등급 추정 (gold/platinum/diamond — alpha_payment enum)"""
    if manwon >= 300: return 'diamond'
    if manwon >= 100: return 'platinum'
    return 'gold'


def call(action: str, payload: dict, params: dict = None) -> dict:
    qs = {'action': action, 'key': API_KEY, **(params or {})}
    url = f'{API_URL}?{urllib.parse.urlencode(qs)}'
    data = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(url, data=data, headers={'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode())


def main():
    conn = sqlite3.connect(DB)
    cur = conn.cursor()

    # 결제 (1,020건)
    rows = cur.execute('''
        SELECT name, amount, months, payment_date, expire_date, cancelled, memo
        FROM payments
    ''').fetchall()
    print(f'📥 payments: {len(rows)} 건')

    # 환불 (refunds 테이블)
    try:
        refunds = cur.execute('SELECT name, amount, refund_date, source_text FROM refunds').fetchall()
    except sqlite3.OperationalError:
        refunds = []
    print(f'📥 refunds:  {len(refunds)} 건')
    conn.close()

    payments = []
    for nm, amt, mo, pd, ed, cancelled, memo in rows:
        manwon = int(round(amt or 0))
        if manwon <= 0: continue
        status = 'cancel' if cancelled else 'paid'
        created = (pd or '2020-01-01') + ' 12:00:00'
        payments.append({
            'mb_id': '',           # 그누보드 회원ID 미상
            'name': nm or '',
            'grade': grade_from_amount(manwon),
            'amount': manwon * 10000,  # 원 단위
            'method': 'bank',
            'status': status,
            'months': max(1, int(mo or 1)),
            'memo': (memo or '')[:200],
            'created_at': created,
        })

    # 환불은 별도 행 (음수 또는 status='refund')
    for nm, amt, rd, txt in refunds:
        manwon = int(round(amt or 0))
        if manwon <= 0: continue  # 금액 미상 환불은 skip (별도 표기 필요)
        payments.append({
            'mb_id': '',
            'name': nm or '',
            'grade': grade_from_amount(manwon),
            'amount': manwon * 10000,
            'method': 'bank',
            'status': 'refund',
            'months': 1,
            'memo': '환불: ' + (txt or '')[:200],
            'created_at': (rd or '2020-01-01') + ' 12:00:00',
        })

    print(f'📤 전송 대상: {len(payments)} 건')
    print()

    # 첫 배치만 clear=true (기존 alpha_payment 초기화)
    sent = ok = err = 0
    for i in range(0, len(payments), BATCH):
        chunk = payments[i:i+BATCH]
        clear = (i == 0)
        try:
            res = call('bulk_payments_import', {'payments': chunk, 'clear': clear})
            ok += res.get('inserted', 0)
            err += res.get('errors', 0)
            sent += len(chunk)
            mark = ' [clear]' if clear else ''
            print(f'  batch {i//BATCH+1}/{(len(payments)+BATCH-1)//BATCH}: ins={res.get("inserted")} err={res.get("errors")}{mark}')
            if res.get('last_err'):
                print(f'    ⚠ {res["last_err"]}')
        except Exception as e:
            print(f'  ❌ batch {i//BATCH+1} fail: {e}')
            err += len(chunk)
    print()
    print(f'━━━━━━━━━━━━━━━━━━━━')
    print(f'✅ 전송: {sent}, insert 성공: {ok}, 에러: {err}')


if __name__ == '__main__':
    main()
