#!/usr/bin/env python3
"""
E2E 어드민 전 메뉴 접근 테스트 — 로그인 세션 포함
그누보드5 관리자 로그인 후 전 페이지 접근 확인
2026-03-31
"""
import requests
import re
import sys
import time

BASE = "https://alphakai.cafe24.com"
ADM = f"{BASE}/adm"
LOGIN_URL = f"{BASE}/bbs/login_check.php"

# 그누보드 관리자 로그인 정보 — 2026-07 보안: 비번은 env 로만
import os
ADMIN_ID = os.environ.get("GNUBOARD_ADMIN_ID", "alphakai")
ADMIN_PW = os.environ.get("GNUBOARD_ADMIN_PW", "")
if not ADMIN_PW:
    raise SystemExit("GNUBOARD_ADMIN_PW 환경변수를 설정하세요.")

PAGES = [
    ("990100", "📊 대시보드",           "alpha_dashboard.php"),
    ("990200", "🔑 라이센스 관리",      "alpha_license.php"),
    ("990300", "🎯 체험/상담 관리",     "alpha_trial.php"),
    ("990400", "🔔 알림 발송",          "alpha_push.php"),
    ("990500", "⚙️ 시스템 현황",       "alpha_config.php"),
    ("990600", "📋 전략 관리",          "alpha_strategy.php"),
    ("990700", "📈 실시간 거래",        "alpha_trading.php"),
    ("990800", "🏦 증권사 연결",        "alpha_broker.php"),
    ("990900", "💰 수익 통계",          "alpha_profit.php"),
    ("991000", "📊 종목 관리",          "alpha_stocks.php"),
    ("991100", "🤖 AI 분석",            "alpha_ai.php"),
    ("991200", "👥 회원 관리",          "alpha_members.php"),
    ("991300", "📜 활동 로그",          "alpha_logs.php"),
    ("991400", "📋 고객 활동",          "alpha_activity.php"),
    ("991500", "📈 통계 분석",          "alpha_analytics.php"),
    ("991600", "🤝 고객 CRM",           "alpha_crm.php"),
    ("991700", "💰 매출 관리",          "alpha_revenue.php"),
    ("991800", "🪙 코인 자동매매",      "alpha_coin.php"),
    ("991900", "⚡ 코인선물 관리",      "alpha_futures.php"),
    ("992000", "📊 만료관리",           "alpha_expiry_manager.php"),
    ("992100", "📈 갱신 분석",          "alpha_renewal_analytics.php"),
]

BLOCK_PATTERNS = [
    r"관리자만\s*접근\s*가능",
    r"권한이\s*없",
    r"접근.*불가",
    r"Permission\s*denied",
]

def login(session):
    """그누보드 관리자 로그인"""
    # 먼저 메인 페이지 접근 (쿠키 초기화)
    session.get(BASE, timeout=15)
    
    data = {
        "mb_id": ADMIN_ID,
        "mb_password": ADMIN_PW,
        "url": f"{ADM}/",
    }
    r = session.post(LOGIN_URL, data=data, timeout=15, allow_redirects=True)
    
    # 로그인 확인: 어드민 페이지 접근 시도
    r2 = session.get(f"{ADM}/", timeout=15)
    body = r2.text[:3000]
    
    if "로그인" in body and "하십시오" in body:
        # 다른 로그인 방식 시도
        login2_url = f"{BASE}/bbs/login_check.php"
        data2 = {
            "mb_id": ADMIN_ID,
            "mb_password": ADMIN_PW,
            "url": f"{ADM}",
            "sca": "",
            "sfl": "",
            "stx": "",
            "sst": "",
            "sod": "",
            "page": "",
        }
        r3 = session.post(login2_url, data=data2, timeout=15, allow_redirects=True)
        r4 = session.get(f"{ADM}/", timeout=15)
        body2 = r4.text[:3000]
        if "로그인" in body2 and "하십시오" in body2:
            return False, "로그인 실패"
    
    return True, "로그인 성공"

def test_page(session, menu_id, label, filename):
    url = f"{ADM}/{filename}"
    try:
        r = session.get(url, timeout=20)
        status = r.status_code
        body = r.text
        size = len(body)
        
        # 차단 여부
        blocked = False
        block_reason = ""
        for pat in BLOCK_PATTERNS:
            m = re.search(pat, body, re.IGNORECASE)
            if m:
                blocked = True
                block_reason = m.group(0).strip()
                break
        
        # alert() 감지
        alert_match = re.search(r"alert\s*\(['\"](.+?)['\"]\)", body)
        alert_msg = alert_match.group(1) if alert_match else ""
        
        # 로그인 리다이렉트 감지
        login_redirect = bool(re.search(r"로그인.*하십시오|login.*required", body, re.IGNORECASE))
        
        # PHP 에러 감지
        php_error = bool(re.search(r"(Fatal error|Parse error|Warning:|Notice:|Undefined variable|Call to undefined)", body, re.IGNORECASE))
        php_err_msg = ""
        if php_error:
            em = re.search(r"(Fatal error|Parse error|Warning:|Notice:|Call to undefined).*?(?:<br|\n|$)", body, re.IGNORECASE)
            php_err_msg = em.group(0)[:150] if em else "PHP Error"
        
        # SQL 에러 감지
        sql_error = bool(re.search(r"(mysql|SQL syntax|Table.*doesn.t exist|Unknown column|Duplicate entry)", body, re.IGNORECASE))
        sql_err_msg = ""
        if sql_error:
            sm = re.search(r"(mysql|SQL syntax|Table.*doesn.t exist|Unknown column).*?(?:<br|\n|$)", body, re.IGNORECASE)
            sql_err_msg = sm.group(0)[:150] if sm else "SQL Error"
        
        # 실제 콘텐츠
        has_content = bool(re.search(r"<(div|table|section|main|h[1-6]|form)", body, re.IGNORECASE))
        
        # 페이지 제목 추출
        title_m = re.search(r"<title>(.*?)</title>", body, re.IGNORECASE)
        title = title_m.group(1).strip() if title_m else ""
        
        # 판정
        if status >= 500:
            verdict = "🔴 서버에러(500)"
        elif status == 404:
            verdict = "🔴 404"
        elif login_redirect:
            verdict = "🔴 로그인필요"
        elif blocked:
            verdict = f"🔴 관리자차단"
        elif alert_msg and ("관리자" in alert_msg or "접근" in alert_msg or "권한" in alert_msg or "로그인" in alert_msg):
            verdict = f"🔴 alert({alert_msg[:30]})"
        elif php_error:
            verdict = f"🟡 PHP에러"
        elif sql_error:
            verdict = f"🟡 SQL에러"
        elif size < 200:
            verdict = "🟡 빈페이지"
        elif status == 200 and has_content and not php_error:
            verdict = "🟢 정상"
        else:
            verdict = f"🟡 HTTP{status}"
        
        return {
            "menu_id": menu_id,
            "label": label,
            "file": filename,
            "url": url,
            "status": status,
            "size": size,
            "verdict": verdict,
            "blocked": blocked,
            "block_reason": block_reason,
            "alert": alert_msg,
            "login_redirect": login_redirect,
            "php_error": php_err_msg,
            "sql_error": sql_err_msg,
            "has_content": has_content,
            "title": title,
        }
    except requests.exceptions.Timeout:
        return {"menu_id": menu_id, "label": label, "file": filename, "status": 0, "verdict": "🔴 타임아웃", "size": 0}
    except Exception as e:
        return {"menu_id": menu_id, "label": label, "file": filename, "status": 0, "verdict": f"🔴 오류({str(e)[:50]})", "size": 0}

def main():
    print("═══════════════════════════════════════════════════════════════")
    print("  알파시스템 어드민 E2E 테스트 (로그인 세션)")
    print(f"  대상: {ADM}")
    print(f"  페이지: {len(PAGES)}개")
    print("═══════════════════════════════════════════════════════════════\n")
    
    session = requests.Session()
    session.headers.update({"User-Agent": "Mozilla/5.0 AlphaE2E/2.0"})
    
    # 로그인
    print("  🔐 관리자 로그인 시도...")
    ok, msg = login(session)
    print(f"  {'✅' if ok else '❌'} {msg}")
    if not ok:
        print("  ⚠️  로그인 실패 — 비로그인 상태로 테스트 계속")
    print()
    
    results = []
    for menu_id, label, filename in PAGES:
        r = test_page(session, menu_id, label, filename)
        results.append(r)
        icon = r["verdict"].split(" ")[0] if "verdict" in r else "❓"
        print(f"  {r.get('verdict', '?'):20s} [{r.get('status', 0):>3}] {r.get('size', 0):>8,}B  {menu_id} {label}")
        if r.get("alert"):
            print(f"         ↳ alert: {r['alert']}")
        if r.get("php_error"):
            print(f"         ↳ PHP: {r['php_error'][:100]}")
        if r.get("sql_error"):
            print(f"         ↳ SQL: {r['sql_error'][:100]}")
        if r.get("block_reason"):
            print(f"         ↳ 차단: {r['block_reason']}")
        time.sleep(0.3)
    
    # 요약
    ok_count = sum(1 for r in results if "🟢" in r.get("verdict", ""))
    blocked_count = sum(1 for r in results if "🔴" in r.get("verdict", ""))
    warn_count = sum(1 for r in results if "🟡" in r.get("verdict", ""))
    
    print(f"\n═══════════════════════════════════════════════════════════════")
    print(f"  총 {len(PAGES)}개 | 🟢 정상 {ok_count} | 🟡 경고 {warn_count} | 🔴 실패 {blocked_count}")
    print(f"═══════════════════════════════════════════════════════════════")
    
    if blocked_count > 0:
        print(f"\n  🔴 실패 목록:")
        for r in results:
            if "🔴" in r.get("verdict", ""):
                detail = r.get("alert") or r.get("block_reason") or ""
                print(f"    {r['label']:20s} → {r['verdict']} {detail}")
    
    if warn_count > 0:
        print(f"\n  🟡 경고 목록:")
        for r in results:
            if "🟡" in r.get("verdict", ""):
                detail = r.get("php_error") or r.get("sql_error") or ""
                print(f"    {r['label']:20s} → {r['verdict']} {detail[:60]}")
    
    # JSON 저장
    import json
    with open("e2e_login_results.json", "w") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    print(f"\n  📁 상세 결과: e2e_login_results.json")
    
    return 0 if blocked_count == 0 else 1

if __name__ == "__main__":
    sys.exit(main())
