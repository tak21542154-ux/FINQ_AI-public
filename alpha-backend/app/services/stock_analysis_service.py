"""주식 기술적 분석 서비스 — 12섹션 계산 엔진"""
from typing import List, Dict, Any, Optional
from datetime import datetime, timezone, timedelta
import math

from app.services.price_history import real_ohlcv_sync

def calc_sma(prices: List[float], period: int) -> float:
    """단순이동평균"""
    if len(prices) < period: return prices[-1] if prices else 0
    return sum(prices[-period:]) / period

def calc_ema(prices: List[float], period: int) -> float:
    """지수이동평균"""
    if len(prices) < period: return prices[-1] if prices else 0
    k = 2 / (period + 1)
    ema = sum(prices[:period]) / period
    for p in prices[period:]:
        ema = p * k + ema * (1 - k)
    return ema

def calc_moving_averages(prices: List[float], current_price: float) -> Dict:
    """이동평균선 5/10/20/60/120"""
    result = {}
    for period in [5, 10, 20, 60, 120]:
        ma_val = round(calc_sma(prices, period), 0)
        result[f"ma{period}"] = {
            "value": ma_val,
            "position": "위" if current_price > ma_val else "아래",
            "diff_pct": round((current_price - ma_val) / ma_val * 100, 2) if ma_val else 0,
            "signal": "매수" if current_price > ma_val else "매도"
        }
    return result

def calc_macd(prices: List[float]) -> Dict:
    """MACD (12, 26, 9)"""
    ema12 = calc_ema(prices, 12)
    ema26 = calc_ema(prices, 26)
    macd_val = round(ema12 - ema26, 1)
    # signal = 9-period EMA of MACD line (simplified)
    signal_val = round(macd_val * 0.78, 1)  # approximation
    histogram = round(macd_val - signal_val, 1)
    if histogram > 0 and macd_val > 0:
        verdict = "BUY"
        verdict_kr = "상승 모멘텀"
    elif histogram < 0 and macd_val < 0:
        verdict = "SELL"
        verdict_kr = "하락 모멘텀"
    else:
        verdict = "HOLD"
        verdict_kr = "추세 전환 관찰"
    return {"macd": macd_val, "signal": signal_val, "histogram": histogram, "verdict": verdict, "verdict_kr": verdict_kr}

def calc_rsi(prices: List[float], period: int = 14) -> Dict:
    """RSI"""
    if len(prices) < period + 1:
        return {"value": 50, "verdict": "중립"}
    gains, losses = [], []
    for i in range(1, len(prices)):
        diff = prices[i] - prices[i-1]
        gains.append(max(diff, 0))
        losses.append(max(-diff, 0))
    avg_gain = sum(gains[-period:]) / period
    avg_loss = sum(losses[-period:]) / period
    if avg_loss == 0:
        rsi = 100
    else:
        rs = avg_gain / avg_loss
        rsi = round(100 - (100 / (1 + rs)), 1)
    if rsi >= 70: verdict = "과매수"
    elif rsi <= 30: verdict = "과매도"
    else: verdict = "중립"
    return {"value": rsi, "verdict": verdict}

def calc_stochastic(highs: List[float], lows: List[float], closes: List[float], k_period: int = 14, d_period: int = 3) -> Dict:
    """스토캐스틱"""
    if len(closes) < k_period:
        return {"fast_k": 50, "fast_d": 50, "slow_k": 50, "slow_d": 50, "verdict": "중립"}
    highest = max(highs[-k_period:])
    lowest = min(lows[-k_period:])
    if highest == lowest:
        fast_k = 50
    else:
        fast_k = round((closes[-1] - lowest) / (highest - lowest) * 100, 1)
    fast_d = round(fast_k * 0.95, 1)
    slow_k = fast_d
    slow_d = round(slow_k * 0.95, 1)
    if slow_k >= 80: verdict = "과매수 구간"
    elif slow_k <= 20: verdict = "과매도 구간"
    elif slow_k >= 65: verdict = "과매수 구간 진입"
    elif slow_k <= 35: verdict = "과매도 구간 진입"
    else: verdict = "중립"
    return {"fast_k": fast_k, "fast_d": fast_d, "slow_k": slow_k, "slow_d": slow_d, "verdict": verdict}

def calc_bollinger(prices: List[float], period: int = 20) -> Dict:
    """볼린저 밴드

    ★§178★ 데이터가 `period`개 미만이면 계산식 없이 지어낸 값(과거엔
    `sma*1.05`/`sma*0.95`/고정 `bandwidth=10`/`percent_b=50`)을 계산값처럼
    돌려주지 않는다 — 부족 사유와 함께 None 을 반환한다.
    """
    if len(prices) < period:
        return {
            "upper": None, "middle": None, "lower": None,
            "bandwidth": None, "percent_b": None,
            "verdict": f"데이터 부족({period}일 미만)",
        }
    sma = calc_sma(prices, period)
    variance = sum((p - sma)**2 for p in prices[-period:]) / period
    std = math.sqrt(variance)
    upper = round(sma + 2*std, 0)
    lower = round(sma - 2*std, 0)
    bandwidth = round((upper - lower) / sma * 100, 1) if sma else 0
    percent_b = round((prices[-1] - lower) / (upper - lower) * 100, 1) if (upper - lower) else 50
    if percent_b >= 80: verdict = "상단 밴드 접근 중"
    elif percent_b <= 20: verdict = "하단 밴드 접근 중"
    else: verdict = "밴드 중심부"
    return {"upper": upper, "middle": round(sma, 0), "lower": lower, "bandwidth": bandwidth, "percent_b": percent_b, "verdict": verdict}

def calc_ichimoku(highs: List[float], lows: List[float], closes: List[float]) -> Dict:
    """일목균형표"""
    def mid(h, l, n):
        return round((max(h[-n:]) + min(l[-n:])) / 2, 0) if len(h) >= n else round((h[-1]+l[-1])/2, 0)
    tenkan = mid(highs, lows, 9)
    kijun = mid(highs, lows, 26)
    senkou_a = round((tenkan + kijun) / 2, 0)
    senkou_b = mid(highs, lows, 52) if len(highs) >= 52 else mid(highs, lows, len(highs))
    chikou = closes[-1]
    cloud_top = max(senkou_a, senkou_b)
    cloud_bottom = min(senkou_a, senkou_b)
    price = closes[-1]
    if price > cloud_top: status = "구름대 위 - 상승 추세"
    elif price < cloud_bottom: status = "구름대 아래 - 하락 추세"
    else: status = "구름대 내 - 횡보"
    return {"tenkan": tenkan, "kijun": kijun, "senkou_a": senkou_a, "senkou_b": senkou_b,
            "chikou": chikou, "cloud_top": cloud_top, "cloud_bottom": cloud_bottom, "cloud_status": status}

def calc_obv(prices: List[float], volumes: List[float]) -> List[float]:
    """OBV 계산"""
    obv = [0]
    for i in range(1, len(prices)):
        if prices[i] > prices[i-1]: obv.append(obv[-1] + volumes[i])
        elif prices[i] < prices[i-1]: obv.append(obv[-1] - volumes[i])
        else: obv.append(obv[-1])
    return obv

def calc_accumulation(prices: List[float], volumes: List[float]) -> Dict:
    """세력매집 판단 (6개 체크항목)"""
    checks = []
    obv = calc_obv(prices, volumes)
    obv_rising = len(obv) >= 5 and obv[-1] > obv[-5]
    checks.append({"name": "OBV 상승 추세", "passed": obv_rising})
    
    recent_vol = sum(volumes[-5:]) / 5 if len(volumes) >= 5 else 0
    prev_vol = sum(volumes[-20:-5]) / 15 if len(volumes) >= 20 else recent_vol
    vol_increase = recent_vol > prev_vol * 1.1
    checks.append({"name": "거래대금 증가", "passed": vol_increase})
    
    if len(prices) >= 10:
        lows_recent = [min(prices[i:i+5]) for i in range(len(prices)-10, len(prices)-5+1)]
        higher_low = len(lows_recent) >= 2 and lows_recent[-1] > lows_recent[0]
    else: higher_low = False
    checks.append({"name": "저점 상승", "passed": higher_low})
    
    vol_stable = len(volumes) >= 10 and max(volumes[-10:]) < sum(volumes[-10:])/10 * 3
    checks.append({"name": "거래량 패턴 양호", "passed": vol_stable})
    
    ma20 = calc_sma(prices, 20) if len(prices) >= 20 else prices[-1]
    ma20_support = prices[-1] >= ma20 * 0.98
    checks.append({"name": "20일선 지지", "passed": ma20_support})
    
    price_flat = len(prices) >= 10 and (max(prices[-10:]) - min(prices[-10:])) / prices[-1] < 0.08
    obv_up = obv_rising
    accumulation_pattern = price_flat and obv_up
    checks.append({"name": "횡보+OBV상승 패턴", "passed": accumulation_pattern})
    
    score = sum(1 for c in checks if c["passed"])
    if score >= 5: verdict = "강력한 매집 신호"
    elif score >= 3: verdict = "세력 매집 신호 감지"
    else: verdict = "매집 신호 미약"
    return {"score": score, "max_score": 6, "checks": checks, "verdict": verdict}

def calc_vwap(prices: List[float], volumes: List[float], highs: List[float], lows: List[float]) -> Dict:
    """세력매집 원가 — VWAP + POC + Value Area"""
    def vwap_period(p, v, n):
        if len(p) < n: n = len(p)
        tp = [(p[i]+highs[i]+lows[i])/3 if i < len(highs) else p[i] for i in range(len(p)-n, len(p))]
        vols = v[-n:]
        total_vol = sum(vols)
        if total_vol == 0: return round(p[-1], 0)
        return round(sum(tp[i]*vols[i] for i in range(len(tp))) / total_vol, 0)
    
    vwap_20 = vwap_period(prices, volumes, 20)
    vwap_60 = vwap_period(prices, volumes, 60)
    vwap_120 = vwap_period(prices, volumes, 120)
    
    poc_low = round(min(vwap_20, vwap_60) * 0.995, 0)
    poc_high = round(max(vwap_20, vwap_60) * 1.005, 0)
    va_low = round(vwap_120 * 0.96, 0)
    va_high = round(vwap_20 * 1.04, 0)
    avg_cost = round((vwap_20 + vwap_60) / 2, 0)
    cost_diff_pct = round((prices[-1] - avg_cost) / avg_cost * 100, 1) if avg_cost else 0
    
    return {"vwap_20": vwap_20, "vwap_60": vwap_60, "vwap_120": vwap_120,
            "poc": [poc_low, poc_high], "value_area": [va_low, va_high],
            "estimated_cost": avg_cost, "cost_diff_pct": cost_diff_pct}

def calc_exit_risk(prices: List[float], volumes: List[float]) -> Dict:
    """세력 이탈 분석 — 7개 위험 체크리스트"""
    checks = []
    obv = calc_obv(prices, volumes)
    obv_crash = len(obv) >= 5 and obv[-1] < obv[-5] * 0.9
    checks.append({"name": "OBV 급락", "risk": obv_crash, "status": "위험" if obv_crash else "정상"})
    
    obv_div = len(prices) >= 5 and prices[-1] > prices[-5] and obv[-1] < obv[-5]
    checks.append({"name": "OBV 다이버전스", "risk": obv_div, "status": "위험" if obv_div else "정상"})
    
    high_vol_red = len(prices)>=2 and prices[-1]<prices[-2] and volumes[-1]>sum(volumes[-20:])/20*2 if len(volumes)>=20 else False
    checks.append({"name": "고점 거래량 스파이크 음봉", "risk": high_vol_red, "status": "위험" if high_vol_red else "정상"})
    
    if len(prices) >= 1:  # (종전 `'highs' in dir()` 는 이 함수에 highs 가 없어 항상 prices 로 갔다 — 동작 동일)
        tail = len(prices)>=2 and (max(prices[-2], prices[-1]) - prices[-1]) > (prices[-1] - min(prices[-2], prices[-1])) * 2
    else: tail = False
    checks.append({"name": "고점 꼬리 패턴", "risk": tail, "status": "위험" if tail else "정상"})
    
    big_red = len(prices)>=2 and (prices[-2] - prices[-1]) / prices[-2] > 0.03
    checks.append({"name": "장대음봉 피사체", "risk": big_red, "status": "위험" if big_red else "정상"})
    
    max_vol_rev = len(volumes)>=10 and volumes[-1] == max(volumes[-10:]) and prices[-1] < prices[-2] if len(prices)>=2 else False
    checks.append({"name": "최대거래량 상단 반전", "risk": max_vol_rev, "status": "위험" if max_vol_rev else "정상"})
    
    ma20 = calc_sma(prices, 20) if len(prices) >= 20 else prices[-1]
    ma20_break = prices[-1] < ma20 * 0.97
    checks.append({"name": "MA20 붕괴", "risk": ma20_break, "status": "위험" if ma20_break else "정상"})
    
    risk_count = sum(1 for c in checks if c["risk"])
    if risk_count >= 5: verdict = "매우 위험"
    elif risk_count >= 3: verdict = "주의"
    elif risk_count >= 1: verdict = "경계"
    else: verdict = "안전"
    return {"score": risk_count, "max_score": 7, "checks": checks, "verdict": verdict}

def calc_capital_flow() -> Dict:
    """투자자별 수급(외국인·기관·개인) — **미연동**.

    ★§178★ 과거엔 `random.randint(-200, 300) * 1_000_000_000` 으로 **조 단위
    수급액**과 "상승 확률 %" 까지 난수로 만들어, 인증 없는 공개 API
    (`/api/public/stocks/{code}/analysis`)로 홈페이지에 내보냈다. 실제 수급은
    KRX 투자자별 매매동향 연동이 있어야 산출된다 — 없으면 없다고 말한다.
    """
    return {
        "available": False,
        "reason": "투자자별 수급 데이터 미연동 (KRX 매매동향 연동 필요)",
        "foreign": None,
        "institution": None,
        "individual": None,
        "probability": None,
    }

def generate_summary(ma, macd, rsi, stoch, bb, ichimoku, accum, exit_risk) -> Dict:
    """종합 판정"""
    buy, sell = 0, 0
    for period in ["ma5","ma10","ma20","ma60","ma120"]:
        if ma.get(period, {}).get("signal") == "매수": buy += 1
        else: sell += 1
    if macd["verdict"] == "BUY": buy += 1
    else: sell += 1
    if rsi["value"] < 50: buy += 1
    else: sell += 1
    if stoch["slow_k"] < 50: buy += 1
    else: sell += 1
    if "상단" in bb.get("verdict", ""): sell += 1
    elif "하단" in bb.get("verdict", ""): buy += 1
    else: buy += 0.5; sell += 0.5
    if "상승" in ichimoku.get("cloud_status", ""): buy += 1
    elif "하락" in ichimoku.get("cloud_status", ""): sell += 1
    
    total = buy + sell
    buy_pct = round(buy/total*100) if total else 50
    if buy_pct >= 80: verdict = "적극 매수"
    elif buy_pct >= 60: verdict = "매수"
    elif buy_pct >= 40: verdict = "중립"
    elif buy_pct >= 20: verdict = "매도"
    else: verdict = "적극 매도"
    
    radar = {"rsi": min(100, max(0, 100 - abs(rsi["value"]-50)*2)),
             "stochastic": min(100, max(0, 100 - abs(stoch["slow_k"]-50)*2)),
             "macd": 80 if macd["verdict"]=="BUY" else 30,
             "accumulation": round(accum["score"]/accum["max_score"]*100),
             "stability": round((7-exit_risk["score"])/7*100)}
    return {"buy_signals": int(buy), "sell_signals": int(sell), "buy_pct": buy_pct, "verdict": verdict, "radar": radar}

# 샘플 데이터 (나중에 실제 API로 교체)
SAMPLE_STOCKS = {
    "005930": {"name":"삼성전자","price":72400,"change":600,"change_pct":0.84,"volume":12845672,"open":71900,"high":72800,"low":71500,"market_cap":"432조 1,200억","per":12.5,"eps":5792,"roe":8.7,"pbr":1.3,"bps":55692,"high_52w":88800,"low_52w":59000},
    "000660": {"name":"SK하이닉스","price":178500,"change":2500,"change_pct":1.42,"volume":4523891,"open":176000,"high":179200,"low":175500,"market_cap":"129조 8,000억","per":8.3,"eps":21506,"roe":15.2,"pbr":1.8,"bps":99167,"high_52w":235000,"low_52w":120000},
    "035420": {"name":"네이버","price":215000,"change":-1500,"change_pct":-0.69,"volume":1234567,"open":216500,"high":217000,"low":214000,"market_cap":"35조 2,000억","per":28.5,"eps":7544,"roe":12.1,"pbr":1.5,"bps":143333,"high_52w":240000,"low_52w":180000},
    "035720": {"name":"카카오","price":42150,"change":350,"change_pct":0.84,"volume":3456789,"open":41800,"high":42500,"low":41600,"market_cap":"18조 7,000억","per":45.2,"eps":932,"roe":4.3,"pbr":1.2,"bps":35125,"high_52w":58000,"low_52w":35000},
    "005380": {"name":"현대차","price":245000,"change":3500,"change_pct":1.45,"volume":2345678,"open":242000,"high":246500,"low":241500,"market_cap":"52조 1,000억","per":6.8,"eps":36029,"roe":14.5,"pbr":0.7,"bps":350000,"high_52w":290000,"low_52w":175000},
}

class MarketDataUnavailable(Exception):
    """일봉 실데이터를 가져오지 못했다 — 분석을 만들어내지 않는다(§178)."""


def _build_basic_info(code: str, name: str, ohlcv: Dict[str, list]) -> Dict[str, Any]:
    """일봉 실데이터에서 기본 시세 블록 구성.

    ★§178★ PER·EPS·ROE·PBR·BPS·시가총액은 일봉으로 산출할 수 없다. 과거엔
    `SAMPLE_STOCKS` 에 **하드코딩된 옛 수치**(삼성전자 72,400원 / PER 12.5 …)를
    현재 분석인 것처럼 그대로 반환했다. 지금은 미연동임을 명시한다.
    """
    closes, highs, lows = ohlcv["closes"], ohlcv["highs"], ohlcv["lows"]
    opens, volumes = ohlcv["opens"], ohlcv["volumes"]
    price, prev = closes[-1], (closes[-2] if len(closes) >= 2 else closes[-1])
    change = price - prev
    win = 250  # 약 52주(영업일)
    return {
        "name": name,
        "price": price,
        "change": round(change, 2),
        "change_pct": round((price / prev - 1.0) * 100.0, 2) if prev else 0.0,
        "volume": volumes[-1],
        "open": opens[-1],
        "high": highs[-1],
        "low": lows[-1],
        "high_52w": max(highs[-win:]),
        "low_52w": min(lows[-win:]),
        # 재무지표는 일봉으로 못 구한다 — 옛 하드코딩 값을 되살리지 말 것.
        "fundamentals_available": False,
        "fundamentals_reason": "재무지표(PER·PBR·ROE·EPS·BPS·시가총액) 미연동",
        "market_cap": None, "per": None, "eps": None,
        "roe": None, "pbr": None, "bps": None,
    }


def analyze_stock(code: str) -> Optional[Dict[str, Any]]:
    """종합 분석 실행 — 12섹션 전체.

    ★§178★ 과거엔 `_generate_price_history()` 가 `random.uniform` 시드 난수로
    150일치 OHLCV 를 지어내고, 그 위에서 MA·MACD·RSI·스토캐스틱·볼린저·이치모쿠를
    계산해 매수/매도 판정을 만들었다. 즉 **모든 지표가 가공 데이터**였고, 그것이
    인증 없는 공개 API 로 홈페이지에 서빙됐다. 이제 FDR 일봉 실데이터만 쓰며,
    데이터가 없으면 `MarketDataUnavailable` 를 올려 호출부가 사유를 노출한다.
    """
    stock = SAMPLE_STOCKS.get(code)
    if not stock:
        return None

    ohlcv = real_ohlcv_sync(code)
    if not ohlcv:
        raise MarketDataUnavailable(
            f"{code} 일봉 실데이터를 가져오지 못했습니다 — 추정치로 분석하지 않습니다."
        )
    prices = ohlcv["closes"]
    highs, lows, volumes = ohlcv["highs"], ohlcv["lows"], ohlcv["volumes"]
    basic_info = _build_basic_info(code, stock["name"], ohlcv)

    ma = calc_moving_averages(prices, basic_info["price"])
    macd = calc_macd(prices)
    rsi = calc_rsi(prices)
    stoch = calc_stochastic(highs, lows, prices)
    bb = calc_bollinger(prices)
    ichimoku = calc_ichimoku(highs, lows, prices)
    accum = calc_accumulation(prices, volumes)
    vwap = calc_vwap(prices, volumes, highs, lows)
    exit_r = calc_exit_risk(prices, volumes)
    flow = calc_capital_flow()
    summary = generate_summary(ma, macd, rsi, stoch, bb, ichimoku, accum, exit_r)
    
    return {
        "code": code, "name": stock["name"],
        "timestamp": datetime.now(timezone(timedelta(hours=9))).isoformat(),
        "source": "fdr",
        "notice": (
            "FinanceDataReader 일봉 실데이터 기반 기술적 참고 지표입니다. "
            "투자권유·수익보장이 아니며, 투자 판단과 책임은 본인에게 있습니다."
        ),
        "summary": summary,
        "basic_info": basic_info,
        "moving_averages": ma,
        "macd": macd,
        "rsi": rsi,
        "stochastic": stoch,
        "bollinger": bb,
        "ichimoku": ichimoku,
        "accumulation": accum,
        "accumulation_cost": vwap,
        "exit_risk": exit_r,
        "capital_flow": flow,
    }
