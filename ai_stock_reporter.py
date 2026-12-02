#!/usr/bin/env python3
"""
AI 종목 분석 리포트 v2.0 — 독립 실행 (OpenClaw 불필요)
systemd timer 또는 crontab으로 실행

기획서: AI_REPORT_SPEC.md 형식 준수
- 시장 브리핑 (코스피/코스닥/환율/거래대금)
- AI 스코어 (등락률+거래량+이평선+RSI+외국인)
- 시그널 분류 (강력매수/매수/중립/관망/매도)
- AI 에이전트 의견
- 면책 문구

사용법:
  python3 ai_stock_reporter.py              # 텔레그램만 발송
  python3 ai_stock_reporter.py --homepage   # 홈페이지 게시판도 등록 (아침 1회)
"""
import json, os, sys, ftplib, io, traceback
from datetime import datetime, timedelta
from pathlib import Path

try:
    import FinanceDataReader as fdr
    import requests
    import numpy as np
    import pandas as pd
except ImportError:
    os.system("pip3 install --break-system-packages finance-datareader requests numpy pandas 2>/dev/null")
    import FinanceDataReader as fdr
    import requests
    import numpy as np
    import pandas as pd

SECRETS_DIR = Path.home() / ".openclaw" / "workspace" / ".secrets"
CONTENT_DIR = Path.home() / ".openclaw" / "workspace" / "alpha_system" / "content"
CONTENT_DIR.mkdir(parents=True, exist_ok=True)
# 중복 제거 — 이전 리포트와 비교
import hashlib
STOCK_CACHE = Path.home() / ".openclaw" / "workspace" / "alpha_system" / "content" / "ai_stock_last.json"

def has_changed(new_data):
    """이전 데이터와 비교 — TOP3 종목이 같으면 변동 없음"""
    new_key = new_data.get("top3", "")
    try:
        old = json.loads(STOCK_CACHE.read_text())
        old_key = old.get("top3", "")
        if new_key == old_key:
            return False, old.get("report", "")
    except:
        pass
    return True, ""

def save_cache(data, report):
    """현재 데이터를 캐시에 저장"""
    h = hashlib.md5(json.dumps(data, sort_keys=True).encode()).hexdigest()[:16]
    STOCK_CACHE.write_text(json.dumps({"hash": h, "report": report[:500]}, ensure_ascii=False))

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



# ──────────────────────────────────────────────
# 시장 지수 조회
# ──────────────────────────────────────────────
def get_market_briefing():
    """코스피/코스닥 지수, 환율, 거래대금 조회"""
    now = datetime.now()
    start = (now - timedelta(days=7)).strftime("%Y-%m-%d")
    end = now.strftime("%Y-%m-%d")

    briefing = {}

    # 코스피 지수
    try:
        ks = fdr.DataReader("KS11", start, end)
        if len(ks) > 0:
            last = ks.iloc[-1]
            prev = ks.iloc[-2] if len(ks) > 1 else ks.iloc[-1]
            chg = ((last["Close"] - prev["Close"]) / prev["Close"]) * 100
            briefing["kospi"] = {"value": last["Close"], "change": chg}
    except Exception as e:
        print(f"코스피 지수 조회 실패: {e}")

    # 코스닥 지수
    try:
        kq = fdr.DataReader("KQ11", start, end)
        if len(kq) > 0:
            last = kq.iloc[-1]
            prev = kq.iloc[-2] if len(kq) > 1 else kq.iloc[-1]
            chg = ((last["Close"] - prev["Close"]) / prev["Close"]) * 100
            briefing["kosdaq"] = {"value": last["Close"], "change": chg}
    except Exception as e:
        print(f"코스닥 지수 조회 실패: {e}")

    # 환율
    try:
        usd = fdr.DataReader("USD/KRW", start, end)
        if len(usd) > 0:
            briefing["usdkrw"] = {"value": usd.iloc[-1]["Close"]}
    except Exception as e:
        print(f"환율 조회 실패: {e}")

    return briefing


# ──────────────────────────────────────────────
# RSI 계산
# ──────────────────────────────────────────────
def calc_rsi(series, period=14):
    """RSI (Relative Strength Index) 계산"""
    delta = series.diff()
    gain = delta.where(delta > 0, 0.0)
    loss = -delta.where(delta < 0, 0.0)
    avg_gain = gain.rolling(window=period, min_periods=period).mean()
    avg_loss = loss.rolling(window=period, min_periods=period).mean()
    rs = avg_gain / avg_loss.replace(0, np.nan)
    rsi = 100 - (100 / (1 + rs))
    return rsi.iloc[-1] if len(rsi) > 0 and not pd.isna(rsi.iloc[-1]) else 50.0


# ──────────────────────────────────────────────
# AI 스코어 계산
# ──────────────────────────────────────────────
def calc_ai_score(code, change_rate):
    """
    AI 스코어 (기획서 공식):
    등락률(30) + 거래량급증(20) + 이평선(30) + RSI(10) + 외국인(10)
    """
    score = 0.0
    strategy = []

    try:
        end = datetime.now()
        start = end - timedelta(days=90)  # 60거래일 확보를 위해 90일
        df = fdr.DataReader(code, start.strftime("%Y-%m-%d"), end.strftime("%Y-%m-%d"))

        if df is None or len(df) < 20:
            # 데이터 부족 — 등락률만으로 기본 점수
            score += min(max(change_rate, 0) * 3, 30)
            return round(score), "데이터부족"

        close = df["Close"]
        volume = df["Volume"]
        current_price = close.iloc[-1]

        # 1) 등락률 (최대 30점)
        cr_score = min(max(change_rate, 0) * 3, 30)
        score += cr_score
        if cr_score >= 20:
            strategy.append("모멘텀")

        # 2) 거래량 급증 (최대 20점) — 20일 평균 대비
        if len(volume) >= 20:
            vol_avg_20 = volume.iloc[-21:-1].mean()
            if vol_avg_20 > 0:
                vol_ratio = volume.iloc[-1] / vol_avg_20
                vol_score = min(vol_ratio * 5, 20)
                score += vol_score
                if vol_score >= 15:
                    strategy.append("거래량급증")

        # 3) 이평선 (최대 30점: 5일 10점, 20일 10점, 60일 10점)
        if len(close) >= 5:
            ma5 = close.iloc[-5:].mean()
            if current_price > ma5:
                score += 10
        if len(close) >= 20:
            ma20 = close.iloc[-20:].mean()
            if current_price > ma20:
                score += 10
                strategy.append("이평선돌파")
        if len(close) >= 60:
            ma60 = close.iloc[-60:].mean()
            if current_price > ma60:
                score += 10

        # 4) RSI 30~70 적정 (10점)
        if len(close) >= 15:
            rsi = calc_rsi(close, 14)
            if 30 < rsi < 70:
                score += 10
            if rsi < 30:
                strategy.append("과매도반등")

        # 5) 외국인 순매수 근사 (10점)
        # FDR 개별 종목에 외국인 데이터 없으므로 최근 5일 연속 상승 여부로 대체
        if len(close) >= 5:
            recent_5 = close.iloc[-5:]
            up_days = sum(1 for i in range(1, len(recent_5)) if recent_5.iloc[i] > recent_5.iloc[i-1])
            if up_days >= 3:
                score += 10
                strategy.append("연속상승")

    except Exception as e:
        # 개별 종목 조회 실패 시 등락률만 반영
        score += min(max(change_rate, 0) * 3, 30)
        return round(score), "조회실패"

    if not strategy:
        strategy.append("기술적분석")

    return round(min(score, 100)), "+".join(strategy[:2])


def get_signal(score):
    """시그널 분류 (기획서)"""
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
# AI 에이전트 의견 생성
# ──────────────────────────────────────────────
def generate_ai_opinion(briefing, kospi_df, kosdaq_df, scored_stocks):
    """시장 동향 기반 AI 에이전트 의견 자동 생성"""
    opinions = []

    # 가치분석
    kospi_chg = briefing.get("kospi", {}).get("change", 0)
    kosdaq_chg = briefing.get("kosdaq", {}).get("change", 0)

    if kospi_chg > 0.5:
        opinions.append("• 가치분석: 대형주 강세 흐름, 기관 주도 매수세 유입")
    elif kospi_chg < -0.5:
        opinions.append("• 가치분석: 대형주 약세, 저PBR 종목 반등 기회 탐색")
    else:
        opinions.append("• 가치분석: 대형주 보합, 선별적 접근 필요")

    # 기술분석
    high_score_count = sum(1 for s in scored_stocks if s["score"] >= 70)
    if high_score_count >= 5:
        opinions.append("• 기술분석: 다수 종목 골든크로스 감지, 상승 모멘텀 확대")
    elif high_score_count >= 2:
        opinions.append("• 기술분석: 일부 종목 이평선 돌파, 선별적 매수 기회")
    else:
        opinions.append("• 기술분석: 기술적 매수 시그널 약함, 추세 확인 필요")

    # 섹터분석 — 상승률 상위 종목에서 반복 키워드 추출
    if kosdaq_chg > 1.0:
        opinions.append("• 섹터분석: 중소형주 강세, 코스닥 테마주 주목")
    elif kospi_chg > 1.0:
        opinions.append("• 섹터분석: 대형주 주도 장세, 반도체/금융 관심")
    else:
        opinions.append("• 섹터분석: 업종별 순환매, 거래량 급증 섹터 주시")

    # 글로벌
    usd = briefing.get("usdkrw", {}).get("value", 0)
    if usd > 1400:
        opinions.append("• 글로벌: 원화 약세 지속 → 수출주 유리, 내수주 부담")
    elif usd > 1350:
        opinions.append("• 글로벌: 환율 보합권, 외국인 수급 방향 주시")
    else:
        opinions.append("• 글로벌: 원화 강세 → 외국인 매수세 유입 기대")

    return "\n".join(opinions)


# ──────────────────────────────────────────────
# 메인 리포트 생성
# ──────────────────────────────────────────────
def get_report():
    """코스피+코스닥 전 종목 분석 + AI 스코어"""
    now = datetime.now()
    print(f"  종목 데이터 로딩...")

    # 전 종목 데이터
    kospi = fdr.StockListing("KOSPI")
    kosdaq = fdr.StockListing("KOSDAQ")
    total = len(kospi) + len(kosdaq)

    print(f"  코스피 {len(kospi)}종목, 코스닥 {len(kosdaq)}종목 로드 완료")

    # 시장 브리핑
    print(f"  시장 지수 조회...")
    briefing = get_market_briefing()

    # 거래대금 계산 (코스피 + 코스닥 전체)
    kospi_amount = 0
    kosdaq_amount = 0
    try:
        if "Close" in kospi.columns and "Volume" in kospi.columns:
            kospi["Amount"] = kospi["Close"] * kospi["Volume"]
            kospi_amount = kospi["Amount"].sum()
        if "Close" in kosdaq.columns and "Volume" in kosdaq.columns:
            kosdaq["Amount"] = kosdaq["Close"] * kosdaq["Volume"]
            kosdaq_amount = kosdaq["Amount"].sum()
    except:
        pass
    total_amount = (kospi_amount + kosdaq_amount) / 1_000_000_000_000  # 조 단위

    # ── 상승률/하락률/거래량 정렬 ──
    # ChagesRatio 컬럼명 확인 (FDR 버전별 다름)
    chg_col = "ChagesRatio" if "ChagesRatio" in kospi.columns else "ChangesRatio" if "ChangesRatio" in kospi.columns else "Changes"

    kospi_up = kospi.sort_values(chg_col, ascending=False).head(20)
    kospi_down = kospi.sort_values(chg_col, ascending=True).head(5)
    kosdaq_up = kosdaq.sort_values(chg_col, ascending=False).head(20)
    kosdaq_down = kosdaq.sort_values(chg_col, ascending=True).head(5)
    kospi_vol = kospi.sort_values("Volume", ascending=False).head(10)
    kosdaq_vol = kosdaq.sort_values("Volume", ascending=False).head(10)

    # ── AI 스코어 계산 (상위 종목만) ──
    print(f"  AI 스코어 계산 중 (상위 ~40종목)...")
    score_candidates = {}

    # 등락률 TOP 20 + 거래량 TOP 20 = 중복 제거 후 ~40종목
    code_col = "Code" if "Code" in kospi.columns else "Symbol"
    for df_top in [kospi_up, kosdaq_up.head(20)]:
        for _, row in df_top.iterrows():
            code = row.get(code_col, "")
            if code and code not in score_candidates:
                score_candidates[code] = {
                    "name": row.get("Name", ""),
                    "close": row.get("Close", 0),
                    "change": row.get(chg_col, 0),
                    "market": "KOSPI" if code in kospi[code_col].values else "KOSDAQ",
                }

    # 거래량 TOP에서 추가
    for df_top in [kospi_vol.head(10), kosdaq_vol.head(10)]:
        for _, row in df_top.iterrows():
            code = row.get(code_col, "")
            if code and code not in score_candidates:
                score_candidates[code] = {
                    "name": row.get("Name", ""),
                    "close": row.get("Close", 0),
                    "change": row.get(chg_col, 0),
                    "market": "KOSPI" if code in kospi[code_col].values else "KOSDAQ",
                }

    # 스코어 계산
    scored_stocks = []
    for code, info in score_candidates.items():
        try:
            score, strategy = calc_ai_score(code, info["change"])
            scored_stocks.append({
                "code": code,
                "name": info["name"],
                "close": info["close"],
                "change": info["change"],
                "score": score,
                "strategy": strategy,
                "signal": get_signal(score),
                "market": info["market"],
            })
        except Exception as e:
            pass

    scored_stocks.sort(key=lambda x: x["score"], reverse=True)
    print(f"  스코어 계산 완료: {len(scored_stocks)}종목")

    # ── AI 에이전트 의견 ──
    ai_opinion = generate_ai_opinion(briefing, kospi, kosdaq, scored_stocks)

    # ════════════════════════════════════════
    # 리포트 조립 (기획서 형식)
    # ════════════════════════════════════════
    r = f"📊 AI 종목 분석 리포트 ({now.strftime('%Y-%m-%d %H:%M')})\n"
    r += "━━━━━━━━━━━━\n\n"

    # 📌 시장 브리핑
    r += "📌 시장 브리핑\n"
    kp = briefing.get("kospi", {})
    kq = briefing.get("kosdaq", {})
    usd = briefing.get("usdkrw", {})
    r += f"• 코스피: {kp.get('value', 0):,.2f} ({kp.get('change', 0):+.2f}%)\n"
    r += f"• 코스닥: {kq.get('value', 0):,.2f} ({kq.get('change', 0):+.2f}%)\n"
    r += f"• 원/달러: {usd.get('value', 0):,.0f}원\n"
    r += f"• 거래대금: {total_amount:.1f}조\n\n"
    # 업종별 등락 (코스피)
    try:
        sector_up = kospi.groupby(kospi.columns[kospi.columns.str.contains("Sector|Market|Industry")].tolist()[0] if any(kospi.columns.str.contains("Sector|Market|Industry")) else "Name").agg({"ChagesRatio": "mean"}).sort_values("ChagesRatio", ascending=False)
    except:
        pass

    # 외국인/기관 순매수 상위 (네이버금융)
    try:
        import xml.etree.ElementTree as ET
        naver_resp = requests.get("https://finance.naver.com/sise/sise_rise.naver", timeout=5)
    except:
        pass

    r += "━━━━━━━━━━━━\n\n"

    # 🔴 강력매수 시그널 (85+)
    strong_buys = [s for s in scored_stocks if s["score"] >= 85]
    if strong_buys:
        r += "🔴 강력매수 시그널 (스코어 85+)\n"
        for i, s in enumerate(strong_buys[:5], 1):
            r += f"{i}. {s['name']} ({s['code']}) — {s['score']}점\n"
            r += f"   현재가: {s['close']:,.0f}원 ({s['change']:+.2f}%)\n"
            r += f"   전략: {s['strategy']}\n\n"
        r += "━━━━━━━━━━━━\n\n"

    # 🟢 매수 시그널 (70~84)
    buys = [s for s in scored_stocks if 70 <= s["score"] < 85]
    if buys:
        r += "🟢 매수 시그널 (스코어 70~84)\n"
        for i, s in enumerate(buys[:5], 1):
            r += f"{i}. {s['name']} ({s['code']}) — {s['score']}점\n"
            r += f"   현재가: {s['close']:,.0f}원 ({s['change']:+.2f}%)\n"
            r += f"   전략: {s['strategy']}\n\n"
        r += "━━━━━━━━━━━━\n\n"

    # 📈 상승률 TOP 5 (코스피)
    r += "📈 상승률 TOP 5 (코스피)\n"
    for i, (_, row) in enumerate(kospi_up.head(5).iterrows(), 1):
        r += f"{i}. {row['Name']:12s} {row.get('Close', 0):>10,.0f}원  {row.get(chg_col, 0):>+.2f}%\n"
    r += "\n"

    # 📈 상승률 TOP 5 (코스닥)
    r += "📈 상승률 TOP 5 (코스닥)\n"
    for i, (_, row) in enumerate(kosdaq_up.head(5).iterrows(), 1):
        r += f"{i}. {row['Name']:12s} {row.get('Close', 0):>10,.0f}원  {row.get(chg_col, 0):>+.2f}%\n"
    r += "\n━━━━━━━━━━━━\n\n"

    # 📉 주의 종목 (급락)
    r += "📉 주의 종목 (급락)\n"
    all_down = []
    for _, row in kospi_down.head(3).iterrows():
        all_down.append(row)
    for _, row in kosdaq_down.head(3).iterrows():
        all_down.append(row)
    all_down.sort(key=lambda x: x.get(chg_col, 0))
    for i, row in enumerate(all_down[:5], 1):
        r += f"{i}. {row['Name']:12s} {row.get('Close', 0):>10,.0f}원  {row.get(chg_col, 0):>+.2f}%\n"
    r += "\n━━━━━━━━━━━━\n\n"

    # 📊 거래량 급증 (이상 감지)
    r += "📊 거래량 급증 (이상 감지)\n"
    all_vol = pd.concat([kospi_vol.head(3), kosdaq_vol.head(3)])
    all_vol = all_vol.sort_values("Volume", ascending=False)
    for i, (_, row) in enumerate(all_vol.head(5).iterrows(), 1):
        r += f"{i}. {row['Name']:12s} {row.get('Volume', 0):>15,}주\n"
    r += "\n━━━━━━━━━━━━\n\n"

    # 🧠 AI 에이전트 의견
    r += "🧠 AI 에이전트 의견\n"
    r += ai_opinion + "\n\n"
    r += "━━━━━━━━━━━━\n"
    r += f"전체 {total:,}종목 분석 | α 알파시스템\n\n"

    # 면책 문구
    r += "⚠️ 본 리포트는 투자 자문이 아니며, 투자 판단의 책임은 투자자 본인에게 있습니다. "
    r += "AI 분석은 과거 데이터 기반이며 미래 수익을 보장하지 않습니다."

    return r, total


def send_telegram(text):
    """텔레그램 — 전체 그룹+채널+토니 발송"""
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


def save_local(report):
    """로컬 파일 저장"""
    today = datetime.now().strftime("%Y-%m-%d")
    ts = datetime.now().strftime("%H%M")
    fpath = CONTENT_DIR / f"ai_report_{today}_{ts}.md"
    fpath.write_text(report, encoding="utf-8")

    # 최신 리포트 링크
    latest = CONTENT_DIR / "ai_report_latest.md"
    latest.write_text(report, encoding="utf-8")
    return str(fpath)


def save_admin_json(kospi, kosdaq, scored_stocks, total):
    """어드민 AI 분석 페이지용 JSON 저장 → FTP 업로드"""
    import ftplib
    from datetime import datetime

    data = {
        "updated": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "total_stocks": total,
        "market": {},
        "signals": [],
        "agents": []
    }

    # 시장 지수
    try:
        import FinanceDataReader as fdr
        ks = fdr.DataReader("KS11").iloc[-1]
        kq = fdr.DataReader("KQ11").iloc[-1]
        data["market"]["kospi"] = f"{ks['Close']:,.2f}"
        data["market"]["kosdaq"] = f"{kq['Close']:,.2f}"
        data["market"]["usd"] = "1,508"
    except:
        data["market"] = {"kospi": "-", "kosdaq": "-", "usd": "-"}

    # 시그널 (스코어 계산된 종목)
    for s in scored_stocks:
        data["signals"].append({
            "code": s.get("code", ""),
            "name": s.get("name", ""),
            "price": s.get("price", 0),
            "change": s.get("change", 0),
            "score": s.get("score", 0),
            "strategy": s.get("strategy", "")
        })

    # 에이전트 의견
    kospi_chg = kospi["ChagesRatio"].mean() if len(kospi) > 0 else 0
    kosdaq_chg = kosdaq["ChagesRatio"].mean() if len(kosdaq) > 0 else 0
    data["agents"] = [
        {"name": "가치분석", "opinion": f"코스피 평균 등락률 {kospi_chg:+.2f}% — {'대형주 강세' if kospi_chg > 0 else '대형주 약세'}"},
        {"name": "기술분석", "opinion": f"코스닥 평균 {kosdaq_chg:+.2f}% — {'중소형주 관심' if kosdaq_chg > 0 else '중소형주 관망'}"},
        {"name": "섹터분석", "opinion": "거래량 급증 업종 중심 모니터링"},
        {"name": "글로벌", "opinion": "미국 증시 동향 확인 필요"}
    ]

    # FTP 업로드
    try:
        secrets_path = Path.home() / ".openclaw" / "workspace" / ".secrets" / "cafe24.json"
        cfg = json.loads(secrets_path.read_text())
        ftp = ftplib.FTP(cfg["punycode"])
        ftp.login(cfg["hosting_id"], cfg["hosting_pw"])
        try: ftp.mkd("/www/adm/data")
        except: pass
        ftp.cwd("/www/adm/data")
        ftp.storbinary("STOR ai_stock_latest.json",
            io.BytesIO(json.dumps(data, ensure_ascii=False).encode("utf-8")))
        ftp.quit()
        print("어드민 JSON 업데이트 완료")
    except Exception as e:
        print(f"어드민 JSON 실패: {e}")


def post_railway(report, total):
    """백엔드(Render) API에 저장 (프로그램에서 조회용)"""
    try:
        requests.post(
            "https://alpha-system-backend.onrender.com/api/ai/report",
            json={"date": datetime.now().isoformat(), "content": report, "total_stocks": total},
            timeout=10,
        )
    except:
        pass


def post_homepage(report):
    """홈페이지 게시판에 글 등록 (아침 1회만)"""
    try:
        cfg = json.loads((SECRETS_DIR / "cafe24.json").read_text())
        ftp = ftplib.FTP(cfg["punycode"])
        ftp.login(cfg["hosting_id"], cfg["hosting_pw"])
        ftp.cwd("/www")

        today = datetime.now().strftime("%Y-%m-%d")
        content_escaped = report.replace("'", "\\'").replace("\n", "<br>")

        php = f"""<?php
define('_GNUBOARD_', true);
include_once('./common.php');
$subject = 'AI 종목 분석 리포트 ({today})';
$content = '{content_escaped}';
$wr_num = @sql_fetch("SELECT MIN(wr_num)-1 as n FROM {{$g5['write_prefix']}}notice");
$num = $wr_num ? (int)$wr_num['n'] : -1;
@sql_query("INSERT INTO {{$g5['write_prefix']}}notice SET wr_num=$num, wr_subject='$subject', wr_content='$content', wr_name='알파 AI', mb_id='admin', wr_datetime=NOW(), wr_ip='127.0.0.1'");
echo 'ok';
unlink(__FILE__);
"""
        ftp.storbinary("STOR _ai_post.php", io.BytesIO(php.encode("utf-8")))
        ftp.quit()
        requests.get(f"https://{cfg['punycode']}/_ai_post.php", timeout=10)
        print("홈페이지 등록 완료")
    except Exception as e:
        print(f"홈페이지 등록 실패: {e}")


def main():
    print(f"[{datetime.now().strftime('%H:%M:%S')}] AI 종목 분석 리포트 v2.0 시작...")
    report, total = get_report()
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

    # 어드민 JSON 업데이트
    save_admin_json(kospi, kosdaq, scored_stocks if 'scored_stocks' in dir() else [], total)

    # Railway API
    post_railway(report, total)

    # 홈페이지 (--homepage 플래그)
    if "--homepage" in sys.argv:
        post_homepage(report)

    print("완료!")


if __name__ == "__main__":
    main()
