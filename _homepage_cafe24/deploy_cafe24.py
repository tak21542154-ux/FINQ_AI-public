#!/usr/bin/env python3
"""
deploy_cafe24.py — 카페24(그누보드5) 홈페이지 배포/조회 도구

자격증명: alpha-backend/.env 의 CAFE24_FTP_HOST/USER/PASS (없으면 동일 이름 환경변수).
비밀번호는 절대 출력하지 않는다.

사용법 (레포 루트 FINQ_AI/ 에서 실행):
  python _homepage_cafe24/deploy_cafe24.py ls   <remote_dir>
  python _homepage_cafe24/deploy_cafe24.py get  <remote_path> <local_path>
  python _homepage_cafe24/deploy_cafe24.py put  <local_path>  <remote_path>
  python _homepage_cafe24/deploy_cafe24.py copy <remote_src>  <remote_dst>   # 서버내 복제(다운→업)
  python _homepage_cafe24/deploy_cafe24.py head <remote_path> [n]            # 앞 n줄 미리보기(기본 20)

모든 경로는 FTP 로그인 홈(/www) 기준 상대경로.
"""
import sys, os, io, ftplib

try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')
except Exception:
    pass

def _repo_root():
    # 이 파일: <root>/_homepage_cafe24/deploy_cafe24.py
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def _load_creds():
    root = _repo_root()
    env = {}
    envfile = os.path.join(root, 'alpha-backend', '.env')
    if os.path.exists(envfile):
        with open(envfile, encoding='utf-8', errors='ignore') as f:
            for line in f:
                line = line.strip()
                if '=' in line and not line.startswith('#'):
                    k, v = line.split('=', 1)
                    env[k.strip()] = v.strip().strip('"').strip("'")
    host = os.environ.get('CAFE24_FTP_HOST') or env.get('CAFE24_FTP_HOST', 'alphakai.cafe24.com')
    user = os.environ.get('CAFE24_FTP_USER') or env.get('CAFE24_FTP_USER', 'alphakai')
    pw   = os.environ.get('CAFE24_FTP_PASS') or env.get('CAFE24_FTP_PASS', '')
    if not pw:
        sys.exit('ERROR: CAFE24_FTP_PASS 를 alpha-backend/.env 또는 환경변수에 설정하세요.')
    return host, user, pw

def _connect():
    host, user, pw = _load_creds()
    ftp = ftplib.FTP()
    ftp.connect(host, 21, timeout=30)
    ftp.login(user, pw)
    ftp.set_pasv(True)
    return ftp

# ────────────────────────────────────────────────────────────────────
# ★원격 경로는 반드시 상대경로★ (finqai.php · O / /finqai.php · X)
#
# FTP 로그인 시작 위치(`.`)가 곧 웹루트다. `/` 는 그보다 한 단계 위의
# 홈 디렉터리(.bash_profile 이 있는 곳)라서, 앞에 슬래시를 붙이면
# PUT 은 성공했다고 찍히는데 사이트에는 아무 변화가 없다.
# 2026-08-24 이 함정에 한 번 걸렸다. 배포 후에는 항상 라이브 응답에서
# 새로 넣은 문자열이 실제로 보이는지 확인할 것.
# (git-bash 에서는 앞의 슬래시가 윈도 경로로 치환되기도 하므로
#  부득이 절대경로를 쓸 땐 MSYS_NO_PATHCONV=1 을 함께 준다.)
# ────────────────────────────────────────────────────────────────────


def cmd_ls(ftp, remote_dir='.'):
    lines = []
    ftp.cwd(remote_dir)
    ftp.retrlines('LIST', lines.append)
    print(f"=== {remote_dir} ({len(lines)}) ===")
    for l in lines:
        print(" ", l)

def cmd_get(ftp, remote, local):
    os.makedirs(os.path.dirname(os.path.abspath(local)), exist_ok=True)
    with open(local, 'wb') as f:
        ftp.retrbinary('RETR ' + remote, f.write)
    print(f"GET  {remote} -> {local}  ({os.path.getsize(local)} bytes)")

def _remote_size(ftp, remote):
    """서버에 실제로 저장된 크기. 모르면 None."""
    try:
        ftp.voidcmd('TYPE I')
        return ftp.size(remote)
    except Exception:  # noqa: BLE001
        return None


def cmd_put(ftp, local, remote, attempts=3):
    """업로드 후 **서버에 실제로 저장된 크기**를 로컬과 대조한다.

    ★왜 (2026-11-14 실측)★ 데스크톱 1.0.44 의 `FINQ-AI-Setup-1.0.44.exe` 가 서버에
    19,775,488 바이트(원본 82,069,728 의 24%)로만 올라가 있었다. 종전 코드는 업로드가
    중간에 끊겨도 **로컬 파일 크기**를 찍으며 PUT 성공처럼 보였고, 그 뒤 8일 동안 모든
    고객의 자동 업데이트가 잘린 파일을 받아 sha512 불일치로 실패했다.
    크기가 다르면 다시 올리고, 끝내 다르면 실패로 종료한다(조용한 성공 금지).
    """
    if not os.path.exists(local):
        sys.exit(f'ERROR: 로컬 파일 없음: {local}')
    want = os.path.getsize(local)
    got = None
    for n in range(1, attempts + 1):
        if n > 1:
            # 끊긴 연결로 다시 시도하면 같은 자리에서 또 실패한다 — 새로 붙는다.
            try:
                ftp.close()
            except Exception:  # noqa: BLE001
                pass
            ftp = _connect()
        try:
            with open(local, 'rb') as f:
                ftp.storbinary('STOR ' + remote, f, blocksize=64 * 1024)
        except Exception as e:  # noqa: BLE001
            print(f"  ! 업로드 예외({n}/{attempts}): {e}")
        got = _remote_size(ftp, remote)
        if got == want:
            print(f"PUT  {local} -> {remote}  ({want} bytes · 서버 크기 일치)")
            return
        print(f"  ! 서버 크기 불일치({n}/{attempts}): 로컬 {want} / 서버 {got}")
    sys.exit(f"ERROR: {remote} 업로드 검증 실패 — 로컬 {want} bytes, 서버 {got}. "
             f"이 파일을 가리키는 latest.yml 은 올리지 마세요.")

def cmd_copy(ftp, src, dst):
    # 서버 내 복제: 다운로드 후 다른 이름으로 업로드
    buf = io.BytesIO()
    ftp.retrbinary('RETR ' + src, buf.write)
    data = buf.getvalue()
    ftp.storbinary('STOR ' + dst, io.BytesIO(data))
    print(f"COPY {src} -> {dst}  ({len(data)} bytes)")

def cmd_rm(ftp, remote):
    """원격 파일 삭제."""
    try:
        ftp.delete(remote)
        print(f"RM {remote} (삭제)")
    except ftplib.error_perm as e:
        print(f"RM {remote} (없음/무시: {e})")

def cmd_putdir(ftp, local_dir, remote_dir):
    """로컬 디렉토리의 파일 전부를 원격 디렉토리로 업로드(원격 디렉토리 없으면 생성)."""
    try:
        ftp.mkd(remote_dir)
    except ftplib.error_perm:
        pass
    n = 0
    for fn in sorted(os.listdir(local_dir)):
        lp = os.path.join(local_dir, fn)
        if os.path.isfile(lp):
            with open(lp, 'rb') as f:
                ftp.storbinary('STOR ' + remote_dir.rstrip('/') + '/' + fn, f)
            print(f"  ↑ {fn} ({os.path.getsize(lp)}B)")
            n += 1
    print(f"PUTDIR {local_dir} -> {remote_dir}  ({n} files)")

def cmd_mkdir(ftp, remote_dir):
    try:
        ftp.mkd(remote_dir)
        print(f"MKDIR {remote_dir}  (생성)")
    except ftplib.error_perm as e:
        # 이미 있으면 550 — 정상 취급
        print(f"MKDIR {remote_dir}  (이미 존재/무시: {e})")

def cmd_patch_define(ftp, remote, key, new_value):
    """원격 PHP 파일의 define('KEY','...') 값만 교체(시크릿 미출력). 먼저 .bak 백업."""
    import re
    buf = io.BytesIO()
    ftp.retrbinary('RETR ' + remote, buf.write)
    data = buf.getvalue()
    # 백업
    ftp.storbinary('STOR ' + remote + '.bak_apifix', io.BytesIO(data))
    text = data.decode('utf-8', errors='replace')
    pat = re.compile(
        r"(define\(\s*['\"]" + re.escape(key) + r"['\"]\s*,\s*)['\"][^'\"]*['\"](\s*\))"
    )
    new_text, n = pat.subn(r"\1'" + new_value + r"'\2", text)
    if n == 0:
        # 없으면 파일 끝(?> 앞 또는 끝)에 추가
        add = "\nif (!defined('" + key + "')) define('" + key + "', '" + new_value + "');\n"
        if '?>' in new_text:
            new_text = new_text.replace('?>', add + '?>', 1)
        else:
            new_text = new_text + add
        action = "추가"
    else:
        action = f"교체({n}건)"
    ftp.storbinary('STOR ' + remote, io.BytesIO(new_text.encode('utf-8')))
    print(f"PATCH {remote}: define('{key}') {action} → {new_value}  (백업: {remote}.bak_apifix)")

def cmd_replace(ftp, remote, old, new):
    """원격 텍스트 파일에서 리터럴 문자열 old→new 치환(백업 .bak_replace). 내용 미출력."""
    buf = io.BytesIO()
    ftp.retrbinary('RETR ' + remote, buf.write)
    data = buf.getvalue()
    text = data.decode('utf-8', errors='replace')
    cnt = text.count(old)
    if cnt == 0:
        print(f"REPLACE {remote}: '{old}' 없음 — 변경 없음")
        return
    ftp.storbinary('STOR ' + remote + '.bak_replace', io.BytesIO(data))
    text = text.replace(old, new)
    ftp.storbinary('STOR ' + remote, io.BytesIO(text.encode('utf-8')))
    print(f"REPLACE {remote}: '{old}' → '{new}'  ({cnt}건, 백업 {remote}.bak_replace)")

def cmd_head(ftp, remote, n=20):
    buf = io.BytesIO()
    ftp.retrbinary('RETR ' + remote, buf.write)
    text = buf.getvalue().decode('utf-8', errors='replace').splitlines()
    print(f"=== {remote} (첫 {n}줄 / 총 {len(text)}줄) ===")
    for l in text[:int(n)]:
        print(l)

def main():
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(1)
    op = sys.argv[1]
    args = sys.argv[2:]
    ftp = _connect()
    try:
        if op == 'ls':
            cmd_ls(ftp, args[0] if args else '.')
        elif op == 'get':
            cmd_get(ftp, args[0], args[1])
        elif op == 'put':
            cmd_put(ftp, args[0], args[1])
        elif op == 'copy':
            cmd_copy(ftp, args[0], args[1])
        elif op == 'mkdir':
            cmd_mkdir(ftp, args[0])
        elif op == 'putdir':
            cmd_putdir(ftp, args[0], args[1])
        elif op == 'rm':
            cmd_rm(ftp, args[0])
        elif op == 'patch_define':
            cmd_patch_define(ftp, args[0], args[1], args[2])
        elif op == 'replace':
            cmd_replace(ftp, args[0], args[1], args[2])
        elif op == 'head':
            cmd_head(ftp, args[0], args[1] if len(args) > 1 else 20)
        else:
            print(f'알 수 없는 명령: {op}'); print(__doc__); sys.exit(1)
    finally:
        try: ftp.quit()
        except Exception: pass

if __name__ == '__main__':
    main()
