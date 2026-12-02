"""오늘 상태(rc-now) 대조 검증 — 브라우저 JS 와 독립으로 파이썬에서 다시 계산한다.

랜딩의 nowState() 가 마지막 봉에 대해 내놓는 값을, 같은 시세로 여기서 다시 구해
숫자가 일치하는지 본다. 지표 구현이 한쪽만 틀리면 화면이 조용히 거짓말을 한다.
"""
import json
import sys
import urllib.request

sys.stdout.reconfigure(encoding='utf-8')

API = 'https://api.krai.co.kr/api/public/daily-candles'

P_BASE = {'rsi': 30, 'ma': (5, 20), 'volX': 2.0, 'volK': 0.5, 'bb': 2.0, 'macd': (12, 26, 9)}


def fetch(code, market, days):
    url = f'{API}?code={code}&days={days}&market={market}'
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=200) as r:
        raw = json.load(r)
    rows = raw['candles']
    return {
        'date': [x['date'] for x in rows],
        'open': [float(x['open']) for x in rows],
        'high': [float(x['high']) for x in rows],
        'low': [float(x['low']) for x in rows],
        'close': [float(x['close']) for x in rows],
        'vol': [float(x['volume']) for x in rows],
        'source': raw.get('source', ''),
    }


def sma(a, n, i):
    if i < n - 1:
        return None
    return sum(a[i - n + 1:i + 1]) / n


def stdev(a, n, i, m):
    if i < n - 1 or m is None:
        return None
    v = sum((x - m) ** 2 for x in a[i - n + 1:i + 1]) / n
    return v ** 0.5


def rsi_series(close, n=14):
    """랜딩 구현과 같은 방식(와일더 평활)인지 확인하려면 JS 쪽과 값이 맞아야 한다."""
    out = [None] * len(close)
    if len(close) <= n:
        return out
    gain = loss = 0.0
    for i in range(1, n + 1):
        d = close[i] - close[i - 1]
        gain += max(d, 0)
        loss += max(-d, 0)
    ag, al = gain / n, loss / n
    out[n] = 100.0 if al == 0 else 100 - 100 / (1 + ag / al)
    for i in range(n + 1, len(close)):
        d = close[i] - close[i - 1]
        ag = (ag * (n - 1) + max(d, 0)) / n
        al = (al * (n - 1) + max(-d, 0)) / n
        out[i] = 100.0 if al == 0 else 100 - 100 / (1 + ag / al)
    return out


def ema_series(a, n):
    out = [None] * len(a)
    if not a:
        return out
    k = 2 / (n + 1)
    e = a[0]
    out[0] = e
    for i in range(1, len(a)):
        e = a[i] * k + e * (1 - k)
        out[i] = e
    return out


def now_values(c, P=P_BASE):
    i = len(c['close']) - 1
    close, high, low, op, vol = c['close'], c['high'], c['low'], c['open'], c['vol']
    out = {'date': c['date'][i][:10]}

    r = rsi_series(close, 14)
    out['rsi'] = r[i]

    fN, sN = P['ma']
    out['ma_fast'] = sma(close, fN, i)
    out['ma_slow'] = sma(close, sN, i)

    av = sma(vol, 20, i - 1)
    mx = max(high[i - 20:i])
    out['vol_x'] = vol[i] / av if av else None
    out['prev20_high'] = mx
    out['close'] = close[i]

    out['vb_target'] = op[i] + P['volK'] * (high[i - 1] - low[i - 1])

    m = sma(close, 20, i)
    sd = stdev(close, 20, i, m)
    out['bb_lower'] = m - P['bb'] * sd if (m is not None and sd is not None) else None
    out['low'] = low[i]

    mf, ms, mg = P['macd']
    e1, e2 = ema_series(close, mf), ema_series(close, ms)
    line = [e1[j] - e2[j] for j in range(len(close))]
    sg = ema_series(line, mg)
    out['macd'] = line[i]
    out['macd_sig'] = sg[i]
    return out


def fmt_num(v):
    """랜딩 fmtNum() 과 같은 반올림 규칙 — 화면 문자열과 직접 대조하기 위해."""
    if v is None:
        return '—'
    a = abs(v)
    if a >= 1000:
        return f'{round(v):,}'
    if a >= 10:
        return f'{v:.1f}'
    if a >= 1:
        return f'{v:.2f}'
    return f'{v:.4f}'


def gap_pct(v, entry):
    """랜딩 nowGapPct() 와 **같은 산수** — 기준 대비 몇 %인가(양수면 기준 위).

    ★스캔의 '오늘 기준까지' 칸이 이 값을 쓴다★ 한쪽만 틀리면 화면이 조용히 거짓말한다.
    ★MACD 만 분모가 다르다★ 시그널이 0 근처면 비율이 폭발하므로 종가로 나눈다 —
    그래서 이 값은 다른 조건의 값과 나란히 놓을 수 없다(같은 조건 안에서만 쓴다).
    """
    pair = {
        'rsi': (v['rsi'], P_BASE['rsi'], None),
        'golden': (v['ma_fast'], v['ma_slow'], None),
        'volume': (v['close'], v['prev20_high'], None),
        'volatility': (v['close'], v['vb_target'], None),
        'bollinger': (v['low'], v['bb_lower'], None),
        'macd': (v['macd'], v['macd_sig'], v['close']),
    }[entry]
    a, b, base = pair
    if a is None or b is None:
        return None
    den = abs(base if base is not None else b)
    if den < 1e-12:
        return None
    return (a - b) / den * 100


def px_hits(c, entry, pct, days=None):
    """지정가 선에 며칠이나 닿았나 — 랜딩 signals()의 지정가 판정과 **같은 산수**.

    ★기준은 오늘(마지막 봉) 종가★ "오늘 이 가격을 걸어 두면 지난 기간에 며칠이나
    닿았을까" 를 세는 것이라, 과거 어느 시점이 아니라 마지막 종가에서 선을 긋는다.
    아래로: 그날 **저가** ≤ 목표가 / 위로: 그날 **고가** ≥ 목표가.
    """
    import datetime as _dt
    last = c['close'][-1]
    tgt = last * (1 - pct / 100) if entry == 'px_below' else last * (1 + pct / 100)
    # ★랜딩과 같은 창★ 화면은 '90일' 을 달력으로 센다(calWindow) — 봉 수가 아니다.
    start = 0
    if days:
        end = _dt.date.fromisoformat(str(c['date'][-1])[:10])
        for i, d in enumerate(c['date']):
            if _dt.date.fromisoformat(str(d)[:10]) > end - _dt.timedelta(days=days):
                start = i
                break
            start = i + 1
    n = 0
    for i in range(start, len(c['close'])):
        if (c['low'][i] <= tgt) if entry == 'px_below' else (c['high'][i] >= tgt):
            n += 1
    # 오늘 그 선까지 얼마나 남았나 — 판정과 같은 값(아래로는 저가, 위로는 고가)으로 잰다.
    cur = c['low'][-1] if entry == 'px_below' else c['high'][-1]
    gap = (cur - tgt) / abs(tgt) * 100 if tgt else None
    return {'target': tgt, 'hits': n, 'bars': len(c['close']) - start,
            'today': cur, 'gap_pct': round(gap, 4) if gap is not None else None}


if __name__ == '__main__':
    targets = [
        ('005930', 'kr_stock', '삼성전자'),
        ('KRW-BTC', 'coin_krw', '비트코인'),
    ]
    res = {}
    for code, market, name in targets:
        # ★랜딩과 같은 봉 수로 받아야 한다★ MACD 는 EMA 를 첫 봉에서 시작하므로
        # 창 길이가 다르면 값이 미세하게 갈린다. 90일 확인이 실제로 요청하는 수는
        # min(90 + WARMUP 40 + 30, 500) = 160.
        c = fetch(code, market, 160)
        v = now_values(c)
        res[name] = {k: (fmt_num(x) if isinstance(x, float) else x) for k, x in v.items()}
        res[name]['source'] = c['source']
        res[name]['bars'] = len(c['close'])
        # 스캔 '오늘 기준까지' 칸 대조용 — 조건마다 부호와 크기를 그대로 적는다
        res[name]['gap_pct'] = {e: (None if (g := gap_pct(v, e)) is None else round(g, 4))
                                for e in ('rsi', 'golden', 'volume', 'volatility',
                                          'bollinger', 'macd')}
        # 지정가 진입 — 랜딩 표와 대조할 값(마지막 봉 종가 기준 선)
        res[name]['px'] = {f'{e}_{p}%': px_hits(c, e, p, days=90)
                           for e in ('px_below', 'px_above') for p in (3, 5)}
    print(json.dumps(res, ensure_ascii=False, indent=1))
