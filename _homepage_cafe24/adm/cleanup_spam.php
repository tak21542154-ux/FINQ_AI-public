<?php
/**
 * cleanup_spam.php - 스팸 체험신청 자동 삭제
 * 2026-05-25
 */
$sub_menu = '990300';
include_once('./_common.php');

auth_check_menu($auth, $sub_menu, "w"); // 쓰기 권한 체크

$mode = $_GET['mode'] ?? 'list';
$results = [];
$spam_patterns = [
    'name' => ['MmzHrrdb', 'test', 'spam', 'asdf'],
    'phone' => ['555-666-', '000-0000-', '111-1111-']
];

// 스팸 검색
$spam_ids = [];
$spam_list = [];

// 1. 이름 패턴 매칭
foreach ($spam_patterns['name'] as $pattern) {
    $safe = sql_escape($pattern);
    $sql = "SELECT wr_id, wr_name, wr_email, wr_2 as phone, wr_datetime, wr_ip 
            FROM g5_write_online 
            WHERE wr_is_comment = 0 
            AND (wr_name LIKE '%{$safe}%')
            ORDER BY wr_datetime DESC";
    $res = sql_query($sql);
    while ($row = sql_fetch_array($res)) {
        $key = $row['wr_id'];
        if (!isset($spam_list[$key])) {
            $spam_list[$key] = $row;
            $spam_list[$key]['reason'] = "이름 패턴: {$pattern}";
        }
    }
}

// 2. 전화번호 패턴 매칭
foreach ($spam_patterns['phone'] as $pattern) {
    $safe = sql_escape($pattern);
    $sql = "SELECT wr_id, wr_name, wr_email, wr_2 as phone, wr_datetime, wr_ip 
            FROM g5_write_online 
            WHERE wr_is_comment = 0 
            AND wr_2 LIKE '%{$safe}%'
            ORDER BY wr_datetime DESC";
    $res = sql_query($sql);
    while ($row = sql_fetch_array($res)) {
        $key = $row['wr_id'];
        if (!isset($spam_list[$key])) {
            $spam_list[$key] = $row;
            $spam_list[$key]['reason'] = "전화 패턴: {$pattern}";
        }
    }
}

// 3. 동일 IP 5건 이상
$sql = "SELECT wr_ip, COUNT(*) as cnt 
        FROM g5_write_online 
        WHERE wr_is_comment = 0 
        GROUP BY wr_ip 
        HAVING cnt >= 5
        ORDER BY cnt DESC";
$res = sql_query($sql);
$spam_ips = [];
while ($row = sql_fetch_array($res)) {
    $spam_ips[] = $row['wr_ip'];
}

foreach ($spam_ips as $ip) {
    $safe_ip = sql_escape($ip);
    $sql = "SELECT wr_id, wr_name, wr_email, wr_2 as phone, wr_datetime, wr_ip 
            FROM g5_write_online 
            WHERE wr_is_comment = 0 
            AND wr_ip = '{$safe_ip}'
            ORDER BY wr_datetime DESC";
    $res = sql_query($sql);
    while ($row = sql_fetch_array($res)) {
        $key = $row['wr_id'];
        if (!isset($spam_list[$key])) {
            $spam_list[$key] = $row;
            $spam_list[$key]['reason'] = "중복 IP: {$ip}";
        }
    }
}

// 삭제 모드
if ($mode === 'delete' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $delete_ids = $_POST['delete_ids'] ?? [];
    $deleted = 0;
    
    foreach ($delete_ids as $id) {
        $id = intval($id);
        if ($id > 0 && isset($spam_list[$id])) {
            sql_query("DELETE FROM g5_write_online WHERE wr_id = {$id}");
            $deleted++;
        }
    }
    
    $results['deleted'] = $deleted;
    $mode = 'result';
}

$page_title = '스팸 체험신청 정리';
include_once('./admin.head.php');
?>

<style>
.spam-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
.spam-table th, .spam-table td { border: 1px solid #ddd; padding: 8px; text-align: left; font-size: 13px; }
.spam-table th { background: #f5f5f5; font-weight: bold; }
.spam-row { background: #fff8f8; }
.reason { color: #e74c3c; font-weight: bold; }
.btn-delete { background: #e74c3c; color: white; padding: 10px 20px; border: none; cursor: pointer; border-radius: 4px; }
.btn-delete:hover { background: #c0392b; }
.stats { background: #ecf0f1; padding: 15px; border-radius: 4px; margin: 15px 0; }
</style>

<div class="local_desc01 local_desc">
    <p>🗑️ <strong>스팸 체험신청 자동 탐지 및 삭제</strong></p>
    <p>이름/전화번호 패턴, 중복 IP 기준으로 스팸을 자동 검색합니다.</p>
</div>

<?php if ($mode === 'result'): ?>
    <div class="stats">
        <h3>✅ 삭제 완료</h3>
        <p>총 <strong><?php echo $results['deleted']; ?>건</strong>의 스팸 데이터가 삭제되었습니다.</p>
        <p><a href="cleanup_spam.php">다시 검색하기</a></p>
    </div>
<?php else: ?>
    <div class="stats">
        <h3>📊 스팸 탐지 결과</h3>
        <p>총 <strong><?php echo count($spam_list); ?>건</strong>의 스팸 의심 데이터 발견</p>
    </div>

    <?php if (count($spam_list) > 0): ?>
        <form method="post" action="?mode=delete">
        <table class="spam-table">
            <thead>
                <tr>
                    <th width="50"><input type="checkbox" id="chk_all"></th>
                    <th width="60">ID</th>
                    <th>이름</th>
                    <th>전화번호</th>
                    <th>이메일</th>
                    <th>IP</th>
                    <th>등록일</th>
                    <th>탐지사유</th>
                </tr>
            </thead>
            <tbody>
            <?php foreach ($spam_list as $row): ?>
                <tr class="spam-row">
                    <td><input type="checkbox" name="delete_ids[]" value="<?php echo $row['wr_id']; ?>" class="chk"></td>
                    <td><?php echo $row['wr_id']; ?></td>
                    <td><?php echo htmlspecialchars($row['wr_name']); ?></td>
                    <td><?php echo htmlspecialchars($row['phone']); ?></td>
                    <td><?php echo htmlspecialchars($row['wr_email']); ?></td>
                    <td><?php echo $row['wr_ip']; ?></td>
                    <td><?php echo substr($row['wr_datetime'], 0, 16); ?></td>
                    <td class="reason"><?php echo $row['reason']; ?></td>
                </tr>
            <?php endforeach; ?>
            </tbody>
        </table>

        <div style="text-align: center; margin: 20px 0;">
            <button type="submit" class="btn-delete" onclick="return confirm('선택한 <?php echo count($spam_list); ?>건을 삭제하시겠습니까?');">
                선택 항목 삭제
            </button>
        </div>
        </form>

        <script>
        document.getElementById('chk_all').addEventListener('change', function() {
            const checkboxes = document.querySelectorAll('.chk');
            checkboxes.forEach(chk => chk.checked = this.checked);
        });
        </script>
    <?php else: ?>
        <div class="stats">
            <p>✅ 스팸 데이터가 없습니다!</p>
        </div>
    <?php endif; ?>
<?php endif; ?>

<?php
include_once('./admin.tail.php');
?>
