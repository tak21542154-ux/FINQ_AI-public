#!/usr/bin/env python3
"""
가계부 봇 정산 보고서 (2026-05-21~, weekly 추가 2026-05-21)

기능:
- payment.db 매출 집계 (주간 / 월간 / 즉시 누적)
- 등급별/회원별 통계
- 전체 누적 + 기간 정산
- Telegram (TONY_CHAT_ID) 으로 발송

호출:
1) 주간 크론: 매주 월요일 10시 (KST) → 직전 7일 보고서  `--weekly`
2) 월간 크론: 매월 1일 10시 (KST)   → 직전월 보고서       `--monthly` (default)
3) 즉시: `python3 monthly_report.py --now` → 현재 누적 보고서
"""
import sqlite3
import os
import sys
import json
import urllib.request
import urllib.parse
from pathlib import Path
from datetime import date, datetime, timedelta
from collections import defaultdict

ROOT = Path(__file__).parent
DB_PATH = os.environ.get('DB_PATH', str(ROOT / 'payment.db'))
ENV_PATH = ROOT / '.env'

# .env 로드
if ENV_PATH.exists():
    for line in ENV_PATH.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith('#') and '=' in line:
            k, v = line.split('=', 1)
            os.environ.setdefault(k.strip(), v.strip())

BOT_TOKEN = os.environ.get('PAYMENT_BOT_TOKEN', '')
CHAT_ID = os.environ.get('TONY_CHAT_ID', '545308521')


def send_telegram(text: str) -> bool:
    if not BOT_TOKEN:
        print('[ERR] PAYMENT_BOT_TOKEN missing'); return False
    url = f'https://api.telegram.org/bot{BOT_TOKEN}/sendMessage'
    data = urllib.parse.urlencode({
        'chat_id': CHAT_ID,
        'text': text,
        'parse_mode': 'HTML',
        'disable_web_page_preview': 'true',
    }).encode('utf-8')
    req = urllib.request.Request(url, data=data, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            r = json.loads(resp.read().decode('utf-8'))
            return r.get('ok', False)
    except Exception as e:
        print(f'[ERR] telegram send: {e}')
        return False


def grade_from_paid(manwon: float) -> str:
    if manwon >= 300: return 'diamond'
    if manwon >= 100: return 'platinum'
    if manwon >= 30:  return 'gold'
    return 'trial'


def build_report(mode: str = 'monthly') -> str:
    """
    mode='weekly'  → 직전 7일 정산 (월요일 fire → 지난주 월~일)
    mode='monthly' → 직전월 정산
    mode='now'     → 현재 시점 누적 보고서
    """
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    today = date.today()
    if mode == 'weekly':
        # 직전 7일 (예: 월요일 fire → 8일 전 ~ 1일 전 = 지난주 월~일)
        period_end_d = today - timedelta(days=1)
        period_start_d = today - timedelta(days=7)
        period_start = period_start_d.isoformat()
        period_end = period_end_d.isoformat()
        title = f'📊 알파시스템 주간 매출 보고서 ({period_start} ~ {period_end})'
        period_label = '🗓 주간 정산'
    elif mode == 'monthly':
        # 직전월 (예: 6/1 실행 → 5월 정산)
        first_this = today.replace(day=1)
        last_prev = first_this - timedelta(days=1)
        period_start = last_prev.replace(day=1).isoformat()
        period_end = last_prev.isoformat()
        title = f'📊 알파시스템 {last_prev.year}년 {last_prev.month}월 매출 정산'
        period_label = '📅 당월 정산'
    else:
        period_start = today.replace(day=1).isoformat()
        period_end = today.isoformat()
        title = f'📊 알파시스템 누적 매출 보고서 ({today.isoformat()})'
        period_label = '📅 이번달 (현재)'

    # ── 당월 집계 ──
    cur.execute('''
        SELECT COUNT(*), COALESCE(SUM(amount),0), COUNT(DISTINCT name)
        FROM payments WHERE cancelled=0 AND payment_date BETWEEN ? AND ?
    ''', (period_start, period_end))
    m_cnt, m_rev, m_users = cur.fetchone()

    # ── 전체 누적 ──
    cur.execute('''
        SELECT COUNT(*), COALESCE(SUM(amount),0), COUNT(DISTINCT name),
               MIN(payment_date), MAX(payment_date)
        FROM payments WHERE cancelled=0
    ''')
    t_cnt, t_rev, t_users, t_first, t_last = cur.fetchone()

    # ── 등급별 ──
    cur.execute('''
        SELECT name, COALESCE(SUM(amount),0) FROM payments
        WHERE cancelled=0 GROUP BY name
    ''')
    by_user = cur.fetchall()
    grade_count = defaultdict(int)
    for nm, paid in by_user:
        grade_count[grade_from_paid(paid)] += 1

    # ── 월별 추이 (최근 6개월) ──
    cur.execute('''
        SELECT strftime('%Y-%m', payment_date) AS ym,
               COUNT(*), COALESCE(SUM(amount),0)
        FROM payments WHERE cancelled=0
        GROUP BY ym ORDER BY ym DESC LIMIT 6
    ''')
    monthly_trend = cur.fetchall()

    # ── TOP 결제자 (상위 5) ──
    cur.execute('''
        SELECT name, COUNT(*), COALESCE(SUM(amount),0)
        FROM payments WHERE cancelled=0
        GROUP BY name ORDER BY SUM(amount) DESC LIMIT 5
    ''')
    top_payers = cur.fetchall()

    # ── 활성 라이센스 (만료일 > 오늘) ──
    cur.execute('''
        SELECT COUNT(DISTINCT name) FROM payments
        WHERE cancelled=0 AND expire_date >= ?
    ''', (today.isoformat(),))
    active_lic = cur.fetchone()[0] or 0

    # ── 환불 통계 ──
    refund_cnt = refund_sum = 0
    try:
        r = cur.execute('SELECT COUNT(*), COALESCE(SUM(amount),0) FROM refunds').fetchone()
        refund_cnt, refund_sum = r[0], r[1]
    except sqlite3.OperationalError:
        pass

    conn.close()

    # ── 포맷팅 ──
    lines = [
        f'<b>{title}</b>',
        '━━━━━━━━━━━━━━━━━━━━',
        '',
        f'<b>{period_label}</b> ({period_start} ~ {period_end})',
        f'  • 결제 건수: <b>{m_cnt}</b> 건',
        f'  • 결제 회원: <b>{m_users}</b> 명',
        f'  • 기간 매출: <b>{m_rev:,.0f}</b> 만원 ({m_rev/10000:.2f} 억)',
        '',
        '<b>💰 전체 누적</b>',
        f'  • 총 결제: <b>{t_cnt:,}</b> 건',
        f'  • 총 회원: <b>{t_users:,}</b> 명 (결제 회원)',
        f'  • 총 매출: <b>{t_rev:,.0f}</b> 만원 (<b>{t_rev/10000:.2f} 억원</b>)',
        f'  • 활성 라이센스: <b>{active_lic:,}</b> 명',
        f'  • 기간: {t_first} ~ {t_last}',
        f'  • 환불 누적: <b>{refund_cnt}</b> 건 / <b>{refund_sum:,.0f}</b> 만원',
        '',
        '<b>🏅 등급 분포</b>',
        f'  • 💎 Diamond (300만+): <b>{grade_count["diamond"]:,}</b> 명',
        f'  • 👑 Platinum (100-300): <b>{grade_count["platinum"]:,}</b> 명',
        f'  • 🥇 Gold (30-100): <b>{grade_count["gold"]:,}</b> 명',
        f'  • 🌱 Trial (~30): <b>{grade_count["trial"]:,}</b> 명',
        '',
        '<b>📈 최근 6개월 추이</b>',
    ]
    for ym, cnt, rev in monthly_trend:
        lines.append(f'  • {ym}: {cnt:>3}건 / {rev:>7,.0f} 만원')
    lines.append('')
    lines.append('<b>🥇 TOP 5 결제자</b>')
    for nm, cnt, rev in top_payers:
        lines.append(f'  • {nm}: {cnt}건 / {rev:,.0f} 만원')
    lines.append('')
    lines.append('━━━━━━━━━━━━━━━━━━━━')
    lines.append(f'<i>생성: {datetime.now().strftime("%Y-%m-%d %H:%M:%S")} KST</i>')
    return '\n'.join(lines)


def main():
    if '--now' in sys.argv:
        mode = 'now'
    elif '--weekly' in sys.argv:
        mode = 'weekly'
    else:
        mode = 'monthly'
    report = build_report(mode)
    print(report.replace('<b>', '').replace('</b>', '').replace('<i>', '').replace('</i>', ''))
    ok = send_telegram(report)
    print('\n[telegram]', 'OK' if ok else 'FAIL')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
