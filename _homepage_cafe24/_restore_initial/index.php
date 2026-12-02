<?php
include_once('./_common.php');

define('_INDEX_', true);
if (!defined('_GNUBOARD_')) exit; // 개별 페이지 접근 불가

if(defined('G5_THEME_PATH')) {
    require_once(G5_THEME_PATH.'/index.php');
    return;
}

if (G5_IS_MOBILE) {
    include_once(G5_MOBILE_PATH.'/index.php');
    return;
}

include_once(G5_PATH.'/head.php');
?>
<!--
<div class="modal_popup">
    <div class="img_box"><a href="/bbs/board.php?bo_table=event&wr_id=22"><img src="images/popup_20210316_2.jpg"></a></div>
    <div class="close_box">
        <label><input type="checkbox" name="chkbox1"> 오늘 하루 이창 열지 않기</label>
        <div class="close_btn"><span>팝업 닫기</span></div>
    </div>
</div>-->

<div class="modal_popup">
    <div class="img_box"><a href="/bbs/board.php?bo_table=notice&wr_id=11"><img src="images/popup_20210316_1.jpg"></a></div>
    <div class="close_box">
        <label><input type="checkbox" name="chkbox"> 오늘 하루 이창 열지 않기</label>
        <div class="close_btn"><span>팝업 닫기</span></div>
    </div>
</div>

<div id="mVisu">
	<div class="swiper-container">
		<div class="swiper-wrapper">
		  <div class="swiper-slide">
			  <div class="img_box" style="background-image:url(images/mVisual1.jpg)"></div>
			  <div class="txt_box">
				  <p class="t1">투자자와 함께하는 정직한 주식투자</p>
				  <p class="t2">한국AI투자센터의<br><span>핵심가치</span>입니다</p>
			  </div>
		  </div>
		  <div class="swiper-slide">
			  <div class="img_box" style="background-image:url(images/mVisual2.jpg)"></div>
			  <div class="txt_box">
				  <p class="t1">시스템 전략 트레이딩으로 꾸준하고 안정적으로</p>
				  <p class="t2">업계최초! 하루 5분<br><span>투자로 인정받은 수익</span></p>
			  </div>
		  </div>
		  <div class="swiper-slide">
			  <div class="img_box" style="background-image:url(images/mVisual3.jpg)"></div>
			  <div class="txt_box">
				  <p class="t1">업계 최초! 40호가창 시스템 특허</p>
				  <p class="t2">인정받은 기술력으로<br><span>성공적인 투자를 이끕니다</span></p>
			  </div>
		  </div>
		  <div class="swiper-slide">
			  <div class="img_box" style="background-image:url(images/mVisual4.jpg)"></div>
			  <div class="txt_box">
				  <p class="t1">회원님들의 빛나는 성원에 힘입어</p>
				  <p class="t2">2021년<br class="mo_pc"><span>소비자만족지수 1위</span>를<br>수상하였습니다</p>
			  </div>
		  </div>
		</div>
		<!-- Add Pagination -->
		<div class="swiper-pagination"></div>
	</div>
	<div class="number">
		<span class="count">1</span>/<span class="total">4</span>
	</div>
	<div class="play"></div>
</div>

<div id="mExperience">
	<div class="s-inner">
		<p class="t1 wow fadeInUp">성공투자의 핵심을 모아</p>
		<p class="t2 wow fadeInUp" data-wow-delay="0.3s">알파 ALPHA</p>
		<p class="t3 wow fadeInUp" data-wow-delay="0.5s">
			경제는 물론 주식시장에도 흐름이 존재합니다.<br>
			자본시장 30년 빅데이터 백테스팅을 기반으로 한 시스템 전략 자동화 <br class="mo_br">프로그램 알파(ALPHA)와 함께라면 언제 어디서나 하루 5분, <br class="mo_br">쉬운 주식투자가 시작됩니다.
		</p>
		<a href="/doc/alpha.php#alpha_contact" class="alphakai_btn white wow fadeInUp">알파 체험하기</a>
	</div>
	<div class="img_box wow fadeInRight"><img src="/images/mExperience_img1.png"></div>
	<div class="line wow fadeIn"></div>
</div>

<div id="mService">
	<div class="s-inner">
		<div class="mTitle">
			<p class="t1 wow fadeInUp">성공하는 투자, 신뢰할 수 있는 투자</p>
			<p class="t2 wow fadeInUp" data-wow-delay="0.3s">한국AI투자센터와 함께하세요</p>
		</div>
		<ul>
			<li class="wow fadeInUp">
				<p class="t1">매매 인증</p>
				<img src="/images/mService_img1.png">
				<a href="/bbs/board.php?bo_table=profit" class="alphakai_btn">매매 인증 바로가기</a>
			</li>
			<li class="wow fadeInUp" data-wow-delay="0.3s">
				<p class="t1">차별화 된 전략</p>
				<img src="/images/mService_img2.png">
				<a href="/doc/consultant.php" class="alphakai_btn">알파 컨설턴트 바로가기</a>
			</li>
			<li class="wow fadeInUp" data-wow-delay="0.5s">
				<p class="t1">믿을 수 있는 후기</p>
				<img src="/images/mService_img3.png">
				<a href="/bbs/board.php?bo_table=review" class="alphakai_btn">이용후기 바로가기</a>
			</li>
		</ul>
	</div>
</div>

<div id="mSolution">
	<div class="s-inner">
		<div class="mTitle">
			<p class="t1 wow fadeInUp">성공하는 투자를 위한 솔루션이 필요하신가요?</p>
			<p class="t2 wow fadeInUp">고객님께 맞는 해답을 알려드립니다</p>
		</div>
		<ul>
			<li class="wow fadeInUp">
				<div class="txt_box">
					<img src="/images/mSolution_img1.png">
					<p>회사 일이 너무 바빠<br>매수·매도 타이밍을 못잡겠어요</p>
				</div>
				<div class="hover_box">
					<div>
						<img src="/images/mSolution_img01_on.png">
						<h3>하루 딱 5분!</h3>
						<p>알파(ALPHA)와 함께라면 내가 편한 시간에 언제든지, 어디서나 수익 창출이 가능합니다.</p>
					</div>
				</div>
			</li>
			<li class="wow fadeInUp" data-wow-delay="0.3s">
				<div class="txt_box">
					<img src="/images/mSolution_img2.png">
					<p>주식투자 왕초보라서<br>손실날까 걱정돼요</p>
				</div>
				<div class="hover_box">
					<div>
						<img src="/images/mSolution_img02_on.png">
						<h3>높은 회전률&위험감소</h3>
						<p>투자자 성향에 맞는 종목 포착, 배수 및 분할 매매까지 모두 자동으로 이루어집니다.</p>
					</div>
				</div>
			</li>
			<li class="wow fadeInUp" data-wow-delay="0.5s">
				<div class="txt_box">
					<img src="/images/mSolution_img3.png">
					<p>주식정보와 뉴스들을<br>한눈에 보고 싶어요</p>
				</div>
				<div class="hover_box">
					<div>
						<img src="/images/mSolution_img03_on.png">
						<h3>한 눈에 종목정보 확인!</h3>
						<p>기존 HTS 및 포털에서 일일이 찾아보셔야 하는 정보들을 원클릭으로 한 눈에 볼 수 있게 재무, 뉴스, 재료 등을 정리해 두었습니다.</p>
					</div>
				</div>
			</li>
			<li class="wow fadeInUp">
				<div class="txt_box">
					<img src="/images/mSolution_img4.png">
					<p>좋은 종목을<br>가장 빠르게 알고 싶어요</p>
				</div>
				<div class="hover_box">
					<div>
						<img src="/images/mSolution_img04_on.png">
						<h3>역상 검색 가능!</h3>
						<p>숨어 있는 세력들의 매집주를 찾아주는 역상 검색이 가능합니다.</p>
					</div>
				</div>
			</li>
			<li class="wow fadeInUp" data-wow-delay="0.3s">
				<div class="txt_box">
					<img src="/images/mSolution_img5.png">
					<p>무분별한 리딩으로 손실난<br>계좌를 복구하고 싶어요</p>
				</div>
				<div class="hover_box">
					<div>
						<img src="/images/mSolution_img05_on.png">
						<h3>뇌동매매NO! AI전략매매로! </h3>
						<p>알파(ALPHA)와 함께라면 꾸준하고 안정적인 전략 운용이 가능합니다.</p>
					</div>
				</div>
			</li>
			<li class="wow fadeInUp" data-wow-delay="0.5s">
				<div class="txt_box">
					<img src="/images/mSolution_img6.png">
					<p>하락장 대응이<br>두려워요</p>
				</div>
				<div class="hover_box">
					<div>
						<img src="/images/mSolution_img06_on.png">
						<h3>하락장에도 수익!</h3>
						<p>ALPHA는 큰 폭으로 종합주가지수가 떨어졌던 3월 하락장에서도 수익을 내었습니다. </p>
					</div>
				</div>
			</li>
		</ul>
		<ul class="hover_content">
			<li></li>
			<li></li>
			<li></li>
			<li></li>
			<li></li>
			<li></li>
		</ul>
	</div>
</div>

<div id="mAward">
	<div class="s-inner">
		
		<div class="mAward_box wow fadeInUp">
			<img src="/images/mAward_01.png">
			<strong>2021년 대한민국 <br>소비자만족지수 1위</strong>
			<p>믿을 수 있는 기업</p>
		</div>
		<div class="mAward_box long_box wow fadeInUp" data-wow-delay="0.3s">
			<img src="/images/mAward_02.png">
			<strong>금융 소프트웨어 부문 3년 <br>연속 대한민국 창조경영대상</strong>
			<p>국회 헌정기념관 수상</p>
		</div>
		<div class="mAward_box wow fadeInUp" data-wow-delay="0.5s">
			<img src="/images/mAward_03.png">
			<strong>국제 금융박람회 <br>출품작</strong>
			<p>그 외 프로그램 특허 출원</p>
		</div>
		<div class="mAward_box wow fadeInUp" data-wow-delay="0.7s">
			<img src="/images/mAward_04.png">
			<strong>한 해 동안 고객에게 <br>사랑받은 브랜드 1위</strong>
			<p>기술력 인정받은 기업</p>
		</div>
	</div>
</div>


<script>
    var swiper = new Swiper('.swiper-container', {
		effect: 'fade',
		loop: true,
		autoplay: {
			delay: 5000,
			disableOnInteraction: false,
		},
		pagination: {
			el: '.swiper-pagination',
			clickable: true,
		},
		on: {
			slideChange : function(){
				var activeIndex = this.activeIndex;
				if (activeIndex == 5){
					activeIndex = 1;
				}
				if (activeIndex == 0){
					activeIndex = 4;
				}
				$("#mVisu .number .count").text(activeIndex)
			},
		},
	});
	
	$("#mVisu .play").on("click", function(){
		if ($(this).hasClass("on")){
			swiper.autoplay.start()
			$(this).removeClass("on")
			return false;
		}
		$(this).addClass("on")
		swiper.autoplay.stop();
	})
</script>

<?php
include_once(G5_PATH.'/tail.php');
?>