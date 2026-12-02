"""
Firebase Cloud Messaging (FCM) Service
Firebase Admin SDK를 통한 푸시 알림 발송
"""
import logging
from typing import List, Optional

logger = logging.getLogger(__name__)

# Firebase Admin SDK 초기화
_firebase_app = None


def _get_firebase_app():
    """Firebase 앱 인스턴스 반환 (지연 초기화)"""
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app

    try:
        import firebase_admin
        from firebase_admin import credentials
        import os

        # 이미 초기화된 경우
        if firebase_admin._apps:
            _firebase_app = firebase_admin.get_app()
            return _firebase_app

        # 서비스 계정 키 파일 경로 (환경변수 또는 기본 경로)
        cred_path = os.environ.get(
            "FIREBASE_CREDENTIALS_PATH",
            "firebase-credentials.json"
        )

        if os.path.exists(cred_path):
            cred = credentials.Certificate(cred_path)
        else:
            # 환경변수에서 직접 JSON 로드
            import json
            cred_json = os.environ.get("FIREBASE_CREDENTIALS_JSON")
            if cred_json:
                cred_dict = json.loads(cred_json)
                cred = credentials.Certificate(cred_dict)
            else:
                logger.warning(
                    "Firebase 인증 정보 없음. "
                    "FIREBASE_CREDENTIALS_PATH 또는 FIREBASE_CREDENTIALS_JSON 환경변수를 설정하세요."
                )
                return None

        _firebase_app = firebase_admin.initialize_app(cred)
        logger.info("Firebase Admin SDK 초기화 완료")
        return _firebase_app

    except ImportError:
        logger.error("firebase-admin 패키지가 설치되지 않았습니다. pip install firebase-admin")
        return None
    except Exception as e:
        logger.error(f"Firebase 초기화 실패: {e}")
        return None


def send_push(
    token: str,
    title: str,
    body: str,
    data: Optional[dict] = None,
    image_url: Optional[str] = None,
) -> dict:
    """
    단일 디바이스에 푸시 알림 발송

    Args:
        token: FCM 디바이스 토큰
        title: 알림 제목
        body: 알림 본문
        data: 추가 데이터 페이로드 (선택)
        image_url: 알림 이미지 URL (선택)

    Returns:
        {"success": bool, "message_id": str | None, "error": str | None}
    """
    app = _get_firebase_app()
    if app is None:
        return {"success": False, "message_id": None, "error": "Firebase 미초기화"}

    try:
        from firebase_admin import messaging

        notification = messaging.Notification(
            title=title,
            body=body,
            image=image_url,
        )

        msg = messaging.Message(
            notification=notification,
            token=token,
            data={str(k): str(v) for k, v in (data or {}).items()},
            android=messaging.AndroidConfig(
                notification=messaging.AndroidNotification(
                    icon="ic_notification",
                    color="#1A73E8",
                    sound="default",
                ),
                priority="high",
            ),
            apns=messaging.APNSConfig(
                payload=messaging.APNSPayload(
                    aps=messaging.Aps(
                        sound="default",
                        badge=1,
                    )
                )
            ),
        )

        message_id = messaging.send(msg)
        logger.info(f"푸시 발송 성공: {message_id}")
        return {"success": True, "message_id": message_id, "error": None}

    except Exception as e:
        logger.error(f"푸시 발송 실패 (token={token[:20]}...): {e}")
        return {"success": False, "message_id": None, "error": str(e)}


def send_topic_push(
    topic: str,
    title: str,
    body: str,
    data: Optional[dict] = None,
    image_url: Optional[str] = None,
) -> dict:
    """
    토픽 구독자 전체에 푸시 발송 (전략종목 공지 등)

    Args:
        topic: FCM 토픽명 (예: "strategy_alert", "all_users")
        title: 알림 제목
        body: 알림 본문
        data: 추가 데이터 페이로드 (선택)
        image_url: 알림 이미지 URL (선택)

    Returns:
        {"success": bool, "message_id": str | None, "error": str | None}
    """
    app = _get_firebase_app()
    if app is None:
        return {"success": False, "message_id": None, "error": "Firebase 미초기화"}

    try:
        from firebase_admin import messaging

        notification = messaging.Notification(
            title=title,
            body=body,
            image=image_url,
        )

        msg = messaging.Message(
            notification=notification,
            topic=topic,
            data={str(k): str(v) for k, v in (data or {}).items()},
            android=messaging.AndroidConfig(
                notification=messaging.AndroidNotification(
                    icon="ic_notification",
                    color="#1A73E8",
                    sound="default",
                ),
                priority="high",
            ),
            apns=messaging.APNSConfig(
                payload=messaging.APNSPayload(
                    aps=messaging.Aps(
                        sound="default",
                        badge=1,
                    )
                )
            ),
        )

        message_id = messaging.send(msg)
        logger.info(f"토픽 푸시 발송 성공 (topic={topic}): {message_id}")
        return {"success": True, "message_id": message_id, "error": None}

    except Exception as e:
        logger.error(f"토픽 푸시 발송 실패 (topic={topic}): {e}")
        return {"success": False, "message_id": None, "error": str(e)}


def send_batch_push(
    tokens: List[str],
    title: str,
    body: str,
    data: Optional[dict] = None,
    image_url: Optional[str] = None,
) -> dict:
    """
    다수 디바이스에 일괄 푸시 발송 (최대 500개/배치)

    Args:
        tokens: FCM 디바이스 토큰 목록
        title: 알림 제목
        body: 알림 본문
        data: 추가 데이터 페이로드 (선택)
        image_url: 알림 이미지 URL (선택)

    Returns:
        {
            "success_count": int,
            "failure_count": int,
            "responses": list,
            "error": str | None
        }
    """
    if not tokens:
        return {"success_count": 0, "failure_count": 0, "responses": [], "error": "토큰 목록이 비어 있습니다."}

    app = _get_firebase_app()
    if app is None:
        return {"success_count": 0, "failure_count": len(tokens), "responses": [], "error": "Firebase 미초기화"}

    try:
        from firebase_admin import messaging

        notification = messaging.Notification(
            title=title,
            body=body,
            image=image_url,
        )
        android_config = messaging.AndroidConfig(
            notification=messaging.AndroidNotification(
                icon="ic_notification",
                color="#1A73E8",
                sound="default",
            ),
            priority="high",
        )
        apns_config = messaging.APNSConfig(
            payload=messaging.APNSPayload(
                aps=messaging.Aps(sound="default", badge=1)
            )
        )
        extra_data = {str(k): str(v) for k, v in (data or {}).items()}

        # FCM 배치 제한: 500개
        BATCH_SIZE = 500
        total_success = 0
        total_failure = 0
        all_responses = []

        for i in range(0, len(tokens), BATCH_SIZE):
            batch_tokens = tokens[i : i + BATCH_SIZE]
            messages = [
                messaging.Message(
                    notification=notification,
                    token=t,
                    data=extra_data,
                    android=android_config,
                    apns=apns_config,
                )
                for t in batch_tokens
            ]

            batch_response = messaging.send_each(messages)
            total_success += batch_response.success_count
            total_failure += batch_response.failure_count
            for resp in batch_response.responses:
                all_responses.append({
                    "success": resp.success,
                    "message_id": resp.message_id if resp.success else None,
                    "error": str(resp.exception) if resp.exception else None,
                })

        logger.info(
            f"배치 푸시 완료: 성공={total_success}, 실패={total_failure}, 총={len(tokens)}"
        )
        return {
            "success_count": total_success,
            "failure_count": total_failure,
            "responses": all_responses,
            "error": None,
        }

    except Exception as e:
        logger.error(f"배치 푸시 발송 실패: {e}")
        return {
            "success_count": 0,
            "failure_count": len(tokens),
            "responses": [],
            "error": str(e),
        }


def subscribe_to_topic(tokens: List[str], topic: str) -> dict:
    """토큰 목록을 특정 토픽에 구독"""
    app = _get_firebase_app()
    if app is None:
        return {"success": False, "error": "Firebase 미초기화"}

    try:
        from firebase_admin import messaging
        response = messaging.subscribe_to_topic(tokens, topic)
        logger.info(f"토픽 구독 성공: topic={topic}, success={response.success_count}")
        return {
            "success": True,
            "success_count": response.success_count,
            "failure_count": response.failure_count,
            "error": None,
        }
    except Exception as e:
        logger.error(f"토픽 구독 실패: {e}")
        return {"success": False, "error": str(e)}


def unsubscribe_from_topic(tokens: List[str], topic: str) -> dict:
    """토큰 목록을 특정 토픽에서 구독 해제"""
    app = _get_firebase_app()
    if app is None:
        return {"success": False, "error": "Firebase 미초기화"}

    try:
        from firebase_admin import messaging
        response = messaging.unsubscribe_from_topic(tokens, topic)
        logger.info(f"토픽 구독 해제: topic={topic}, success={response.success_count}")
        return {
            "success": True,
            "success_count": response.success_count,
            "failure_count": response.failure_count,
            "error": None,
        }
    except Exception as e:
        logger.error(f"토픽 구독 해제 실패: {e}")
        return {"success": False, "error": str(e)}
