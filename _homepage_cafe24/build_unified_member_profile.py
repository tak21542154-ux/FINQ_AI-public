#!/usr/bin/env python3
"""
통합 회원 프로필 빌더 (2026-05-21)

소스:
1. winnerstock_members_2026-05-21.json (4451명 — 프로그램 admin 크롤링)
2. payment-bot/payment.db (746건 — 카톡 입금내역 통합)
3. alpha-backend/alpha.db (46명 — 백엔드 가입자)

산출:
- _spec_받은것/unified_members_2026-05-21.json
- 컬럼: id, name, phone, joined_at, last_login_at, total_paid_manwon, deposit_count,
        latest_payment_date, latest_expire, grade, role, source
"""
import json
import sqlite3
import os
from collections import defaultdict
from datetime import datetime, timedelta

SCRIPT = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT, '..'))

WIN = os.path.join(ROOT, '_spec_받은것/winnerstock_members_2026-05-21.json')
PAY = os.path.join(ROOT, 'payment-bot/payment.db')
BACK = os.path.join(ROOT, 'alpha-backend/alpha.db')
OUT = os.path.join(ROOT, '_spec_받은것/unified_members_2026-05-21.json')


def grade_from_paid(manwon: int) -> str:
    if manwon >= 300:
        return 'diamond'
    if manwon >= 100:
        return 'platinum'
    if manwon >= 30:
        return 'gold'
    return 'trial'


def main():
    # ── 1. winnerstock ────────────────────────────────────────────
    win = json.load(open(WIN))['rows']
    print(f'winnerstock: {len(win)} 명')

    by_name = defaultdict(list)
    by_id = {}
    for r in win:
        name = (r.get('nm') or '').strip()
        if name:
            by_name[name].append(r)
        if r.get('id'):
            by_id[r['id']] = r

    # ── 2. payment.db ────────────────────────────────────────────
    conn = sqlite3.connect(PAY)
    cur = conn.cursor()
    pays = cur.execute('''
        SELECT name, amount, months, payment_date, expire_date
        FROM payments WHERE cancelled = 0
    ''').fetchall()
    conn.close()
    print(f'payments: {len(pays)} 건')

    paid_agg = defaultdict(lambda: {'total': 0, 'count': 0, 'latest_paid': '', 'latest_expire': '', 'history': []})
    for nm, amt, mo, pd, ed in pays:
        nm = (nm or '').strip()
        if not nm:
            continue
        a = paid_agg[nm]
        a['total'] += amt or 0
        a['count'] += 1
        if pd and pd > a['latest_paid']:
            a['latest_paid'] = pd
        if ed and ed > a['latest_expire']:
            a['latest_expire'] = ed
        a['history'].append((pd, amt, mo, ed))

    # ── 3. backend alpha.db ────────────────────────────────────────
    conn = sqlite3.connect(BACK)
    cur = conn.cursor()
    back_users = cur.execute('''
        SELECT u.id, u.username, u.email, u.full_name, u.created_at,
               u.email_verified_at, u.telegram_chat_id,
               (SELECT MAX(occurred_at) FROM user_activity_events WHERE user_id=u.id) AS last_active,
               (SELECT type FROM licenses WHERE user_id=u.id ORDER BY end_date DESC LIMIT 1) AS lic_type,
               (SELECT end_date FROM licenses WHERE user_id=u.id ORDER BY end_date DESC LIMIT 1) AS lic_end
        FROM users u
    ''').fetchall()
    conn.close()
    print(f'backend users: {len(back_users)} 명')

    back_by_username = {}
    back_by_name = defaultdict(list)
    for u in back_users:
        uid, un, em, fn, cr, ev, tg, la, lt, le = u
        back_by_username[un] = u
        if fn:
            back_by_name[fn.strip()].append(u)

    # ── 4. 통합 ────────────────────────────────────────────────────
    unified = []
    seen_names = set()

    # 4-1. winnerstock 회원 (마스터)
    for r in win:
        name = (r.get('nm') or '').strip()
        wid = r.get('id') or ''
        seq = r.get('seq')
        nic = r.get('nic')
        tel = r.get('tel')
        dt = r.get('dt') or ''
        gg = r.get('gg') or ''

        # 매칭 — 입금기록
        paid = paid_agg.get(name, {'total': 0, 'count': 0, 'latest_paid': '', 'latest_expire': ''})
        # 매칭 — 백엔드 (username 우선, name fallback)
        back = back_by_username.get(wid)
        if not back and name in back_by_name and len(back_by_name[name]) == 1:
            back = back_by_name[name][0]

        record = {
            'win_seq': seq,
            'id': wid,
            'name': name,
            'nickname': nic,
            'phone': tel,
            'email': back[2] if back else None,
            'joined_at': dt[:10] if dt else None,
            'last_login_at': (back[7][:19] if back and back[7] else dt[:19]) if dt else None,
            'win_role': gg,
            'total_paid_manwon': paid['total'],
            'deposit_count': paid['count'],
            'latest_payment_date': paid['latest_paid'] or None,
            'license_expires_at': paid['latest_expire'] or None,
            'grade': grade_from_paid(paid['total']),
            'source': 'winnerstock+payment' if paid['count'] else 'winnerstock',
            'backend_user_id': back[0] if back else None,
            'telegram_chat_id': back[6] if back else None,
        }
        unified.append(record)
        if name:
            seen_names.add(name)

    # 4-2. 입금기록은 있는데 winnerstock 에 없는 회원 (legacy / 외부고객)
    for nm, paid in paid_agg.items():
        if nm in seen_names:
            continue
        unified.append({
            'win_seq': None,
            'id': None,
            'name': nm,
            'nickname': None,
            'phone': None,
            'email': None,
            'joined_at': paid['history'][0][0] if paid.get('history') else None,
            'last_login_at': paid['latest_paid'] or None,
            'win_role': None,
            'total_paid_manwon': paid['total'],
            'deposit_count': paid['count'],
            'latest_payment_date': paid['latest_paid'] or None,
            'license_expires_at': paid['latest_expire'] or None,
            'grade': grade_from_paid(paid['total']),
            'source': 'payment-only',
            'backend_user_id': None,
            'telegram_chat_id': None,
        })

    # 4-3. 백엔드에만 있는 회원
    for un, u in back_by_username.items():
        if un in {r['id'] for r in unified if r['id']}:
            continue
        uid, _, em, fn, cr, ev, tg, la, lt, le = u
        if (fn or '').strip() in seen_names:
            continue
        unified.append({
            'win_seq': None,
            'id': un,
            'name': fn or un,
            'nickname': None,
            'phone': None,
            'email': em,
            'joined_at': cr[:10] if cr else None,
            'last_login_at': la[:19] if la else None,
            'win_role': None,
            'total_paid_manwon': 0,
            'deposit_count': 0,
            'latest_payment_date': None,
            'license_expires_at': le[:10] if le else None,
            'grade': lt if lt else 'trial',
            'source': 'backend-only',
            'backend_user_id': uid,
            'telegram_chat_id': tg,
        })

    # ── 5. 저장 ────────────────────────────────────────────────────
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(unified, f, ensure_ascii=False, indent=2)

    # ── 통계 ──────────────────────────────────────────────────────
    print()
    print(f'✅ 통합 완료 — {len(unified)} 명')
    print(f'   저장: {OUT}')
    print()

    by_grade = defaultdict(int)
    by_source = defaultdict(int)
    total_rev = 0
    paid_users = 0
    for r in unified:
        by_grade[r['grade']] += 1
        by_source[r['source']] += 1
        total_rev += r['total_paid_manwon']
        if r['total_paid_manwon'] > 0:
            paid_users += 1

    print('등급별:')
    for g in ['diamond', 'platinum', 'gold', 'trial']:
        print(f'  {g:10s}: {by_grade[g]:>5} 명')
    print()
    print('소스별:')
    for s, c in sorted(by_source.items(), key=lambda x: -x[1]):
        print(f'  {s:25s}: {c:>5} 명')
    print()
    print(f'💰 총 매출: {total_rev:,} 만원 ({total_rev/10000:.1f} 억원)')
    print(f'💳 결제 회원: {paid_users} 명')
    print(f'📊 평균 결제: {total_rev/max(paid_users,1):.1f} 만원/명')


if __name__ == '__main__':
    main()
