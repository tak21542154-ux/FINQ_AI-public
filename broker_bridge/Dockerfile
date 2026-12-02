# Railway용 Bridge 서버 Dockerfile
# Windows OCX → Linux Proxy 아키텍처

FROM python:3.11-slim

WORKDIR /app

# 시스템 의존성
RUN apt-get update && apt-get install -y \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Python 의존성
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 애플리케이션 파일
COPY bridge_server.py .
COPY error_notifier.py .

# 환경변수 설정
ENV PYTHONUNBUFFERED=1
ENV PORT=5000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:5000/health || exit 1

# REST + WebSocket 포트 노출
EXPOSE 5000 5001

# 프록시 모드 실행 (OCX 없이 WebSocket 중계만)
CMD ["python", "bridge_server.py", "--proxy-mode", "--ws"]
