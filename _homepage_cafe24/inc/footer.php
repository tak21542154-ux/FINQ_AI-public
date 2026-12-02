<?php
/**
 * inc/footer.php — 공통 푸터
 */
?>
<!-- ── 사이트 푸터 ── -->
<footer class="site-footer">
  <div class="footer-inner">

    <div class="footer-grid">
      <!-- 브랜드 -->
      <div>
        <div class="footer-logo">
          <span class="logo-badge">ALPHA</span> 한국AI투자센터
        </div>
        <p class="footer-desc">
          자본시장 30년 빅데이터 백테스팅 기반<br>
          시스템 전략 자동화 프로그램 알파(ALPHA).<br>
          하루 5분, 언제 어디서나 조건 기반 시스템 트레이딩.
        </p>
      </div>

      <!-- 서비스 -->
      <div class="footer-col">
        <h4>서비스</h4>
        <ul>
          <li><a href="/doc/alpha.php">ALPHA 소개</a></li>
          <li><a href="/doc/experience.php">무료체험 안내</a></li>
          <li><a href="/doc/consultant.php">ALPHA 컨설턴트</a></li>
          <li><a href="/download.php">앱 다운로드</a></li>
        </ul>
      </div>

      <!-- 지원 -->
      <div class="footer-col">
        <h4>지원</h4>
        <ul>
          <li><a href="/trial.php">7일 무료체험 신청</a></li>
          <li><a href="/consult.php">1:1 상담 신청</a></li>
          <li><a href="https://www.youtube.com/channel/UCEMGEce5MM8WWZXK879tQWA" target="_blank" rel="noopener">유튜브 라이브</a></li>
        </ul>
      </div>

      <!-- 법적 -->
      <div class="footer-col">
        <h4>정책</h4>
        <ul>
          <li><a href="/bbs/content.php?co_id=privacy">개인정보처리방침</a></li>
          <li><a href="/bbs/content.php?co_id=marketing">마케팅 수신 동의</a></li>
          <li><a href="/bbs/content.php?co_id=provide">제3자 제공 동의</a></li>
        </ul>
      </div>
    </div>

    <div class="footer-bottom">
      <div class="footer-copy">
        &copy; <?= date('Y') ?> 한국AI투자센터. All rights reserved.<br>
        <small>※ 주식 투자는 원금 손실의 위험이 있습니다. 투자에 대한 최종 책임은 투자자 본인에게 있습니다.</small>
      </div>
      <div class="footer-links">
        <a href="/bbs/content.php?co_id=privacy">개인정보처리방침</a>
        <a href="/bbs/content.php?co_id=marketing">마케팅 수신</a>
        <a href="/consult.php">문의하기</a>
      </div>
    </div>

  </div>
</footer>

<!-- AOS 대체 Intersection Observer -->
<script>
(function(){
  if(!('IntersectionObserver' in window)) return;
  var io = new IntersectionObserver(function(entries){
    entries.forEach(function(e){
      if(e.isIntersecting){ e.target.classList.add('aos-animate'); io.unobserve(e.target); }
    });
  }, { threshold: 0.1 });
  document.querySelectorAll('[data-aos]').forEach(function(el){ io.observe(el); });
})();
</script>

<!-- 방문 트래킹 비콘 (유입경로·UTM 수집) -->
<script src="/js/finq-track.js"></script>
</body>
</html>
