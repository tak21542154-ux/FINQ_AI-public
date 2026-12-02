#!/usr/bin/env python3
"""
FTP Upload: 만료관리 자동화 시스템 파일 → cafe24
새 파일 3개 + 메뉴 파일 업로드
2026-03-31
"""
import ftplib
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))

# 2026-07 보안: 비번은 env CAFE24_FTP_PASS 로만
HOST = os.environ.get('CAFE24_FTP_HOST', 'alphakai.cafe24.com')
USER = os.environ.get('CAFE24_FTP_USER', 'alphakai')
PASS = os.environ.get('CAFE24_FTP_PASS', '')
if not PASS:
    raise SystemExit('CAFE24_FTP_PASS 환경변수를 설정하세요.')
REMOTE_ADM = '/www/adm'

UPLOAD_FILES = [
    (os.path.join(SCRIPT_DIR, 'admin.menu990.php'),            f'{REMOTE_ADM}/admin.menu990.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_expiry_manager.php'),     f'{REMOTE_ADM}/alpha_expiry_manager.php'),
    (os.path.join(SCRIPT_DIR, 'alpha_renewal_analytics.php'),  f'{REMOTE_ADM}/alpha_renewal_analytics.php'),
]

def upload():
    print(f"🔌 FTP 접속: {HOST}")
    ftp = ftplib.FTP(HOST)
    ftp.login(USER, PASS)
    ftp.encoding = 'utf-8'
    
    for local, remote in UPLOAD_FILES:
        if not os.path.exists(local):
            print(f"  ⚠️ SKIP (없음): {os.path.basename(local)}")
            continue
        size = os.path.getsize(local)
        print(f"  📤 {os.path.basename(local)} ({size:,}B) → {remote}")
        with open(local, 'rb') as f:
            ftp.storbinary(f'STOR {remote}', f)
        print(f"     ✅ 완료")
    
    ftp.quit()
    print(f"\n🏁 {len(UPLOAD_FILES)}개 파일 업로드 완료!")

if __name__ == '__main__':
    upload()
