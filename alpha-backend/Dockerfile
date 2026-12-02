# 알파시스템 백엔드 Dockerfile (v9 — 2026-05-12)
# Fly.io / Railway / Render 등 PaaS 호환

FROM python:3.11-slim

WORKDIR /app

# 시스템 패키지 (cryptography, bcrypt, pymysql 빌드용)
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    libffi-dev \
    libssl-dev \
    && rm -rf /var/lib/apt/lists/*

# Python 의존성 (캐시 최적화 — requirements.txt 변경 안 되면 재설치 안 함)
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

# 애플리케이션 코드
COPY . .

# 데이터 디렉토리 (WILD_SNIPER CSV 로그 등)
RUN mkdir -p /app/data

# 헬스체크
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health').read()" || exit 1

# 비밀번호 일관성 위해 PORT 환경변수 사용 (Fly.io / Railway 표준)
ENV PORT=8000
EXPOSE 8000

# 실행 (workers=2 — 256MB 환경에서 안정적)
CMD uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 2 --loop uvloop --http httptools
