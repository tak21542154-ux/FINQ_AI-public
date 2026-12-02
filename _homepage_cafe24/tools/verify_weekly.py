"""주봉 대조 검증 — 브라우저 JS 와 독립으로 일봉을 접어 다시 계산한다.

랜딩의 toWeekly()·signals()·calWindow() 가 내놓는 결과를 같은 시세로 여기서 다시 구해
숫자가 일치하는지 본다. 한쪽만 틀리면 화면이 조용히 거짓말을 한다.

사용:  python _homepage_cafe24/tools/verify_weekly.py
"""
import importlib.util
import io
import json
import sys
from datetime import datetime, timedelta

sys.stdout.reconfigure(encoding='utf-8')
spec = importlib.util.spec_from_file_location('vn', __import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), 'verify_now_state.py'))
vn = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vn)

P = vn.P_BASE
F = vn.fmt_num


def week_start(dstr):
    d = datetime.strptime(str(dstr)[:10], '%Y-%m-%d')
    return (d - timedelta(days=d.weekday())).strftime('%Y-%m-%d')


def to_weekly(c):
    """랜딩 toWeekly() 와 같은 규칙 — 시가=첫날, 고가=최고, 저가=최저, 종가=마지막날, 거래량=합."""
    out = {k: [] for k in ('date', 'open', 'high', 'low', 'close', 'vol')}
    cur = None
    for i in range(len(c['close'])):
        k = week_start(c['date'][i])
        if k != cur:
            cur = k
            for f in ('date', 'open', 'high', 'low', 'close', 'vol'):
                out[f].append(c[f][i])
        else:
            j = len(out['close']) - 1
            out['date'][j] = c['date'][i]
            out['high'][j] = max(out['high'][j], c['high'][i])
            out['low'][j] = min(out['low'][j], c['low'][i])
            out['close'][j] = c['close'][i]
            out['vol'][j] += c['vol'][i]
    return out


def signals(c, entry, P=P):
    """랜딩 signals() 와 같은 판정 — 봉 단위와 무관하게 같은 코드가 돈다."""
    close, high, low, op, vol = c['close'], c['high'], c['low'], c['open'], c['vol']
    hits = []
    if entry == 'rsi':
        r = vn.rsi_series(close, 14)
        for i in range(1, len(close)):
            if r[i - 1] is not None and r[i - 1] < P['rsi'] and r[i] >= P['rsi']:
                hits.append(i)
    elif entry == 'golden':
        fN, sN = P['ma']
        for i in range(1, len(close)):
            f0, s0 = vn.sma(close, fN, i - 1), vn.sma(close, sN, i - 1)
            f1, s1 = vn.sma(close, fN, i), vn.sma(close, sN, i)
            if None not in (f0, s0) and f0 <= s0 and f1 > s1:
                hits.append(i)
    elif entry == 'volume':
        for i in range(20, len(close)):
            av = vn.sma(vol, 20, i - 1)
            mx = max(high[i - 20:i])
            if av and vol[i] > av * P['volX'] and close[i] > mx:
                hits.append(i)
    elif entry == 'volatility':
        for i in range(1, len(close)):
            if close[i] > op[i] + P['volK'] * (high[i - 1] - low[i - 1]):
                hits.append(i)
    elif entry == 'bollinger':
        for i in range(20, len(close)):
            m = vn.sma(close, 20, i)
            sd = vn.stdev(close, 20, i, m)
            if m is None or sd is None:
                continue
            lo = m - P['bb'] * sd
            if low[i] <= lo and close[i] > lo:
                hits.append(i)
    elif entry == 'macd':
        mf, ms, mg = P['macd']
        e1, e2 = vn.ema_series(close, mf), vn.ema_series(close, ms)
        line = [e1[j] - e2[j] for j in range(len(close))]
        sg = vn.ema_series(line, mg)
        for i in range(ms + 1, len(close)):
            if line[i - 1] <= sg[i - 1] and line[i] > sg[i]:
                hits.append(i)
    return hits


def cal_window(c, days):
    """랜딩 calWindow() 와 같은 달력 창 — 마지막 봉 날짜에서 days 일 전."""
    last = datetime.strptime(str(c['date'][-1])[:10], '%Y-%m-%d')
    edge = last - timedelta(days=days)
    for i, d in enumerate(c['date']):
        if datetime.strptime(str(d)[:10], '%Y-%m-%d') >= edge:
            return i
    return len(c['close']) - 1


ENTRIES = [('rsi', 'RSI 과매도 반등'), ('golden', '골든크로스'), ('volume', '거래량 돌파'),
           ('volatility', '변동성 돌파'), ('bollinger', '볼린저 하단 반등'), ('macd', 'MACD 상향 돌파')]


if __name__ == '__main__':
    code, market, name = '005930', 'kr_stock', '삼성전자'
    # 일봉 1년: min(365+40+30, 500)=435 / 주봉 1년: min(365+245+30, 700)=640 — 랜딩과 같은 봉 수
    daily = vn.fetch(code, market, 435)
    weekly = to_weekly(vn.fetch(code, market, 640))
    fd, fw = cal_window(daily, 365), cal_window(weekly, 365)
    print(f'{name} 최근 1년 · 조건 강도 기본')
    print(f'  일봉 {len(daily["close"])}봉(창 {len(daily["close"])-fd}) · '
          f'주봉 {len(weekly["close"])}봉(창 {len(weekly["close"])-fw})')
    for k, label in ENTRIES:
        nd = len([i for i in signals(daily, k) if i >= fd])
        nw = len([i for i in signals(weekly, k) if i >= fw])
        print(f'  {label:<14} 일봉 {nd:>3}일   주봉 {nw:>3}주')
