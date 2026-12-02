#!/usr/bin/env python3
"""
AI 코인 분석 리포트 v1.0 — 독립 실행 (OpenClaw 불필요)
crontab으로 실행

기획서: AI_COIN_REPORT_SPEC.md 형식 준수
- 시장 현황 (BTC/ETH/도미넌스/시총/거래량/김치프리미엄)
- AI 스코어 (등락률+거래량급증+7일추세+시총순위+김프)
- 시그널 분류 (강력매수/매수/중립/관망/매도)
- 상승률/하락률 TOP 5 (업비트 원화마켓)
- 거래량 급증
- AI 에이전트 의견
- 코인 뉴스 (Google News RSS)
- 면책 문구

사용법:
  python3 ai_coin_reporter.py
"""
import json, os, sys, ftplib, io, traceback, xml.etree.ElementTree as ET, re, html
from datetime import datetime, timedelta
from pathlib import Path

try:
    import requests
except ImportError:
    os.system("pip3 install --break-system-packages requests 2>/dev/null")
    import requests

SECRETS_DIR = Path.home() / ".openclaw" / "workspace" / ".secrets"
CONTENT_DIR = Path.home() / ".openclaw" / "workspace" / "alpha_system" / "content"
CONTENT_DIR.mkdir(parents=True, exist_ok=True)
# 중복 제거 — 이전 리포트와 비교
import hashlib
COIN_CACHE = Path.home() / ".openclaw" / "workspace" / "alpha_system" / "content" / "ai_coin_last.json"

def has_changed(new_data):
    """이전 데이터와 비교 — TOP3 종목이 같으면 변동 없음"""
    new_key = new_data.get("top3", "")
    try:
        old = json.loads(COIN_CACHE.read_text())
        old_key = old.get("top3", "")
        if new_key == old_key:
            return False, old.get("report", "")
    except:
        pass
    return True, ""

def save_cache(data, report):
    """현재 데이터를 캐시에 저장"""
    h = hashlib.md5(json.dumps(data, sort_keys=True).encode()).hexdigest()[:16]
    COIN_CACHE.write_text(json.dumps({"hash": h, "report": report[:500]}, ensure_ascii=False))

def get_changes(old_signals, new_signals):
    """이전 대비 변동된 종목만 추출"""
    old_map = {s.get("name",""): s for s in old_signals}
    changes = []
    for s in new_signals:
        name = s.get("name", "")
        if name not in old_map:
            s["change_type"] = "신규"
            changes.append(s)
        else:
            old_score = old_map[name].get("score", 0)
            new_score = s.get("score", 0)
            if abs(new_score - old_score) >= 5:
                s["change_type"] = f"스코어 {old_score}→{new_score}"
                changes.append(s)
    return changes


COINGECKO_BASE = "https://api.coingecko.com/api/v3"
UPBIT_BASE = "https://api.upbit.com/v1"

# 업비트 주요 원화마켓 코인 (티커)
UPBIT_MARKETS = [
    "KRW-BTC", "KRW-ETH", "KRW-XRP", "KRW-SOL", "KRW-DOGE",
    "KRW-ADA", "KRW-AVAX", "KRW-DOT", "KRW-LINK", "KRW-MATIC",
    "KRW-NEAR", "KRW-ATOM", "KRW-ETC", "KRW-BCH", "KRW-AAVE",
    "KRW-TRX", "KRW-EOS", "KRW-XLM", "KRW-SAND", "KRW-MANA",
    "KRW-AXS", "KRW-HBAR", "KRW-APT", "KRW-ARB", "KRW-OP",
    "KRW-SUI", "KRW-SEI", "KRW-STX", "KRW-IMX", "KRW-FLOW",
]

# CoinGecko id → 업비트 티커 매핑 (주요)
CG_TO_UPBIT = {
    "bitcoin": "KRW-BTC", "ethereum": "KRW-ETH", "ripple": "KRW-XRP",
    "solana": "KRW-SOL", "dogecoin": "KRW-DOGE", "cardano": "KRW-ADA",
    "avalanche-2": "KRW-AVAX", "polkadot": "KRW-DOT", "chainlink": "KRW-LINK",
    "matic-network": "KRW-MATIC", "near": "KRW-NEAR", "cosmos": "KRW-ATOM",
    "ethereum-classic": "KRW-ETC", "bitcoin-cash": "KRW-BCH", "aave": "KRW-AAVE",
    "tron": "KRW-TRX", "eos": "KRW-EOS", "stellar": "KRW-XLM",
    "the-sandbox": "KRW-SAND", "decentraland": "KRW-MANA",
    "axie-infinity": "KRW-AXS", "hedera-hashgraph": "KRW-HBAR",
    "aptos": "KRW-APT", "arbitrum": "KRW-ARB", "optimism": "KRW-OP",
    "sui": "KRW-SUI", "sei-network": "KRW-SEI", "blockstack": "KRW-STX",
    "immutable-x": "KRW-IMX", "flow": "KRW-FLOW",
}

# 한글 이름 매핑
COIN_KR_NAME = {
    "KRW-BTC": "비트코인", "KRW-ETH": "이더리움", "KRW-XRP": "리플",
    "KRW-SOL": "솔라나", "KRW-DOGE": "도지코인", "KRW-ADA": "에이다",
    "KRW-AVAX": "아발란체", "KRW-DOT": "폴카닷", "KRW-LINK": "체인링크",
    "KRW-MATIC": "폴리곤", "KRW-NEAR": "니어프로토콜", "KRW-ATOM": "코스모스",
    "KRW-ETC": "이더리움클래식", "KRW-BCH": "비트코인캐시", "KRW-AAVE": "에이브",
    "KRW-TRX": "트론", "KRW-EOS": "이오스", "KRW-XLM": "스텔라루멘",
    "KRW-SAND": "샌드박스", "KRW-MANA": "디센트럴랜드",
    "KRW-AXS": "엑시인피니티", "KRW-HBAR": "헤데라", "KRW-APT": "앱토스",
    "KRW-ARB": "아비트럼", "KRW-OP": "옵티미즘", "KRW-SUI": "수이",
    "KRW-SEI": "세이", "KRW-STX": "스택스", "KRW-IMX": "이뮤터블엑스",
    "KRW-FLOW": "플로우",
}


# ──────────────────────────────────────────────
# CoinGecko API
# ──────────────────────────────────────────────
def get_coingecko_markets():
    """CoinGecko 시가총액 TOP 100 (KRW)"""
    url = f"{COINGECKO_BASE}/coins/markets"
    params = {
        "vs_currency": "krw",
        "order": "market_cap_desc",
        "per_page": 100,
        "page": 1,
        "sparkline": False,
        "price_change_percentage": "24h,7d",
    }
    resp = requests.get(url, params=params, timeout=15)
    resp.raise_for_status()
    return resp.json()


def get_coingecko_global():
    """CoinGecko 글로벌 데이터 (도미넌스, 총시총)"""
    url = f"{COINGECKO_BASE}/global"
    resp = requests.get(url, timeout=15)
    resp.raise_for_status()
    return resp.json().get("data", {})


def get_coingecko_usd_markets():
    """CoinGecko USD 시세 (김치프리미엄 계산용)"""
    url = f"{COINGECKO_BASE}/coins/markets"
    params = {
        "vs_currency": "usd",
        "order": "market_cap_desc",
        "per_page": 100,
        "page": 1,
        "sparkline": False,
    }
    resp = requests.get(url, params=params, timeout=15)
    resp.raise_for_status()
    return resp.json()


# ──────────────────────────────────────────────
# 업비트 API
# ──────────────────────────────────────────────
def get_upbit_tickers():
    """업비트 원화마켓 시세 조회"""
    # 먼저 실제 존재하는 마켓 확인
    market_resp = requests.get(f"{UPBIT_BASE}/market/all", timeout=10)
    market_resp.raise_for_status()
    available = {m["market"] for m in market_resp.json() if m["market"].startswith("KRW-")}

    valid_markets = [m for m in UPBIT_MARKETS if m in available]
    if not valid_markets:
        return []

    markets_str = ",".join(valid_markets)
    resp = requests.get(f"{UPBIT_BASE}/ticker", params={"markets": markets_str}, timeout=10)
    resp.raise_for_status()
    return resp.json()


# ──────────────────────────────────────────────
# 환율 조회 (김프 계산용)
# ──────────────────────────────────────────────
def get_usd_krw_rate():
    """USD/KRW 환율 — CoinGecko BTC 가격 비교로 산출"""
    try:
        url = f"{COINGECKO_BASE}/simple/price"
        params = {"ids": "bitcoin", "vs_currencies": "usd,krw"}
        resp = requests.get(url, params=params, timeout=10)
        data = resp.json().get("bitcoin", {})
        if data.get("usd", 0) > 0:
            return data["krw"] / data["usd"]
    except:
        pass
    return 1450.0  # fallback


# ──────────────────────────────────────────────
# 김치프리미엄 계산
# ──────────────────────────────────────────────
def calc_kimchi_premium(upbit_krw_price, cg_usd_price, usd_krw_rate):
    """김치프리미엄 (%) = (업비트원화 - 해외USD*환율) / (해외USD*환율) * 100"""
    if cg_usd_price <= 0 or usd_krw_rate <= 0:
        return 0.0
    fair_krw = cg_usd_price * usd_krw_rate
    if fair_krw <= 0:
        return 0.0
    return ((upbit_krw_price - fair_krw) / fair_krw) * 100


# ──────────────────────────────────────────────
# AI 스코어 계산 (코인 기획서 공식)
# ──────────────────────────────────────────────
def calc_ai_score(coin, kimchi_premium):
    """
    AI 스코어 (기획서 공식):
    24h 등락률(30) + 거래량급증(20) + 7일추세(20) + 시총순위(15) + 김프역전(15)
    """
    score = 0
    reasons = []

    change_24h = coin.get("price_change_percentage_24h", 0) or 0
    change_7d = coin.get("price_change_percentage_7d_in_currency", 0) or 0
    rank = coin.get("market_cap_rank", 100) or 100

    # 1) 24h 등락률 (최대 30점) — 양수만
    if change_24h > 0:
        s = min(abs(change_24h) * 3, 30)
        score += s
        if s >= 20:
            reasons.append("모멘텀")

    # 2) 거래량 급증 (최대 20점) — total_volume / market_cap 비율로 근사
    market_cap = coin.get("market_cap", 0) or 1
    total_volume = coin.get("total_volume", 0) or 0
    if market_cap > 0:
        vol_ratio = (total_volume / market_cap) * 100  # 거래회전율 %
        vol_score = min(vol_ratio * 2, 20)
        score += vol_score
        if vol_score >= 15:
            reasons.append("거래량급증")

    # 3) 7일 추세 (최대 20점)
    if change_7d > 0:
        s = min(change_7d * 2, 20)
        score += s
        if s >= 10:
            reasons.append("주간상승")

    # 4) 시가총액 순위 (최대 15점) — 상위일수록 높음
    rank_score = max(15 - rank // 10, 0)
    score += rank_score

    # 5) 김치프리미엄 음수 (최대 15점) — 해외보다 싸면 매수 기회
    if kimchi_premium < 0:
        s = min(abs(kimchi_premium) * 5, 15)
        score += s
        if s >= 10:
            reasons.append("김프역전")

    if not reasons:
        if change_24h > 0:
            reasons.append("기술적반등")
        else:
            reasons.append("기술분석")

    return round(min(score, 100)), "+".join(reasons[:2])


def get_signal(score):
    """시그널 분류"""
    if score >= 85:
        return "🔴 강력매수"
    elif score >= 70:
        return "🟢 매수"
    elif score >= 50:
        return "🟡 중립"
    elif score >= 30:
        return "🔵 관망"
    else:
        return "⚫ 매도"


# ──────────────────────────────────────────────
# Google News RSS — 코인 뉴스
# ──────────────────────────────────────────────
def get_coin_news(max_items=5):
    """Google News RSS에서 코인/암호화폐 뉴스 수집"""
    news = []
    try:
        url = "https://news.google.com/rss/search?q=비트코인+암호화폐+코인&hl=ko&gl=KR&ceid=KR:ko"
        resp = requests.get(url, timeout=10, headers={"User-Agent": "Mozilla/5.0"})
        resp.raise_for_status()
        root = ET.fromstring(resp.content)

        for item in root.iter("item"):
            title = item.findtext("title", "").strip()
            link = item.findtext("link", "").strip()
            if title and link:
                # HTML 엔티티 디코딩
                title = html.unescape(title)
                # 소스명 제거 (title 끝에 " - 매체명" 형태)
                title_clean = re.sub(r'\s*-\s*[^-]+$', '', title) if ' - ' in title else title
                news.append({"title": title_clean, "link": link})
                if len(news) >= max_items:
                    break
    except Exception as e:
        print(f"뉴스 수집 실패: {e}")
    return news


# ──────────────────────────────────────────────
# AI 에이전트 의견 생성
# ──────────────────────────────────────────────
def generate_ai_opinion(global_data, upbit_data, scored_coins, btc_kimchi):
    """시장 동향 기반 AI 에이전트 의견 자동 생성"""
    opinions = []

    # 온체인분석 — BTC 거래량 기반
    btc_vol = 0
    for u in upbit_data:
        if u.get("market") == "KRW-BTC":
            btc_vol = u.get("acc_trade_volume_24h", 0)
            break
    if btc_vol > 5000:
        opinions.append("• 온체인분석: BTC 거래량 활발 → 시장 참여자 증가 신호")
    elif btc_vol > 1000:
        opinions.append("• 온체인분석: BTC 거래량 보합 → 방향성 탐색 구간")
    else:
        opinions.append("• 온체인분석: BTC 거래량 감소 → 관망세 지속")

    # 기술분석 — 스코어 기반
    high_score = sum(1 for s in scored_coins if s["score"] >= 70)
    if high_score >= 5:
        opinions.append("• 기술분석: 다수 코인 상승 모멘텀 감지, 강세장 진입 가능")
    elif high_score >= 2:
        opinions.append("• 기술분석: 일부 알트코인 기술적 반등, 선별적 접근")
    else:
        opinions.append("• 기술분석: 전반적 약세, 추세 전환 확인 필요")

    # 매크로
    btc_dom = global_data.get("market_cap_percentage", {}).get("btc", 0)
    if btc_dom > 55:
        opinions.append(f"• 매크로: BTC 도미넌스 {btc_dom:.1f}% → 비트코인 강세, 알트 약세")
    elif btc_dom > 45:
        opinions.append(f"• 매크로: BTC 도미넌스 {btc_dom:.1f}% → 균형적 시장")
    else:
        opinions.append(f"• 매크로: BTC 도미넌스 {btc_dom:.1f}% → 알트시즌 가능성")

    # DeFi / 김프
    if btc_kimchi > 3:
        opinions.append(f"• 김프분석: 김치프리미엄 {btc_kimchi:+.1f}% → 국내 과열 주의")
    elif btc_kimchi < -1:
        opinions.append(f"• 김프분석: 김치프리미엄 {btc_kimchi:+.1f}% → 역프 매수 기회 탐색")
    else:
        opinions.append(f"• 김프분석: 김치프리미엄 {btc_kimchi:+.1f}% → 내외 가격 균형")

    return "\n".join(opinions)


# ──────────────────────────────────────────────
# 메인 리포트 생성
# ──────────────────────────────────────────────
def get_report():
    """코인 시장 분석 + AI 스코어 리포트"""
    now = datetime.now()
    print(f"  CoinGecko 데이터 로딩...")

    # 1) CoinGecko 글로벌
    global_data = get_coingecko_global()
    total_market_cap = global_data.get("total_market_cap", {}).get("usd", 0)
    total_volume_24h = global_data.get("total_volume", {}).get("usd", 0)
    btc_dominance = global_data.get("market_cap_percentage", {}).get("btc", 0)

    # 2) CoinGecko KRW 마켓
    cg_krw = get_coingecko_markets()
    print(f"  CoinGecko {len(cg_krw)}개 코인 로드")

    # 3) CoinGecko USD 마켓 (김프 계산용)
    import time
    time.sleep(1)  # rate limit 대응
    cg_usd = get_coingecko_usd_markets()
    usd_price_map = {c["id"]: c.get("current_price", 0) for c in cg_usd}

    # 4) 환율
    usd_krw = get_usd_krw_rate()
    print(f"  USD/KRW 환율: {usd_krw:,.0f}")

    # 5) 업비트 시세
    print(f"  업비트 데이터 로딩...")
    upbit_data = get_upbit_tickers()
    upbit_map = {}
    for u in upbit_data:
        upbit_map[u["market"]] = u
    print(f"  업비트 {len(upbit_data)}개 코인 로드")

    # 6) BTC/ETH 기본 정보
    btc_info = next((c for c in cg_krw if c["id"] == "bitcoin"), {})
    eth_info = next((c for c in cg_krw if c["id"] == "ethereum"), {})

    btc_usd = usd_price_map.get("bitcoin", 0)
    eth_usd = usd_price_map.get("ethereum", 0)
    btc_24h = btc_info.get("price_change_percentage_24h", 0) or 0
    eth_24h = eth_info.get("price_change_percentage_24h", 0) or 0

    # BTC 김치프리미엄
    btc_upbit = upbit_map.get("KRW-BTC", {}).get("trade_price", 0)
    btc_kimchi = calc_kimchi_premium(btc_upbit, btc_usd, usd_krw) if btc_upbit > 0 else 0

    # ── 업비트 기준 상승/하락/거래량 정렬 ──
    upbit_sorted = sorted(upbit_data, key=lambda x: x.get("signed_change_rate", 0), reverse=True)
    upbit_by_volume = sorted(upbit_data, key=lambda x: x.get("acc_trade_price_24h", 0), reverse=True)

    # ── AI 스코어 계산 ──
    print(f"  AI 스코어 계산 중...")
    scored_coins = []

    for coin in cg_krw:
        cg_id = coin.get("id", "")
        upbit_ticker = CG_TO_UPBIT.get(cg_id)
        upbit_info = upbit_map.get(upbit_ticker, {}) if upbit_ticker else {}

        # 김프 계산
        upbit_price = upbit_info.get("trade_price", 0)
        cg_usd_price = usd_price_map.get(cg_id, 0)
        kimchi = calc_kimchi_premium(upbit_price, cg_usd_price, usd_krw) if upbit_price > 0 else 0

        score, strategy = calc_ai_score(coin, kimchi)

        scored_coins.append({
            "cg_id": cg_id,
            "name": coin.get("name", ""),
            "symbol": (coin.get("symbol", "") or "").upper(),
            "kr_name": COIN_KR_NAME.get(upbit_ticker, coin.get("name", "")),
            "upbit_ticker": upbit_ticker,
            "cg_krw_price": coin.get("current_price", 0),
            "upbit_price": upbit_price,
            "change_24h": coin.get("price_change_percentage_24h", 0) or 0,
            "change_7d": coin.get("price_change_percentage_7d_in_currency", 0) or 0,
            "cg_usd_price": cg_usd_price,
            "volume_24h": coin.get("total_volume", 0),
            "market_cap": coin.get("market_cap", 0),
            "rank": coin.get("market_cap_rank", 999),
            "score": score,
            "strategy": strategy,
            "signal": get_signal(score),
            "kimchi": kimchi,
        })

    scored_coins.sort(key=lambda x: x["score"], reverse=True)
    print(f"  스코어 계산 완료: {len(scored_coins)}개 코인")

    # ── 뉴스 수집 ──
    print(f"  코인 뉴스 수집 중...")
    news = get_coin_news(5)
    print(f"  뉴스 {len(news)}건 수집")

    # ── AI 에이전트 의견 ──
    ai_opinion = generate_ai_opinion(global_data, upbit_data, scored_coins, btc_kimchi)

    # ════════════════════════════════════════
    # 리포트 조립 (기획서 형식)
    # ════════════════════════════════════════
    r = f"🪙 AI 코인 분석 리포트 ({now.strftime('%Y-%m-%d %H:%M')})\n"
    r += "━━━━━━━━━━━━\n\n"

    # 📌 시장 현황
    r += "📌 시장 현황\n"
    r += f"• BTC: ${btc_usd:,.0f} ({btc_24h:+.1f}%)\n"
    r += f"• ETH: ${eth_usd:,.0f} ({eth_24h:+.1f}%)\n"
    r += f"• BTC 도미넌스: {btc_dominance:.1f}%\n"
    r += f"• 총 시가총액: ${total_market_cap / 1e12:.1f}T\n"
    r += f"• 24h 거래량: ${total_volume_24h / 1e9:.1f}B\n"
    r += f"• 김치프리미엄: {btc_kimchi:+.1f}%\n"

    # 공포/탐욕 지수
    try:
        fg_resp = requests.get("https://api.alternative.me/fng/?limit=1", timeout=5)
        fg_data = fg_resp.json()["data"][0]
        fg_val = fg_data["value"]
        fg_cls = {"Extreme Fear": "극단적 공포", "Fear": "공포", "Neutral": "중립", "Greed": "탐욕", "Extreme Greed": "극단적 탐욕"}.get(fg_data["value_classification"], fg_data["value_classification"])
        r += f"• 공포/탐욕: {fg_val} ({fg_cls})\n"
    except:
        pass

    # 바이낸스 거래량 TOP 5
    try:
        bn = requests.get("https://api.binance.com/api/v3/ticker/24hr", timeout=10).json()
        usdt = sorted([t for t in bn if t["symbol"].endswith("USDT")], key=lambda x: float(x.get("quoteVolume", 0)), reverse=True)[:5]
        r += "\n📊 글로벌 거래량 TOP 5 (바이낸스):\n"
        for t in usdt:
            sym = t["symbol"].replace("USDT", "")
            vol = float(t["quoteVolume"])
            chg = float(t["priceChangePercent"])
            r += f"  {sym:8s} ${vol/1e9:.1f}B  {chg:+.1f}%\n"
    except:
        pass

    r += "\n━━━━━━━━━━━━\n\n"

    # 🔴 강력매수 시그널 (85+)
    strong_buys = [s for s in scored_coins if s["score"] >= 85]
    if strong_buys:
        r += "🔴 강력매수 시그널 (스코어 85+)\n"
        for i, s in enumerate(strong_buys[:5], 1):
            display_price = f"{s['upbit_price']:,.0f}원" if s['upbit_price'] > 0 else f"${s['cg_usd_price']:,.2f}"
            r += f"{i}. {s['symbol']} — {s['score']}점\n"
            r += f"   현재가: {display_price} ({s['change_24h']:+.1f}%)\n"
            r += f"   근거: {s['strategy']}\n\n"
        r += "━━━━━━━━━━━━\n\n"

    # 🟢 매수 시그널 (70~84)
    buys = [s for s in scored_coins if 70 <= s["score"] < 85]
    if buys:
        r += "🟢 매수 시그널 (스코어 70~84)\n"
        for i, s in enumerate(buys[:5], 1):
            display_price = f"{s['upbit_price']:,.0f}원" if s['upbit_price'] > 0 else f"${s['cg_usd_price']:,.2f}"
            r += f"{i}. {s['symbol']} — {s['score']}점\n"
            r += f"   현재가: {display_price} ({s['change_24h']:+.1f}%)\n"
            r += f"   근거: {s['strategy']}\n\n"
        r += "━━━━━━━━━━━━\n\n"

    # 📈 상승률 TOP 5 (업비트 원화마켓)
    r += "📈 상승률 TOP 5 (업비트 원화마켓)\n"
    for i, u in enumerate(upbit_sorted[:5], 1):
        market = u.get("market", "")
        name = COIN_KR_NAME.get(market, market.replace("KRW-", ""))
        price = u.get("trade_price", 0)
        chg = (u.get("signed_change_rate", 0) or 0) * 100
        r += f"{i}. {name:10s} {price:>14,.0f}원  {chg:+.1f}%\n"
    r += "\n"

    # 📉 하락률 TOP 5
    r += "📉 하락률 TOP 5\n"
    down_sorted = sorted(upbit_data, key=lambda x: x.get("signed_change_rate", 0))
    for i, u in enumerate(down_sorted[:5], 1):
        market = u.get("market", "")
        name = COIN_KR_NAME.get(market, market.replace("KRW-", ""))
        price = u.get("trade_price", 0)
        chg = (u.get("signed_change_rate", 0) or 0) * 100
        r += f"{i}. {name:10s} {price:>14,.0f}원  {chg:+.1f}%\n"
    r += "\n━━━━━━━━━━━━\n\n"

    # 📊 거래량 급증 (24h)
    r += "📊 거래량 급증 (24h)\n"
    for i, u in enumerate(upbit_by_volume[:5], 1):
        market = u.get("market", "")
        name = COIN_KR_NAME.get(market, market.replace("KRW-", ""))
        vol_price = u.get("acc_trade_price_24h", 0)
        vol_display = f"₩{vol_price / 1e12:.1f}조" if vol_price >= 1e12 else f"₩{vol_price / 1e8:.0f}억"
        r += f"{i}. {name:10s} {vol_display}\n"
    r += "\n━━━━━━━━━━━━\n\n"

    # 🧠 AI 에이전트 의견
    r += "🧠 AI 에이전트 의견\n"
    r += ai_opinion + "\n\n"
    r += "━━━━━━━━━━━━\n\n"

    # 📰 코인 뉴스
    if news:
        r += "📰 코인 뉴스\n"
        for i, n in enumerate(news, 1):
            r += f"{i}. {n['title']}\n"
            r += f"   {n['link']}\n"
        r += "\n━━━━━━━━━━━━\n"

    r += f"전체 코인 분석 | α 알파시스템\n"
    r += "⚠️ 본 리포트는 투자 자문이 아닙니다.\n"

    return r, scored_coins, global_data


# ──────────────────────────────────────────────
# 텔레그램 발송
# ──────────────────────────────────────────────
def send_telegram(text):
    """텔레그램 — 전체 그룹+채널 발송"""
    try:
        cfg = json.loads((SECRETS_DIR / "cafe24.json").read_text())
        bot_token = cfg["telegram_alert_bot"]["token"]

        targets = [
            (-1001632218692, None),           # #3
            (-1001658886890, None),           # #4
            (-1001706726859, None),           # #5
            (-1001439668363, None),           # #6
            (-1001604749799, None),           # #7
            (-1002439069442, 1581),           # VIP 그룹 AI분석 토픽
            (-1001468729656, None),           # VIP 채널
            (-1001208493251, None),           # #2 채널
        ]

        ok = 0
        for chat_id, topic_id in targets:
            payload = {"chat_id": chat_id, "text": text}
            if topic_id:
                payload["message_thread_id"] = topic_id
            try:
                resp = requests.post(
                    f"https://api.telegram.org/bot{bot_token}/sendMessage",
                    json=payload, timeout=10,
                )
                if resp.json().get("ok"):
                    ok += 1
            except:
                pass

        print(f"텔레그램: {ok}/{len(targets)}개 발송")
        return ok > 0
    except Exception as e:
        print(f"텔레그램 실패: {e}")
        return False


# ──────────────────────────────────────────────
# 로컬 저장
# ──────────────────────────────────────────────
def save_local(report):
    """로컬 파일 저장"""
    today = datetime.now().strftime("%Y-%m-%d")
    ts = datetime.now().strftime("%H%M")
    fpath = CONTENT_DIR / f"coin_report_{today}_{ts}.md"
    fpath.write_text(report, encoding="utf-8")

    latest = CONTENT_DIR / "coin_report_latest.md"
    latest.write_text(report, encoding="utf-8")
    return str(fpath)


# ──────────────────────────────────────────────
# 어드민 JSON → FTP 업로드
# ──────────────────────────────────────────────
def save_admin_json(scored_coins, global_data):
    """어드민 AI 코인 분석 페이지용 JSON → FTP 업로드"""
    data = {
        "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "total_coins": len(scored_coins),
        "market": {
            "btc_dominance": global_data.get("market_cap_percentage", {}).get("btc", 0),
            "total_market_cap_usd": global_data.get("total_market_cap", {}).get("usd", 0),
            "total_volume_24h_usd": global_data.get("total_volume", {}).get("usd", 0),
        },
        "signals": [],
    }

    for s in scored_coins:
        data["signals"].append({
            "symbol": s.get("symbol", ""),
            "name": s.get("kr_name", s.get("name", "")),
            "price_krw": s.get("upbit_price", 0),
            "price_usd": s.get("cg_usd_price", 0),
            "change_24h": s.get("change_24h", 0),
            "score": s.get("score", 0),
            "signal": s.get("signal", ""),
            "strategy": s.get("strategy", ""),
            "kimchi_premium": s.get("kimchi", 0),
        })

    try:
        secrets_path = SECRETS_DIR / "cafe24.json"
        cfg = json.loads(secrets_path.read_text())
        ftp = ftplib.FTP(cfg["punycode"])
        ftp.login(cfg["hosting_id"], cfg["hosting_pw"])
        try:
            ftp.mkd("/www/adm/data")
        except:
            pass
        ftp.cwd("/www/adm/data")
        ftp.storbinary(
            "STOR ai_coin_latest.json",
            io.BytesIO(json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")),
        )
        ftp.quit()
        print("어드민 코인 JSON 업데이트 완료")
    except Exception as e:
        print(f"어드민 코인 JSON 실패: {e}")


# ──────────────────────────────────────────────
# 메인
# ──────────────────────────────────────────────
def main():
    print(f"[{datetime.now().strftime('%H:%M:%S')}] AI 코인 분석 리포트 v1.0 시작...")

    try:
        report, scored_coins, global_data = get_report()
    except Exception as e:
        print(f"리포트 생성 실패: {e}")
        traceback.print_exc()
        sys.exit(1)

    print("\n" + "=" * 50)
    print(report)
    print("=" * 50)

    # 로컬 저장
    fpath = save_local(report)
    print(f"저장: {fpath}")

    # 중복 체크 — 변동 없으면 발송 안 함
    try:
        compare_data = {"top3": report[report.find("1."):report.find("4.")][:100] if "1." in report else report[:100]}
        changed, old_report = has_changed(compare_data)
        if not changed:
            print("변동 없음 — 발송 스킵")
            return
        save_cache(compare_data, report)
    except Exception as e:
        print(f"캐시 체크 실패 (무시): {e}")

    # 텔레그램 발송
    ok = send_telegram(report)
    print(f"텔레그램: {'✅' if ok else '❌'}")

    # 어드민 JSON
    save_admin_json(scored_coins, global_data)

    print("완료!")


if __name__ == "__main__":
    main()
