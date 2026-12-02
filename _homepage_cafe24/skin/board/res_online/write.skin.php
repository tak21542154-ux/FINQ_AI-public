<?php
if (!defined('_GNUBOARD_')) exit; // 개별 페이지 접근 불가

// add_stylesheet('css 구문', 출력순서); 숫자가 작을 수록 먼저 출력됨
add_stylesheet('<link rel="stylesheet" href="'.$board_skin_url.'/style.css">', 0);
add_stylesheet('<link rel="stylesheet" href="'.$board_skin_url.'/open-iconic.css">', 0);
?>

<style>
/* 칸 아래 한 줄 — 다른 네 폼(`trial.php`·`consult.php`·`doc/experience.php`·
   `doc/consultant.php`)과 같은 두 줄이다. 이 스킨의 `style.css` 는 서버 원본이라
   저장소에 없고 `.field-hint` 도 거기 0건이므로 여기서 정의한다. */
.field-hint      { margin: 4px 0 0; font-size: .78rem; line-height: 1.65; color: #8888aa; }
.field-hint.warn { color: #ffd970; }
/* 196회차: 182회차가 trial.php·consult.php·download.php에 붙인 것과 같은
   이유 — 이 게시판 글쓰기 화면에서 핀큐AI 홈으로 돌아가는 링크가 0개였다.
   이 스킨은 inc/header.php·alpha-custom.css를 안 쓰는 독립 그누보드5
   스킨이라 그 클래스를 그대로 못 쓴다 — 인라인 스타일로 자체 완결시킨다. */
.finq-back-home { display:inline-block; font-size:.82rem; color:#8888aa; text-decoration:none;
  margin-bottom:14px; border-bottom:1px solid transparent; transition:color .15s,border-color .15s; }
.finq-back-home:hover { color:#e94560; border-bottom-color:#e94560; }
/* 197회차: 페이지 제목(<h2>)이 sound_only(화면엔 안 보임)라, 눈으로 보이는
   화면엔 폼 칸만 있고 「언제 연락받는지」를 알려주는 문장이 0개였다. 다른
   다섯 폼(trial.php·consult.php·doc/experience.php·doc/consultant.php·
   그리고 이 스킨 자신의 phone-hint 대표전화 안내)은 전부 응답 시점을
   적는데 이 폼만 빠져 있었다 — 작성한 뒤 "정말 보내진 건가, 언제
   연락 오나" 불안한 채로 두던 자리다. */
.finq-w-intro { font-size:.86rem; color:#4e5968; line-height:1.7; margin:0 0 18px; }
</style>

<a href="/finqai.php" class="finq-back-home">← 핀큐AI 홈으로</a>

<section id="bo_w">
    <h2 class="sound_only"><?php echo $g5['title'] ?></h2>
    <p class="finq-w-intro">💬 <b>체험 및 상담 신청</b> — 아래 내용을 남겨 주시면 담당자가 <b>1영업일 내</b> 남겨 주신 연락처로 연락드립니다.</p>

    <!-- 게시물 작성/수정 시작 { -->
    <form name="fwrite" id="fwrite" action="<?php echo $action_url ?>" onsubmit="return fwrite_submit(this);" method="post" enctype="multipart/form-data" autocomplete="off" style="width:<?php echo $width; ?>">
    <input type="hidden" name="uid" value="<?php echo get_uniqid(); ?>">
    <input type="hidden" name="w" value="<?php echo $w ?>">
    <input type="hidden" name="bo_table" value="<?php echo $bo_table ?>">
    <input type="hidden" name="wr_id" value="<?php echo $wr_id ?>">
    <input type="hidden" name="sca" value="<?php echo $sca ?>">
    <input type="hidden" name="sfl" value="<?php echo $sfl ?>">
    <input type="hidden" name="stx" value="<?php echo $stx ?>">
    <input type="hidden" name="spt" value="<?php echo $spt ?>">
    <input type="hidden" name="sst" value="<?php echo $sst ?>">
    <input type="hidden" name="sod" value="<?php echo $sod ?>">
    <input type="hidden" name="page" value="<?php echo $page ?>">
    <?php
    $option = '';
    $option_hidden = '';
    if ($is_notice || $is_html || $is_secret || $is_mail) {
        $option = '';
        if ($is_notice) {
            $option .= "\n".'<input type="checkbox" id="notice" name="notice" value="1" '.$notice_checked.'>'."\n".'<label for="notice">공지</label>';
        }

        if ($is_html) {
            if ($is_dhtml_editor) {
                $option_hidden .= '<input type="hidden" value="html1" name="html">';
            } else {
                $option .= "\n".'<input type="checkbox" id="html" name="html" onclick="html_auto_br(this);" value="'.$html_value.'" '.$html_checked.'>'."\n".'<label for="html">HTML</label>';
            }
        }

        if ($is_secret) {
            if ($is_admin || $is_secret==1) {
                $option .= "\n".'<input type="checkbox" id="secret" name="secret" value="secret" '.$secret_checked.'>'."\n".'<label for="secret">비밀글</label>';
            } else {
                $option_hidden .= '<input type="hidden" name="secret" value="secret">';
            }
        }

        if ($is_mail) {
            $option .= "\n".'<input type="checkbox" id="mail" name="mail" value="mail" '.$recv_email_checked.'>'."\n".'<label for="mail">답변메일받기</label>';
        }
    }

    echo $option_hidden;
    ?>

		<?php if ($is_category) { ?>
		<!--<div class="bo_w_select write_div">
			<label for="ca_name"  class="sound_only">분류<strong>필수</strong></label>
			<select name="ca_name" id="ca_name" required>
				<option value="">분류를 선택하세요</option>
				<?php echo $category_option ?>
			</select>
		</div>-->
		<?php } ?>

		<div class="bo_w_info write_div">
		<?php if ($is_name) { ?>
			<label for="wr_name" class="sound_only">이름<strong>필수</strong></label>
			<input type="text" name="wr_name" value="<?php echo $name ?>" id="wr_name" required class="frm_input required" placeholder="이름">
		<?php } ?>

		<?php if ($is_password) { ?>
			<label for="wr_password" class="sound_only">비밀번호<strong>필수</strong></label>
			<input type="password" name="wr_password" id="wr_password" <?php echo $password_required ?> class="frm_input <?php echo $password_required ?>" placeholder="비밀번호">
		<?php } ?>

		<?php if ($is_email) { ?>
				<label for="wr_email" class="sound_only">이메일</label>
				<!-- 201회차: 이메일 칸이 type="text"라 휴대폰에서 일반 키보드로 뜨고
				     있었다 — @ 기호가 바로 안 보여 두 번 눌러 찾아야 했다. wr_1(전화
				     번호) 칸은 이미 type="tel"인데 이 칸만 빠져 있었다. 이 값 판정은
				     input type이 아니라 "email" 클래스로 그누보드5 자체 스크립트가
				     하므로(위 grep 확인 — 값 검증 로직 0줄 변경), type만 email로
				     바꿔도 검증 동작은 그대로다 — 모바일 키보드만 최적화된다. -->
				<input type="email" name="wr_email" value="<?php echo $email ?>" id="wr_email" class="frm_input email " placeholder="이메일">
		<?php } ?>
		</div>

		<div class="bo_w_phone write_div" style="margin-top:8px;">
			<label for="wr_1">전화번호<strong class="sound_only">필수</strong></label>
			<!-- 188회차: 이 게시판은 홈페이지의 **다섯 번째** 전화번호 폼인데 계약 테스트의
			     네 폼 표에 없었다(②′ 와 같은 병 — 폼을 빠뜨림). 규칙도 혼자 느슨했다:
			     종전 `^01[016789]-?\d{3,4}-?\d{4}$` 는 서버 `lead_spam_guard.PHONE_RE`
			     (`^010-\d{4}-\d{4}$`)가 거절하는 `011-234-5678`(2021년에 사라진 01X 번호)과
			     `010-123-4567`(한 자리 모자란 번호)을 **통과시켜** 글이 그대로 올라갔다.
			     이 게시판은 그 서버 검사를 안 거치므로(그누보드 `bbs/write_update.php` 로
			     바로 들어간다) 이 `pattern` 이 **유일한 문지기**다.
			     하이픈만 선택(`-?`)으로 남긴다 — `01012345678` 로 치는 분을 막으면
			     안 된다. 받아들이는 **번호의 집합**은 서버와 같다(계약 테스트가 그것을 센다).
			     191회차: 이 폼에는 하이픈 자동삽입이 **0건**이어서, 연락처를 국제번호로
			     저장해 둔 분이 `+82 10-1234-5678` 을 붙여넣으면 위 `pattern` 이 거절하는데
			     칸 아래 한 줄은 (판정 전에 되돌려 보므로) 아무 말도 안 했다 — 누르기
			     전에는 아무도 말을 안 하는 자리였다. `data-phone-format` 으로 다른 네 폼과
			     **같은 한 벌**(`/js/alpha-trial.js` 의 `normalizePhoneInput()`)이 하이픈을
			     맡는다. 규칙 사본을 늘리지 않는다 — 여기 인라인 스크립트는 0줄이다. -->
			<input type="tel" name="wr_1" id="wr_1" required
				class="frm_input required"
				placeholder="010-0000-0000"
				maxlength="20"
				pattern="^010-?\d{4}-?\d{4}$"
				data-phone-notice="wr_1-notice"
				data-phone-format
				value="<?php echo isset($write['wr_1']) ? htmlspecialchars($write['wr_1']) : '' ?>"
				oninvalid="this.setCustomValidity('올바른 전화번호를 입력해주세요 (예: 010-1234-5678)')"
				oninput="this.setCustomValidity('')">
			<!-- 치는 중에 칸 아래에서 알려 준다. 다른 네 폼과 **같은 한 벌**
			     (`/js/alpha-trial.js` 의 `phoneFieldNotice()`)이 채운다 — 규칙 사본을
			     늘리지 않는다. 막지는 않는다: [작성완료] 는 그대로 열려 있고 걸러 내는
			     판정은 위 `pattern` 그대로다. -->
			<p id="wr_1-notice" class="field-hint" style="display:none" aria-live="polite"></p>
		</div>

    <?php if ($option) { ?>
    <div class="write_div">
        <span class="sound_only">옵션</span>
        <?php echo $option ?>
    </div>
    <?php } ?>

    <div class="bo_w_tit write_div">
        <label for="wr_subject" class="sound_only">제목<strong>필수</strong></label>
        
        <div id="autosave_wrapper write_div">
            <input type="text" name="wr_subject" value="<?php echo $subject ?>" id="wr_subject" required class="frm_input full_input required" size="50" maxlength="255" placeholder="제목">
            <?php if ($is_member) { // 임시 저장된 글 기능 ?>
            <script src="<?php echo G5_JS_URL; ?>/autosave.js"></script>
            <?php if($editor_content_js) echo $editor_content_js; ?>
            <button type="button" id="btn_autosave" class="btn_frmline">임시 저장된 글 (<span id="autosave_count"><?php echo $autosave_count; ?></span>)</button>
            <div id="autosave_pop">
                <strong>임시 저장된 글 목록</strong>
                <ul></ul>
                <div><button type="button" class="autosave_close">닫기</button></div>
            </div>
            <?php } ?>
        </div>
        
    </div>

    <div class="write_div">
        <label for="wr_content" class="sound_only">내용<strong>필수</strong></label>
        <div class="wr_content <?php echo $is_dhtml_editor ? $config['cf_editor'] : ''; ?>">
            <?php if($write_min || $write_max) { ?>
            <!-- 최소/최대 글자 수 사용 시 -->
            <p id="char_count_desc">이 게시판은 최소 <strong><?php echo $write_min; ?></strong>글자 이상, 최대 <strong><?php echo $write_max; ?></strong>글자 이하까지 글을 쓰실 수 있습니다.</p>
            <?php } ?>
            <?php echo $editor_html; // 에디터 사용시는 에디터로, 아니면 textarea 로 노출 ?>
            <?php if($write_min || $write_max) { ?>
            <!-- 최소/최대 글자 수 사용 시 -->
            <div id="char_count_wrap"><span id="char_count"></span>글자</div>
            <?php } ?>
        </div>
        
    </div>

    <!--<?php for ($i=1; $is_link && $i<=G5_LINK_COUNT; $i++) { ?>
    <div class="bo_w_link write_div">
        <label for="wr_link<?php echo $i ?>"><i class="oi oi-link-intact" aria-hidden="true"></i><span class="sound_only"> 링크  #<?php echo $i ?></span></label>
        <input type="text" name="wr_link<?php echo $i ?>" value="<?php if($w=="u"){echo$write['wr_link'.$i];} ?>" id="wr_link<?php echo $i ?>" class="frm_input full_input" size="50">
    </div>
    <?php } ?>-->

    <?php for ($i=0; $is_file && $i<$file_count; $i++) { ?>
    <div class="bo_w_flie write_div">
        <div class="file_wr write_div">
            <label for="bf_file_<?php echo $i+1 ?>" class="lb_icon"><i class="oi oi-file" aria-hidden="true"></i><span class="sound_only"> 파일 #<?php echo $i+1 ?></span></label>
            <input type="file" name="bf_file[]" id="bf_file_<?php echo $i+1 ?>" title="파일첨부 <?php echo $i+1 ?> : 용량 <?php echo $upload_max_filesize ?> 이하만 업로드 가능" class="frm_file" style="border:none; padding-top:2px;">
        </div>
        <?php if ($is_file_content) { ?>
        <input type="text" name="bf_content[]" value="<?php echo ($w == 'u') ? $file[$i]['bf_content'] : ''; ?>" title="파일 설명을 입력해주세요." class="full_input frm_input" size="50" placeholder="파일 설명을 입력해주세요.">
        <?php } ?>

        <?php if($w == 'u' && $file[$i]['file']) { ?>
        <span class="file_del">
            <input type="checkbox" id="bf_file_del<?php echo $i ?>" name="bf_file_del[<?php echo $i;  ?>]" value="1"> <label for="bf_file_del<?php echo $i ?>"><?php echo $file[$i]['source'].'('.$file[$i]['size'].')';  ?> 파일 삭제</label>
        </span>
        <?php } ?>
        
    </div>
    <?php } ?>


    <?php if ($is_use_captcha) { //자동등록방지  ?>
    <div class="write_div">
        <?php echo $captcha_html ?>
    </div>
    <?php } ?>


    <div class="btn_confirm write_div">
        <a href="./board.php?bo_table=<?php echo $bo_table ?>" class="btn_cancel btn">취소</a>
        <input type="submit" value="작성완료" id="btn_submit" accesskey="s" class="btn_submit btn">
    </div>
	


    </form>

    <script>
    <?php if($write_min || $write_max) { ?>
    // 글자수 제한
    var char_min = parseInt(<?php echo $write_min; ?>); // 최소
    var char_max = parseInt(<?php echo $write_max; ?>); // 최대
    check_byte("wr_content", "char_count");

    $(function() {
        $("#wr_content").on("keyup", function() {
            check_byte("wr_content", "char_count");
        });
    });

    <?php } ?>
    function html_auto_br(obj)
    {
        if (obj.checked) {
            result = confirm("자동 줄바꿈을 하시겠습니까?\n\n자동 줄바꿈은 게시물 내용중 줄바뀐 곳을<br>태그로 변환하는 기능입니다.");
            if (result)
                obj.value = "html2";
            else
                obj.value = "html1";
        }
        else
            obj.value = "";
    }

    function fwrite_submit(f)
    {
        <?php echo $editor_js; // 에디터 사용시 자바스크립트에서 내용을 폼필드로 넣어주며 내용이 입력되었는지 검사함   ?>

        var subject = "";
        var content = "";
        $.ajax({
            url: g5_bbs_url+"/ajax.filter.php",
            type: "POST",
            data: {
                "subject": f.wr_subject.value,
                "content": f.wr_content.value
            },
            dataType: "json",
            async: false,
            cache: false,
            success: function(data, textStatus) {
                subject = data.subject;
                content = data.content;
            }
        });

        if (subject) {
            alert("제목에 금지단어('"+subject+"')가 포함되어있습니다");
            f.wr_subject.focus();
            return false;
        }

        if (content) {
            alert("내용에 금지단어('"+content+"')가 포함되어있습니다");
            if (typeof(ed_wr_content) != "undefined")
                ed_wr_content.returnFalse();
            else
                f.wr_content.focus();
            return false;
        }

        if (document.getElementById("char_count")) {
            if (char_min > 0 || char_max > 0) {
                var cnt = parseInt(check_byte("wr_content", "char_count"));
                if (char_min > 0 && char_min > cnt) {
                    alert("내용은 "+char_min+"글자 이상 쓰셔야 합니다.");
                    return false;
                }
                else if (char_max > 0 && char_max < cnt) {
                    alert("내용은 "+char_max+"글자 이하로 쓰셔야 합니다.");
                    return false;
                }
            }
        }

        <?php echo $captcha_js; // 캡챠 사용시 자바스크립트에서 입력된 캡챠를 검사함  ?>

        document.getElementById("btn_submit").disabled = "disabled";

        return true;
    }
    </script>
</section>

<!-- 전화번호 칸 아래 한 줄. `init()` 은 `#alpha-trial-form`·`#trial-submit-btn`·
     `#trial-alert` 중 하나라도 없으면 조용히 빠지므로, 이 게시판의 제출 경로
     (`fwrite_submit`)를 **뺏지 않는다**. `data-phone-notice` 배선만 따로 돈다. -->
<script src="/js/alpha-trial.js?v=20260911e"></script>

<!-- 205회차: 이 게시판(온라인 상담 신청 글쓰기, bo_table=online)만 finq-track.js
     비콘이 없었다(196회차부터 6회차 넘게 "다음 회차가 이어받을 것"으로만 남아
     있던 자리 — 마케팅 분석 공백이지 고객 피해는 아니라 매번 뒤로 밀렸다).
     다른 다섯 폼(finqai.php·trial.php·consult.php·download.php·doc/experience.php)은
     전부 이미 이 스크립트 하나만 불러 pageview + first-touch UTM을
     localStorage에 남긴다 — 여기도 같은 한 줄만 더한다(새 수집 방식 0개,
     그누보드5 게시글 저장 로직 0줄 변경). 전송 실패해도 글쓰기를 막지 않는다
     (finq-track.js 자체가 전 구간 try/catch). -->
<script src="/js/finq-track.js?v=20260906a"></script>
<!-- } 게시물 작성/수정 끝 -->