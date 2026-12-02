"""고객에게 **앱 밖으로** 내보내는 글(이메일·SMS·알림톡)이 짚는 바깥 자리 한 벌.

★왜 한 벌이어야 하나★ 이 값들은 여태 각 템플릿이 손수 적었고, 그래서 통째로
낡은 채로 굳어 있었다 — 2026-09-20 실측:

    $ curl -o /dev/null -w '%{http_code}' https://alphasystem.kr/download   → 404
    $ curl -s https://alphasystem.kr/ | grep '<title>'
      <title>ALPHA LASER - 알파레이저 | 정밀 레이저 가공 전문기업</title>

`alphasystem.kr` 은 **우리 도메인이 아니다.** 살아 있는 남의 회사(레이저 가공)
사이트이고, 우리가 안내 메일·문자에서 「앱 다운로드 →」·「연장:」 으로 보내던
`/download`·`/upgrade`·`/renew`·`/dashboard` 는 그 회사 사이트에서 전부 404 다.
가입 환영·만료 예고·결제 확인을 받은 고객이 링크를 누르면 남의 회사로 갔다.

여기 적힌 주소는 **2026-09-20 에 실제로 눌러 200 을 확인한 것만** 적는다
(`/`, `/download.php`, `/trial.php`, `/consult.php`, `/finqai.php`).
새 주소를 넣을 때도 같은 규칙이다 — 안 눌러 본 주소를 적지 않는다(§178).

★여기 없는 것★ 발신 도메인(`SMTP_FROM`·`SENDGRID_FROM_EMAIL`)은 DNS·SPF 가
걸린 문제라 코드가 정할 일이 아니다. 이 파일은 «고객이 누르는 자리» 만 갖는다.
"""

#: 핀큐AI 홈페이지(퓨니코드 = 핀큐ai.com). 뒤에 슬래시를 두지 않는다.
SITE_URL = "https://xn--ai-ro2im86dohhp4oltbovl.com"

#: 앱(데스크톱) 내려받는 자리.
DOWNLOAD_URL = f"{SITE_URL}/download.php"

#: 무료체험 신청 자리.
TRIAL_URL = f"{SITE_URL}/trial.php"

#: 문의 자리. 홈페이지가 스스로 쓰는 분류값을 그대로 쓴다
#: (`finqai.php` 의 CTA 가 `?cat=pricing`·`?cat=billing` 로 건다).
SUPPORT_URL = f"{SITE_URL}/consult.php"

#: 체험 고객이 «정식 구독» 으로 넘어가는 자리.
UPGRADE_URL = f"{SUPPORT_URL}?cat=pricing"

#: 이미 돈을 낸 고객이 «갱신» 하는 자리.
RENEW_URL = f"{SUPPORT_URL}?cat=billing"

#: ★대표번호를 두지 않는다 (2026-10-18 · 토니 지시)★ 예전에는 여기에
#: 홈페이지 푸터(`finqai.php`)의 대표전화(1833-2018)를 적었다. 그 번호를 포함해
#: 제품 전역의 옛 대표번호(1533-3151 도 포함)를 전부 치운다 — 여기는 "꼭 번호가
#: 있어야 하는 자리"(법적 고지 등)가 아니라 그냥 안내문구이므로, 번호 없이 문의
#: 폼 링크만 남긴다.


def support_line_html() -> str:
    """메일 푸터의 「문의」 한 줄.

    ★메일 주소를 적지 않는다★ 종전 `support@alphasystem.kr` 은 남의 회사 도메인이라
    고객이 답장하면 남에게 갔다. 우리가 실제로 받는 자리는 홈페이지 문의 폼뿐이라
    그것만 적는다. ★전화번호를 적지 않는다(2026-10-18)★ 대표번호를 제품에서
    전부 치우기로 했고, 여기는 법적으로 번호가 필요한 자리가 아니다.
    """
    return f'문의: <a href="{SUPPORT_URL}" style="color:#1a73e8;">핀큐AI 고객문의</a>'


def support_line_text() -> str:
    """SMS·평문용 「문의」 한 줄."""
    return f"문의: {SUPPORT_URL}"
