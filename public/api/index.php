<?php
/*
 * Qwick Ads API. One file, no framework, so it runs on any Hostinger web plan.
 * Settings are read from qwick-config.php, kept one folder above public_html where no browser can reach it.
 * All times are milliseconds. Days and hours are counted in India time.
 */
declare(strict_types=1);
date_default_timezone_set('Asia/Kolkata');
ini_set('display_errors', '0');

const NO_TARGET = 999999999;
const UNITS = ['hours', 'days', 'weeks', 'months'];
const HISTORY_DAYS = 90;
const SESSION_MS = 14 * 86400000;
const PAIR_MS = 24 * 3600000;

final class Fail extends Exception {
    public function __construct(public int $status, string $message) { parent::__construct($message); }
}
function fail(int $status, string $message): never { throw new Fail($status, $message); }
function now(): int { return (int) floor(microtime(true) * 1000); }

function config(): array {
    static $c = null;
    if ($c === null) {
        $file = getenv('QWICK_CONFIG') ?: dirname(__DIR__, 2) . '/qwick-config.php';
        if (!is_file($file)) fail(503, 'The server is not set up yet: qwick-config.php is missing.');
        $c = require $file;
    }
    return $c;
}
function db(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $c = config();
        $pdo = new PDO("mysql:host={$c['db_host']};port=3306;dbname={$c['db_name']};charset=utf8mb4", $c['db_user'], $c['db_password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $pdo->exec("SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION'");
    }
    return $pdo;
}
function q(string $sql, array $args = []): PDOStatement { $s = db()->prepare($sql); $s->execute($args); return $s; }
function one(string $sql, array $args = []): ?array { return q($sql, $args)->fetch() ?: null; }
/** Runs a change as a whole or not at all. Tries again when two tablets write the same row at the same moment. */
function atomic(callable $fn): mixed {
    for ($try = 1; ; $try++) {
        db()->beginTransaction();
        try { $r = $fn(); db()->commit(); return $r; }
        catch (Throwable $e) {
            if (db()->inTransaction()) db()->rollBack();
            if ($e instanceof PDOException && in_array($e->errorInfo[1] ?? 0, [1213, 1205], true) && $try < 5) { usleep(random_int(10, 60) * 1000 * $try); continue; }
            throw $e;
        }
    }
}

/* ---- reading what was sent ---- */
function body(): array {
    static $b = null;
    if ($b === null) {
        $raw = file_get_contents('php://input', false, null, 0, 1000001);
        if (strlen($raw) > 1000000) fail(413, 'Too much was sent at once.');
        $b = $raw === '' ? [] : json_decode($raw, true);
        if (!is_array($b)) fail(400, 'The request could not be read.');
    }
    return $b;
}
function text(mixed $v, int $max = 200): string { return is_string($v) ? mb_substr(trim(preg_replace('/[\x00-\x1F\x7F]/u', '', $v) ?? ''), 0, $max) : ''; }
function whole(mixed $v, int $min, int $max): ?int { return (is_int($v) || (is_float($v) && floor($v) === $v)) && $v >= $min && $v <= $max ? (int) $v : null; }
function validId(string $id): bool { return (bool) preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/', $id); }
function newId(mixed $v): string { $id = text($v, 64); if (!validId($id)) fail(422, 'The record has no valid id.'); return $id; }
function webLink(string $s): bool {
    if (strlen($s) > 2000 || preg_match('/\s/', $s)) return false;
    $u = parse_url($s);
    return is_array($u) && in_array(strtolower($u['scheme'] ?? ''), ['http', 'https'], true) && !empty($u['host']) && !isset($u['user']);
}

/* ---- who is asking ---- */
function secure(): bool { return str_starts_with(config()['url'], 'https://'); }
function cookieName(): string { return secure() ? '__Host-qwick' : 'qwick'; }
function putCookie(string $value, int $until): void {
    setcookie(cookieName(), $value, ['expires' => $until, 'path' => '/', 'secure' => secure(), 'httponly' => true, 'samesite' => 'Strict']);
}
function currentAdmin(): ?array {
    $t = $_COOKIE[cookieName()] ?? '';
    if (!is_string($t) || strlen($t) !== 64) return null;
    return one('SELECT a.id, a.email, a.password_hash, s.token_hash, s.expires_at FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = ? AND s.expires_at > ?', [hash('sha256', $t), now()]);
}
function admin(): array {
    $a = currentAdmin() ?? fail(401, 'Your session has ended. Sign in again.');
    // Changes must come from the panel itself, not from a form on another website.
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') fromPanel();
    if ($a['expires_at'] - now() < SESSION_MS / 2) {
        q('UPDATE sessions SET expires_at = ? WHERE token_hash = ?', [now() + SESSION_MS, $a['token_hash']]);
        putCookie($_COOKIE[cookieName()], intdiv(now() + SESSION_MS, 1000));
    }
    return $a;
}
function fromPanel(): void { if (($_SERVER['HTTP_X_QWICK'] ?? '') !== '1') fail(403, 'This request did not come from the panel.'); }
function startSession(int $adminId): void {
    $t = bin2hex(random_bytes(32));
    q('INSERT INTO sessions (token_hash, admin_id, expires_at) VALUES (?, ?, ?)', [hash('sha256', $t), $adminId, now() + SESSION_MS]);
    putCookie($t, intdiv(now() + SESSION_MS, 1000));
}
/** Stops guessing: a set number of wrong tries in 15 minutes. */
function guard(string $what, int $limit): string {
    $who = hash('sha256', $what);
    if ((int) one('SELECT COUNT(*) n FROM attempts WHERE who = ? AND at > ?', [$who, now() - 900000])['n'] >= $limit) fail(429, 'Too many attempts. Wait 15 minutes and try again.');
    return $who;
}
function missed(string ...$who): void { foreach ($who as $w) q('INSERT INTO attempts (who, at) VALUES (?, ?)', [$w, now()]); }
function ip(): string { return $_SERVER['REMOTE_ADDR'] ?? ''; }
function email(mixed $v): string {
    $e = mb_strtolower(text($v, 190));
    if (!filter_var($e, FILTER_VALIDATE_EMAIL)) fail(422, 'Enter a full email address.');
    return $e;
}
function newPassword(mixed $v): string {
    if (!is_string($v) || mb_strlen($v) < 10) fail(422, 'Use a password of at least 10 characters.');
    if (strlen($v) > 72) fail(422, 'Use a password of at most 72 characters.');
    return password_hash($v, PASSWORD_BCRYPT, ['cost' => 11]);
}

/* ---- records as the panel reads them ---- */
function tabletOut(array $t): array {
    return ['id' => $t['id'], 'isAdmin' => (bool) $t['is_admin'], 'todayViews' => (int) $t['today_views'], 'lastViewDate' => $t['last_view_date'], 'paired' => $t['key_hash'] !== null,
        'lastSeenAt' => (int) $t['last_seen_at'], 'model' => $t['model'], 'androidVersion' => $t['android_version'], 'appVersion' => $t['app_version'], 'network' => $t['network'],
        'battery' => $t['battery'] === null ? null : (int) $t['battery'], 'charging' => (bool) $t['charging'],
        'lat' => $t['lat'] === null ? null : (float) $t['lat'], 'lng' => $t['lng'] === null ? null : (float) $t['lng'], 'locationAt' => (int) $t['location_at'],
        'accuracy' => $t['accuracy'] === null ? null : (int) $t['accuracy'], 'locationState' => $t['location_state'], 'pin' => $t['pin']];
}
function tablets(): array { return array_map(tabletOut(...), q('SELECT * FROM tablets ORDER BY id')->fetchAll()); }
function areas(): array {
    $in = [];
    foreach (q('SELECT area_id, tablet_id FROM area_tablets ORDER BY tablet_id') as $r) $in[$r['area_id']][] = $r['tablet_id'];
    return array_map(fn($a) => ['id' => $a['id'], 'name' => $a['name'], 'devices' => $in[$a['id']] ?? []], q('SELECT id, name FROM areas ORDER BY created_at, id')->fetchAll());
}
/** Where each ad's own QR code leads: video id => link. Ads that are not in it use the campaign's link. */
function adLinks(array $c): array { return json_decode($c['ad_links'] ?? '', true) ?: []; }
function campaignOut(array $c): array {
    $videos = json_decode($c['video_urls'], true) ?: []; $areas = json_decode($c['area_ids'], true) ?: ['all'];
    $links = array_intersect_key(adLinks($c), array_flip(array_map(videoId(...), $videos)));
    return ['id' => $c['id'], 'name' => $c['name'], 'videoUrls' => $videos, 'areaIds' => $areas, 'checkoutUrl' => $c['checkout_url'], 'adLinks' => (object) $links,
        'durationValue' => (int) $c['duration_value'], 'durationUnit' => $c['duration_unit'], 'isActive' => (bool) $c['is_active'],
        'createdAt' => (int) $c['created_at'], 'startDate' => (int) $c['start_date'], 'endDate' => (int) $c['end_date'], 'totalViews' => (int) $c['total_views'], 'targetViews' => (int) $c['target_views']];
}
/** Plays and scans for each campaign and day, newest days only. Rows are read as they come and added up here, which is quicker than grouping in the database. */
function days(?string $campaign = null, int $back = HISTORY_DAYS): array {
    $from = date('Y-m-d', strtotime('-' . ($back - 1) . ' days')); $out = []; $none = array_fill(0, 24, 0);
    $where = 'day >= ?' . ($campaign === null ? '' : ' AND campaign_id = ?'); $args = $campaign === null ? [$from] : [$from, $campaign];
    foreach (['plays' => ['hours', 'video_id'], 'scans' => ['scanHours', "''"]] as $table => [$by, $video]) {
        $s = q("SELECT campaign_id, day, hour, n, $video FROM $table WHERE $where", $args); $s->setFetchMode(PDO::FETCH_NUM);
        foreach ($s as [$c, $d, $h, $n, $v]) {
            $k = "$d/$c"; $n = (int) $n;
            $out[$k] ??= ['date' => $d, 'campaignId' => $c, 'plays' => 0, 'scans' => 0, 'videos' => [], 'adScans' => [], 'hours' => $none, 'scanHours' => $none];
            $out[$k][$table] += $n; $out[$k][$by][$h] += $n;
            if ($v !== '') $out[$k]['videos'][$v] = ($out[$k]['videos'][$v] ?? 0) + $n;
        }
    }
    // Scans of each ad. India time is 19800 seconds ahead.
    $args[0] = strtotime($from) * 1000;
    foreach (q("SELECT code_id, video_id, FLOOR((at + 19800000) / 86400000) d, COUNT(*) n FROM scan_log WHERE video_id <> '' AND at >= ?" . ($campaign === null ? '' : ' AND code_id = ?') . ' GROUP BY code_id, video_id, d', $args) as $r) {
        $k = gmdate('Y-m-d', (int) $r['d'] * 86400) . "/{$r['code_id']}";
        if (isset($out[$k])) $out[$k]['adScans'][$r['video_id']] = (int) $r['n'];
    }
    ksort($out);
    foreach ($out as &$d) { $d['videos'] = (object) $d['videos']; $d['adScans'] = (object) $d['adScans']; }
    return array_values($out);
}

function everything(int $back = HISTORY_DAYS): array { return ['tablets' => tablets(), 'areas' => areas(), 'campaigns' => array_map(campaignOut(...), q('SELECT * FROM campaigns ORDER BY created_at DESC, id')->fetchAll()), 'days' => days(null, $back), 'codes' => codes(), 'recent' => recentScans(), 'lastScans' => lastScans(), 'adScans' => adScans(), 'mapsKey' => setting('maps_key')]; }
function setting(string $name): string { return one('SELECT value FROM settings WHERE name = ?', [$name])['value'] ?? ''; }

/* ---- checking changes ---- */
/** Turns the sent fields into columns. Only fields that were sent are touched, so plays counted meanwhile are never overwritten. */
function campaignCols(array $b): array {
    $o = [];
    if (array_key_exists('name', $b)) { $n = text($b['name'], 81); if ($n === '' || mb_strlen($n) > 80) fail(422, 'Enter a campaign name of up to 80 characters.'); $o['name'] = $n; }
    if (array_key_exists('videoUrls', $b)) {
        $v = is_array($b['videoUrls']) ? array_values(array_unique(array_map(fn($u) => text($u, 2001), $b['videoUrls']))) : [];
        if (!$v || count($v) > 50) fail(422, 'Add between 1 and 50 videos.');
        foreach ($v as $u) if (!webLink($u)) fail(422, 'Every video needs a full link, starting with https://');
        $o['video_urls'] = json_encode($v, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
    if (array_key_exists('areaIds', $b)) {
        $a = is_array($b['areaIds']) ? array_values(array_unique(array_map(fn($u) => text($u, 64), $b['areaIds']))) : [];
        if (in_array('all', $a, true)) $a = ['all'];
        elseif (!$a || count($a) > 500) fail(422, 'Choose at least one area, or all tablets.');
        else { $found = (int) one('SELECT COUNT(*) n FROM areas WHERE id IN (' . implode(',', array_fill(0, count($a), '?')) . ')', $a)['n']; if ($found !== count($a)) fail(422, 'One of the chosen areas no longer exists. Refresh and choose again.'); }
        $o['area_ids'] = json_encode($a);
    }
    if (array_key_exists('checkoutUrl', $b)) { $l = text($b['checkoutUrl'], 2001); if ($l !== '' && !webLink($l)) fail(422, 'The campaign link must be a full web link, starting with https://'); $o['checkout_url'] = $l; }
    if (array_key_exists('adLinks', $b)) {
        $l = [];
        foreach (is_array($b['adLinks']) ? array_slice($b['adLinks'], 0, 50, true) : [] as $v => $u) {
            $u = text($u, 2001); if ($u === '' || !preg_match('/^v[0-9a-f]{8}$/', (string) $v)) continue;
            if (!webLink($u)) fail(422, "Every ad's QR code needs a full web link, starting with https://");
            if (str_starts_with(strtolower($u), strtolower(scanUrl('')))) fail(422, 'This QR code already belongs to Qwick Ads. Use the page it opens instead.'); // it would lead back to itself
            $l[$v] = $u;
        }
        $o['ad_links'] = json_encode((object) $l, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
    if (array_key_exists('durationUnit', $b)) { if (!in_array($b['durationUnit'], UNITS, true)) fail(422, 'Choose a duration.'); $o['duration_unit'] = $b['durationUnit']; }
    if (array_key_exists('durationValue', $b)) $o['duration_value'] = whole($b['durationValue'], 1, 1000) ?? fail(422, 'Enter a duration from 1 to 1000.');
    if (array_key_exists('targetViews', $b)) $o['target_views'] = whole($b['targetViews'], 1, NO_TARGET) ?? fail(422, 'Enter a whole number for the target.');
    if (array_key_exists('endDate', $b)) $o['end_date'] = whole($b['endDate'], 0, 9999999999999) ?? fail(422, 'The end date is not valid.');
    if (array_key_exists('isActive', $b)) $o['is_active'] = $b['isActive'] === true ? 1 : 0;
    return $o;
}
function setAreaTablets(string $area, mixed $ids, bool $replace): void {
    if (!is_array($ids)) fail(422, 'The list of tablets could not be read.');
    if ($replace) q('DELETE FROM area_tablets WHERE area_id = ?', [$area]);
    foreach (array_unique(array_map(fn($i) => text($i, 64), $ids)) as $id) q('INSERT IGNORE INTO area_tablets (area_id, tablet_id) SELECT ?, id FROM tablets WHERE id = ?', [$area, $id]);
}
/** Puts a tablet in exactly these areas. */
function setTabletAreas(string $tablet, mixed $ids): void {
    if (!is_array($ids) || count($ids) > 500) fail(422, 'Choose the areas from the list.');
    $ids = array_values(array_unique(array_map(fn($i) => text($i, 64), $ids)));
    q('DELETE FROM area_tablets WHERE tablet_id = ?', [$tablet]);
    foreach ($ids as $a) { mustExist('areas', $a); q('INSERT INTO area_tablets (area_id, tablet_id) VALUES (?, ?)', [$a, $tablet]); }
}
function areaName(mixed $v, string $self = ''): string {
    $n = text($v, 61);
    if ($n === '' || mb_strlen($n) > 60) fail(422, 'Enter an area name of up to 60 characters.');
    if (one('SELECT id FROM areas WHERE name = ? AND id <> ?', [$n, $self])) fail(409, 'Another area already has this name.');
    return $n;
}
const GONE = 'It no longer exists. Refresh to see the latest list.';
function mustExist(string $table, string $id): array { return one("SELECT * FROM $table WHERE id = ? FOR UPDATE", [$id]) ?? fail(404, GONE); }
/** The same rule the panel shows: user1 and the last admin keep their role. */
function unlock(array $t): void {
    if (strtolower($t['id']) === 'user1') fail(409, 'user1 is the protected admin.');
    if ($t['is_admin'] && !one("SELECT id FROM tablets WHERE (is_admin = 1 OR LOWER(id) = 'user1') AND id <> ? LIMIT 1", [$t['id']])) fail(409, 'This is the only admin left.');
}
/** Eight characters a person can type, without lookalikes such as 0 and O. */
function pairCode(string $id): array {
    $abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; $code = '';
    for ($i = 0; $i < 8; $i++) $code .= $abc[random_int(0, strlen($abc) - 1)];
    q('UPDATE tablets SET pair_hash = ?, pair_expires = ? WHERE id = ?', [hash('sha256', $code), now() + PAIR_MS, $id]);
    return ['code' => $code, 'expiresAt' => now() + PAIR_MS];
}

/* ---- tablets in cabs ---- */
/** FNV-1a, 32 bit. The panel and the app work out the same id from the same link. */
function videoId(string $url): string {
    $h = 0x811c9dc5;
    for ($i = 0, $n = strlen($url); $i < $n; $i++) $h = (($h ^ ord($url[$i])) * 0x01000193) & 0xffffffff;
    return sprintf('v%08x', $h);
}
function scanUrl(string $id): string { return rtrim(config()['url'], '/') . '/q/' . rawurlencode($id); }
/** Campaigns that play right now, in order. */
function running(): array { return q('SELECT * FROM campaigns WHERE is_active = 1 AND (end_date = 0 OR end_date > ?) AND (target_views = 0 OR target_views >= ? OR total_views < target_views) ORDER BY start_date, id', [now(), NO_TARGET])->fetchAll(); }
/** What this tablet should play right now, in order. Anything not in here must be deleted from the tablet. */
function playlist(string $tablet): array {
    $mine = array_column(q('SELECT area_id FROM area_tablets WHERE tablet_id = ?', [$tablet])->fetchAll(), 'area_id'); $list = [];
    foreach (running() as $r) {
        $c = campaignOut($r);
        if ($c['areaIds'] !== ['all'] && !array_intersect($c['areaIds'], $mine)) continue;
        $links = (array) $c['adLinks']; $code = scanUrl($c['id']);
        $videos = array_map(fn($u) => ['id' => $v = videoId($u), 'url' => $u, 'scanUrl' => ($links[$v] ?? $c['checkoutUrl']) === '' ? null : $code], $c['videoUrls']);
        // App 2.0.0 reads only the campaign's address, so there it is given when every ad's code leads somewhere.
        $list[] = ['campaignId' => $c['id'], 'name' => $c['name'], 'endsAt' => $c['endDate'], 'scanUrl' => in_array(null, array_column($videos, 'scanUrl'), true) ? null : $code, 'videos' => $videos];
    }
    return $list;
}

/* ---- when each ad reached each tablet ---- */
/**
 * Notes the moment an ad was first meant for a tablet, whatever the cause: a new campaign or ad, another area, a restart after a pause.
 * An ad that no longer belongs there is marked, and starts afresh when it comes back. Without a tablet it looks at all connected ones.
 */
function assignAds(?string $tablet = null): void {
    // The first time ever, ads are already playing. When those were added for each tablet is not known.
    $new = one("SELECT value FROM settings WHERE name = 'ad_times'") === null; if ($new) $tablet = null;
    $and = $tablet === null ? '' : ' AND tablet_id = ?'; $args = $tablet === null ? [] : [$tablet]; $areas = $want = $have = [];
    foreach (q("SELECT area_id, tablet_id FROM area_tablets WHERE 1 = 1$and", $args) as $r) $areas[$r['tablet_id']][] = $r['area_id'];
    $ads = array_map(fn($r) => [$r['id'], json_decode($r['area_ids'], true) ?: ['all'], array_map(videoId(...), json_decode($r['video_urls'], true) ?: [])], running());
    foreach ($tablet === null ? array_column(q('SELECT id FROM tablets WHERE key_hash IS NOT NULL')->fetchAll(), 'id') : [$tablet] as $t)
        foreach ($ads as [$c, $in, $videos]) if ($in === ['all'] || array_intersect($in, $areas[$t] ?? [])) foreach ($videos as $v) $want["$t/$c/$v"] = [$t, $c, $v];
    foreach (q("SELECT tablet_id, campaign_id, video_id, gone FROM ad_times WHERE 1 = 1$and", $args) as $r) $have["{$r['tablet_id']}/{$r['campaign_id']}/{$r['video_id']}"] = [$r['tablet_id'], $r['campaign_id'], $r['video_id'], (int) $r['gone']];
    $add = array_filter($want, fn($k) => !isset($have[$k]) || $have[$k][3], ARRAY_FILTER_USE_KEY); $end = array_filter($have, fn($r, $k) => !$r[3] && !isset($want[$k]), ARRAY_FILTER_USE_BOTH);
    if (!$add && !$end && !$new) return;
    ksort($add); ksort($end); $at = $new ? 0 : now(); // always the same order, so two requests do not block each other
    atomic(function () use ($add, $end, $at, $new) {
        foreach (array_chunk($add, 300) as $rows) {
            q('DELETE FROM ad_times WHERE gone = 1 AND (tablet_id, campaign_id, video_id) IN (' . implode(', ', array_fill(0, count($rows), '(?, ?, ?)')) . ')', array_merge(...$rows));
            q('INSERT IGNORE INTO ad_times (tablet_id, campaign_id, video_id, sent_at) VALUES ' . implode(', ', array_fill(0, count($rows), '(?, ?, ?, ?)')), array_merge(...array_map(fn($r) => [...$r, $at], $rows)));
        }
        foreach (array_chunk($end, 300) as $rows) q('UPDATE ad_times SET gone = 1 WHERE (tablet_id, campaign_id, video_id) IN (' . implode(', ', array_fill(0, count($rows), '(?, ?, ?)')) . ')', array_merge(...array_map(fn($r) => [$r[0], $r[1], $r[2]], $rows)));
        if ($new) q("INSERT IGNORE INTO settings (name, value) VALUES ('ad_times', '1')");
    });
}
/** Times are never the reason that a save or a sync fails. */
function safely(callable $f): void { try { $f(); } catch (Throwable $e) { error_log('Qwick Ads times: ' . $e->getMessage()); } }
/** What the app says about each ad: when its download was complete, when it was first on the screen, and what went wrong. */
function saveAdTimes(array $tablet, array $b): void {
    $ads = is_array($b['ads'] ?? null) ? array_slice($b['ads'], 0, 500) : []; if (!$ads) return;
    $net = is_string($b['status']['network'] ?? null) ? text($b['status']['network'], 20) : ''; $now = now(); $have = [];
    foreach (q('SELECT * FROM ad_times WHERE tablet_id = ? AND gone = 0 AND sent_at > 0', [$tablet['id']]) as $r) $have["{$r['campaign_id']}/{$r['video_id']}"] = $r;
    foreach ($ads as $a) {
        if (!is_array($a) || !is_string($a['campaignId'] ?? null) || !is_string($a['videoId'] ?? null) || !($r = $have["{$a['campaignId']}/{$a['videoId']}"] ?? null)) continue;
        // Each step is at or after the one before it, whatever the tablet's clock says.
        $from = max((int) $r['sent_at'], (int) $r['seen_at']); $t = [];
        foreach (['startedAt', 'gotAt', 'shownAt'] as $k) { $x = whole($a[$k] ?? null, 1, 9999999999999); $t[$k] = $x === null ? 0 : ($from = min($now, max($from, $x))); }
        $problem = in_array($a['problem'] ?? '', ['OFFLINE', 'NOT_VIDEO', 'NO_SPACE', 'HTTP', 'PLAY'], true) ? $a['problem'] : '';
        q('UPDATE ad_times SET started_at = ?, got_at = ?, shown_at = ?, bytes = ?, tries = ?, problem = ?, failing = ?, busy = ?, known = ?, network = ? WHERE tablet_id = ? AND campaign_id = ? AND video_id = ?', [
            $t['startedAt'], $t['gotAt'], $t['shownAt'], whole($a['bytes'] ?? null, 0, 100000000000) ?? 0, whole($a['tries'] ?? null, 0, 1000000) ?? 0, $problem, ($a['failing'] ?? null) === true && $problem !== '' ? 1 : 0, ($a['busy'] ?? null) === true ? 1 : 0, ($a['before'] ?? null) === true ? 0 : 1,
            (int) $r['got_at'] > 0 ? $r['network'] : $net, $r['tablet_id'], $r['campaign_id'], $r['video_id']]);
    }
}
/** The tablet has just been given its list. $tablet still holds when it was last heard from before that. */
function adsSeen(array $tablet): void {
    if (one('SELECT 1 FROM ad_times WHERE tablet_id = ? AND gone = 0 AND seen_at = 0 AND sent_at > 0 LIMIT 1', [$tablet['id']])) q('UPDATE ad_times SET seen_at = ?, last_at = ? WHERE tablet_id = ? AND gone = 0 AND seen_at = 0 AND sent_at > 0', [now(), (int) $tablet['last_seen_at'], $tablet['id']]);
}
function adTimes(string $by, string $id): array {
    return ['now' => now(), 'rows' => array_map(fn($r) => ['tabletId' => $r['tablet_id'], 'campaignId' => $r['campaign_id'], 'videoId' => $r['video_id'], 'gone' => (bool) $r['gone'], 'sentAt' => (int) $r['sent_at'], 'lastAt' => (int) $r['last_at'], 'seenAt' => (int) $r['seen_at'],
        'startedAt' => (int) $r['started_at'], 'gotAt' => (int) $r['got_at'], 'shownAt' => (int) $r['shown_at'], 'bytes' => (int) $r['bytes'], 'tries' => (int) $r['tries'], 'network' => $r['network'], 'problem' => $r['problem'], 'failing' => (bool) $r['failing'], 'busy' => (bool) $r['busy'], 'known' => (bool) $r['known']],
        q('SELECT * FROM ad_times WHERE ' . ($by === 'tablet' ? 'tablet_id = ? AND gone = 0' : 'campaign_id = ?') . ' ORDER BY sent_at DESC, tablet_id, campaign_id, video_id LIMIT 5000', [$id])->fetchAll())];
}
function tabletFromKey(): array {
    $k = $_SERVER['HTTP_X_TABLET_KEY'] ?? '';
    return ($k !== '' ? one('SELECT * FROM tablets WHERE key_hash = ?', [hash('sha256', $k)]) : null) ?? fail(401, 'This tablet is not paired. Ask for a new pairing code.');
}
function statusCols(mixed $s): array {
    $o = ['last_seen_at' => now()];
    if (!is_array($s)) return $o;
    foreach (['model' => ['model', 80], 'androidVersion' => ['android_version', 20], 'appVersion' => ['app_version', 20], 'network' => ['network', 20]] as $k => [$col, $max]) if (is_string($s[$k] ?? null)) $o[$col] = text($s[$k], $max);
    if (isset($s['battery']) && is_numeric($s['battery']) && $s['battery'] >= 0 && $s['battery'] <= 100) $o['battery'] = (int) round((float) $s['battery']);
    if (array_key_exists('charging', $s)) $o['charging'] = $s['charging'] === true ? 1 : 0;
    $lat = $s['lat'] ?? null; $lng = $s['lng'] ?? null;
    if ((is_float($lat) || is_int($lat)) && (is_float($lng) || is_int($lng)) && abs($lat) <= 90 && abs($lng) <= 180 && ($lat != 0 || $lng != 0)) {
        $at = whole($s['locationAt'] ?? null, 1, now() + 300000) ?? now();
        $m = $s['accuracy'] ?? null;
        $o += ['lat' => $lat, 'lng' => $lng, 'location_at' => min($at, now()), 'accuracy' => (is_int($m) || is_float($m)) && $m > 0 ? (int) min(1000000, ceil($m)) : null];
    }
    // The PIN staff type on the tablet, so an admin can look up a forgotten one. Only the signed-in panel gets it.
    if (is_string($s['pin'] ?? null) && preg_match('/^\d{4}$/D', $s['pin'])) $o['pin'] = $s['pin'];
    // Why there is no exact position. Apps before 2.1.1 do not say.
    if (is_string($s['locationState'] ?? null)) $o['location_state'] = in_array($s['locationState'], ['denied', 'off', 'rough', 'searching', 'ok'], true) ? $s['locationState'] : '';
    return $o;
}
function update(string $table, array $cols, string $id): void {
    if ($cols) q("UPDATE $table SET " . implode(', ', array_map(fn($c) => "$c = ?", array_keys($cols))) . ' WHERE id = ?', [...array_values($cols), $id]);
}
/** Adds a batch of plays once. The same batch sent again, after a lost reply, changes nothing. */
function addPlays(string $tablet, array $b): int {
    $plays = $b['plays'] ?? [];
    if (!is_array($plays) || !$plays) return 0;
    $batch = text($b['batchId'] ?? '', 64);
    if ($batch === '') fail(422, 'Plays need a batchId, so they are never counted twice.');
    if (count($plays) > 5000) fail(422, 'Send at most 5000 plays at once.');
    if (!q('INSERT IGNORE INTO batches (tablet_id, batch_id, at) VALUES (?, ?, ?)', [$tablet, $batch, now()])->rowCount()) return 0;
    $known = array_flip(array_column(q('SELECT id FROM campaigns')->fetchAll(), 'id')); $rows = $totals = $perDay = [];
    foreach ($plays as $p) {
        if (!is_array($p)) continue;
        $c = text($p['campaignId'] ?? '', 64); $n = whole($p['count'] ?? 1, 1, 10000);
        if ($n === null || !isset($known[$c])) continue;
        $at = whole($p['at'] ?? null, now() - HISTORY_DAYS * 86400000, now() + 300000) ?? now(); $at = intdiv(min($at, now()), 1000);
        $v = preg_match('/^v[0-9a-f]{8}$/', (string) (is_string($p['videoId'] ?? null) ? $p['videoId'] : '')) ? $p['videoId'] : '';
        $k = implode('|', [$c, date('Y-m-d|G', $at), $v]);
        $rows[$k] = ($rows[$k] ?? 0) + $n; $totals[$c] = ($totals[$c] ?? 0) + $n; $d = date('Y-m-d', $at); $perDay[$d] = ($perDay[$d] ?? 0) + $n;
    }
    ksort($totals); ksort($rows); // always the same order, so two tablets do not block each other
    foreach ($totals as $c => $n) q('UPDATE campaigns SET total_views = total_views + ? WHERE id = ?', [$n, (string) $c]);
    foreach ($rows as $k => $n) { [$c, $d, $h, $v] = explode('|', (string) $k); q('INSERT INTO plays (campaign_id, day, hour, video_id, n) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE n = n + VALUES(n)', [$c, $d, (int) $h, $v, $n]); }
    if ($perDay) {
        ksort($perDay); $d = array_key_last($perDay);
        q('UPDATE tablets SET today_views = IF(last_view_date = ?, today_views + ?, IF(last_view_date < ?, ?, today_views)), last_view_date = GREATEST(last_view_date, ?) WHERE id = ?', [$d, $perDay[$d], $d, $perDay[$d], $d, $tablet]);
    }
    return array_sum($rows);
}
function tidy(): void {
    if (random_int(1, 200) !== 1) return;
    q('DELETE FROM batches WHERE at < ?', [now() - 100 * 86400000]); q('DELETE FROM sessions WHERE expires_at < ?', [now()]); q('DELETE FROM attempts WHERE at < ?', [now() - 86400000]); q('DELETE FROM scan_log WHERE at < ?', [now() - 400 * 86400000]);
}

/* ---- QR codes and scans ---- */
const CODE_KINDS = ['link', 'whatsapp', 'call', 'map', 'text'];
function codes(): array {
    return array_map(fn($c) => ['id' => $c['id'], 'name' => $c['name'], 'kind' => $c['kind'], 'fields' => (object) (json_decode($c['fields'], true) ?: []), 'target' => $c['target'], 'createdAt' => (int) $c['created_at'], 'scans' => (int) $c['scans']],
        q('SELECT * FROM codes ORDER BY created_at DESC, id')->fetchAll());
}
/** The newest scans of campaign codes and other codes together. */
function recentScans(): array { return array_map(fn($s) => ['id' => (int) $s['id'], 'codeId' => $s['code_id'], 'at' => (int) $s['at'], 'device' => $s['device'], 'videoId' => $s['video_id'], 'tabletId' => $s['tablet_id']], q('SELECT * FROM scan_log ORDER BY at DESC, id DESC LIMIT 50')->fetchAll()); }
/** Time of the last scan of each code or campaign, and of each ad as "campaign/ad". */
function lastScans(): object {
    $o = [];
    foreach (q('SELECT code_id, video_id, MAX(at) at FROM scan_log GROUP BY code_id, video_id') as $r) {
        $o[$r['code_id']] = max($o[$r['code_id']] ?? 0, (int) $r['at']);
        if ($r['video_id'] !== '') $o["{$r['code_id']}/{$r['video_id']}"] = (int) $r['at'];
    }
    return (object) $o;
}
/** Scans of each ad: campaign id, then video id, then the count. Codes on paper name no ad, so these can add up to less than the campaign's scans. */
function adScans(?string $campaign = null): object {
    $o = [];
    foreach (q("SELECT code_id, video_id, COUNT(*) n FROM scan_log WHERE video_id <> ''" . ($campaign === null ? '' : ' AND code_id = ?') . ' GROUP BY code_id, video_id', $campaign === null ? [] : [$campaign]) as $r) $o[$r['code_id']][$r['video_id']] = (int) $r['n'];
    return (object) $o;
}
/** Checks a whole code. The panel always sends every field of it. */
function codeCols(array $b): array {
    $name = text($b['name'] ?? '', 81); $kind = text($b['kind'] ?? '', 10); $target = text($b['target'] ?? '', 2001); $fields = [];
    if ($name === '' || mb_strlen($name) > 80) fail(422, 'Enter a name of up to 80 characters.');
    if (!in_array($kind, CODE_KINDS, true)) fail(422, 'Choose what the code should open.');
    $good = match ($kind) { 'call' => (bool) preg_match('/^tel:\+\d{10,15}$/', $target), 'text' => $target !== '' && mb_strlen($target) <= 300, default => webLink($target) };
    if (!$good) fail(422, 'The details of this code are not complete.');
    foreach (is_array($b['fields'] ?? null) ? array_slice($b['fields'], 0, 8) : [] as $k => $v) $fields[text((string) $k, 20)] = text($v, 2000);
    return ['name' => $name, 'kind' => $kind, 'target' => $target, 'fields' => json_encode((object) $fields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)];
}
/** A short id keeps the printed code coarse, so it scans from further away. */
function newCodeId(): string {
    $abc = 'abcdefghjkmnpqrstuvwxyz23456789';
    do { $id = ''; for ($i = 0; $i < 8; $i++) $id .= $abc[random_int(0, 30)]; } while (one('SELECT id FROM codes WHERE id = ? UNION SELECT id FROM campaigns WHERE id = ?', [$id, $id]));
    return $id;
}
/** The ad named in a scanned code, or nothing. */
function scannedAd(): string { return is_string($_GET['a'] ?? null) && preg_match('/^v[0-9a-f]{8}$/', $_GET['a']) ? $_GET['a'] : ''; }
/** What a scanned code opens, or null when it is not in use. */
function scanTarget(string $id): ?array {
    $c = one('SELECT name, checkout_url, ad_links FROM campaigns WHERE id = ?', [$id]);
    if ($c) { $u = adLinks($c)[scannedAd()] ?? $c['checkout_url']; return webLink($u) ? ['url' => $u, 'kind' => 'campaign', 'name' => $c['name']] : null; }
    $c = one('SELECT name, kind, target FROM codes WHERE id = ?', [$id]);
    return $c ? ['url' => $c['target'], 'kind' => $c['kind'], 'name' => $c['name']] : null;
}
/** Counts one scan and gives what it opens. Only the time and the kind of phone are kept, nothing about the person. */
function countScan(string $id): ?array {
    $t = scanTarget($id); $ua = $_SERVER['HTTP_USER_AGENT'] ?? 'bot';
    if (!$t) return null;
    // Link previews in chat apps open the address too, and browsers may load it early. Only people are counted.
    if (preg_match('/bot|crawl|spider|preview|facebookexternalhit|whatsapp\/|slurp|curl|wget|python-requests/i', $ua) || str_contains(strtolower($_SERVER['HTTP_SEC_PURPOSE'] ?? ''), 'prefetch')) return $t;
    $device = preg_match('/iPhone|iPod/', $ua) ? 'iPhone' : (str_contains($ua, 'iPad') ? 'iPad' : (str_contains($ua, 'Android') ? 'Android' : 'Computer'));
    // A code on a tablet's screen also says which ad was showing and where. Anything else in the address is ignored.
    $ad = scannedAd(); $tablet = is_string($_GET['t'] ?? null) && validId($_GET['t']) && one('SELECT id FROM tablets WHERE id = ?', [$_GET['t']]) ? $_GET['t'] : '';
    try {
        atomic(function () use ($id, $t, $device, $ad, $tablet) {
            if ($t['kind'] === 'campaign') q('INSERT INTO scans (campaign_id, day, hour, n) VALUES (?, ?, ?, 1) ON DUPLICATE KEY UPDATE n = n + 1', [$id, date('Y-m-d'), (int) date('G')]);
            else q('UPDATE codes SET scans = scans + 1 WHERE id = ?', [$id]);
            q('INSERT INTO scan_log (code_id, at, device, video_id, tablet_id) VALUES (?, ?, ?, ?, ?)', [$id, now(), $device, $t['kind'] === 'campaign' ? $ad : '', $tablet]);
        });
    } catch (PDOException $e) { error_log('Qwick Ads scan: ' . $e->getMessage()); /* the person still reaches the page */ }
    return $t;
}

/* ---- routes ---- */
function route(string $m, string $path): mixed {
    $p = array_map('rawurldecode', explode('/', trim($path, '/'))); $id = $p[1] ?? ''; $r = "$m " . $p[0] . (count($p) > 1 ? '/*' : '') . (isset($p[2]) ? '/' . $p[2] : '');
    if (count($p) > 3) fail(404, 'There is nothing at this address.');
    switch ($r) {
        case 'GET health': db(); return ['ok' => true];

        /* signing in */
        case 'GET session':
            $me = currentAdmin(); // with ?data=1 a signed-in panel gets everything in one trip
            return ['email' => $me['email'] ?? null, 'needsSetup' => !$me && !one('SELECT id FROM admins LIMIT 1'), 'data' => $me && isset($_GET['data']) ? everything() : null];
        case 'POST setup':
            fromPanel(); $key = (string) (config()['setup_code'] ?? ''); $who = guard('setup|' . ip(), 5);
            if ($key === '' || !is_string(body()['code'] ?? null) || !hash_equals($key, strtoupper(trim(body()['code'])))) { missed($who); fail(403, 'The setup code is not correct.'); }
            $e = email(body()['email'] ?? ''); $h = newPassword(body()['password'] ?? '');
            $new = atomic(function () use ($e, $h) {
                if (one('SELECT id FROM admins LIMIT 1 FOR UPDATE')) fail(409, 'The first admin already exists. Sign in instead.');
                q('INSERT INTO admins (email, password_hash, created_at) VALUES (?, ?, ?)', [$e, $h, now()]);
                return (int) db()->lastInsertId();
            });
            startSession($new); return ['email' => $e];
        case 'POST login':
            fromPanel(); $e = mb_strtolower(text(body()['email'] ?? '', 190)); $pw = body()['password'] ?? '';
            $a = guard("login|$e|" . ip(), 5); $b = guard('login|' . ip(), 50);
            $u = one('SELECT id, email, password_hash FROM admins WHERE email = ?', [$e]);
            // A made-up hash keeps the answer equally slow for unknown emails.
            $ok = password_verify(is_string($pw) ? $pw : '', $u['password_hash'] ?? '$2y$11$JwRGc89oyqqsvssGMJI57uW/WrO63Q0aSZ2xuSupQ2B/wwqIO3ndi');
            if (!$u || !$ok) { missed($a, $b); fail(401, 'Email or password is incorrect.'); }
            q('DELETE FROM attempts WHERE who = ?', [$a]); startSession((int) $u['id']); return ['email' => $u['email']];
        case 'POST logout': fromPanel(); if ($s = currentAdmin()) q('DELETE FROM sessions WHERE token_hash = ?', [$s['token_hash']]); putCookie('', 1); return null;
        case 'GET admins': admin(); return q('SELECT id, email, created_at AS createdAt FROM admins ORDER BY created_at')->fetchAll();
        case 'POST admins':
            admin(); $e = email(body()['email'] ?? ''); $h = newPassword(body()['password'] ?? '');
            if (one('SELECT id FROM admins WHERE email = ?', [$e])) fail(409, 'This email already has an account.');
            q('INSERT INTO admins (email, password_hash, created_at) VALUES (?, ?, ?)', [$e, $h, now()]); return null;
        case 'DELETE admins/*':
            $me = admin(); if ((int) $id === (int) $me['id']) fail(409, 'You cannot remove your own account.');
            if (!q('DELETE FROM admins WHERE id = ?', [(int) $id])->rowCount()) fail(404, GONE); return null;
        case 'POST password':
            $me = admin(); $who = guard("password|{$me['id']}", 5);
            if (!is_string(body()['current'] ?? null) || !password_verify(body()['current'], $me['password_hash'])) { missed($who); fail(403, 'Your current password is not correct.'); }
            q('UPDATE admins SET password_hash = ? WHERE id = ?', [newPassword(body()['next'] ?? ''), $me['id']]);
            q('DELETE FROM sessions WHERE admin_id = ? AND token_hash <> ?', [$me['id'], $me['token_hash']]); return null; // other devices must sign in again

        /* the panel */
        case 'GET data': admin(); return everything(isset($_GET['recent']) ? 2 : HISTORY_DAYS); // after a save the panel only needs the latest days
        case 'GET tablets': admin(); return tablets();
        case 'GET arrivals/*': admin(); if (!in_array($id, ['tablet', 'campaign'], true)) fail(404, 'There is nothing at this address.'); return adTimes($id, text($_GET['id'] ?? '', 64));
        case 'POST settings':
            admin(); $k = text(body()['mapsKey'] ?? '', 200);
            if ($k !== '' && !preg_match('/^[A-Za-z0-9_-]{30,80}$/', $k)) fail(422, 'This does not look like a Google Maps key. It is about 39 letters and numbers and starts with AIza.');
            q("INSERT INTO settings (name, value) VALUES ('maps_key', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [$k]); return null;
        case 'POST campaigns':
            admin(); $b = body(); $new = newId($b['id'] ?? '');
            foreach (['name', 'videoUrls', 'areaIds', 'durationValue', 'durationUnit', 'endDate', 'targetViews'] as $k) if (!array_key_exists($k, $b)) fail(422, 'Some details of the campaign are missing.');
            $c = campaignCols($b) + ['id' => $new, 'created_at' => now(), 'start_date' => now()];
            if ($c['end_date'] <= now()) fail(422, 'The campaign would end in the past.');
            q('INSERT INTO campaigns (' . implode(', ', array_keys($c)) . ') VALUES (' . implode(', ', array_fill(0, count($c), '?')) . ')', array_values($c)); return null;
        case 'PATCH campaigns/*': admin(); atomic(function () use ($id) { mustExist('campaigns', $id); update('campaigns', campaignCols(body()), $id); }); return null;
        case 'DELETE campaigns/*': admin(); if (!q('DELETE FROM campaigns WHERE id = ?', [$id])->rowCount()) fail(404, GONE); q('DELETE FROM scan_log WHERE code_id = ?', [$id]); return null;
        case 'POST codes': admin(); $c = codeCols(body()) + ['id' => newCodeId(), 'created_at' => now()]; q('INSERT INTO codes (' . implode(', ', array_keys($c)) . ') VALUES (?, ?, ?, ?, ?, ?)', array_values($c)); return $c['id'];
        case 'PATCH codes/*': admin(); atomic(function () use ($id) { mustExist('codes', $id); update('codes', codeCols(body()), $id); }); return null;
        case 'DELETE codes/*': admin(); if (!q('DELETE FROM codes WHERE id = ?', [$id])->rowCount()) fail(404, GONE); q('DELETE FROM scan_log WHERE code_id = ?', [$id]); return null;
        case 'POST areas':
            admin(); atomic(function () { $new = newId(body()['id'] ?? ''); if ($new === 'all') fail(422, 'The record has no valid id.'); q('INSERT INTO areas (id, name, created_at) VALUES (?, ?, ?)', [$new, areaName(body()['name'] ?? ''), now()]); setAreaTablets($new, body()['devices'] ?? [], false); }); return null;
        case 'PATCH areas/*':
            admin(); atomic(function () use ($id) { mustExist('areas', $id); if (array_key_exists('name', body())) q('UPDATE areas SET name = ? WHERE id = ?', [areaName(body()['name'], $id), $id]); if (array_key_exists('devices', body())) setAreaTablets($id, body()['devices'], true); }); return null;
        case 'POST areas/*/tablets': admin(); atomic(function () use ($id) { mustExist('areas', $id); setAreaTablets($id, body()['ids'] ?? null, false); }); return null;
        case 'DELETE areas/*':
            admin(); atomic(function () use ($id) {
                mustExist('areas', $id);
                foreach (q('SELECT name, area_ids FROM campaigns') as $c) if (in_array($id, json_decode($c['area_ids'], true) ?: [], true)) fail(409, "This area is used by {$c['name']}. Remove it there first.");
                q('DELETE FROM areas WHERE id = ?', [$id]);
            }); return null;
        case 'POST tablets':
            admin(); $new = text(body()['id'] ?? '', 65);
            if (!validId($new)) fail(422, 'Use letters, numbers, dots, dashes or underscores, without spaces.');
            return atomic(function () use ($new) { if (one('SELECT id FROM tablets WHERE id = ?', [$new])) fail(409, 'A tablet with this name already exists.'); q('INSERT INTO tablets (id, created_at) VALUES (?, ?)', [$new, now()]); setTabletAreas($new, body()['areaIds'] ?? []); return pairCode($new); });
        case 'POST tablets/*/code': admin(); return atomic(function () use ($id) { mustExist('tablets', $id); return pairCode($id); });
        case 'POST tablets/*/areas': admin(); atomic(function () use ($id) { mustExist('tablets', $id); setTabletAreas($id, body()['areaIds'] ?? null); }); return null;
        case 'PATCH tablets/*':
            admin(); atomic(function () use ($id) { $t = mustExist('tablets', $id); $on = (body()['isAdmin'] ?? null) === true; if (!$on) unlock($t); q('UPDATE tablets SET is_admin = ? WHERE id = ?', [$on ? 1 : 0, $id]); }); return null;
        case 'DELETE tablets/*': admin(); atomic(function () use ($id) { unlock(mustExist('tablets', $id)); q('DELETE FROM tablets WHERE id = ?', [$id]); }); return null;

        /* open to clients who have the link: no exact positions, batteries or other campaigns */
        case 'GET report/*':
            $row = one('SELECT * FROM campaigns WHERE id = ?', [$id]) ?? fail(404, 'Report not found.'); $c = campaignOut($row); $all = $c['areaIds'] === ['all'];
            $areas = $all ? [] : array_values(array_filter(areas(), fn($a) => in_array($a['id'], $c['areaIds'], true))); $mine = array_merge([], ...array_column($areas, 'devices'));
            $devices = array_values(array_filter(tablets(), fn($t) => $all || in_array($t['id'], $mine, true)));
            return ['campaign' => $c, 'areas' => $areas, 'days' => days($id), 'mapsKey' => setting('maps_key'), 'adScans' => adScans($id)->{$id} ?? (object) [], 'devices' => array_map(fn($t) => ['id' => $t['id'], 'model' => $t['model'], 'lastSeenAt' => $t['lastSeenAt'], 'locationAt' => $t['locationAt'], 'lat' => $t['lat'] === null ? null : round($t['lat'], 2), 'lng' => $t['lng'] === null ? null : round($t['lng'], 2)], $devices)];
        case 'POST scan/*': return countScan($id) ?? ['url' => null];

        /* the app on the tablet */
        case 'POST tablet/*' . (isset($p[2]) ? '/' . $p[2] : ''):
            if ($id === 'pair') {
                $t = text(body()['id'] ?? '', 64); $who = guard('pair|' . ip(), 20); $one = guard("pair|$t", 10); $code = strtoupper(preg_replace('/[\s-]/', '', (string) (is_string(body()['code'] ?? null) ? body()['code'] : '')));
                $row = one('SELECT id, pair_hash FROM tablets WHERE id = ? AND pair_expires > ? AND pair_hash IS NOT NULL', [$t, now()]);
                if (!$row || !hash_equals($row['pair_hash'], hash('sha256', $code))) { missed($who, $one); fail(403, 'The tablet name or pairing code is not correct, or the code has expired.'); }
                $key = bin2hex(random_bytes(32));
                q('UPDATE tablets SET key_hash = ?, pair_hash = NULL, pair_expires = 0 WHERE id = ?', [hash('sha256', $key), $row['id']]);
                update('tablets', statusCols(body()['status'] ?? null) + ['pin' => ''], $row['id']); // a new connection has its own PIN
                safely(function () use ($row) { q('DELETE FROM ad_times WHERE tablet_id = ? AND gone = 0', [$row['id']]); assignAds($row['id']); }); // the wait starts when the tablet is connected
                return ['tabletId' => $row['id'], 'key' => $key];
            }
            if ($id === 'sync') {
                $t = tabletFromKey();
                $added = atomic(function () use ($t) { $n = addPlays($t['id'], body()); update('tablets', statusCols(body()['status'] ?? null), $t['id']); return $n; });
                safely(fn() => saveAdTimes($t, body()));
                tidy(); $list = playlist($t['id']); safely(function () use ($t) { assignAds($t['id']); adsSeen($t); }); $v = substr(sha1(json_encode($list)), 0, 16); $many = (int) one('SELECT COUNT(*) AS n FROM tablets')['n'];
                return ['now' => now(), 'counted' => $added, 'version' => $v, 'playlist' => (body()['version'] ?? '') === $v ? null : $list, 'nextSyncSeconds' => $many <= 200 ? 120 : 300,
                    'playsSeconds' => $many <= 50 ? 20 : ($many <= 200 ? 45 : 120)]; // a large fleet calls less often, so the server stays quick
            }
    }
    fail(404, 'There is nothing at this address.');
}

function send(int $status, mixed $data): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store'); header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
}
/**
 * Tablets look at this small file every few seconds, and sync at once when it has changed.
 * The web server hands it out by itself, so the looking costs no PHP and no database. Without it they still sync every two minutes.
 */
function pulse(): void {
    $f = dirname(__DIR__) . '/pulse.txt'; $new = "$f." . bin2hex(random_bytes(4));
    if (@file_put_contents($new, bin2hex(random_bytes(8))) === false || !@rename($new, $f)) { @unlink($new); error_log('Qwick Ads: pulse.txt could not be written'); }
}
header_remove('X-Powered-By');
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
try {
    if (preg_match('#^/q/([^/]+)/?$#', $path, $m)) {
        // A scanned code: count it and go straight to the brand's page. A phone number or a text has no page of its own, so the panel's page shows it and counts it.
        $id = rawurldecode($m[1]); $t = $_SERVER['REQUEST_METHOD'] === 'GET' ? scanTarget($id) : null; $page = $t !== null && !webLink($t['url']);
        header('Cache-Control: no-store');
        if ($t !== null && !$page) { countScan($id); header('Location: ' . $t['url'], true, 302); exit; }
        http_response_code($page ? 200 : 404); header('Content-Type: text/html; charset=utf-8'); readfile(dirname(__DIR__) . '/index.html'); exit; // the panel shows "no longer in use"
    }
    $r = route($_SERVER['REQUEST_METHOD'], preg_replace('#^/api#', '', $path));
    if ($_SERVER['REQUEST_METHOD'] !== 'GET' && preg_match('#^/api/(campaigns|areas|tablets)(/|$)#', $path)) { safely(fn() => assignAds()); pulse(); } // after the change is stored, never before
    // A save from the panel brings the new data back with it, so every page can show it without asking again.
    if (isset($_GET['fresh']) && $_SERVER['REQUEST_METHOD'] !== 'GET' && currentAdmin()) $r = ['value' => $r, 'data' => everything(2)];
    send(200, $r);
} catch (Fail $e) {
    send($e->status, ['error' => $e->getMessage()]);
} catch (PDOException $e) {
    error_log('Qwick Ads database: ' . $e->getMessage());
    $code = $e->errorInfo[1] ?? 0;
    if ($code === 1062) send(409, ['error' => 'This already exists. Refresh to see the latest list.']); else send(503, ['error' => 'The database cannot be reached right now. Try again in a minute.']);
} catch (Throwable $e) {
    error_log('Qwick Ads: ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    send(500, ['error' => 'Something went wrong on the server. Try again.']);
}
