"""데스크톱 자동 업데이트가 «실제로 받아지는가» 를 고객 자리에서 확인한다 (읽기 전용).

electron-updater 와 같은 순서로 한다 — 서버의 latest.yml 을 읽고, 그것이 가리키는
설치 파일을 실제로 내려받아 크기·sha512 를 선언값과 대조한다. FTP 도 쓰기도 없다.

★왜 (2026-11-14)★ 1.0.44 설치 파일이 서버에 24%만 올라가 있어 8일 동안 모든 고객의
자동 업데이트가 sha512 불일치로 실패했는데, 아무도 몰랐다.

사용:  python _homepage_cafe24/verify_desktop_update.py   (종료코드 0 = 정상)
"""
import base64
import hashlib
import re
import sys
import urllib.request

BASE = "https://alphakai.cafe24.com/downloads"


def _get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "finq-update-check", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


def main() -> int:
    yml = _get(f"{BASE}/latest.yml").decode("utf-8")
    ver = re.search(r"^version:\s*(\S+)", yml, re.M).group(1)
    path = re.search(r"^path:\s*(\S+)", yml, re.M).group(1)
    want_sha = re.search(r"^sha512:\s*(\S+)", yml, re.M).group(1)
    m = re.search(r"size:\s*(\d+)", yml)
    want_size = int(m.group(1)) if m else None
    print(f"latest.yml  version={ver}  path={path}  size={want_size}")

    data = _get(f"{BASE}/{path}")
    got_sha = base64.b64encode(hashlib.sha512(data).digest()).decode()
    ok_size = want_size is None or len(data) == want_size
    ok_sha = got_sha == want_sha
    print(f"설치 파일   받은 크기={len(data)}  크기 {'일치' if ok_size else '불일치'}  sha512 {'일치' if ok_sha else '불일치'}")

    bm = f"{BASE}/{path}.blockmap"
    try:
        print(f"blockmap    {len(_get(bm))} bytes")
    except Exception as e:  # noqa: BLE001 — 없으면 차등 업데이트만 못 한다(전체 받기로 진행)
        print(f"blockmap    받지 못함({e}) — 전체 내려받기로 진행됨")

    if ok_size and ok_sha:
        print(f"OK — 고객 앱이 {ver} 로 자동 업데이트할 수 있습니다.")
        return 0
    print("FAIL — 고객 자동 업데이트가 실패합니다. 설치 파일을 다시 올리세요(latest.yml 보다 먼저).")
    return 1


if __name__ == "__main__":
    sys.exit(main())
