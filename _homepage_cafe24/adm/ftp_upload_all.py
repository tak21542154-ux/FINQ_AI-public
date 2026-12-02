#!/usr/bin/env python3
"""
FTP Upload: 알파시스템 어드민 전체 파일 → cafe24
/www/adm/ 에 PHP + CSS 일괄 업로드
2026-03-25
"""
import ftplib
import os
import sys
import json

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))

# cafe24 FTP 접속 정보 — 2026-07 보안: 비번은 env CAFE24_FTP_PASS 로만
HOST = os.environ.get('CAFE24_FTP_HOST', 'alphakai.cafe24.com')
USER = os.environ.get('CAFE24_FTP_USER', 'alphakai')
PASS = os.environ.get('CAFE24_FTP_PASS', '')
if not PASS:
    raise SystemExit('CAFE24_FTP_PASS 환경변수를 설정하세요. 예) CAFE24_FTP_PASS=... python ftp_upload_all.py')
REMOTE_ADM = '/www/adm'
REMOTE_CSS = '/www/adm/css'

# 업로드할 파일 목록 (로컬경로, 리모트경로)
UPLOAD_FILES = [
    # 메뉴 정의 (3개 카테고리)
    (os.path.join(SCRIPT_DIR, 'admin.menu990.php'),       f'{REMOTE_ADM}/admin.menu990.php'),
    (os.path.join(SCRIPT_DIR, 'admin.menu991.php'),       f'{REMOTE_ADM}/admin.menu991.php'),
    (os.path.join(SCRIPT_DIR, 'admin.menu992.php'),       f'{REMOTE_ADM}/admin.menu992.php'),
    # PHP 페이지
    (os.path.join(SCRIPT_DIR, 'alpha_dashboard.php'),     f'{REMOTE_ADM}/alpha_dashboard.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_license.php'),       f'{REMOTE_ADM}/alpha_license.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_activity.php'),      f'{REMOTE_ADM}/alpha_activity.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_push.php'),          f'{REMOTE_ADM}/alpha_push.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_config.php'),        f'{REMOTE_ADM}/alpha_config.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_analytics.php'),     f'{REMOTE_ADM}/alpha_analytics.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_trial.php'),         f'{REMOTE_ADM}/alpha_trial.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_crm.php'),           f'{REMOTE_ADM}/alpha_crm.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_revenue.php'),       f'{REMOTE_ADM}/alpha_revenue.php'),
    # 신규 v4.1 (2026-03-27) — 프로그램 관리 카테고리
    (os.path.join(SCRIPT_DIR, 'alpha_stocks.php'),        f'{REMOTE_ADM}/alpha_stocks.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_strategy.php'),      f'{REMOTE_ADM}/alpha_strategy.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_profit.php'),        f'{REMOTE_ADM}/alpha_profit.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_trading.php'),       f'{REMOTE_ADM}/alpha_trading.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_broker.php'),        f'{REMOTE_ADM}/alpha_broker.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_ai.php'),            f'{REMOTE_ADM}/alpha_ai.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_members.php'),       f'{REMOTE_ADM}/alpha_members.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_logs.php'),          f'{REMOTE_ADM}/alpha_logs.php'),
    # 코인 자동매매 (2026-03-28)
    (os.path.join(SCRIPT_DIR, 'alpha_coin.php'),          f'{REMOTE_ADM}/alpha_coin.php'),
    # 코인선물 관리 (2026-03-28)
    (os.path.join(SCRIPT_DIR, 'alpha_futures.php'),       f'{REMOTE_ADM}/alpha_futures.php'),
    # v17.2 (2026-05-21) — 통합 회원 동기화 + 월정산 API
    (os.path.join(SCRIPT_DIR, 'alpha_license_api.php'),   f'{REMOTE_ADM}/alpha_license_api.php'),
    # CSS
    (os.path.join(SCRIPT_DIR, 'css/admin_extend_alpha.css'), f'{REMOTE_CSS}/admin_extend_alpha.css'),
    (os.path.join(SCRIPT_DIR, 'css/adm_custom.css'),         f'{REMOTE_CSS}/adm_custom.css'),
]

def ensure_dir(ftp, remote_dir):
    """원격 디렉토리 없으면 생성"""
    try:
        ftp.cwd(remote_dir)
    except ftplib.error_perm:
        parent = os.path.dirname(remote_dir)
        if parent and parent != remote_dir:
            ensure_dir(ftp, parent)
        ftp.mkd(remote_dir)
        print(f"  📁 Created: {remote_dir}")

def upload():
    print(f"═══ FTP 연결: {HOST} ═══")
    ftp = ftplib.FTP()
    ftp.connect(HOST, 21, timeout=30)
    ftp.login(USER, PASS)
    ftp.encoding = 'utf-8'
    print(f"  ✅ 로그인: {USER}")

    # css 디렉토리 확인
    ensure_dir(ftp, REMOTE_CSS)

    total = 0
    ok = 0
    skip = 0
    for local_path, remote_path in UPLOAD_FILES:
        total += 1
        if not os.path.exists(local_path):
            print(f"  ⚠️  SKIP (없음): {os.path.basename(local_path)}")
            skip += 1
            continue

        remote_dir = os.path.dirname(remote_path)
        fname = os.path.basename(remote_path)

        ftp.cwd(remote_dir)
        size = os.path.getsize(local_path)
        with open(local_path, 'rb') as f:
            ftp.storbinary(f'STOR {fname}', f)
        ok += 1
        print(f"  ✅ [{size:>8,}B] {remote_path}")

    # ── 중복 메뉴 파일 자동 정리 ──────────────────────────────
    print(f"\n  🧹 서버 중복 메뉴 파일 정리...")
    ftp.cwd(REMOTE_ADM)
    server_files = ftp.nlst()
    
    # 허용된 메뉴 파일 (990=메인, 991=고객, 992=매출)
    ALLOWED_MENU = {'admin.menu100.php', 'admin.menu200.php', 'admin.menu300.php', 
                    'admin.menu900.php', 'admin.menu990.php', 
                    'admin.menu991.php', 'admin.menu992.php'}
    
    # 불허 파일 목록 (이전 크론 잔재)
    BLACKLIST = {'admin.menu993.php', 'admin.menu994.php', 'admin.menu995.php',
                 'alpha_license_mgr.php', 'alpha_calendar.php', 
                 'alpha_quickstats.php', 'alpha_templates.php',
                 'alpha_tools.php', 'alpha_dark_theme.css'}
    
    cleaned = 0
    for f in server_files:
        # 990 초과하는 admin.menu 파일 자동 삭제
        if f.startswith('admin.menu99') and f.endswith('.php') and f not in ALLOWED_MENU:
            try:
                ftp.delete(f)
                print(f"    🗑️  삭제: {f} (중복 메뉴)")
                cleaned += 1
            except: pass
        # 블랙리스트 파일 삭제
        elif f in BLACKLIST:
            try:
                ftp.delete(f)
                print(f"    🗑️  삭제: {f} (불필요)")
                cleaned += 1
            except: pass
    
    if cleaned == 0:
        print(f"    ✅ 정리할 파일 없음 (깨끗)")
    else:
        print(f"    🗑️  총 {cleaned}개 정리 완료")

    ftp.quit()
    print(f"\n═══ 결과: {ok}/{total} 성공, {skip} 스킵 ═══")

if __name__ == '__main__':
    try:
        upload()
    except Exception as e:
        print(f"\n❌ 오류: {e}", file=sys.stderr)
        sys.exit(1)
