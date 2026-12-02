#!/usr/bin/env python3
"""
FTP Upload: 알파시스템 홈페이지 전체 파일 → cafe24
/www/ 에 루트 파일들 업로드
2026-03-26 — .secrets/cafe24.json에서 FTP 자격증명 로드
"""
import ftplib
import os
import json
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(SCRIPT_DIR)  # _homepage_cafe24/

# FTP 설정 — 2026-07 보안: 비번은 env CAFE24_FTP_PASS 로만
HOST = os.environ.get('CAFE24_FTP_HOST', 'alphakai.cafe24.com')
USER = os.environ.get('CAFE24_FTP_USER', 'alphakai')
PASS = os.environ.get('CAFE24_FTP_PASS', '')
if not PASS:
    raise SystemExit('CAFE24_FTP_PASS 환경변수를 설정하세요.')

REMOTE_WWW = '/www'
REMOTE_CSS = '/www/css'
REMOTE_JS = '/www/js'
REMOTE_IMG = '/www/images'
REMOTE_DOWNLOADS = '/www/downloads'
REMOTE_BBS = '/www/bbs'
REMOTE_DOC = '/www/doc'
REMOTE_INC = '/www/inc'
REMOTE_SKIN = '/www/skin/board/res_online'

# 루트 디렉토리의 PHP 파일들 (홈페이지 메인)
ROOT_FILES = [
    'index.php',
    'consult.php',
    'trial.php',
    'download.php',
]

# 정리: 이미지/다운로드 등은 하위 디렉토리 그대로 업로드
def ensure_dir(ftp, path):
    try:
        ftp.cwd(path)
    except ftplib.error_perm:
        parent = os.path.dirname(path)
        if parent and parent != path:
            ensure_dir(ftp, parent)
        ftp.mkd(path)
        print(f"  📁 Created: {path}")

def upload():
    print(f"═══ FTP 연결 (홈페이지 루트): {HOST} ═══")
    ftp = ftplib.FTP()
    ftp.connect(HOST, 21, timeout=30)
    ftp.login(USER, PASS)
    ftp.encoding = 'utf-8'
    print(f"  ✅ 로그인: {USER}")

    # ① PHP 루트 파일 → /www/
    ftp.cwd(REMOTE_WWW)
    ok = skip = 0
    for fname in ROOT_FILES:
        local = os.path.join(ROOT_DIR, fname)
        if not os.path.exists(local):
            print(f"  ⚠️  SKIP (없음): {fname}")
            skip += 1
            continue
        with open(local, 'rb') as f:
            ftp.storbinary(f'STOR {fname}', f)
        sz = os.path.getsize(local)
        ok += 1
        print(f"  ✅ [{sz:>8,}B] {fname}")

    # ② css 디렉토리 → /www/css/
    css_dir = os.path.join(ROOT_DIR, 'css')
    if os.path.isdir(css_dir):
        ensure_dir(ftp, REMOTE_CSS)
        ftp.cwd(REMOTE_CSS)
        for css_file in sorted(os.listdir(css_dir)):
            if css_file.endswith('.css'):
                local = os.path.join(css_dir, css_file)
                with open(local, 'rb') as f:
                    ftp.storbinary(f'STOR {css_file}', f)
                sz = os.path.getsize(local)
                print(f"  ✅ [{sz:>8,}B] css/{css_file}")

    # ③ js 디렉토리 → /www/js/
    js_dir = os.path.join(ROOT_DIR, 'js')
    if os.path.isdir(js_dir):
        ensure_dir(ftp, REMOTE_JS)
        ftp.cwd(REMOTE_JS)
        for js_file in sorted(os.listdir(js_dir)):
            if js_file.endswith('.js'):
                local = os.path.join(js_dir, js_file)
                with open(local, 'rb') as f:
                    ftp.storbinary(f'STOR {js_file}', f)
                sz = os.path.getsize(local)
                print(f"  ✅ [{sz:>8,}B] js/{js_file}")

    # ④ images 디렉토리 → /www/images/
    img_dir = os.path.join(ROOT_DIR, 'images')
    if os.path.isdir(img_dir):
        ensure_dir(ftp, REMOTE_IMG)
        # 이미지 파일들 전체 재귀 업로드 (간단히 최상위만)
        ftp.cwd(REMOTE_IMG)
        for img_file in sorted(os.listdir(img_dir)):
            local = os.path.join(img_dir, img_file)
            if os.path.isfile(local):
                with open(local, 'rb') as f:
                    ftp.storbinary(f'STOR {img_file}', f)
                sz = os.path.getsize(local)
                print(f"  ✅ [{sz:>8,}B] images/{img_file}")

    # ⑤ downloads 디렉토리 → /www/downloads/
    downloads_dir = os.path.join(ROOT_DIR, 'downloads')
    if os.path.isdir(downloads_dir):
        ensure_dir(ftp, REMOTE_DOWNLOADS)
        ftp.cwd(REMOTE_DOWNLOADS)
        for dl_file in sorted(os.listdir(downloads_dir)):
            local = os.path.join(downloads_dir, dl_file)
            if os.path.isfile(local):
                with open(local, 'rb') as f:
                    ftp.storbinary(f'STOR {dl_file}', f)
                sz = os.path.getsize(local)
                print(f"  ✅ [{sz:>8,}B] downloads/{dl_file}")

    # ⑥ bbs 디렉토리 → /www/bbs/
    bbs_dir = os.path.join(ROOT_DIR, 'bbs')
    if os.path.isdir(bbs_dir):
        ensure_dir(ftp, REMOTE_BBS)
        # bbs 내용은 보통 그누보드 핵심 파일 — 전체 업로드
        for root, dirs, files in os.walk(bbs_dir):
            rel_path = os.path.relpath(root, ROOT_DIR)
            remote_path = '/' + rel_path.replace(os.sep, '/')
            ensure_dir(ftp, remote_path)
            ftp.cwd(remote_path)
            for fname in files:
                local = os.path.join(root, fname)
                with open(local, 'rb') as f:
                    ftp.storbinary(f'STOR {fname}', f)
                sz = os.path.getsize(local)
                print(f"  ✅ [{sz:>8,}B] {rel_path}/{fname}")

    # ⑦ doc 디렉토리 → /www/doc/
    doc_dir = os.path.join(ROOT_DIR, 'doc')
    if os.path.isdir(doc_dir):
        ensure_dir(ftp, REMOTE_DOC)
        for doc_file in sorted(os.listdir(doc_dir)):
            local = os.path.join(doc_dir, doc_file)
            if os.path.isfile(local):
                with open(local, 'rb') as f:
                    ftp.storbinary(f'STOR {doc_file}', f)
                sz = os.path.getsize(local)
                print(f"  ✅ [{sz:>8,}B] doc/{doc_file}")

    # ⑧ inc 디렉토리 → /www/inc/
    inc_dir = os.path.join(ROOT_DIR, 'inc')
    if os.path.isdir(inc_dir):
        ensure_dir(ftp, REMOTE_INC)
        for inc_file in sorted(os.listdir(inc_dir)):
            local = os.path.join(inc_dir, inc_file)
            if os.path.isfile(local):
                with open(local, 'rb') as f:
                    ftp.storbinary(f'STOR {inc_file}', f)
                sz = os.path.getsize(local)
                print(f"  ✅ [{sz:>8,}B] inc/{inc_file}")

    # ⑨ skin/board/res_online → /www/skin/board/res_online/
    # online 게시판 write.skin.php (전화번호 필드 포함)
    skin_dir = os.path.join(ROOT_DIR, 'skin', 'board', 'res_online')
    if os.path.isdir(skin_dir):
        ensure_dir(ftp, REMOTE_SKIN)
        ftp.cwd(REMOTE_SKIN)
        for skin_file in sorted(os.listdir(skin_dir)):
            local = os.path.join(skin_dir, skin_file)
            if os.path.isfile(local):
                with open(local, 'rb') as f:
                    ftp.storbinary(f'STOR {skin_file}', f)
                sz = os.path.getsize(local)
                print(f"  ✅ [{sz:>8,}B] skin/board/res_online/{skin_file}")

    ftp.quit()
    print(f"\n═══ 홈페이지 루트 업로드 완료 ═══")

if __name__ == '__main__':
    try:
        upload()
    except Exception as e:
        print(f"\n❌ 오류: {e}", file=sys.stderr)
        sys.exit(1)
