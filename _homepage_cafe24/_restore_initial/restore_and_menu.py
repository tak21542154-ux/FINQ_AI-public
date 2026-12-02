#!/usr/bin/env python3
"""
restore_and_menu.py — 홈페이지 초기 디자인 복원 + 핀큐AI 메뉴 추가 (원샷 배포)

레포 루트(FINQ_AI/)에서 실행:
    python _homepage_cafe24/_restore_initial/restore_and_menu.py

수행:
  1) 서버 index.php  -> index_finqai_backup_20260719.php (되돌리기용 백업)
  2) index.php       <- _restore_initial/index.php (초기 그누보드 원본 복원)
  3) 서버 inc/nav.php-> inc/nav.php.bak_20260719 (백업)
  4) inc/nav.php     <- _restore_initial/nav.php (핀큐AI 메뉴 추가본)
  5) 검증: index.php / inc/nav.php 앞부분 출력

자격증명: alpha-backend/.env 의 CAFE24_FTP_*  (비밀번호 미출력)
"""
import os, io, sys, ftplib

# Windows 콘솔(cp949)에서도 UTF-8/박스문자 출력 가능하도록
try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # FINQ_AI/
STAGE = os.path.join(ROOT, '_homepage_cafe24', '_restore_initial')

def load_creds():
    env = {}
    ef = os.path.join(ROOT, 'alpha-backend', '.env')
    if os.path.exists(ef):
        for line in open(ef, encoding='utf-8', errors='ignore'):
            line = line.strip()
            if '=' in line and not line.startswith('#'):
                k, v = line.split('=', 1); env[k.strip()] = v.strip().strip('"').strip("'")
    host = os.environ.get('CAFE24_FTP_HOST') or env.get('CAFE24_FTP_HOST', 'alphakai.cafe24.com')
    user = os.environ.get('CAFE24_FTP_USER') or env.get('CAFE24_FTP_USER', 'alphakai')
    pw   = os.environ.get('CAFE24_FTP_PASS') or env.get('CAFE24_FTP_PASS', '')
    if not pw:
        sys.exit('ERROR: CAFE24_FTP_PASS 없음 (alpha-backend/.env 또는 환경변수).')
    return host, user, pw

def server_copy(ftp, src, dst):
    buf = io.BytesIO(); ftp.retrbinary('RETR ' + src, buf.write)
    data = buf.getvalue(); ftp.storbinary('STOR ' + dst, io.BytesIO(data))
    print(f"  백업/복제  {src} -> {dst}  ({len(data)} bytes)")

def put(ftp, local, remote):
    with open(local, 'rb') as f: ftp.storbinary('STOR ' + remote, f)
    print(f"  업로드     {os.path.relpath(local, ROOT)} -> {remote}  ({os.path.getsize(local)} bytes)")

def head(ftp, remote, n=14):
    buf = io.BytesIO(); ftp.retrbinary('RETR ' + remote, buf.write)
    lines = buf.getvalue().decode('utf-8', errors='replace').splitlines()
    print(f"\n--- {remote} (첫 {n}줄/{len(lines)}줄) ---")
    for l in lines[:n]: print("   ", l)

def main():
    idx_local = os.path.join(STAGE, 'index.php')
    nav_local = os.path.join(STAGE, 'nav.php')
    for p in (idx_local, nav_local):
        if not os.path.exists(p): sys.exit(f'ERROR: 스테이징 파일 없음: {p}')

    host, user, pw = load_creds()
    ftp = ftplib.FTP(); ftp.connect(host, 21, timeout=30); ftp.login(user, pw); ftp.set_pasv(True)
    print(f"═══ 연결: {host} (home={ftp.pwd()}) ═══")
    try:
        print("[1/4] 현재 index.php 백업")
        server_copy(ftp, 'index.php', 'index_finqai_backup_20260719.php')
        print("[2/4] 초기 원본으로 index.php 복원")
        put(ftp, idx_local, 'index.php')
        print("[3/4] 현재 inc/nav.php 백업")
        server_copy(ftp, 'inc/nav.php', 'inc/nav.php.bak_20260719')
        print("[4/4] 핀큐AI 메뉴 추가본으로 inc/nav.php 교체")
        put(ftp, nav_local, 'inc/nav.php')
        print("\n═══ 검증 ═══")
        head(ftp, 'index.php')
        head(ftp, 'inc/nav.php', 30)
        print("\n✅ 완료 — https://alphakai.cafe24.com 새로고침(캐시 무시)하여 확인하세요.")
        print("   되돌리기: index_finqai_backup_20260719.php / inc/nav.php.bak_20260719")
    finally:
        try: ftp.quit()
        except Exception: pass

if __name__ == '__main__':
    main()
