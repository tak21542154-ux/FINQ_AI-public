═══════════════════════════════════════════════
 Python 3.10 32-bit Embeddable
═══════════════════════════════════════════════

이 디렉토리에는 Python 3.10 32-bit embeddable이 들어갑니다.

자동 다운로드:
  node scripts/prepare-build.js

수동 설치:
  1. https://www.python.org/ftp/python/3.10.11/python-3.10.11-embed-win32.zip 다운로드
  2. 이 디렉토리에 압축 해제
  3. python310._pth 파일에서 #import site → import site 로 변경
  4. get-pip.py 다운로드 후 python.exe get-pip.py 실행
  5. python.exe -m pip install PyQt5==5.15.10 websockets

※ 반드시 32-bit 버전을 사용해야 합니다 (키움 OCX가 32-bit)
