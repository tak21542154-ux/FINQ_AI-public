#!/usr/bin/env python3
"""
FTP Upload: 어드민 CSS 고도화 파일 업로드
cafe24 호스팅 → /www/adm/css/
"""
import ftplib
import os
import sys
import json

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
SECRETS_PATH = os.path.join(SCRIPT_DIR, '../../../../.openclaw/workspace/.secrets/cafe24.json')

# 설정 — 2026-07 보안: 비번은 env CAFE24_FTP_PASS 로만
HOST = os.environ.get('CAFE24_FTP_HOST', 'alphakai.cafe24.com')
USER = os.environ.get('CAFE24_FTP_USER', 'alphakai')
PASS = os.environ.get('CAFE24_FTP_PASS', '')
if not PASS:
    raise SystemExit('CAFE24_FTP_PASS 환경변수를 설정하세요. 예) CAFE24_FTP_PASS=... python ftp_upload_admin_css.py')
REMOTE_ADM = '/www/adm'
REMOTE_CSS = '/www/adm/css'

UPLOAD_FILES = [
    # (로컬 경로, 리모트 경로)
    (os.path.join(SCRIPT_DIR, 'css/admin_extend_alpha.css'), f'{REMOTE_CSS}/admin_extend_alpha.css'),
    (os.path.join(SCRIPT_DIR, 'css/adm_custom.css'),         f'{REMOTE_CSS}/adm_custom.css'),
    (os.path.join(SCRIPT_DIR, 'alpha_dashboard.php'),         f'{REMOTE_ADM}/alpha_dashboard.php'),
]

def ensure_dir(ftp, remote_dir):
    """원격 디렉토리 없으면 생성"""
    try:
        ftp.cwd(remote_dir)
    except ftplib.error_perm:
        parent = os.path.dirname(remote_dir)
        ensure_dir(ftp, parent)
        ftp.mkd(remote_dir)
        print(f"  Created dir: {remote_dir}")

def upload():
    print(f"FTP 연결: {HOST}")
    ftp = ftplib.FTP()
    ftp.connect(HOST, 21, timeout=30)
    ftp.login(USER, PASS)
    print(f"  로그인 성공: {USER}")
    print(f"  서버: {ftp.getwelcome()[:60]}")

    # css 디렉토리 확인/생성
    ensure_dir(ftp, REMOTE_CSS)

    for local_path, remote_path in UPLOAD_FILES:
        if not os.path.exists(local_path):
            print(f"  SKIP (없음): {local_path}")
            continue

        remote_dir = os.path.dirname(remote_path)
        fname = os.path.basename(remote_path)

        ftp.cwd(remote_dir)
        size = os.path.getsize(local_path)
        with open(local_path, 'rb') as f:
            ftp.storbinary(f'STOR {fname}', f)
        print(f"  OK [{size:,}B]: {remote_path}")

    ftp.quit()
    print("\n✅ 업로드 완료")

if __name__ == '__main__':
    try:
        upload()
    except Exception as e:
        print(f"\n❌ 오류: {e}", file=sys.stderr)
        sys.exit(1)
