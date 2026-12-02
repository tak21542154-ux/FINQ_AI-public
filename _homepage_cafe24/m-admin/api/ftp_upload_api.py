#!/usr/bin/env python3
"""
FTP Upload: m-admin/api/ PHP 프록시 API → cafe24 /www/m-admin/api/
"""
import ftplib
import os
import sys

# 2026-07 보안: 비번은 env CAFE24_FTP_PASS 로만
HOST = os.environ.get('CAFE24_FTP_HOST', 'alphakai.cafe24.com')
USER = os.environ.get('CAFE24_FTP_USER', 'alphakai')
PASS = os.environ.get('CAFE24_FTP_PASS', '')
if not PASS:
    raise SystemExit('CAFE24_FTP_PASS 환경변수를 설정하세요.')

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REMOTE_DIR = '/www/m-admin/api'

PHP_FILES = ['auth.php', 'dashboard.php', 'customers.php', 'trials.php', 'licenses.php', 'revenue.php']

def ensure_dir(ftp, path):
    parts = path.strip('/').split('/')
    current = ''
    for p in parts:
        current += '/' + p
        try:
            ftp.cwd(current)
        except ftplib.error_perm:
            ftp.mkd(current)
            print(f"  📁 Created: {current}")

def upload():
    print(f"═══ FTP: m-admin API 업로드 → {HOST} ═══")
    ftp = ftplib.FTP()
    ftp.connect(HOST, 21, timeout=30)
    ftp.login(USER, PASS)
    ftp.encoding = 'utf-8'
    print(f"  ✅ 로그인: {USER}")

    ensure_dir(ftp, REMOTE_DIR)
    ftp.cwd(REMOTE_DIR)

    for fname in PHP_FILES:
        local = os.path.join(SCRIPT_DIR, fname)
        if not os.path.exists(local):
            print(f"  ⚠️  SKIP: {fname}")
            continue
        with open(local, 'rb') as f:
            ftp.storbinary(f'STOR {fname}', f)
        sz = os.path.getsize(local)
        print(f"  ✅ [{sz:>6,}B] {fname}")

    ftp.quit()
    print(f"\n═══ API 업로드 완료 ({len(PHP_FILES)}개) ═══")

if __name__ == '__main__':
    try:
        upload()
    except Exception as e:
        print(f"\n❌ 오류: {e}", file=sys.stderr)
        sys.exit(1)
