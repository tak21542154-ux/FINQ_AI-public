"""운영 시크릿 생성기 (일회성). 출력값을 Render 환경변수에 등록한다."""
import secrets
from cryptography.fernet import Fernet

print("SECRET_KEY=" + secrets.token_urlsafe(48))
print("ENCRYPTION_KEY=" + Fernet.generate_key().decode())
print("BROKER_ENCRYPT_KEY=" + Fernet.generate_key().decode())
print("INSTANCE_ENCRYPT_KEY=" + Fernet.generate_key().decode())
print("CRYPTO_ENCRYPT_KEY=" + Fernet.generate_key().decode())
print("ALPHA_ADMIN_SERVER_TOKEN=" + secrets.token_urlsafe(32))
print("BRIDGE_INTERNAL_TOKEN=" + secrets.token_urlsafe(24))
