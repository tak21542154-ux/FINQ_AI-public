#!/usr/bin/env python3
"""
통합 회원 → 그누보드 (cafe24) 동기화 (2026-05-21)

기존 bulk_register 사용 (deployed API 호환).
단점: alpha_customers 만 들어가고, alpha_license/alpha_member_full 은 못 만듦.
새 bulk_sync_unified API 가 배포되면 그쪽으로 전환.
"""
import json
import urllib.request
import urllib.parse
import sys
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(ROOT, '..'))

API_URL = os.environ.get('CAFE24_API_URL', 'https://alphakai.cafe24.com/adm/alpha_license_api.php')
# ★보안감사(2026-11-15)★ 종전 기본값은 소스에 박힌 실제 키였다 → 레거시 폴백 제거.
# ★보안감사(2026-11-15)★ 종전 기본값은 **소스에 박힌 실제 키**였다.
# 이제 환경변수 필수 — 없으면 아래에서 즉시 실패한다.
API_KEY = os.environ.get("CAFE24_API_KEY", "").strip()
if not API_KEY:
    raise SystemExit("CAFE24_API_KEY 환경변수가 필요합니다 - 저장소에 키를 커밋하지 않습니다.")
UNIFIED = os.path.join(ROOT, '_spec_받은것/unified_members_2026-05-21.json')
BATCH = 200


def call(action, payload=None, get_params=None):
    qs = urllib.parse.urlencode({**(get_params or {}), 'action': action, 'key': API_KEY})
    url = f"{API_URL}?{qs}"
    data = None
    if payload is not None:
        data = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(url, data=data, headers={
        'Content-Type': 'application/json',
        'X-API-KEY': API_KEY,
    }, method='POST' if data else 'GET')
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return resp.status, json.loads(resp.read().decode('utf-8'))
    except Exception as e:
        return 0, {'error': str(e)}


def try_unified_api(members):
    """신규 bulk_sync_unified 시도 → 실패 시 fallback"""
    print('[1] bulk_sync_unified 시도 (신규 API)...')
    total_ins = total_upd = total_lic = 0
    for i in range(0, len(members), BATCH):
        chunk = members[i:i+BATCH]
        status, res = call('bulk_sync_unified', {'members': chunk})
        if status != 200 or 'error' in res:
            print(f'  ❌ batch {i//BATCH+1} fail: {res}')
            return False
        total_ins += res.get('inserted', 0)
        total_upd += res.get('updated', 0)
        total_lic += res.get('lic_inserted', 0)
        print(f'  batch {i//BATCH+1}/{(len(members)+BATCH-1)//BATCH}: ins={res.get("inserted")} upd={res.get("updated")} lic={res.get("lic_inserted")}')
    print(f'✅ unified sync 완료 — inserted={total_ins} updated={total_upd} lic={total_lic}')
    return True


def fallback_customers(members):
    """기존 bulk_register 로 alpha_customers 만 동기화"""
    print('[2] fallback bulk_register (alpha_customers only)...')
    customers = []
    for m in members:
        # 전화번호 — 실제 or 합성
        phone = m.get('phone')
        if not phone:
            phone = f"WIN{m.get('win_seq') or m.get('backend_user_id') or hash(m.get('name','')+(m.get('id') or '')) & 0xFFFFFF}"
        phone = str(phone).replace('-', '').replace(' ', '')
        customers.append({
            'name': m.get('name') or '',
            'phone': phone,
            'email': m.get('email') or '',
            'org': '알파시스템',
            'source': m.get('source') or 'alpha-unified-2026-05-21',
        })
    total_ins = total_skip = total_err = 0
    for i in range(0, len(customers), BATCH):
        chunk = customers[i:i+BATCH]
        status, res = call('bulk_register', {'customers': chunk})
        if status != 200 or 'error' in res:
            print(f'  ❌ batch {i//BATCH+1} fail: {res}')
            continue
        total_ins += res.get('inserted', 0)
        total_skip += res.get('skipped', 0)
        total_err += res.get('errors', 0)
        print(f'  batch {i//BATCH+1}/{(len(customers)+BATCH-1)//BATCH}: ins={res.get("inserted")} skip={res.get("skipped")} err={res.get("errors")}')
    print(f'✅ fallback 완료 — inserted={total_ins} skipped={total_skip} errors={total_err}')


def main():
    members = json.load(open(UNIFIED))
    print(f'📥 통합 회원 로드: {len(members)} 명')

    if try_unified_api(members):
        return
    fallback_customers(members)


if __name__ == '__main__':
    main()
