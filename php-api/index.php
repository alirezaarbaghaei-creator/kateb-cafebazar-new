<?php
/**
 * Kateb JSON API — single-entry PHP backend
 *
 * Upload this entire `php-api/` folder to your hosting (e.g. inside public_html/api/).
 * The frontend talks to this file via POST with a JSON body: { "action": "...", ...params }
 *
 * On first run it automatically creates all required MySQL tables.
 */

error_reporting(E_ALL & ~E_DEPRECATED & ~E_NOTICE);
ini_set('display_errors', '0');
date_default_timezone_set('Asia/Tehran');
set_time_limit(120);
ini_set('max_execution_time', '120');

// ─── CORS ─────────────────────────────────────────────────────
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Client-Info, Apikey');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// ─── Config ───────────────────────────────────────────────────
$config = require __DIR__ . '/config.php';

// ─── Database ─────────────────────────────────────────────────
function db(): PDO {
    global $config;
    static $pdo = null;
    if ($pdo !== null) return $pdo;
    $dsn = "mysql:host={$config['db_host']};dbname={$config['db_name']};charset={$config['db_charset']}";
    try {
        $pdo = new PDO($dsn, $config['db_user'], $config['db_pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (PDOException $e) {
        json_error('خطا در اتصال به دیتابیس', 500);
    }
    return $pdo;
}

// ─── Helpers ──────────────────────────────────────────────────
function json_out($data, int $status = 200): void {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_error(string $msg, int $status = 400): void {
    json_out(['error' => $msg], $status);
}

function body(): array {
    static $b = null;
    if ($b === null) {
        $raw = file_get_contents('php://input');
        $b = json_decode($raw, true) ?? [];
    }
    return $b;
}

function action(): string {
    // The frontend sends action inside the JSON body for most calls.
    $a = body()['action'] ?? '';
    if ($a) return $a;
    // For ai_proxy the action comes as a query param.
    return $_GET['action'] ?? '';
}

function gen_uuid(): string {
    $data = random_bytes(16);
    $data[6] = chr(ord($data[6]) & 0x0f | 0x40);
    $data[8] = chr(ord($data[8]) & 0x3f | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
}

function gen_token(): string {
    return bin2hex(random_bytes(32));
}

function gen_otp(): string {
    return str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
}

function hash_password(string $pw): string {
    return hash('sha256', $pw);
}

function get_auth_token(): ?string {
    $h = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/^Bearer\s+(.+)$/i', $h, $m)) return trim($m[1]);
    return null;
}

function now_iso(): string {
    return date('Y-m-d H:i:s');
}

// ─── Table Auto-Creation ──────────────────────────────────────
function init_tables(): void {
    $pdo = db();
    $ddl = [
        "CREATE TABLE IF NOT EXISTS kateb_users (
            id CHAR(36) PRIMARY KEY,
            phone VARCHAR(20) UNIQUE NOT NULL,
            full_name TEXT DEFAULT '',
            password_hash TEXT NULL,
            is_admin TINYINT(1) DEFAULT 0,
            coins INT DEFAULT 10,
            plan_type VARCHAR(20) DEFAULT 'free',
            ai_assistant_usage_this_month INT DEFAULT 0,
            template_usage_this_month INT DEFAULT 0,
            usage_cycle_start DATETIME NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS kateb_otp_codes (
            id CHAR(36) PRIMARY KEY,
            phone VARCHAR(20) NOT NULL,
            code VARCHAR(6) NOT NULL,
            expires_at DATETIME NOT NULL,
            used TINYINT(1) DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_otp_phone (phone)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS kateb_sessions (
            token VARCHAR(64) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            phone VARCHAR(20) NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            expires_at DATETIME NOT NULL,
            INDEX idx_sessions_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS kateb_settings (
            id INT PRIMARY KEY DEFAULT 1,
            sms_api_key TEXT DEFAULT '',
            sms_pattern_code TEXT DEFAULT '',
            sms_line_number TEXT DEFAULT '',
            ai_api_url TEXT DEFAULT '',
            ai_api_key TEXT DEFAULT '',
            ai_models TEXT DEFAULT '',
            zarinpal_merchant_id TEXT DEFAULT '',
            zarinpal_sandbox TINYINT(1) DEFAULT 1,
            bazaar_client_id TEXT DEFAULT '',
            bazaar_client_secret TEXT DEFAULT '',
            bazaar_refresh_token TEXT DEFAULT '',
            bazaar_access_token TEXT DEFAULT '',
            bazaar_access_token_expires DATETIME NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT single_row CHECK (id = 1)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS profiles (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            full_name TEXT DEFAULT '',
            national_id TEXT DEFAULT '',
            employee_code TEXT DEFAULT '',
            organization TEXT DEFAULT '',
            job_title TEXT DEFAULT '',
            extra_fields LONGTEXT,
            is_default TINYINT(1) DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_profiles_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS generated_letters (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            letter_type_id TEXT DEFAULT '',
            template_id TEXT DEFAULT '',
            template_title TEXT DEFAULT '',
            profile_id TEXT NULL,
            title TEXT DEFAULT '',
            content LONGTEXT,
            field_values LONGTEXT,
            status TEXT DEFAULT 'draft',
            quality_score INT NULL,
            quality_feedback TEXT NULL,
            user_rating INT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_letters_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS templates (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            letter_type LONGTEXT,
            title TEXT DEFAULT '',
            raw_request TEXT DEFAULT '',
            rating DECIMAL(10,1) DEFAULT 0,
            rating_count INT DEFAULT 0,
            creator_name TEXT DEFAULT '',
            is_approved TINYINT(1) DEFAULT 0,
            usage_count INT DEFAULT 0,
            sample_content LONGTEXT,
            source_template_id CHAR(36) NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_templates_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS template_ratings (
            id CHAR(36) PRIMARY KEY,
            template_id CHAR(36) NOT NULL,
            user_id CHAR(36) NOT NULL,
            rating INT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_template_user (template_id, user_id),
            INDEX idx_ratings_template (template_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS drafts (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            title TEXT DEFAULT '',
            letter_type LONGTEXT,
            discovered_letter LONGTEXT,
            field_values LONGTEXT,
            chat_messages LONGTEXT,
            step INT DEFAULT 0,
            phase VARCHAR(20) DEFAULT 'chat',
            use_profile TINYINT(1) DEFAULT 1,
            include_optional TINYINT(1) DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_drafts_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS discovery_usage (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            query_text TEXT DEFAULT '',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_discovery_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS coin_orders (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            amount_toman INT NOT NULL,
            coins INT NOT NULL,
            status VARCHAR(20) DEFAULT 'pending',
            authority TEXT DEFAULT '',
            ref_id TEXT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            paid_at DATETIME NULL,
            INDEX idx_orders_user (user_id),
            INDEX idx_orders_authority (authority(50))
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS plan_orders (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            plan_id VARCHAR(20) NOT NULL,
            amount_toman INT NOT NULL,
            status VARCHAR(20) DEFAULT 'pending',
            authority TEXT DEFAULT '',
            ref_id TEXT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            paid_at DATETIME NULL,
            duration_months INT NOT NULL DEFAULT 1,
            payment_provider VARCHAR(20) DEFAULT 'zarinpal',
            product_id VARCHAR(100) DEFAULT '',
            purchase_token TEXT DEFAULT '',
            bazaar_purchase_id TEXT NULL,
            INDEX idx_plan_orders_user (user_id),
            INDEX idx_plan_orders_authority (authority(50)),
            INDEX idx_plan_orders_purchase_token (purchase_token(100))
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    ];

    foreach ($ddl as $sql) {
        $pdo->exec($sql);
    }

    // Add plan/usage columns to existing kateb_users table if missing
    $cols = $pdo->query("SHOW COLUMNS FROM kateb_users")->fetchAll(PDO::FETCH_COLUMN);
    $addCols = [
        'plan_type' => "ADD COLUMN plan_type VARCHAR(20) DEFAULT 'free'",
        'ai_assistant_usage_this_month' => 'ADD COLUMN ai_assistant_usage_this_month INT DEFAULT 0',
        'template_usage_this_month' => 'ADD COLUMN template_usage_this_month INT DEFAULT 0',
        'usage_cycle_start' => 'ADD COLUMN usage_cycle_start DATETIME NULL',
        'plan_expires_at' => 'ADD COLUMN plan_expires_at DATETIME NULL',
    ];
    foreach ($addCols as $col => $sql) {
        if (!in_array($col, $cols)) {
            $pdo->exec("ALTER TABLE kateb_users $sql");
        }
    }

    // Add duration_months to existing plan_orders table if missing
    $planCols = $pdo->query("SHOW COLUMNS FROM plan_orders")->fetchAll(PDO::FETCH_COLUMN);
    if (!in_array('duration_months', $planCols)) {
        $pdo->exec("ALTER TABLE plan_orders ADD COLUMN duration_months INT NOT NULL DEFAULT 1");
    }
    // Add Bazaar payment columns to existing plan_orders table if missing
    $bazaarOrderCols = [
        'payment_provider' => "ADD COLUMN payment_provider VARCHAR(20) DEFAULT 'zarinpal'",
        'product_id' => "ADD COLUMN product_id VARCHAR(100) DEFAULT ''",
        'purchase_token' => "ADD COLUMN purchase_token TEXT DEFAULT ''",
        'bazaar_purchase_id' => "ADD COLUMN bazaar_purchase_id TEXT NULL",
    ];
    foreach ($bazaarOrderCols as $col => $sql) {
        if (!in_array($col, $planCols)) {
            $pdo->exec("ALTER TABLE plan_orders $sql");
        }
    }
    // Add purchase_token index if missing
    $planIndexes = $pdo->query("SHOW INDEX FROM plan_orders")->fetchAll(PDO::FETCH_ASSOC);
    $hasTokenIdx = false;
    foreach ($planIndexes as $idx) {
        if ($idx['Key_name'] === 'idx_plan_orders_purchase_token') { $hasTokenIdx = true; break; }
    }
    if (!$hasTokenIdx) {
        try { $pdo->exec("ALTER TABLE plan_orders ADD INDEX idx_plan_orders_purchase_token (purchase_token(100))"); } catch (Exception $e) {}
    }

    // Add Bazaar credential & multi-provider AI columns to kateb_settings if missing
    $settingsCols = $pdo->query("SHOW COLUMNS FROM kateb_settings")->fetchAll(PDO::FETCH_COLUMN);
    $bazaarSettingsCols = [
        'bazaar_client_id' => "ADD COLUMN bazaar_client_id TEXT DEFAULT ''",
        'bazaar_client_secret' => "ADD COLUMN bazaar_client_secret TEXT DEFAULT ''",
        'bazaar_refresh_token' => "ADD COLUMN bazaar_refresh_token TEXT DEFAULT ''",
        'bazaar_access_token' => "ADD COLUMN bazaar_access_token TEXT DEFAULT ''",
        'bazaar_access_token_expires' => "ADD COLUMN bazaar_access_token_expires DATETIME NULL",
        'ai_providers' => "ADD COLUMN ai_providers LONGTEXT NULL",
        'plan_prices' => "ADD COLUMN plan_prices TEXT NULL",
    ];
    foreach ($bazaarSettingsCols as $col => $sql) {
        if (!in_array($col, $settingsCols)) {
            $pdo->exec("ALTER TABLE kateb_settings $sql");
        }
    }

    // Insert default settings row ONLY on first run (when empty)
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM kateb_settings WHERE id = 1");
    $stmt->execute();
    if ((int)$stmt->fetchColumn() === 0) {
        $pdo->prepare("INSERT INTO kateb_settings (id, sms_api_key, sms_pattern_code, sms_line_number, ai_api_url, ai_api_key, ai_models, zarinpal_merchant_id, zarinpal_sandbox)
            VALUES (1, '', '', '', 'https://ai.parspack.com/v1', '', 'qwen/qwen3-32b', '00000000-0000-0000-0000-000000000000', 1)")
            ->execute();
    }

    // Insert default admin user (phone: 09120000000, password: admin123)
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM kateb_users WHERE phone = '09120000000'");
    $stmt->execute();
    if ((int)$stmt->fetchColumn() === 0) {
        $adminId = 'a0000000-0000-0000-0000-000000000001';
        $pdo->prepare("INSERT INTO kateb_users (id, phone, full_name, is_admin, password_hash, coins)
            VALUES (?, '09120000000', 'مدیر سیستم', 1, ?, 100)")
            ->execute([$adminId, hash_password('admin123')]);
    } else {
        // Ensure existing admin stays admin
        $pdo->prepare("UPDATE kateb_users SET is_admin = 1 WHERE phone = '09120000000'")->execute();
    }
}

// ─── Settings (cached) ────────────────────────────────────────
function get_settings(): array {
    static $cached = null;
    if ($cached !== null) return $cached;
    $stmt = db()->prepare("SELECT * FROM kateb_settings WHERE id = 1");
    $stmt->execute();
    $row = $stmt->fetch();
    $cached = $row ?: [
        'sms_api_key' => '', 'sms_pattern_code' => '', 'sms_line_number' => '',
        'ai_api_url' => '', 'ai_api_key' => '', 'ai_models' => '',
        'zarinpal_merchant_id' => '', 'zarinpal_sandbox' => 1,
        'bazaar_client_id' => '', 'bazaar_client_secret' => '', 'bazaar_refresh_token' => '',
        'bazaar_access_token' => '', 'bazaar_access_token_expires' => null,
    ];
    return $cached;
}

// ─── Session / Auth ───────────────────────────────────────────
function get_session_user(): ?array {
    $token = get_auth_token();
    if (!$token) return null;
    $stmt = db()->prepare("SELECT user_id, expires_at FROM kateb_sessions WHERE token = ? LIMIT 1");
    $stmt->execute([$token]);
    $sess = $stmt->fetch();
    if (!$sess) return null;
    if (strtotime($sess['expires_at']) < time()) return null;
    $stmt = db()->prepare("SELECT id, phone, full_name, is_admin, coins, plan_type, ai_assistant_usage_this_month, template_usage_this_month, usage_cycle_start, plan_expires_at FROM kateb_users WHERE id = ? LIMIT 1");
    $stmt->execute([$sess['user_id']]);
    $user = $stmt->fetch();
    if (!$user) return null;
    return [
        'id' => $user['id'],
        'phone' => $user['phone'],
        'full_name' => $user['full_name'] ?? '',
        'is_admin' => (bool)($user['is_admin'] ?? 0),
        'coins' => (int)($user['coins'] ?? 0),
        'plan_type' => $user['plan_type'] ?? 'free',
        'ai_assistant_usage_this_month' => (int)($user['ai_assistant_usage_this_month'] ?? 0),
        'template_usage_this_month' => (int)($user['template_usage_this_month'] ?? 0),
        'usage_cycle_start' => $user['usage_cycle_start'] ?? null,
        'plan_expires_at' => $user['plan_expires_at'] ?? null,
    ];
}

function reset_usage_if_needed(array &$user): void {
    // Auto-downgrade expired paid/trial plans back to free
    $planType = $user['plan_type'] ?? 'free';
    $expiresAt = $user['plan_expires_at'] ?? null;
    if ($planType !== 'free' && $expiresAt && strtotime($expiresAt) < time()) {
        db()->prepare("UPDATE kateb_users SET plan_type = 'free', plan_expires_at = NULL WHERE id = ?")
            ->execute([$user['id']]);
        $user['plan_type'] = 'free';
        $user['plan_expires_at'] = null;
    }

    $cycleStart = $user['usage_cycle_start'] ?? null;
    $needsReset = false;
    if (!$cycleStart) {
        $needsReset = true;
    } else {
        $start = strtotime($cycleStart);
        $thirtyDays = 30 * 24 * 60 * 60;
        if (time() - $start >= $thirtyDays) $needsReset = true;
    }
    if ($needsReset) {
        db()->prepare("UPDATE kateb_users SET ai_assistant_usage_this_month = 0, template_usage_this_month = 0, usage_cycle_start = ? WHERE id = ?")
            ->execute([now_iso(), $user['id']]);
        $user['ai_assistant_usage_this_month'] = 0;
        $user['template_usage_this_month'] = 0;
    }
}

function create_session(string $userId, string $phone): string {
    $token = gen_token();
    $expires = date('Y-m-d H:i:s', time() + 30 * 86400);
    db()->prepare("INSERT INTO kateb_sessions (token, user_id, phone, expires_at) VALUES (?, ?, ?, ?)")
        ->execute([$token, $userId, $phone, $expires]);
    return $token;
}

// ─── SMS ──────────────────────────────────────────────────────
function send_pattern_sms(string $phone, string $patternCode, array $attributes = [], ?string $lineOverride = null): array {
    $s = get_settings();
    $apiKey = trim((string)($s['sms_api_key'] ?? ''));
    $lineNumber = trim((string)($lineOverride !== null && $lineOverride !== '' ? $lineOverride : ($s['sms_line_number'] ?? '')));
    if (!$apiKey) {
        return ['ok' => false, 'http_code' => 0, 'error' => 'کلید API پیامک تنظیم نشده است'];
    }
    if (!trim($patternCode)) {
        return ['ok' => false, 'http_code' => 0, 'error' => 'کد پترن وارد نشده است'];
    }
    $payload = json_encode([
        'code' => trim($patternCode),
        'attributes' => count($attributes) > 0 ? $attributes : new stdClass(),
        'recipient' => $phone,
        'line_number' => $lineNumber,
        'number_format' => 'english',
    ], JSON_UNESCAPED_UNICODE);
    $ch = curl_init('https://api.iranpayamak.com/ws/v1/sms/pattern');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Api-Key: ' . $apiKey,
        ],
    ]);
    $resp = curl_exec($ch);
    $curlErr = curl_error($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($resp === false) {
        return ['ok' => false, 'http_code' => 0, 'error' => $curlErr ?: 'خطای ارتباط با سرویس پیامک'];
    }
    $ok = $httpCode >= 200 && $httpCode < 400;
    if (!$ok) {
        $decoded = json_decode((string)$resp, true);
        $errMsg = is_array($decoded) ? ($decoded['message'] ?? $decoded['error'] ?? "HTTP $httpCode") : "HTTP $httpCode";
        return ['ok' => false, 'http_code' => $httpCode, 'error' => (string)$errMsg];
    }
    return ['ok' => true, 'http_code' => $httpCode, 'error' => ''];
}

function send_sms(string $phone, string $code): bool {
    $s = get_settings();
    if (!$s['sms_api_key'] || !$s['sms_pattern_code']) return false;
    $res = send_pattern_sms($phone, (string)$s['sms_pattern_code'], ['code' => $code]);
    return (bool)$res['ok'];
}

// ─── JSON field helpers ───────────────────────────────────────
function j_encode($v): string {
    return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

function j_decode(string $v, $default = null) {
    $d = json_decode($v, true);
    return $d !== null ? $d : ($default ?? []);
}

// ─── HTTP fetch helper ────────────────────────────────────────
function http_post_json(string $url, array $body, array $headers = []): array {
    $payload = json_encode($body, JSON_UNESCAPED_UNICODE);
    $allHeaders = array_merge(['Content-Type: application/json', 'Accept: application/json'], $headers);

    // Method 1: cURL with forced HTTP/1.1
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 55,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_SSL_VERIFYHOST => 0,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_ENCODING => 'gzip, deflate',
            CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
            CURLOPT_HTTPHEADER => $allHeaders,
        ]);
        $resp = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        if ($resp !== false) {
            return ['body' => json_decode($resp, true), 'code' => (int)$code, 'raw' => $resp, 'error' => ''];
        }
        // cURL failed — try fallback below
    }

    // Method 2: file_get_contents with stream context (no HTTP/2 involved)
    $ctx = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => implode("\r\n", $allHeaders),
            'content' => $payload,
            'timeout' => 55,
            'ignore_errors' => true,
        ],
        'ssl' => [
            'verify_peer' => false,
            'verify_peer_name' => false,
        ],
    ]);
    $resp = @file_get_contents($url, false, $ctx);
    if ($resp !== false) {
        $code = 200;
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $code = (int)$m[1];
        }
        return ['body' => json_decode($resp, true), 'code' => $code, 'raw' => $resp, 'error' => ''];
    }

    return ['body' => null, 'code' => 0, 'raw' => '', 'error' => 'هم cURL و هم file_get_contents ناموفق بودند'];
}

// ─── Main ─────────────────────────────────────────────────────
try {
    init_tables();
    $act = action();
    $b = body();

    // ─── Public Plan Prices ───────────────────────────────────
    $getPlanPrices = function (array $s): array {
        $defaults = ['basic' => 59000, 'pro' => 119000];
        $raw = $s['plan_prices'] ?? null;
        $decoded = is_string($raw) ? json_decode($raw, true) : (is_array($raw) ? $raw : null);
        if (!is_array($decoded)) return $defaults;
        return [
            'basic' => max(1000, (int)($decoded['basic'] ?? $defaults['basic'])),
            'pro' => max(1000, (int)($decoded['pro'] ?? $defaults['pro'])),
        ];
    };

    if ($act === 'plans_pricing') {
        json_out(['data' => $getPlanPrices(get_settings())]);
    }

    // ─── AI Multi-Provider Helpers ────────────────────────────
    $getAiProviders = function (array $s): array {
        $raw = $s['ai_providers'] ?? null;
        $list = [];
        if (is_string($raw) && trim($raw) !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) $list = $decoded;
        } elseif (is_array($raw)) {
            $list = $raw;
        }
        $normalized = [];
        foreach ($list as $idx => $p) {
            if (!is_array($p)) continue;
            $url = rtrim(trim((string)($p['api_url'] ?? '')), '/');
            $key = trim((string)($p['api_key'] ?? ''));
            $models = trim((string)($p['models'] ?? ''));
            if ($url === '' && $key === '' && $models === '') continue;
            $normalized[] = [
                'id' => (string)($p['id'] ?? ('provider-' . ($idx + 1))),
                'name' => trim((string)($p['name'] ?? '')) ?: ('سرویس ' . ($idx + 1)),
                'api_url' => $url ?: 'https://ai.parspack.com/v1',
                'api_key' => $key,
                'models' => $models ?: 'qwen/qwen3-32b',
                'enabled' => array_key_exists('enabled', $p) ? (bool)$p['enabled'] : true,
            ];
        }
        if (count($normalized) === 0) {
            $normalized[] = [
                'id' => 'provider-1',
                'name' => 'سرویس اصلی',
                'api_url' => rtrim(trim((string)($s['ai_api_url'] ?? '')) ?: 'https://ai.parspack.com/v1', '/'),
                'api_key' => trim((string)($s['ai_api_key'] ?? '')),
                'models' => trim((string)($s['ai_models'] ?? '')) ?: 'qwen/qwen3-32b',
                'enabled' => true,
            ];
        }
        return $normalized;
    };

    $callAiWithFailover = function (array $providers, array $messages, float $temperature, int $maxTokens, ?string $requestedModel = null): array {
        $attempts = [];
        $activeProviders = array_values(array_filter($providers, fn($p) => !empty($p['enabled']) && !empty($p['api_url'])));
        if (count($activeProviders) === 0) {
            return ['ok' => false, 'error' => 'هیچ سرویس هوش مصنوعی فعالی تنظیم نشده است.', 'attempts' => []];
        }

        foreach ($activeProviders as $p) {
            $pName = $p['name'] ?? 'AI';
            $baseUrl = rtrim((string)$p['api_url'], '/');
            $apiKey = (string)($p['api_key'] ?? '');
            $modelsList = array_values(array_filter(array_map('trim', explode(',', (string)($p['models'] ?? '')))));
            if (count($modelsList) === 0) $modelsList = ['qwen/qwen3-32b'];

            // If client explicitly requested a model that exists in this provider's list, try it first
            if ($requestedModel && in_array($requestedModel, $modelsList, true)) {
                $modelsList = array_values(array_unique(array_merge([$requestedModel], $modelsList)));
            }

            $endpoint = $baseUrl . '/chat/completions';
            foreach ($modelsList as $model) {
                $payload = [
                    'model' => $model,
                    'messages' => $messages,
                    'temperature' => $temperature,
                    'max_tokens' => $maxTokens,
                ];
                $headers = [];
                if ($apiKey !== '') {
                    $headers[] = "Authorization: Bearer {$apiKey}";
                }
                $result = http_post_json($endpoint, $payload, $headers);

                if ($result['error']) {
                    $attempts[] = ['provider' => $pName, 'model' => $model, 'ok' => false, 'error' => 'خطای شبکه: ' . $result['error']];
                    continue;
                }
                if ($result['code'] >= 400) {
                    $detail = mb_substr((string)($result['raw'] ?? ''), 0, 220);
                    $attempts[] = ['provider' => $pName, 'model' => $model, 'ok' => false, 'error' => "HTTP {$result['code']}: {$detail}"];
                    continue;
                }
                if ($result['body'] === null || !is_array($result['body'])) {
                    $attempts[] = ['provider' => $pName, 'model' => $model, 'ok' => false, 'error' => 'پاسخ JSON نامعتبر'];
                    continue;
                }

                $body = $result['body'];
                if (isset($body['choices'][0]['message'])) {
                    $msg = $body['choices'][0]['message'];
                    if (empty($msg['content']) && !empty($msg['reasoning'])) {
                        $body['choices'][0]['message']['content'] = $msg['reasoning'];
                    }
                }
                $contentText = trim((string)($body['choices'][0]['message']['content'] ?? ''));
                if ($contentText === '') {
                    $attempts[] = ['provider' => $pName, 'model' => $model, 'ok' => false, 'error' => 'پاسخ متنی خالی بود'];
                    continue;
                }

                $attempts[] = ['provider' => $pName, 'model' => $model, 'ok' => true, 'error' => ''];
                return [
                    'ok' => true,
                    'body' => $body,
                    'provider' => $pName,
                    'model' => $model,
                    'text' => $contentText,
                    'attempts' => $attempts,
                ];
            }
        }

        $summary = implode(' | ', array_map(fn($a) => "{$a['provider']} ({$a['model']}): {$a['error']}", $attempts));
        return ['ok' => false, 'error' => 'تمام سرویس‌های هوش مصنوعی با خطا مواجه شدند: ' . $summary, 'attempts' => $attempts];
    };

    // ─── AI Proxy (action via query param) ────────────────────
    if ($act === 'ai_proxy') {
        $user = get_session_user();
        if (!$user) json_error('احراز هویت نشده', 401);
        $s = get_settings();
        $providers = $getAiProviders($s);
        $requestedModel = isset($b['model']) && trim((string)$b['model']) !== '' ? trim((string)$b['model']) : null;
        $messages = is_array($b['messages'] ?? null) ? $b['messages'] : [];
        $temperature = isset($b['temperature']) ? (float)$b['temperature'] : 0.7;
        $maxTokens = isset($b['max_tokens']) ? (int)$b['max_tokens'] : 2000;

        $res = $callAiWithFailover($providers, $messages, $temperature, $maxTokens, $requestedModel);
        if (!$res['ok']) {
            json_error($res['error'] ?? 'خطا در ارتباط با سرور هوش مصنوعی', 502);
        }
        json_out($res['body']);
    }

    // ─── AI Test (admin only) ────────────────────────────────
    if ($act === 'ai_test') {
        $user = get_session_user();
        if (!$user || !$user['is_admin']) json_error('دسترسی غیرمجاز', 403);
        $s = get_settings();

        // Allow testing a single provider passed in body, or the full saved failover chain
        if (isset($b['provider']) && is_array($b['provider'])) {
            $p = $b['provider'];
            $providers = [[
                'id' => (string)($p['id'] ?? 'test'),
                'name' => trim((string)($p['name'] ?? '')) ?: 'سرویس تست',
                'api_url' => rtrim(trim((string)($p['api_url'] ?? '')), '/'),
                'api_key' => trim((string)($p['api_key'] ?? '')),
                'models' => trim((string)($p['models'] ?? '')) ?: 'qwen/qwen3-32b',
                'enabled' => true,
            ]];
        } else {
            $providers = $getAiProviders($s);
        }

        $testPrompt = 'سلام! لطفاً یک جمله کوتاه و مفید بگو.';
        $res = $callAiWithFailover($providers, [['role' => 'user', 'content' => $testPrompt]], 0.7, 200, null);

        if ($res['ok']) {
            json_out([
                'success' => true,
                'message' => "اتصال موفق از طریق «{$res['provider']}» (مدل {$res['model']})",
                'response' => $res['text'],
                'provider' => $res['provider'],
                'model' => $res['model'],
                'attempts' => $res['attempts'],
            ]);
        } else {
            json_out([
                'success' => false,
                'message' => $res['error'] ?? 'پاسخی از هوش مصنوعی دریافت نشد',
                'attempts' => $res['attempts'],
            ]);
        }
    }

    // ─── Payment Callback (public, no auth — called by Zarinpal redirect) ──
    if ($act === 'payment_callback') {
        $authority = (string)($b['authority'] ?? '');
        $statusParam = (string)($b['status'] ?? '');
        if (!$authority) json_error('Authority یافت نشد', 400);
        if ($statusParam !== 'OK') json_out(['success' => false, 'status' => 'failed', 'message' => 'پرداخت ناموفق']);

        // Check coin_orders first
        $stmt = db()->prepare("SELECT * FROM coin_orders WHERE authority = ? LIMIT 1");
        $stmt->execute([$authority]);
        $order = $stmt->fetch();
        if ($order) {
            if ($order['status'] === 'paid') json_out(['success' => true, 'status' => 'paid', 'order_id' => $order['id'], 'already_paid' => true, 'coins' => (int)$order['coins']]);
            $s = get_settings();
            $merchantId = $s['zarinpal_merchant_id'] ?: '00000000-0000-0000-0000-000000000000';
            $sandbox = (bool)($s['zarinpal_sandbox'] ?? true);
            $verifyUrl = $sandbox ? 'https://sandbox.zarinpal.com/pg/v4/payment/verify.json' : 'https://payment.zarinpal.com/pg/v4/payment/verify.json';
            $result = http_post_json($verifyUrl, ['merchant_id' => $merchantId, 'amount' => (int)$order['amount_toman'], 'authority' => $authority]);
            $refId = $result['body']['data']['ref_id'] ?? null;
            $code = $result['body']['data']['code'] ?? null;
            if ($code == 100 || $code == 101 || $refId) {
                db()->prepare("UPDATE coin_orders SET status='paid', ref_id=?, paid_at=? WHERE id=?")->execute([(string)$refId, now_iso(), $order['id']]);
                $stmt = db()->prepare("SELECT coins FROM kateb_users WHERE id = ? LIMIT 1");
                $stmt->execute([$order['user_id']]);
                $newCoins = (int)$stmt->fetchColumn() + (int)$order['coins'];
                db()->prepare("UPDATE kateb_users SET coins = ? WHERE id = ?")->execute([$newCoins, $order['user_id']]);
                json_out(['success' => true, 'status' => 'paid', 'order_id' => $order['id'], 'coins' => $newCoins, 'added' => (int)$order['coins'], 'ref_id' => $refId]);
            }
            db()->prepare("UPDATE coin_orders SET status='failed' WHERE id=?")->execute([$order['id']]);
            json_out(['success' => false, 'status' => 'failed', 'order_id' => $order['id'], 'message' => 'تأیید پرداخت ناموفق']);
        }

        // Check plan_orders
        $stmt = db()->prepare("SELECT * FROM plan_orders WHERE authority = ? LIMIT 1");
        $stmt->execute([$authority]);
        $planOrder = $stmt->fetch();
        if ($planOrder) {
            if ($planOrder['status'] === 'paid') json_out(['success' => true, 'status' => 'paid', 'order_id' => $planOrder['id'], 'already_paid' => true]);
            $s = get_settings();
            $merchantId = $s['zarinpal_merchant_id'] ?: '00000000-0000-0000-0000-000000000000';
            $sandbox = (bool)($s['zarinpal_sandbox'] ?? true);
            $verifyUrl = $sandbox ? 'https://sandbox.zarinpal.com/pg/v4/payment/verify.json' : 'https://payment.zarinpal.com/pg/v4/payment/verify.json';
            $result = http_post_json($verifyUrl, ['merchant_id' => $merchantId, 'amount' => (int)$planOrder['amount_toman'], 'authority' => $authority]);
            $refId = $result['body']['data']['ref_id'] ?? null;
            $code = $result['body']['data']['code'] ?? null;
            if ($code == 100 || $code == 101 || $refId) {
                $durationMonths = (int)($planOrder['duration_months'] ?? 1);
                db()->prepare("UPDATE plan_orders SET status='paid', ref_id=?, paid_at=? WHERE id=?")->execute([(string)$refId, now_iso(), $planOrder['id']]);
                $expiryDate = date('Y-m-d H:i:s', strtotime("+{$durationMonths} months"));
                db()->prepare("UPDATE kateb_users SET plan_type=?, ai_assistant_usage_this_month=0, template_usage_this_month=0, usage_cycle_start=?, plan_expires_at=? WHERE id=?")
                    ->execute([$planOrder['plan_id'], now_iso(), $expiryDate, $planOrder['user_id']]);
                json_out(['success' => true, 'status' => 'paid', 'order_id' => $planOrder['id'], 'ref_id' => $refId, 'plan_id' => $planOrder['plan_id']]);
            }
            db()->prepare("UPDATE plan_orders SET status='failed' WHERE id=?")->execute([$planOrder['id']]);
            json_out(['success' => false, 'status' => 'failed', 'order_id' => $planOrder['id'], 'message' => 'تأیید پرداخت ناموفق']);
        }

        json_out(['success' => false, 'status' => 'failed', 'message' => 'سفارش یافت نشد']);
    }

    // ─── Payment Status (public, no auth — called from payment result page) ──
    if ($act === 'payment_status') {
        $orderId = (string)($b['order_id'] ?? '');
        if (!$orderId) json_error('شناسه سفارش یافت نشد', 400);
        // Check coin_orders
        $stmt = db()->prepare("SELECT * FROM coin_orders WHERE id = ? LIMIT 1");
        $stmt->execute([$orderId]);
        $order = $stmt->fetch();
        if ($order) {
            json_out(['success' => $order['status'] === 'paid', 'status' => $order['status'], 'order_id' => $order['id'], 'coins' => (int)$order['coins'], 'ref_id' => $order['ref_id'] ?? '']);
        }
        // Check plan_orders
        $stmt = db()->prepare("SELECT * FROM plan_orders WHERE id = ? LIMIT 1");
        $stmt->execute([$orderId]);
        $planOrder = $stmt->fetch();
        if ($planOrder) {
            json_out(['success' => $planOrder['status'] === 'paid', 'status' => $planOrder['status'], 'order_id' => $planOrder['id'], 'plan_id' => $planOrder['plan_id'], 'ref_id' => $planOrder['ref_id'] ?? '']);
        }
        json_error('سفارش یافت نشد', 404);
    }

    // ─── Ping (health check) ─────────────────────────────────
    if ($act === 'ping') {
        json_out(['success' => true, 'message' => 'pong']);
    }

    // ─── OTP: Send ────────────────────────────────────────────
    if ($act === 'otp_send') {
        $phone = (string)($b['phone'] ?? '');
        if (!preg_match('/^09\d{9}$/', $phone)) json_error('شماره موبایل نامعتبر', 400);
        $stmt = db()->prepare("SELECT COUNT(*) FROM kateb_otp_codes WHERE phone = ? AND created_at > ?");
        $stmt->execute([$phone, date('Y-m-d H:i:s', time() - 600)]);
        if ((int)$stmt->fetchColumn() >= 5) json_error('تعداد درخواست زیاد است. کمی صبر کنید.', 429);
        $stmt = db()->prepare("SELECT id, phone, full_name, is_admin, coins, plan_type, ai_assistant_usage_this_month, template_usage_this_month FROM kateb_users WHERE phone = ? LIMIT 1");
        $stmt->execute([$phone]);
        $isExisting = (bool)$stmt->fetch();
        $code = gen_otp();
        $expires = date('Y-m-d H:i:s', time() + 120);
        db()->prepare("INSERT INTO kateb_otp_codes (id, phone, code, expires_at, used) VALUES (?, ?, ?, ?, 0)")
            ->execute([gen_uuid(), $phone, $code, $expires]);
        $smsSent = send_sms($phone, $code);
        json_out(['success' => true, 'message' => 'کد تایید ارسال شد', 'sms_sent' => $smsSent, 'is_existing_user' => $isExisting, 'code' => $smsSent ? null : $code]);
    }

    // ─── OTP: Verify ──────────────────────────────────────────
    if ($act === 'otp_verify') {
        $phone = (string)($b['phone'] ?? '');
        $code = (string)($b['code'] ?? '');
        $fullName = (string)($b['full_name'] ?? '');
        $password = (string)($b['password'] ?? '');
        if (!preg_match('/^09\d{9}$/', $phone)) json_error('شماره موبایل نامعتبر', 400);
        $stmt = db()->prepare("SELECT id, used, expires_at FROM kateb_otp_codes WHERE phone = ? AND code = ? AND used = 0 AND expires_at > ? ORDER BY created_at DESC LIMIT 1");
        $stmt->execute([$phone, $code, now_iso()]);
        $otp = $stmt->fetch();
        if (!$otp) json_error('کد تایید اشتباه یا منقضی شده', 400);
        db()->prepare("UPDATE kateb_otp_codes SET used = 1 WHERE id = ?")->execute([$otp['id']]);

        $stmt = db()->prepare("SELECT id, phone, full_name, is_admin, coins, plan_type, ai_assistant_usage_this_month, template_usage_this_month FROM kateb_users WHERE phone = ? LIMIT 1");
        $stmt->execute([$phone]);
        $user = $stmt->fetch();
        $isNewUser = false;
        if (!$user) {
            if (!trim($fullName)) json_error('نام و نام خانوادگی الزامی است', 400);
            if (strlen($password) < 4) json_error('رمز عبور باید حداقل ۴ کاراکتر باشد', 400);
            $isNewUser = true;
            $newId = gen_uuid();
            $hash = hash_password($password);
            db()->prepare("INSERT INTO kateb_users (id, phone, full_name, password_hash, coins, plan_type, ai_assistant_usage_this_month, template_usage_this_month, usage_cycle_start) VALUES (?, ?, ?, ?, 10, 'free', 0, 0, ?)")
                ->execute([$newId, $phone, $fullName, $hash, now_iso()]);
            $user = ['id' => $newId, 'phone' => $phone, 'full_name' => $fullName, 'is_admin' => 0, 'coins' => 10, 'plan_type' => 'free', 'ai_assistant_usage_this_month' => 0, 'template_usage_this_month' => 0];
        } else {
            if ($fullName && !$user['full_name']) {
                db()->prepare("UPDATE kateb_users SET full_name = ? WHERE id = ?")->execute([$fullName, $user['id']]);
                $user['full_name'] = $fullName;
            }
        }
        $token = create_session($user['id'], $phone);
        json_out([
            'success' => true,
            'session' => [
                'access_token' => $token,
                'user' => [
                    'id' => $user['id'], 'phone' => $user['phone'],
                    'full_name' => $user['full_name'] ?? '',
                    'is_admin' => (bool)($user['is_admin'] ?? 0),
                    'coins' => (int)($user['coins'] ?? 10),
                    'plan_type' => $user['plan_type'] ?? 'free',
                    'ai_assistant_usage_this_month' => (int)($user['ai_assistant_usage_this_month'] ?? 0),
                    'template_usage_this_month' => (int)($user['template_usage_this_month'] ?? 0),
                ],
            ],
            'is_new_user' => $isNewUser,
        ]);
    }

    // ─── Password Login ───────────────────────────────────────
    if ($act === 'password_login') {
        $phone = (string)($b['phone'] ?? '');
        $password = (string)($b['password'] ?? '');
        if (!preg_match('/^09\d{9}$/', $phone)) json_error('شماره موبایل نامعتبر', 400);
        if (!$password) json_error('رمز عبور را وارد کنید', 400);
        $stmt = db()->prepare("SELECT id, phone, full_name, password_hash, is_admin, coins, plan_type, ai_assistant_usage_this_month, template_usage_this_month FROM kateb_users WHERE phone = ? LIMIT 1");
        $stmt->execute([$phone]);
        $user = $stmt->fetch();
        if (!$user || !$user['password_hash']) json_error('شماره موبایل یا رمز عبور اشتباه است', 401);
        $hashed = hash_password($password);
        if ($hashed !== $user['password_hash'] && $password !== $user['password_hash']) {
            json_error('شماره موبایل یا رمز عبور اشتباه است', 401);
        }
        $token = create_session($user['id'], $user['phone']);
        json_out([
            'success' => true,
            'session' => [
                'access_token' => $token,
                'user' => [
                    'id' => $user['id'], 'phone' => $user['phone'],
                    'full_name' => $user['full_name'] ?? '',
                    'is_admin' => (bool)($user['is_admin'] ?? 0),
                    'coins' => (int)($user['coins'] ?? 10),
                    'plan_type' => $user['plan_type'] ?? 'free',
                    'ai_assistant_usage_this_month' => (int)($user['ai_assistant_usage_this_month'] ?? 0),
                    'template_usage_this_month' => (int)($user['template_usage_this_month'] ?? 0),
                ],
            ],
        ]);
    }

    // ─── Auth: me ─────────────────────────────────────────────
    if ($act === 'me') {
        $user = get_session_user();
        if (!$user) json_error('احراز هویت نشده', 401);
        reset_usage_if_needed($user);
        json_out(['user' => $user]);
    }

    // ─── Auth: signout ────────────────────────────────────────
    if ($act === 'signout') {
        $token = get_auth_token();
        if ($token) db()->prepare("DELETE FROM kateb_sessions WHERE token = ?")->execute([$token]);
        json_out(['success' => true]);
    }

    // ─── Auth: set password ───────────────────────────────────
    if ($act === 'set_password') {
        $user = get_session_user();
        if (!$user) json_error('احراز هویت نشده', 401);
        $password = (string)($b['password'] ?? '');
        if (strlen($password) < 4) json_error('رمز عبور باید حداقل ۴ کاراکتر باشد', 400);
        db()->prepare("UPDATE kateb_users SET password_hash = ? WHERE id = ?")
            ->execute([hash_password($password), $user['id']]);
        json_out(['success' => true]);
    }

    // ─── Auth: update account ─────────────────────────────────
    if ($act === 'update_account') {
        $user = get_session_user();
        if (!$user) json_error('احراز هویت نشده', 401);
        $fullName = trim((string)($b['full_name'] ?? ''));
        if (!$fullName) json_error('نام نمی‌تواند خالی باشد', 400);
        db()->prepare("UPDATE kateb_users SET full_name = ? WHERE id = ?")->execute([$fullName, $user['id']]);
        json_out(['success' => true, 'user' => array_merge($user, ['full_name' => $fullName])]);
    }

    // ─── Require auth for everything below ────────────────────
    $user = get_session_user();
    if (!$user) json_error('احراز هویت نشده', 401);
    $uid = $user['id'];

    // ─── Usage: increment AI assistant ───────────────────────
    if ($act === 'increment_ai_usage') {
        $newCount = (int)$user['ai_assistant_usage_this_month'] + 1;
        db()->prepare("UPDATE kateb_users SET ai_assistant_usage_this_month = ? WHERE id = ?")->execute([$newCount, $uid]);
        json_out(['success' => true, 'ai_assistant_usage_this_month' => $newCount]);
    }

    // ─── Usage: increment template ──────────────────────────
    if ($act === 'increment_template_usage') {
        $newCount = (int)$user['template_usage_this_month'] + 1;
        db()->prepare("UPDATE kateb_users SET template_usage_this_month = ? WHERE id = ?")->execute([$newCount, $uid]);
        json_out(['success' => true, 'template_usage_this_month' => $newCount]);
    }

    // ─── Usage: get current ───────────────────────────────────
    if ($act === 'usage_get') {
        json_out([
            'plan_type' => $user['plan_type'] ?? 'free',
            'ai_assistant_usage_this_month' => (int)($user['ai_assistant_usage_this_month'] ?? 0),
            'template_usage_this_month' => (int)($user['template_usage_this_month'] ?? 0),
            'expires_at' => $user['plan_expires_at'] ?? null,
            'cycle_start' => $user['usage_cycle_start'] ?? null,
        ]);
    }

    // ─── Profiles ─────────────────────────────────────────────
    if ($act === 'profiles_list') {
        $stmt = db()->prepare("SELECT * FROM profiles WHERE user_id = ? ORDER BY created_at ASC");
        $stmt->execute([$uid]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) $r['extra_fields'] = j_decode($r['extra_fields'], []);
        json_out(['data' => $rows]);
    }
    if ($act === 'profiles_create') {
        $id = gen_uuid();
        db()->prepare("INSERT INTO profiles (id, user_id, full_name, national_id, employee_code, organization, job_title, extra_fields, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
            ->execute([$id, $uid, $b['full_name'] ?? '', $b['national_id'] ?? '', $b['employee_code'] ?? '', $b['organization'] ?? '', $b['job_title'] ?? '', j_encode($b['extra_fields'] ?? []), ($b['is_default'] ?? false) ? 1 : 0]);
        json_out(['data' => ['id' => $id]]);
    }
    if ($act === 'profiles_update') {
        $id = $b['id'] ?? '';
        $fields = [];
        $vals = [];
        foreach (['full_name', 'national_id', 'employee_code', 'organization', 'job_title'] as $f) {
            if (array_key_exists($f, $b)) { $fields[] = "$f = ?"; $vals[] = $b[$f]; }
        }
        if (array_key_exists('extra_fields', $b)) { $fields[] = 'extra_fields = ?'; $vals[] = j_encode($b['extra_fields']); }
        if (array_key_exists('is_default', $b)) { $fields[] = 'is_default = ?'; $vals[] = $b['is_default'] ? 1 : 0; }
        if ($fields) {
            $vals[] = $id; $vals[] = $uid;
            db()->prepare("UPDATE profiles SET " . implode(', ', $fields) . " WHERE id = ? AND user_id = ?")->execute($vals);
        }
        json_out(['success' => true]);
    }
    if ($act === 'profiles_delete') {
        db()->prepare("DELETE FROM profiles WHERE id = ? AND user_id = ?")->execute([$b['id'] ?? '', $uid]);
        json_out(['success' => true]);
    }

    // ─── Letters ──────────────────────────────────────────────
    if ($act === 'letters_list') {
        $stmt = db()->prepare("SELECT * FROM generated_letters WHERE user_id = ? ORDER BY created_at DESC");
        $stmt->execute([$uid]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) $r['field_values'] = j_decode($r['field_values'], []);
        json_out(['data' => $rows]);
    }
    if ($act === 'letters_create') {
        $id = gen_uuid();
        db()->prepare("INSERT INTO generated_letters (id, user_id, letter_type_id, template_id, template_title, profile_id, title, content, field_values, status, quality_score, quality_feedback) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            ->execute([$id, $uid, $b['letter_type_id'] ?? '', $b['template_id'] ?? '', $b['template_title'] ?? '', $b['profile_id'] ?? null, $b['title'] ?? '', $b['content'] ?? '', j_encode($b['field_values'] ?? []), $b['status'] ?? 'draft', $b['quality_score'] ?? null, $b['quality_feedback'] ?? null]);
        json_out(['data' => ['id' => $id]]);
    }
    if ($act === 'letters_update') {
        $fields = []; $vals = [];
        foreach (['content', 'title', 'status'] as $f) {
            if (array_key_exists($f, $b)) { $fields[] = "$f = ?"; $vals[] = $b[$f]; }
        }
        if (array_key_exists('quality_score', $b)) { $fields[] = 'quality_score = ?'; $vals[] = $b['quality_score']; }
        if (array_key_exists('quality_feedback', $b)) { $fields[] = 'quality_feedback = ?'; $vals[] = $b['quality_feedback']; }
        if (array_key_exists('user_rating', $b)) { $fields[] = 'user_rating = ?'; $vals[] = max(0, min(5, (int)$b['user_rating'])); }
        $fields[] = 'updated_at = ?'; $vals[] = now_iso();
        $vals[] = $b['id'] ?? ''; $vals[] = $uid;
        db()->prepare("UPDATE generated_letters SET " . implode(', ', $fields) . " WHERE id = ? AND user_id = ?")->execute($vals);
        json_out(['success' => true]);
    }
    if ($act === 'letters_rate') {
        $letterId = (string)($b['id'] ?? '');
        $rating = max(1, min(5, (int)($b['rating'] ?? 0)));
        if (!$letterId || $rating < 1) json_error('مقادیر نامعتبر', 400);
        db()->prepare("UPDATE generated_letters SET user_rating = ?, updated_at = ? WHERE id = ? AND user_id = ?")
            ->execute([$rating, now_iso(), $letterId, $uid]);
        json_out(['success' => true, 'rating' => $rating]);
    }
    if ($act === 'letters_delete') {
        db()->prepare("DELETE FROM generated_letters WHERE id = ? AND user_id = ?")->execute([$b['id'] ?? '', $uid]);
        json_out(['success' => true]);
    }

    // ─── Drafts ───────────────────────────────────────────────
    if ($act === 'drafts_list') {
        $stmt = db()->prepare("SELECT * FROM drafts WHERE user_id = ? ORDER BY updated_at DESC");
        $stmt->execute([$uid]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['letter_type'] = j_decode($r['letter_type'], []);
            $r['discovered_letter'] = $r['discovered_letter'] ? j_decode($r['discovered_letter'], null) : null;
            $r['field_values'] = j_decode($r['field_values'], []);
            $r['chat_messages'] = j_decode($r['chat_messages'], []);
        }
        json_out(['data' => $rows]);
    }
    if ($act === 'drafts_save') {
        $id = $b['id'] ?? '';
        $payload = [
            $b['title'] ?? '', j_encode($b['letter_type'] ?? []),
            $b['discovered_letter'] ? j_encode($b['discovered_letter']) : null,
            j_encode($b['field_values'] ?? []), j_encode($b['chat_messages'] ?? []),
            (int)($b['step'] ?? 0), $b['phase'] ?? 'chat',
            ($b['use_profile'] ?? true) ? 1 : 0, ($b['include_optional'] ?? true) ? 1 : 0,
            now_iso(),
        ];
        if ($id) {
            db()->prepare("UPDATE drafts SET title=?, letter_type=?, discovered_letter=?, field_values=?, chat_messages=?, step=?, phase=?, use_profile=?, include_optional=?, updated_at=? WHERE id=? AND user_id=?")
                ->execute(array_merge($payload, [$id, $uid]));
            json_out(['data' => ['id' => $id]]);
        } else {
            $newId = gen_uuid();
            db()->prepare("INSERT INTO drafts (id, user_id, title, letter_type, discovered_letter, field_values, chat_messages, step, phase, use_profile, include_optional, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                ->execute(array_merge([$newId, $uid], $payload));
            json_out(['data' => ['id' => $newId]]);
        }
    }
    if ($act === 'drafts_delete') {
        db()->prepare("DELETE FROM drafts WHERE id = ? AND user_id = ?")->execute([$b['id'] ?? '', $uid]);
        json_out(['success' => true]);
    }

    // ─── Templates ────────────────────────────────────────────
    if ($act === 'templates_list') {
        $search = trim((string)($b['search'] ?? ''));
        $includePending = (bool)($b['include_pending'] ?? false);
        $sql = "SELECT * FROM templates";
        $conds = []; $vals = [];
        if (!$user['is_admin'] || !$includePending) { $conds[] = "is_approved = 1"; }
        if ($search) {
            $conds[] = "(title LIKE ? OR raw_request LIKE ? OR creator_name LIKE ?)";
            $like = "%$search%";
            $vals[] = $like; $vals[] = $like; $vals[] = $like;
        }
        if ($conds) $sql .= " WHERE " . implode(' AND ', $conds);
        $sql .= " ORDER BY created_at DESC";
        $stmt = db()->prepare($sql);
        $stmt->execute($vals);
        $templates = $stmt->fetchAll();
        // Fetch ratings & legacy reuse counts
        $ratingsMap = [];
        $reuseMap = [];
        if (count($templates) > 0) {
            $ids = array_column($templates, 'id');
            $placeholders = implode(',', array_fill(0, count($ids), '?'));
            $stmt = db()->prepare("SELECT template_id, user_id, rating FROM template_ratings WHERE template_id IN ($placeholders)");
            $stmt->execute($ids);
            foreach ($stmt->fetchAll() as $r) {
                if (!isset($ratingsMap[$r['template_id']])) $ratingsMap[$r['template_id']] = ['sum' => 0, 'count' => 0, 'my' => 0];
                $ratingsMap[$r['template_id']]['sum'] += (int)$r['rating'];
                $ratingsMap[$r['template_id']]['count']++;
                if ($r['user_id'] === $uid) $ratingsMap[$r['template_id']]['my'] = (int)$r['rating'];
            }
            $stmt2 = db()->prepare("SELECT source_template_id, COUNT(*) AS cnt FROM templates WHERE source_template_id IN ($placeholders) GROUP BY source_template_id");
            $stmt2->execute($ids);
            foreach ($stmt2->fetchAll() as $u) {
                $reuseMap[$u['source_template_id']] = (int)$u['cnt'];
            }
        }
        $enriched = [];
        foreach ($templates as $t) {
            $rm = $ratingsMap[$t['id']] ?? ['sum' => 0, 'count' => 0, 'my' => 0];
            $t['letter_type'] = j_decode($t['letter_type'], []);
            $t['rating'] = $rm['count'] > 0 ? round($rm['sum'] / $rm['count'], 1) : (float)($t['rating'] ?? 0);
            $t['rating_count'] = $rm['count'] > 0 ? $rm['count'] : (int)($t['rating_count'] ?? 0);
            $t['my_rating'] = $rm['my'];
            $t['usage_count'] = max((int)($t['usage_count'] ?? 0), (int)($reuseMap[$t['id']] ?? 0));
            $enriched[] = $t;
        }
        json_out(['data' => $enriched, 'total' => count($enriched)]);
    }
    if ($act === 'templates_create') {
        $sourceId = trim((string)($b['source_template_id'] ?? ''));
        if ($sourceId !== '') {
            // Template was reused — increment usage count instead of creating a duplicate pending approval
            try {
                db()->prepare("UPDATE templates SET usage_count = COALESCE(usage_count, 0) + 1 WHERE id = ?")->execute([$sourceId]);
            } catch (Throwable $e) { /* column may not exist on older DB */ }
            json_out(['data' => ['id' => $sourceId, 'reused' => true]]);
        }
        $id = gen_uuid();
        $creatorName = $user['full_name'] ?? '';
        db()->prepare("INSERT INTO templates (id, user_id, letter_type, title, raw_request, rating, rating_count, creator_name, sample_content, source_template_id, is_approved) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, NULL, 0)")
            ->execute([$id, $uid, j_encode($b['letter_type'] ?? []), $b['title'] ?? '', $b['raw_request'] ?? '', $creatorName, $b['sample_content'] ?? '']);
        json_out(['data' => ['id' => $id]]);
    }
    if ($act === 'templates_use') {
        $templateId = trim((string)($b['template_id'] ?? ''));
        if (!$templateId) json_error('Invalid input', 400);
        try {
            db()->prepare("UPDATE templates SET usage_count = COALESCE(usage_count, 0) + 1 WHERE id = ?")->execute([$templateId]);
            $stmt = db()->prepare("SELECT COALESCE(usage_count, 0) FROM templates WHERE id = ? LIMIT 1");
            $stmt->execute([$templateId]);
            $count = (int)$stmt->fetchColumn();
            json_out(['data' => ['usage_count' => $count]]);
        } catch (Throwable $e) {
            json_out(['data' => ['usage_count' => 1]]);
        }
    }
    if ($act === 'templates_rate' || $act === 'templates_update_rating') {
        $templateId = (string)($b['template_id'] ?? '');
        $rating = max(1, min(5, (int)($b['rating'] ?? 0)));
        if (!$templateId || $rating < 1) json_error('Invalid input', 400);
        $stmt = db()->prepare("SELECT id FROM template_ratings WHERE template_id = ? AND user_id = ? LIMIT 1");
        $stmt->execute([$templateId, $uid]);
        $existing = $stmt->fetch();
        if ($existing) {
            db()->prepare("UPDATE template_ratings SET rating = ? WHERE id = ?")->execute([$rating, $existing['id']]);
        } else {
            db()->prepare("INSERT INTO template_ratings (id, template_id, user_id, rating) VALUES (?, ?, ?, ?)")
                ->execute([gen_uuid(), $templateId, $uid, $rating]);
        }
        $stmt = db()->prepare("SELECT rating FROM template_ratings WHERE template_id = ?");
        $stmt->execute([$templateId]);
        $all = $stmt->fetchAll();
        $rc = count($all);
        $avg = $rc > 0 ? round(array_sum(array_column($all, 'rating')) / $rc, 1) : 0;
        db()->prepare("UPDATE templates SET rating = ?, rating_count = ? WHERE id = ?")->execute([$avg, $rc, $templateId]);
        json_out(['data' => ['avg' => $avg, 'count' => $rc, 'my_rating' => $rating]]);
    }
    if ($act === 'templates_delete') {
        db()->prepare("DELETE FROM templates WHERE id = ? AND user_id = ?")->execute([$b['id'] ?? '', $uid]);
        json_out(['success' => true]);
    }

    // ─── Coins ────────────────────────────────────────────────
    if ($act === 'coins_balance') {
        $stmt = db()->prepare("SELECT coins FROM kateb_users WHERE id = ? LIMIT 1");
        $stmt->execute([$uid]);
        json_out(['coins' => (int)($stmt->fetchColumn() ?? 0)]);
    }
    if ($act === 'coins_deduct') {
        $amount = max(1, (int)($b['amount'] ?? 0));
        $reason = (string)($b['reason'] ?? '');
        $stmt = db()->prepare("SELECT coins FROM kateb_users WHERE id = ? LIMIT 1");
        $stmt->execute([$uid]);
        $current = (int)$stmt->fetchColumn();
        if ($current < $amount) json_error('سکه کافی ندارید', 402);
        $newCoins = $current - $amount;
        db()->prepare("UPDATE kateb_users SET coins = ? WHERE id = ?")->execute([$newCoins, $uid]);
        json_out(['success' => true, 'coins' => $newCoins, 'reason' => $reason]);
    }

    // ─── Discovery Usage ──────────────────────────────────────
    if ($act === 'discovery_count') {
        $stmt = db()->prepare("SELECT COUNT(*) FROM discovery_usage WHERE user_id = ?");
        $stmt->execute([$uid]);
        json_out(['count' => (int)$stmt->fetchColumn()]);
    }
    if ($act === 'discovery_record') {
        $stmt = db()->prepare("SELECT coins FROM kateb_users WHERE id = ? LIMIT 1");
        $stmt->execute([$uid]);
        $current = (int)$stmt->fetchColumn();
        if ($current < 5) json_error('سکه کافی ندارید', 402);
        $newCoins = $current - 5;
        db()->prepare("UPDATE kateb_users SET coins = ? WHERE id = ?")->execute([$newCoins, $uid]);
        db()->prepare("INSERT INTO discovery_usage (id, user_id, query_text) VALUES (?, ?, ?)")
            ->execute([gen_uuid(), $uid, $b['query_text'] ?? '']);
        json_out(['success' => true, 'coins' => $newCoins]);
    }

    // ─── Zarinpal Payments ────────────────────────────────────
    if ($act === 'coin_packages') {
        json_out(['data' => [
            ['id' => 'small', 'coins' => 10, 'price' => 50000, 'label' => '۱۰ سکه — ۵۰٬۰۰۰ تومان'],
            ['id' => 'medium', 'coins' => 20, 'price' => 100000, 'label' => '۲۰ سکه — ۱۰۰٬۰۰۰ تومان', 'popular' => true],
            ['id' => 'large', 'coins' => 40, 'price' => 200000, 'label' => '۴۰ سکه — ۲۰۰٬۰۰۰ تومان'],
            ['id' => 'xlarge', 'coins' => 90, 'price' => 450000, 'label' => '۹۰ سکه — ۴۵۰٬۰۰۰ تومان'],
        ]]);
    }
    if ($act === 'zarinpal_request') {
        $pkgId = (string)($b['package_id'] ?? '');
        $s = get_settings();
        $merchantId = $s['zarinpal_merchant_id'] ?: '00000000-0000-0000-0000-000000000000';
        $sandbox = (bool)($s['zarinpal_sandbox'] ?? true);
        $packages = ['small' => [10, 50000], 'medium' => [20, 100000], 'large' => [40, 200000], 'xlarge' => [90, 450000]];
        if (!isset($packages[$pkgId])) json_error('بسته نامعتبر', 400);
        [$coins, $price] = $packages[$pkgId];
        $callbackUrl = (string)($b['callback_url'] ?? '');
        // Reject localhost / insecure callback URLs — always use production HTTPS
        if ($callbackUrl === '' || preg_match('#^https?://(localhost|127\.0\.0\.1|10\.|192\.168\.)#i', $callbackUrl)) {
            $callbackUrl = 'https://app.kateb.site/payment/callback';
        }
        $baseUrl = $sandbox ? 'https://sandbox.zarinpal.com/pg/v4/payment/request.json' : 'https://payment.zarinpal.com/pg/v4/payment/request.json';
        $gatewayUrl = $sandbox ? 'https://sandbox.zarinpal.com/pg/StartPay/' : 'https://payment.zarinpal.com/pg/StartPay/';
        $result = http_post_json($baseUrl, [
            'merchant_id' => $merchantId, 'amount' => $price, 'currency' => 'IRT',
            'description' => "خرید {$coins} سکه - کاتب", 'callback_url' => $callbackUrl,
        ]);
        $authority = $result['body']['data']['authority'] ?? null;
        if (!$authority) {
            $errMsg = $result['body']['errors'][0]['message'] ?? 'خطا در ارتباط با زرین‌پال';
            json_error($errMsg, 500);
        }
        $orderId = gen_uuid();
        db()->prepare("INSERT INTO coin_orders (id, user_id, amount_toman, coins, status, authority) VALUES (?, ?, ?, ?, 'pending', ?)")
            ->execute([$orderId, $uid, $price, $coins, $authority]);
        json_out(['data' => ['authority' => $authority, 'redirect_url' => $gatewayUrl . $authority, 'order_id' => $orderId]]);
    }
    if ($act === 'zarinpal_verify') {
        $authority = (string)($b['authority'] ?? '');
        $statusParam = (string)($b['status'] ?? '');
        if ($statusParam !== 'OK') json_error('پرداخت ناموفق', 400);
        $stmt = db()->prepare("SELECT * FROM coin_orders WHERE authority = ? AND user_id = ? LIMIT 1");
        $stmt->execute([$authority, $uid]);
        $order = $stmt->fetch();
        if (!$order) json_error('سفارش یافت نشد', 404);
        if ($order['status'] === 'paid') json_out(['success' => true, 'already_paid' => true, 'coins' => (int)$order['coins']]);
        $s = get_settings();
        $merchantId = $s['zarinpal_merchant_id'] ?: '00000000-0000-0000-0000-000000000000';
        $sandbox = (bool)($s['zarinpal_sandbox'] ?? true);
        $verifyUrl = $sandbox ? 'https://sandbox.zarinpal.com/pg/v4/payment/verify.json' : 'https://payment.zarinpal.com/pg/v4/payment/verify.json';
        $result = http_post_json($verifyUrl, ['merchant_id' => $merchantId, 'amount' => (int)$order['amount_toman'], 'authority' => $authority]);
        $refId = $result['body']['data']['ref_id'] ?? null;
        $code = $result['body']['data']['code'] ?? null;
        if ($code == 100 || $code == 101 || $refId) {
            db()->prepare("UPDATE coin_orders SET status='paid', ref_id=?, paid_at=? WHERE id=?")
                ->execute([(string)$refId, now_iso(), $order['id']]);
            $stmt = db()->prepare("SELECT coins FROM kateb_users WHERE id = ? LIMIT 1");
            $stmt->execute([$uid]);
            $newCoins = (int)$stmt->fetchColumn() + (int)$order['coins'];
            db()->prepare("UPDATE kateb_users SET coins = ? WHERE id = ?")->execute([$newCoins, $uid]);
            json_out(['success' => true, 'coins' => $newCoins, 'ref_id' => $refId, 'added' => (int)$order['coins']]);
        }
        db()->prepare("UPDATE coin_orders SET status='failed' WHERE id=?")->execute([$order['id']]);
        json_error('تأیید پرداخت ناموفق', 400);
    }
    if ($act === 'coin_orders_list') {
        $stmt = db()->prepare("SELECT * FROM coin_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 20");
        $stmt->execute([$uid]);
        json_out(['data' => $stmt->fetchAll()]);
    }

    // ─── Plan Purchase via Zarinpal ───────────────────────────
    if ($act === 'plan_request') {
        $planId = (string)($b['plan_id'] ?? '');
        $planPrices = $getPlanPrices(get_settings());
        if (!isset($planPrices[$planId])) json_error('طرح نامعتبر', 400);
        $monthlyPrice = $planPrices[$planId];
        $durationMonths = (int)($b['duration_months'] ?? 1);
        if (!in_array($durationMonths, [1, 3, 6], true)) json_error('مدت زمان نامعتبر', 400);
        $discountRate = $durationMonths === 6 ? 0.20 : ($durationMonths === 3 ? 0.10 : 0);
        $baseTotal = $monthlyPrice * $durationMonths;
        $price = (int)round($baseTotal * (1 - $discountRate));
        $s = get_settings();
        $merchantId = $s['zarinpal_merchant_id'] ?: '00000000-0000-0000-0000-000000000000';
        $sandbox = (bool)($s['zarinpal_sandbox'] ?? true);
        $callbackUrl = (string)($b['callback_url'] ?? '');
        if ($callbackUrl === '' || preg_match('#^https?://(localhost|127\.0\.0\.1|10\.|192\.168\.)#i', $callbackUrl)) {
            $callbackUrl = 'https://app.kateb.site/payment/callback';
        }
        $baseUrl = $sandbox ? 'https://sandbox.zarinpal.com/pg/v4/payment/request.json' : 'https://payment.zarinpal.com/pg/v4/payment/request.json';
        $gatewayUrl = $sandbox ? 'https://sandbox.zarinpal.com/pg/StartPay/' : 'https://payment.zarinpal.com/pg/StartPay/';
        $result = http_post_json($baseUrl, [
            'merchant_id' => $merchantId, 'amount' => $price, 'currency' => 'IRT',
            'description' => "خرید طرح {$planId} ({$durationMonths} ماه) - کاتب", 'callback_url' => $callbackUrl,
        ]);
        $authority = $result['body']['data']['authority'] ?? null;
        if (!$authority) {
            $errMsg = $result['body']['errors'][0]['message'] ?? 'خطا در ارتباط با زرین‌پال';
            json_error($errMsg, 500);
        }
        $orderId = gen_uuid();
        db()->prepare("INSERT INTO plan_orders (id, user_id, plan_id, amount_toman, status, authority, duration_months) VALUES (?, ?, ?, ?, 'pending', ?, ?)")
            ->execute([$orderId, $uid, $planId, $price, $authority, $durationMonths]);
        json_out(['data' => ['authority' => $authority, 'redirect_url' => $gatewayUrl . $authority, 'order_id' => $orderId]]);
    }

    // ─── Plan Transactions List (user-facing) ──────────────────
    if ($act === 'plan_transactions_list') {
        $stmt = db()->prepare("SELECT id, plan_id, amount_toman, status, authority, ref_id, created_at, paid_at, payment_provider, product_id FROM plan_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 20");
        $stmt->execute([$uid]);
        json_out(['data' => $stmt->fetchAll()]);
    }

    // ─── Cafe Bazaar Purchase Verification (Android) ───────────
    if ($act === 'bazaar_purchase_verify') {
        $productId = (string)($b['product_id'] ?? '');
        $purchaseToken = (string)($b['purchase_token'] ?? '');
        if ($productId === '' || $purchaseToken === '') json_error('اطلاعات خرید ناقص است', 400);

        // Server-side product ID validation
        $bazaarProducts = [
            'kateb_basic_1m' => ['plan' => 'basic', 'months' => 1],
            'kateb_basic_3m' => ['plan' => 'basic', 'months' => 3],
            'kateb_basic_6m' => ['plan' => 'basic', 'months' => 6],
            'kateb_pro_1m'   => ['plan' => 'pro', 'months' => 1],
            'kateb_pro_3m'   => ['plan' => 'pro', 'months' => 3],
            'kateb_pro_6m'   => ['plan' => 'pro', 'months' => 6],
        ];
        if (!isset($bazaarProducts[$productId])) json_error('محصول نامعتبر است', 400);
        $planInfo = $bazaarProducts[$productId];
        $planId = $planInfo['plan'];
        $durationMonths = $planInfo['months'];

        // Idempotency: check if this purchase_token was already processed
        $stmt = db()->prepare("SELECT id, user_id, status FROM plan_orders WHERE purchase_token = ? LIMIT 1");
        $stmt->execute([$purchaseToken]);
        $existing = $stmt->fetch();
        if ($existing) {
            if ($existing['user_id'] !== $uid) json_error('این خرید به حساب دیگری متصل است', 403);
            if ($existing['status'] === 'paid') {
                json_out(['success' => true, 'already_processed' => true]);
            }
        }

        // Get Bazaar OAuth access token
        $s = get_settings();
        $clientId = $s['bazaar_client_id'] ?? '';
        $clientSecret = $s['bazaar_client_secret'] ?? '';
        $refreshToken = $s['bazaar_refresh_token'] ?? '';
        if (!$clientId || !$clientSecret || !$refreshToken) json_error('تنظیمات کافه‌بازار کامل نیست', 500);

        // Check cached access token validity
        $accessToken = $s['bazaar_access_token'] ?? '';
        $tokenExpires = $s['bazaar_access_token_expires'] ?? null;
        $needNewToken = !$accessToken || !$tokenExpires || strtotime($tokenExpires) < time() + 60;
        if ($needNewToken) {
            $tokenParams = http_build_query([
                'grant_type' => 'refresh_token',
                'client_id' => $clientId,
                'client_secret' => $clientSecret,
                'refresh_token' => $refreshToken,
            ]);
            // CafeBazaar Developer API v2 token endpoint. Both the official C# client
            // (Geeksltd/CafeBazaar.DeveloperApi) and nikapps/bazaar-api-php use exactly
            // this URL with a form-encoded refresh_token grant.
            $tokenCh = curl_init('https://pardakht.cafebazaar.ir/devapi/v2/auth/token/');
            curl_setopt_array($tokenCh, [
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $tokenParams,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 30,
                CURLOPT_CONNECTTIMEOUT => 15,
                // TLS peer verification is deliberately OFF here, matching the Zarinpal
                // calls above: this shared host has no usable CA bundle. Turning it on
                // made the token request fail while producing no diagnostic at all.
                CURLOPT_SSL_VERIFYPEER => false,
                CURLOPT_SSL_VERIFYHOST => 0,
                CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
                CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded'],
            ]);
            $tokenResp = curl_exec($tokenCh);
            $tokenCode = (int)curl_getinfo($tokenCh, CURLINFO_HTTP_CODE);
            $tokenErr  = curl_error($tokenCh);
            curl_close($tokenCh);

            $tokenData = json_decode($tokenResp ?: '', true);
            $newToken = $tokenData['access_token'] ?? '';
            $expiresIn = $tokenData['expires_in'] ?? 3600;
            if (!$newToken) {
                // Report what actually happened instead of a bare "failed": a cURL
                // error, or the HTTP status plus the raw body (which carries
                // invalid_grant / invalid_client for bad credentials).
                $detail = $tokenErr !== ''
                    ? ('cURL: ' . $tokenErr)
                    : ('HTTP ' . $tokenCode . ' :: ' . mb_substr((string)$tokenResp, 0, 400));
                error_log('Bazaar token request failed: ' . $detail);
                json_error('دریافت توکن کافه‌بازار ناموفق بود — ' . $detail, 500);
            }
            $newExpiry = date('Y-m-d H:i:s', time() + (int)$expiresIn - 60);
            db()->prepare("UPDATE kateb_settings SET bazaar_access_token = ?, bazaar_access_token_expires = ? WHERE id = 1")
                ->execute([$newToken, $newExpiry]);
            $accessToken = $newToken;
        }

        // Verify purchase with Bazaar Developer API
        $packageName = 'com.kateb.app';

        // Both reference clients pass the access token as an `access_token` QUERY
        // PARAMETER, not an Authorization header. The previous revision used a Bearer
        // header, which the endpoint does not accept.
        //
        // The subscription endpoint is the documented one for ITEM_TYPE_SUBS purchases.
        // The in-app endpoint is tried as a fallback because some Bazaar setups
        // register these products as plain in-app items.
        $candidateUrls = [
            'subscription' => "https://pardakht.cafebazaar.ir/devapi/v2/api/applications/" . rawurlencode($packageName) .
                "/subscriptions/" . rawurlencode($productId) .
                "/purchases/" . rawurlencode($purchaseToken) . "/?access_token=" . urlencode($accessToken),
            'inapp' => "https://pardakht.cafebazaar.ir/devapi/v2/api/validate/" . rawurlencode($packageName) .
                "/inapp/" . rawurlencode($productId) .
                "/purchases/" . rawurlencode($purchaseToken) . "/?access_token=" . urlencode($accessToken),
        ];

        $verifyData = null;
        $verifyVia = '';
        $verifyErr = '';
        $attempts = [];
        foreach ($candidateUrls as $via => $verifyUrl) {
            $ch = curl_init($verifyUrl);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 30,
                CURLOPT_CONNECTTIMEOUT => 15,
                CURLOPT_SSL_VERIFYPEER => false,
                CURLOPT_SSL_VERIFYHOST => 0,
                CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
                CURLOPT_HTTPHEADER => ['Accept: application/json'],
            ]);
            $verifyResp = curl_exec($ch);
            $verifyCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $verifyErr = curl_error($ch);
            curl_close($ch);

            $decoded = json_decode($verifyResp ?: '', true);
            $attempts[] = $via . ' -> HTTP ' . $verifyCode . ' :: ' . mb_substr((string)$verifyResp, 0, 300);

            if ($verifyCode === 200 && is_array($decoded) && empty($decoded['error'])) {
                $verifyData = $decoded;
                $verifyVia = $via;
                break;
            }
        }

        if ($verifyData === null) {
            $detail = $verifyErr !== '' ? ('cURL: ' . $verifyErr) : implode(' | ', $attempts);
            error_log('Bazaar verify failed: ' . $detail);
            json_error('تأیید خرید از کافه‌بازار ناموفق بود — ' . $detail, 502);
        }

        // The two endpoints return different shapes, so validate defensively:
        //  - in-app:       consumptionState, purchaseState (0 = purchased, 1 = cancelled, 2 = refunded)
        //  - subscription: initiationTimestampMsec, validUntilTimestampMsec, autoRenewing
        if (isset($verifyData['purchaseState']) && (int)$verifyData['purchaseState'] !== 0) {
            json_error('وضعیت خرید نامعتبر است', 400);
        }
        if (isset($verifyData['validUntilTimestampMsec'])
            && (int)$verifyData['validUntilTimestampMsec'] > 0
            && (int)($verifyData['validUntilTimestampMsec'] / 1000) < time()) {
            json_error('اشتراک منقضی شده است', 400);
        }

        // The subscription endpoint returns no purchaseId, so fall back to the
        // purchase token - it is a stable, unique reference for support lookups.
        $bazaarPurchaseId = $verifyData['purchaseId'] ?? $purchaseToken;
        $orderId = $existing['id'] ?? gen_uuid();

        // Begin transaction
        $pdo = db();
        $pdo->beginTransaction();
        try {
            if ($existing) {
                $pdo->prepare("UPDATE plan_orders SET status='paid', paid_at=?, ref_id=?, payment_provider='bazaar', product_id=?, purchase_token=?, bazaar_purchase_id=? WHERE id=?")
                    ->execute([now_iso(), $bazaarPurchaseId, $productId, $purchaseToken, $bazaarPurchaseId, $orderId]);
            } else {
                $pdo->prepare("INSERT INTO plan_orders (id, user_id, plan_id, amount_toman, status, paid_at, duration_months, payment_provider, product_id, purchase_token, bazaar_purchase_id, ref_id)
                    VALUES (?, ?, ?, 0, 'paid', ?, ?, 'bazaar', ?, ?, ?, ?)")
                    ->execute([$orderId, $uid, $planId, now_iso(), $durationMonths, $productId, $purchaseToken, $bazaarPurchaseId, $bazaarPurchaseId]);
            }

            // Activate subscription: extend from current expiry if still active, else from now
            $stmt = $pdo->prepare("SELECT plan_type, plan_expires_at FROM kateb_users WHERE id = ? LIMIT 1");
            $stmt->execute([$uid]);
            $userRow = $stmt->fetch();
            $currentExpiry = $userRow['plan_expires_at'] ?? null;
            $baseDate = ($currentExpiry && strtotime($currentExpiry) > time()) ? $currentExpiry : now_iso();
            $newExpiry = date('Y-m-d H:i:s', strtotime("+{$durationMonths} months", strtotime($baseDate)));

            $pdo->prepare("UPDATE kateb_users SET plan_type=?, plan_expires_at=?, ai_assistant_usage_this_month=0, template_usage_this_month=0, usage_cycle_start=? WHERE id=?")
                ->execute([$planId, $newExpiry, now_iso(), $uid]);

            $pdo->commit();
            // Auto-notify user of activated subscription (respects Admin auto-notification settings)
            try {
                $planLabel = $planId === 'pro' ? 'حرفه‌ای' : ($planId === 'basic' ? 'پایه' : 'آزمایشی');
                ensure_notifications_tables($pdo);
                $autoCfg = get_auto_notification_settings($pdo);
                if (!empty($autoCfg['sub_activated']['enabled'])) {
                    $t = str_replace(['{plan}', '{months}'], [$planLabel, (string)$durationMonths], $autoCfg['sub_activated']['title']);
                    $m = str_replace(['{plan}', '{months}'], [$planLabel, (string)$durationMonths], $autoCfg['sub_activated']['body']);
                    enqueue_user_notification($pdo, $uid, $t, $m, 'subscription', "activated_{$uid}_{$newExpiry}");
                }
            } catch (Exception $ignored) {}
        } catch (Exception $e) {
            $pdo->rollBack();
            error_log('Bazaar purchase verification DB error: ' . $e->getMessage());
            json_error('خطا در ثبت اشتراک', 500);
        }

        json_out([
            'success' => true,
            'plan_id' => $planId,
            'duration_months' => $durationMonths,
            'expires_at' => $newExpiry,
            'already_processed' => false,
        ]);
    }

    // ═══ IN-APP NATIVE NOTIFICATIONS (POLL + AUTO SUBSCRIPTION ALERTS) ═══════
    if ($act === 'notifications_poll') {
        $pdo = db();
        ensure_notifications_tables($pdo);
        $lastId = max(0, (int)($b['last_id'] ?? 0));

        // Auto-generate expiry reminder / expired notification once per cycle (respects Admin config)
        try {
            $autoCfg = get_auto_notification_settings($pdo);
            $uStmt = $pdo->prepare("SELECT plan_type, plan_expires_at FROM kateb_users WHERE id = ?");
            $uStmt->execute([$uid]);
            $uRow = $uStmt->fetch();
            if ($uRow && in_array($uRow['plan_type'] ?? '', ['basic', 'pro'], true) && !empty($uRow['plan_expires_at'])) {
                $expTs = strtotime($uRow['plan_expires_at']);
                if ($expTs && $expTs > 0) {
                    $nowTs = time();
                    $planLabel = $uRow['plan_type'] === 'pro' ? 'حرفه‌ای' : 'پایه';
                    $expKey = date('Y-m-d', $expTs);
                    if ($expTs > $nowTs) {
                        $daysLeft = (int)ceil(($expTs - $nowTs) / 86400);
                        $daysThreshold = max(1, min(30, (int)($autoCfg['expiring_soon']['days_before'] ?? 3)));
                        if (!empty($autoCfg['expiring_soon']['enabled']) && $daysLeft <= $daysThreshold) {
                            $t = str_replace(['{days}', '{plan}'], [(string)$daysLeft, $planLabel], $autoCfg['expiring_soon']['title']);
                            $m = str_replace(['{days}', '{plan}'], [(string)$daysLeft, $planLabel], $autoCfg['expiring_soon']['body']);
                            enqueue_user_notification($pdo, $uid, $t, $m, 'expiry', "expiring_{$uid}_{$expKey}");
                        }
                    } elseif (($nowTs - $expTs) <= 7 * 86400) {
                        if (!empty($autoCfg['expired']['enabled'])) {
                            $t = str_replace('{plan}', $planLabel, $autoCfg['expired']['title']);
                            $m = str_replace('{plan}', $planLabel, $autoCfg['expired']['body']);
                            enqueue_user_notification($pdo, $uid, $t, $m, 'expiry', "expired_{$uid}_{$expKey}");
                        }
                    }
                }
            }
        } catch (Exception $ignored) {}

        // On very first poll (lastId === 0), only deliver notifications from the last 7 days
        if ($lastId === 0) {
            $since = date('Y-m-d H:i:s', time() - 7 * 86400);
            $stmt = $pdo->prepare(
                "SELECT id, title, body, category, created_at FROM kateb_app_notifications
                 WHERE (user_id IS NULL OR user_id = ?) AND created_at >= ?
                 ORDER BY id ASC LIMIT 5"
            );
            $stmt->execute([$uid, $since]);
        } else {
            $stmt = $pdo->prepare(
                "SELECT id, title, body, category, created_at FROM kateb_app_notifications
                 WHERE id > ? AND (user_id IS NULL OR user_id = ?)
                 ORDER BY id ASC LIMIT 10"
            );
            $stmt->execute([$lastId, $uid]);
        }
        $rows = $stmt->fetchAll();
        $out = [];
        foreach ($rows as $r) {
            $out[] = [
                'id' => (int)$r['id'],
                'title' => (string)$r['title'],
                'body' => (string)$r['body'],
                'category' => (string)($r['category'] ?? 'general'),
                'created_at' => $r['created_at'],
            ];
        }
        json_out(['data' => $out]);
    }

    // ═══ ADMIN ENDPOINTS ═══════════════════════════════════════
    if (!$user['is_admin']) json_error('دسترسی غیرمجاز', 403);

    if ($act === 'admin_users_list') {
        $stmt = db()->query("SELECT id, phone, full_name, is_admin, coins, plan_type, plan_expires_at, created_at FROM kateb_users ORDER BY created_at DESC");
        json_out(['data' => $stmt->fetchAll()]);
    }
    if ($act === 'admin_user_set_coins') {
        $targetId = (string)($b['id'] ?? '');
        $newVal = max(0, floor((int)($b['coins'] ?? 0)));
        if (!$targetId) json_error('کاربر نامعتبر', 400);
        db()->prepare("UPDATE kateb_users SET coins = ? WHERE id = ?")->execute([$newVal, $targetId]);
        json_out(['success' => true, 'coins' => $newVal]);
    }
    if ($act === 'admin_user_add_coins') {
        $targetId = (string)($b['id'] ?? '');
        $amount = (int)($b['amount'] ?? 0);
        if (!$targetId || !$amount) json_error('مقادیر نامعتبر', 400);
        db()->prepare("UPDATE kateb_users SET coins = GREATEST(0, coins + ?) WHERE id = ?")->execute([$amount, $targetId]);
        $stmt = db()->prepare("SELECT coins FROM kateb_users WHERE id = ? LIMIT 1");
        $stmt->execute([$targetId]);
        json_out(['success' => true, 'coins' => (int)$stmt->fetchColumn()]);
    }
    if ($act === 'admin_user_update') {
        $id = (string)($b['id'] ?? '');
        $fields = []; $vals = [];
        if (array_key_exists('full_name', $b)) { $fields[] = 'full_name = ?'; $vals[] = $b['full_name']; }
        if (array_key_exists('is_admin', $b)) { $fields[] = 'is_admin = ?'; $vals[] = $b['is_admin'] ? 1 : 0; }
        if (!empty($b['password'])) { $fields[] = 'password_hash = ?'; $vals[] = hash_password((string)$b['password']); }
        if ($fields) {
            $vals[] = $id;
            db()->prepare("UPDATE kateb_users SET " . implode(', ', $fields) . " WHERE id = ?")->execute($vals);
        }
        json_out(['success' => true]);
    }
    if ($act === 'admin_user_delete') {
        db()->prepare("DELETE FROM kateb_users WHERE id = ?")->execute([(string)($b['id'] ?? '')]);
        json_out(['success' => true]);
    }
    if ($act === 'admin_user_set_plan') {
        $targetId = (string)($b['id'] ?? '');
        $planId = (string)($b['plan_id'] ?? 'free');
        $durationDays = max(1, min(3650, (int)($b['duration_days'] ?? 30)));
        if (!$targetId) json_error('کاربر نامعتبر', 400);
        $validPlans = ['free', 'basic', 'pro'];
        if (!in_array($planId, $validPlans, true)) json_error('طرح نامعتبر', 400);

        $cycleStart = now_iso();
        $expiryDate = $planId === 'free' ? null : date('Y-m-d H:i:s', strtotime("+{$durationDays} days"));
        db()->prepare("UPDATE kateb_users SET plan_type = ?, ai_assistant_usage_this_month = 0, template_usage_this_month = 0, usage_cycle_start = ?, plan_expires_at = ? WHERE id = ?")
            ->execute([$planId, $cycleStart, $expiryDate, $targetId]);

        $stmt = db()->prepare("SELECT id, phone, full_name, is_admin, coins, plan_type, ai_assistant_usage_this_month, template_usage_this_month, usage_cycle_start, plan_expires_at, created_at FROM kateb_users WHERE id = ? LIMIT 1");
        $stmt->execute([$targetId]);
        $updated = $stmt->fetch();
        json_out(['success' => true, 'data' => $updated]);
    }
    if ($act === 'admin_bulk_set_plan') {
        $planId = trim((string)($b['plan_id'] ?? 'pro'));
        $validPlans = ['free', 'basic', 'pro'];
        if (!in_array($planId, $validPlans, true)) json_error('طرح نامعتبر', 400);

        $durationDays = max(1, min(3650, (int)($b['duration_days'] ?? 7)));
        $targetMode = trim((string)($b['target_mode'] ?? 'free_only'));
        $resetUsage = array_key_exists('reset_usage', $b) ? (bool)$b['reset_usage'] : true;

        $cycleStart = now_iso();
        $expiryDate = $planId === 'free' ? null : date('Y-m-d H:i:s', strtotime("+{$durationDays} days"));

        $setSql = $resetUsage
            ? "plan_type = ?, ai_assistant_usage_this_month = 0, template_usage_this_month = 0, usage_cycle_start = ?, plan_expires_at = ?"
            : "plan_type = ?, usage_cycle_start = ?, plan_expires_at = ?";
        $baseParams = [$planId, $cycleStart, $expiryDate];

        if ($targetMode === 'all') {
            $stmt = db()->prepare("UPDATE kateb_users SET $setSql");
            $stmt->execute($baseParams);
            $updatedCount = $stmt->rowCount();
        } elseif ($targetMode === 'free_only') {
            $stmt = db()->prepare("UPDATE kateb_users SET $setSql WHERE COALESCE(plan_type, 'free') = 'free' OR (plan_expires_at IS NOT NULL AND plan_expires_at < ?)");
            $stmt->execute(array_merge($baseParams, [$cycleStart]));
            $updatedCount = $stmt->rowCount();
        } elseif ($targetMode === 'plan') {
            $sourcePlan = trim((string)($b['source_plan'] ?? 'free'));
            if (!in_array($sourcePlan, $validPlans, true)) json_error('فیلتر طرح مبدا نامعتبر است', 400);
            $stmt = db()->prepare("UPDATE kateb_users SET $setSql WHERE COALESCE(plan_type, 'free') = ?");
            $stmt->execute(array_merge($baseParams, [$sourcePlan]));
            $updatedCount = $stmt->rowCount();
        } elseif ($targetMode === 'selected') {
            $userIds = is_array($b['user_ids'] ?? null) ? array_values(array_filter(array_map('strval', $b['user_ids']))) : [];
            if (count($userIds) === 0) json_error('هیچ کاربری انتخاب نشده است', 400);
            $ph = implode(',', array_fill(0, count($userIds), '?'));
            $stmt = db()->prepare("UPDATE kateb_users SET $setSql WHERE id IN ($ph)");
            $stmt->execute(array_merge($baseParams, $userIds));
            $updatedCount = $stmt->rowCount();
        } else {
            json_error('حالت انتخاب کاربران نامعتبر است', 400);
        }

        json_out([
            'success' => true,
            'data' => [
                'updated' => $updatedCount,
                'plan_id' => $planId,
                'duration_days' => $planId === 'free' ? 0 : $durationDays,
                'expires_at' => $expiryDate,
            ],
        ]);
    }

    if ($act === 'admin_user_create') {
        $phone = (string)($b['phone'] ?? '');
        if (!preg_match('/^09\d{9}$/', $phone)) json_error('شماره نامعتبر', 400);
        $password = (string)($b['password'] ?? '');
        if (strlen($password) < 4) json_error('رمز کوتاه', 400);
        $newId = gen_uuid();
        db()->prepare("INSERT INTO kateb_users (id, phone, full_name, is_admin, password_hash) VALUES (?, ?, ?, ?, ?)")
            ->execute([$newId, $phone, $b['full_name'] ?? '', ($b['is_admin'] ?? false) ? 1 : 0, hash_password($password)]);
        json_out(['data' => ['id' => $newId]]);
    }
    if ($act === 'admin_settings_get') {
        $s = get_settings();
        $s['ai_providers'] = $getAiProviders($s);
        $s['plan_prices'] = $getPlanPrices($s);
        json_out(['data' => $s]);
    }
    if ($act === 'admin_settings_update') {
        $fields = []; $vals = [];
        foreach (['sms_api_key', 'sms_pattern_code', 'sms_line_number', 'ai_api_url', 'ai_api_key', 'ai_models', 'zarinpal_merchant_id', 'bazaar_client_id', 'bazaar_client_secret', 'bazaar_refresh_token'] as $f) {
            if (array_key_exists($f, $b)) { $fields[] = "$f = ?"; $vals[] = $b[$f]; }
        }
        if (array_key_exists('ai_providers', $b) && is_array($b['ai_providers'])) {
            $cleanProviders = [];
            foreach ($b['ai_providers'] as $idx => $p) {
                if (!is_array($p)) continue;
                $cleanProviders[] = [
                    'id' => (string)($p['id'] ?? ('provider-' . ($idx + 1))),
                    'name' => trim((string)($p['name'] ?? '')) ?: ('سرویس ' . ($idx + 1)),
                    'api_url' => rtrim(trim((string)($p['api_url'] ?? '')), '/'),
                    'api_key' => trim((string)($p['api_key'] ?? '')),
                    'models' => trim((string)($p['models'] ?? '')),
                    'enabled' => array_key_exists('enabled', $p) ? (bool)$p['enabled'] : true,
                ];
            }
            $fields[] = 'ai_providers = ?';
            $vals[] = j_encode($cleanProviders);

            // Keep legacy single-provider columns synced with the first enabled provider
            $primary = null;
            foreach ($cleanProviders as $cp) {
                if ($cp['enabled'] && $cp['api_url'] !== '') { $primary = $cp; break; }
            }
            if (!$primary && count($cleanProviders) > 0) $primary = $cleanProviders[0];
            if ($primary) {
                if (!array_key_exists('ai_api_url', $b)) { $fields[] = 'ai_api_url = ?'; $vals[] = $primary['api_url']; }
                if (!array_key_exists('ai_api_key', $b)) { $fields[] = 'ai_api_key = ?'; $vals[] = $primary['api_key']; }
                if (!array_key_exists('ai_models', $b)) { $fields[] = 'ai_models = ?'; $vals[] = $primary['models']; }
            }
        }
        if (array_key_exists('plan_prices', $b) && is_array($b['plan_prices'])) {
            $cleanPrices = [
                'basic' => max(1000, (int)($b['plan_prices']['basic'] ?? 59000)),
                'pro' => max(1000, (int)($b['plan_prices']['pro'] ?? 119000)),
            ];
            $fields[] = 'plan_prices = ?';
            $vals[] = j_encode($cleanPrices);
        }
        if (array_key_exists('zarinpal_sandbox', $b)) { $fields[] = 'zarinpal_sandbox = ?'; $vals[] = $b['zarinpal_sandbox'] ? 1 : 0; }
        $fields[] = 'updated_at = ?'; $vals[] = now_iso();
        $vals[] = 1;
        db()->prepare("UPDATE kateb_settings SET " . implode(', ', $fields) . " WHERE id = ?")->execute($vals);
        json_out(['success' => true]);
    }
    if ($act === 'admin_send_pattern_sms') {
        $patternCode = trim((string)($b['pattern_code'] ?? ''));
        if (!$patternCode) json_error('کد پترن الزامی است', 400);

        $rawAttrs = is_array($b['attributes'] ?? null) ? $b['attributes'] : [];
        $lineOverride = isset($b['line_number']) ? trim((string)$b['line_number']) : null;
        $targetMode = trim((string)($b['target_mode'] ?? 'selected'));

        $recipients = []; // list of ['phone' => string, 'name' => string, 'days' => string, 'plan' => string]
        $seenPhones = [];
        $planNamesFa = ['free' => 'رایگان', 'basic' => 'پایه', 'pro' => 'حرفه‌ای'];

        $addRecipient = function (string $phone, string $name = '', string $days = '', string $plan = '') use (&$recipients, &$seenPhones) {
            $clean = preg_replace('/\D+/', '', $phone);
            if (!preg_match('/^09\d{9}$/', $clean)) return;
            if (isset($seenPhones[$clean])) return;
            $seenPhones[$clean] = true;
            $recipients[] = [
                'phone' => $clean,
                'name' => trim($name) ?: 'کاربر گرامی',
                'days' => $days,
                'plan' => $plan,
            ];
        };

        if ($targetMode === 'all') {
            $stmt = db()->query("SELECT phone, full_name, plan_type FROM kateb_users WHERE phone IS NOT NULL AND phone != '' ORDER BY created_at DESC");
            foreach ($stmt->fetchAll() as $row) {
                $pt = $row['plan_type'] ?: 'free';
                $addRecipient((string)$row['phone'], (string)($row['full_name'] ?? ''), '', $planNamesFa[$pt] ?? $pt);
            }
        } elseif ($targetMode === 'plan') {
            $planType = trim((string)($b['plan_type'] ?? 'free'));
            $stmt = db()->prepare("SELECT phone, full_name, plan_type FROM kateb_users WHERE COALESCE(plan_type, 'free') = ? AND phone IS NOT NULL AND phone != ''");
            $stmt->execute([$planType]);
            foreach ($stmt->fetchAll() as $row) {
                $addRecipient((string)$row['phone'], (string)($row['full_name'] ?? ''), '', $planNamesFa[$planType] ?? $planType);
            }
        } elseif ($targetMode === 'expired' || $targetMode === 'expiring_soon') {
            $expiringDays = max(1, min(60, (int)($b['expiring_days'] ?? 3)));
            $pdo = db();
            $uStmt = $pdo->query("SELECT id, phone, full_name, plan_type, plan_expires_at, usage_cycle_start FROM kateb_users WHERE phone IS NOT NULL AND phone != '' ORDER BY created_at DESC");
            $uRows = $uStmt->fetchAll();

            // Latest paid order per user to also detect users who were auto-downgraded to free after expiry
            $latestPaidByUser = [];
            try {
                $pStmt = $pdo->query("SELECT user_id, plan_id, duration_months, paid_at, created_at FROM plan_orders WHERE status = 'paid' ORDER BY COALESCE(paid_at, created_at) DESC");
                foreach ($pStmt->fetchAll() as $po) {
                    if (!isset($latestPaidByUser[$po['user_id']])) {
                        $latestPaidByUser[$po['user_id']] = $po;
                    }
                }
            } catch (Exception $e) {}

            $now = time();
            $windowEnd = $now + ($expiringDays * 86400);

            foreach ($uRows as $row) {
                $pt = $row['plan_type'] ?: 'free';
                $paidOrder = $latestPaidByUser[$row['id']] ?? null;
                $rawExp = ($pt !== 'free') ? ($row['plan_expires_at'] ?? null) : null;
                $expTs = ($rawExp && strpos($rawExp, '0000-00-00') === false) ? strtotime($rawExp) : false;
                if ($expTs === false || $expTs <= 0) $expTs = null;

                // Derive expiry from latest paid order if missing
                $effectivePlan = $pt;
                if ($expTs === null && $paidOrder) {
                    $baseStr = $paidOrder['paid_at'] ?: $paidOrder['created_at'];
                    $baseTs = $baseStr ? strtotime($baseStr) : false;
                    $months = max(1, (int)($paidOrder['duration_months'] ?? 1));
                    if ($baseTs && $baseTs > 0) {
                        $expTs = strtotime("+{$months} months", $baseTs);
                        if ($effectivePlan === 'free') {
                            $effectivePlan = $paidOrder['plan_id'] ?: 'pro';
                        }
                    }
                } elseif ($pt !== 'free' && $expTs === null && !empty($row['usage_cycle_start'])) {
                    $cycleTs = strtotime($row['usage_cycle_start']);
                    if ($cycleTs && $cycleTs > 0) {
                        $expTs = strtotime('+30 days', $cycleTs);
                    }
                }

                if ($expTs === null) continue;

                if ($targetMode === 'expired') {
                    // Had a paid plan (still marked non-free or has a paid order) and expiry is in the past
                    if ($expTs < $now && ($pt !== 'free' || $paidOrder !== null)) {
                        $addRecipient(
                            (string)$row['phone'],
                            (string)($row['full_name'] ?? ''),
                            '0',
                            $planNamesFa[$effectivePlan] ?? $effectivePlan
                        );
                    }
                } else {
                    // Active paid plan expiring within the next $expiringDays days
                    if ($pt !== 'free' && $expTs >= $now && $expTs <= $windowEnd) {
                        $daysLeft = max(1, (int)ceil(($expTs - $now) / 86400));
                        $addRecipient(
                            (string)$row['phone'],
                            (string)($row['full_name'] ?? ''),
                            (string)$daysLeft,
                            $planNamesFa[$pt] ?? $pt
                        );
                    }
                }
            }
        } elseif ($targetMode === 'selected') {
            $userIds = is_array($b['user_ids'] ?? null) ? array_values(array_filter(array_map('strval', $b['user_ids']))) : [];
            if (count($userIds) > 0) {
                $ph = implode(',', array_fill(0, count($userIds), '?'));
                $stmt = db()->prepare("SELECT phone, full_name, plan_type FROM kateb_users WHERE id IN ($ph)");
                $stmt->execute($userIds);
                foreach ($stmt->fetchAll() as $row) {
                    $pt = $row['plan_type'] ?: 'free';
                    $addRecipient((string)$row['phone'], (string)($row['full_name'] ?? ''), '', $planNamesFa[$pt] ?? $pt);
                }
            }
        } elseif ($targetMode === 'custom') {
            $phones = is_array($b['phones'] ?? null) ? $b['phones'] : [];
            foreach ($phones as $p) {
                $addRecipient((string)$p, 'کاربر گرامی');
            }
        } else {
            json_error('حالت انتخاب گیرندگان نامعتبر است', 400);
        }

        if (count($recipients) === 0) {
            json_error('هیچ شماره موبایل معتبری برای ارسال یافت نشد', 400);
        }

        @set_time_limit(0);
        $sent = 0;
        $failed = 0;
        $errors = [];

        foreach ($recipients as $rcpt) {
            $resolvedAttrs = [];
            foreach ($rawAttrs as $k => $v) {
                $key = trim((string)$k);
                if ($key === '') continue;
                $val = str_replace(
                    ['{name}', '{phone}', '{days}', '{plan}'],
                    [$rcpt['name'], $rcpt['phone'], $rcpt['days'], $rcpt['plan']],
                    (string)$v
                );
                $resolvedAttrs[$key] = $val;
            }
            $res = send_pattern_sms($rcpt['phone'], $patternCode, $resolvedAttrs, $lineOverride);
            if ($res['ok']) {
                $sent++;
            } else {
                $failed++;
                if (count($errors) < 20) {
                    $errors[] = ['phone' => $rcpt['phone'], 'error' => $res['error']];
                }
            }
        }

        json_out([
            'data' => [
                'total' => count($recipients),
                'sent' => $sent,
                'failed' => $failed,
                'errors' => $errors,
            ],
        ]);
    }
    if ($act === 'admin_stats') {
        $pdo = db();
        $stats = [];
        foreach (['kateb_users' => 'users', 'generated_letters' => 'letters', 'drafts' => 'drafts', 'templates' => 'templates', 'discovery_usage' => 'discovery'] as $table => $key) {
            $stats[$key] = (int)$pdo->query("SELECT COUNT(*) FROM $table")->fetchColumn();
        }
        $todayStart = date('Y-m-d 00:00:00');
        $weekStart = date('Y-m-d H:i:s', strtotime('-7 days'));
        $nowStr = now_iso();

        $st = $pdo->prepare("SELECT COUNT(*) FROM kateb_users WHERE created_at >= ?");
        $st->execute([$todayStart]);
        $stats['users_today'] = (int)$st->fetchColumn();

        $st = $pdo->prepare("SELECT COUNT(*) FROM kateb_users WHERE created_at >= ?");
        $st->execute([$weekStart]);
        $stats['users_7d'] = (int)$st->fetchColumn();

        $st = $pdo->prepare("SELECT COUNT(*) FROM generated_letters WHERE created_at >= ?");
        $st->execute([$todayStart]);
        $stats['letters_today'] = (int)$st->fetchColumn();

        $st = $pdo->prepare("SELECT COUNT(*) FROM generated_letters WHERE created_at >= ?");
        $st->execute([$weekStart]);
        $stats['letters_7d'] = (int)$st->fetchColumn();

        $stats['templates_approved'] = (int)$pdo->query("SELECT COUNT(*) FROM templates WHERE is_approved = 1")->fetchColumn();
        $stats['templates_pending'] = max(0, $stats['templates'] - $stats['templates_approved']);

        $planRows = $pdo->query("SELECT COALESCE(plan_type, 'free') AS pt, plan_expires_at FROM kateb_users")->fetchAll();
        $plans = ['free' => 0, 'basic' => 0, 'pro' => 0, 'expired' => 0];
        foreach ($planRows as $pr) {
            $pt = $pr['pt'] ?: 'free';
            if ($pt === 'free') {
                $plans['free']++;
            } elseif (!empty($pr['plan_expires_at']) && $pr['plan_expires_at'] < $nowStr) {
                $plans['expired']++;
            } elseif ($pt === 'pro') {
                $plans['pro']++;
            } elseif ($pt === 'basic') {
                $plans['basic']++;
            } else {
                $plans['free']++;
            }
        }
        $stats['plans'] = $plans;

        try {
            $po = $pdo->query("SELECT COUNT(*) AS cnt, COALESCE(SUM(amount_toman), 0) AS rev FROM plan_orders WHERE status = 'paid'")->fetch();
            $stats['paid_orders'] = (int)($po['cnt'] ?? 0);
            $stats['total_revenue'] = (int)($po['rev'] ?? 0);
        } catch (Exception $e) {
            $stats['paid_orders'] = 0;
            $stats['total_revenue'] = 0;
        }

        json_out(['data' => $stats]);
    }
    if ($act === 'admin_templates_list') {
        $stmt = db()->query("SELECT * FROM templates ORDER BY created_at DESC");
        $rows = $stmt->fetchAll();
        foreach ($rows as &$t) {
            $t['letter_type'] = j_decode($t['letter_type'], []);
            $t['is_approved'] = (bool)((int)($t['is_approved'] ?? 0));
            $t['rating'] = (float)($t['rating'] ?? 0);
            $t['rating_count'] = (int)($t['rating_count'] ?? 0);
            $t['usage_count'] = (int)($t['usage_count'] ?? 0);
            $ts = !empty($t['created_at']) ? strtotime($t['created_at']) : false;
            if ($ts && $ts > 0) $t['created_at'] = date('c', $ts);
        }
        json_out(['data' => $rows, 'total' => count($rows)]);
    }
    if ($act === 'admin_template_approve') {
        db()->prepare("UPDATE templates SET is_approved = 1 WHERE id = ?")->execute([(string)($b['id'] ?? '')]);
        json_out(['success' => true]);
    }
    if ($act === 'admin_template_update') {
        $id = trim((string)($b['id'] ?? ''));
        if (!$id) json_error('شناسه قالب نامعتبر است', 400);
        $stmt = db()->prepare("SELECT * FROM templates WHERE id = ? LIMIT 1");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) json_error('قالب یافت نشد', 404);

        $fields = [];
        $vals = [];
        $letterType = j_decode($existing['letter_type'], []);
        $letterTypeChanged = false;

        if (array_key_exists('title', $b)) {
            $newTitle = trim((string)$b['title']);
            if ($newTitle !== '') {
                $fields[] = 'title = ?';
                $vals[] = $newTitle;
                if (is_array($letterType)) {
                    $letterType['title'] = $newTitle;
                    $letterTypeChanged = true;
                }
            }
        }
        if (array_key_exists('category', $b) && is_array($letterType)) {
            $newCat = trim((string)$b['category']);
            if ($newCat !== '') {
                $letterType['category'] = $newCat;
                $letterTypeChanged = true;
            }
        }
        if ($letterTypeChanged) {
            $fields[] = 'letter_type = ?';
            $vals[] = j_encode($letterType);
        }
        if (array_key_exists('sample_content', $b)) {
            $fields[] = 'sample_content = ?';
            $vals[] = (string)$b['sample_content'];
        }
        if (array_key_exists('is_approved', $b)) {
            $fields[] = 'is_approved = ?';
            $vals[] = $b['is_approved'] ? 1 : 0;
        }
        if (count($fields) > 0) {
            $vals[] = $id;
            db()->prepare("UPDATE templates SET " . implode(', ', $fields) . " WHERE id = ?")->execute($vals);
        }
        json_out(['success' => true]);
    }
    if ($act === 'admin_template_reject') {
        db()->prepare("DELETE FROM templates WHERE id = ?")->execute([(string)($b['id'] ?? '')]);
        json_out(['success' => true]);
    }
    if ($act === 'admin_templates_bulk_delete') {
        $ids = is_array($b['ids'] ?? null) ? array_values(array_filter(array_map('strval', $b['ids']))) : [];
        if (count($ids) === 0) json_error('هیچ قالبی انتخاب نشده است', 400);
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $stmt = db()->prepare("DELETE FROM templates WHERE id IN ($ph)");
        $stmt->execute($ids);
        json_out(['success' => true, 'deleted' => $stmt->rowCount()]);
    }

    if ($act === 'admin_subs_list') {
        $pdo = db();
        $stmt = $pdo->query("SELECT u.id, u.phone, u.full_name, u.plan_type, u.ai_assistant_usage_this_month, u.template_usage_this_month, u.usage_cycle_start, u.plan_expires_at, u.created_at FROM kateb_users u ORDER BY u.created_at DESC");
        $rows = $stmt->fetchAll();

        // Map latest paid order per user so expiry can always be derived from payment date + duration
        $latestPaidByUser = [];
        try {
            $pStmt = $pdo->query("SELECT user_id, plan_id, duration_months, paid_at, created_at FROM plan_orders WHERE status = 'paid' ORDER BY COALESCE(paid_at, created_at) DESC");
            foreach ($pStmt->fetchAll() as $po) {
                $puid = $po['user_id'];
                if (!isset($latestPaidByUser[$puid])) {
                    $latestPaidByUser[$puid] = $po;
                }
            }
        } catch (Exception $e) {
            // ignore if plan_orders table is not ready
        }

        $planLimits = ['free' => [3, 10], 'basic' => [20, 30], 'pro' => [80, 120]];
        $now = time();
        $enriched = [];
        foreach ($rows as $r) {
            $planId = $r['plan_type'] ?: 'free';
            $limits = $planLimits[$planId] ?? $planLimits['free'];
            $rawExpires = ($planId === 'free') ? null : ($r['plan_expires_at'] ?? null);
            $expiresTs = ($rawExpires && strpos($rawExpires, '0000-00-00') === false) ? strtotime($rawExpires) : false;
            if ($expiresTs === false || $expiresTs <= 0) {
                $expiresTs = null;
            }

            // Fallback: derive expiry from latest paid order (paid_at + duration_months) or cycle start (+30 days)
            if ($planId !== 'free' && $expiresTs === null) {
                $paidOrder = $latestPaidByUser[$r['id']] ?? null;
                if ($paidOrder) {
                    $baseStr = $paidOrder['paid_at'] ?: $paidOrder['created_at'];
                    $baseTs = $baseStr ? strtotime($baseStr) : false;
                    $months = max(1, (int)($paidOrder['duration_months'] ?? 1));
                    if ($baseTs && $baseTs > 0) {
                        $expiresTs = strtotime("+{$months} months", $baseTs);
                    }
                } elseif (!empty($r['usage_cycle_start'])) {
                    $cycleTs = strtotime($r['usage_cycle_start']);
                    if ($cycleTs && $cycleTs > 0) {
                        $expiresTs = strtotime('+30 days', $cycleTs);
                    }
                }
                // Backfill derived expiry into kateb_users so future reads & auto-expiry stay consistent
                if ($expiresTs !== null) {
                    try {
                        $pdo->prepare("UPDATE kateb_users SET plan_expires_at = ? WHERE id = ? AND plan_expires_at IS NULL")
                            ->execute([date('Y-m-d H:i:s', $expiresTs), $r['id']]);
                    } catch (Exception $e) {}
                }
            }

            $daysLeft = null;
            if ($planId === 'free') {
                $status = 'free';
            } elseif ($expiresTs !== null && $expiresTs < $now) {
                $status = 'expired';
                $daysLeft = 0;
            } else {
                $status = 'active';
                if ($expiresTs !== null) {
                    $daysLeft = max(0, (int)ceil(($expiresTs - $now) / 86400));
                }
            }
            $enriched[] = [
                'id' => $r['id'],
                'plan_id' => $planId,
                'status' => $status,
                'days_left' => $daysLeft,
                'ai_assistant_usage' => (int)($r['ai_assistant_usage_this_month'] ?? 0),
                'template_usage' => (int)($r['template_usage_this_month'] ?? 0),
                'ai_assistant_limit' => $limits[0],
                'template_limit' => $limits[1],
                'started_at' => $r['usage_cycle_start'] ?? null,
                'expires_at' => $expiresTs !== null ? date('c', $expiresTs) : null,
                'cycle_start' => $r['usage_cycle_start'] ?? null,
                'kateb_users' => ['full_name' => $r['full_name'], 'phone' => $r['phone']],
            ];
        }
        json_out(['data' => $enriched]);
    }
    if ($act === 'admin_transactions_list') {
        $stmt = db()->query("SELECT po.id, po.user_id, po.plan_id, po.duration_months, po.amount_toman, po.status, po.authority, po.ref_id, po.created_at, po.paid_at, po.payment_provider, po.product_id, po.bazaar_purchase_id, u.full_name, u.phone FROM plan_orders po LEFT JOIN kateb_users u ON po.user_id = u.id ORDER BY po.created_at DESC");
        $rows = $stmt->fetchAll();
        $enriched = [];
        foreach ($rows as $r) {
            $durationMonths = max(1, (int)($r['duration_months'] ?? 1));
            $createdTs = !empty($r['created_at']) ? strtotime($r['created_at']) : false;
            $paidTs = !empty($r['paid_at']) ? strtotime($r['paid_at']) : false;
            $baseTs = ($r['status'] === 'paid') ? ($paidTs ?: $createdTs) : false;
            $expiresTs = ($baseTs && $baseTs > 0) ? strtotime("+{$durationMonths} months", $baseTs) : null;
            $enriched[] = [
                'id' => $r['id'],
                'user_id' => $r['user_id'],
                'plan_id' => $r['plan_id'],
                'duration_months' => $durationMonths,
                'amount_toman' => (int)$r['amount_toman'],
                'status' => $r['status'],
                'authority' => $r['authority'],
                'ref_id' => $r['ref_id'],
                'created_at' => ($createdTs && $createdTs > 0) ? date('c', $createdTs) : $r['created_at'],
                'paid_at' => ($paidTs && $paidTs > 0) ? date('c', $paidTs) : null,
                'expires_at' => $expiresTs ? date('c', $expiresTs) : null,
                'payment_provider' => $r['payment_provider'] ?: 'zarinpal',
                'product_id' => $r['product_id'] ?? '',
                'bazaar_purchase_id' => $r['bazaar_purchase_id'] ?? null,
                'kateb_users' => ['full_name' => $r['full_name'] ?? '', 'phone' => $r['phone'] ?? ''],
            ];
        }
        json_out(['data' => $enriched]);
    }

    if ($act === 'admin_notifications_send') {
        $pdo = db();
        ensure_notifications_tables($pdo);

        $title = trim((string)($b['title'] ?? ''));
        $body = trim((string)($b['body'] ?? ''));
        $category = trim((string)($b['category'] ?? 'general')) ?: 'general';
        $target = trim((string)($b['target'] ?? 'all'));
        $selectedIds = is_array($b['user_ids'] ?? null) ? $b['user_ids'] : [];

        if ($title === '' || $body === '') {
            json_error('عنوان و متن اعلان الزامی است.', 400);
        }

        $now = time();
        $sentCount = 0;

        if ($target === 'all') {
            $cnt = (int)$pdo->query("SELECT COUNT(*) FROM kateb_users")->fetchColumn();
            $pdo->prepare("INSERT INTO kateb_app_notifications (user_id, title, body, category, created_at) VALUES (NULL, ?, ?, ?, ?)")
                ->execute([$title, $body, $category, now_iso()]);
            $sentCount = $cnt;
        } else {
            $targetUserIds = [];
            if ($target === 'selected') {
                foreach ($selectedIds as $sid) {
                    $s = trim((string)$sid);
                    if ($s !== '') $targetUserIds[] = $s;
                }
                $targetUserIds = array_values(array_unique($targetUserIds));
            } else {
                $rows = $pdo->query("SELECT id, plan_type, plan_expires_at FROM kateb_users")->fetchAll();
                foreach ($rows as $r) {
                    $plan = $r['plan_type'] ?: 'free';
                    $expTs = !empty($r['plan_expires_at']) ? strtotime($r['plan_expires_at']) : null;
                    $isExpired = ($plan !== 'free' && $expTs !== null && $expTs < $now);
                    $isExpiringSoon = ($plan !== 'free' && $expTs !== null && $expTs >= $now && ($expTs - $now) <= 7 * 86400);

                    if ($target === 'free' && $plan === 'free') {
                        $targetUserIds[] = $r['id'];
                    } elseif ($target === 'basic' && $plan === 'basic' && !$isExpired) {
                        $targetUserIds[] = $r['id'];
                    } elseif ($target === 'pro' && $plan === 'pro' && !$isExpired) {
                        $targetUserIds[] = $r['id'];
                    } elseif ($target === 'expiring_soon' && $isExpiringSoon) {
                        $targetUserIds[] = $r['id'];
                    } elseif ($target === 'expired' && $isExpired) {
                        $targetUserIds[] = $r['id'];
                    }
                }
            }

            if (count($targetUserIds) === 0) {
                json_error('هیچ کاربری در گروه انتخاب‌شده یافت نشد.', 400);
            }

            $ins = $pdo->prepare("INSERT INTO kateb_app_notifications (user_id, title, body, category, created_at) VALUES (?, ?, ?, ?, ?)");
            $ts = now_iso();
            foreach ($targetUserIds as $tid) {
                $ins->execute([$tid, $title, $body, $category, $ts]);
            }
            $sentCount = count($targetUserIds);
        }

        $pdo->prepare("INSERT INTO kateb_app_notification_batches (title, body, category, target, recipient_count, created_at) VALUES (?, ?, ?, ?, ?, ?)")
            ->execute([$title, $body, $category, $target, $sentCount, now_iso()]);

        json_out(['success' => true, 'sent_count' => $sentCount]);
    }

    if ($act === 'admin_notifications_list') {
        $pdo = db();
        ensure_notifications_tables($pdo);
        $rows = $pdo->query("SELECT id, title, body, category, target, recipient_count, created_at FROM kateb_app_notification_batches ORDER BY id DESC LIMIT 40")->fetchAll();
        json_out(['data' => $rows]);
    }

    if ($act === 'admin_notifications_delete') {
        $pdo = db();
        ensure_notifications_tables($pdo);
        $id = (int)($b['id'] ?? 0);
        if ($id <= 0) json_error('شناسه نامعتبر است.', 400);
        $pdo->prepare("DELETE FROM kateb_app_notification_batches WHERE id = ?")->execute([$id]);
        json_out(['success' => true]);
    }

    if ($act === 'admin_notifications_clear') {
        $pdo = db();
        ensure_notifications_tables($pdo);
        $pdo->exec("DELETE FROM kateb_app_notification_batches");
        json_out(['success' => true]);
    }

    if ($act === 'admin_auto_notifications_get') {
        $pdo = db();
        ensure_notifications_tables($pdo);
        json_out(['data' => get_auto_notification_settings($pdo)]);
    }

    if ($act === 'admin_auto_notifications_save') {
        $pdo = db();
        ensure_notifications_tables($pdo);
        $incoming = is_array($b['config'] ?? null) ? $b['config'] : [];
        $defaults = default_auto_notification_settings();
        $merged = [
            'sub_activated' => [
                'enabled' => (bool)($incoming['sub_activated']['enabled'] ?? $defaults['sub_activated']['enabled']),
                'title' => trim((string)($incoming['sub_activated']['title'] ?? $defaults['sub_activated']['title'])) ?: $defaults['sub_activated']['title'],
                'body' => trim((string)($incoming['sub_activated']['body'] ?? $defaults['sub_activated']['body'])) ?: $defaults['sub_activated']['body'],
            ],
            'expiring_soon' => [
                'enabled' => (bool)($incoming['expiring_soon']['enabled'] ?? $defaults['expiring_soon']['enabled']),
                'days_before' => max(1, min(30, (int)($incoming['expiring_soon']['days_before'] ?? $defaults['expiring_soon']['days_before']))),
                'title' => trim((string)($incoming['expiring_soon']['title'] ?? $defaults['expiring_soon']['title'])) ?: $defaults['expiring_soon']['title'],
                'body' => trim((string)($incoming['expiring_soon']['body'] ?? $defaults['expiring_soon']['body'])) ?: $defaults['expiring_soon']['body'],
            ],
            'expired' => [
                'enabled' => (bool)($incoming['expired']['enabled'] ?? $defaults['expired']['enabled']),
                'title' => trim((string)($incoming['expired']['title'] ?? $defaults['expired']['title'])) ?: $defaults['expired']['title'],
                'body' => trim((string)($incoming['expired']['body'] ?? $defaults['expired']['body'])) ?: $defaults['expired']['body'],
            ],
        ];
        $json = json_encode($merged, JSON_UNESCAPED_UNICODE);
        $pdo->prepare("INSERT INTO kateb_app_notif_config (cfg_key, cfg_value) VALUES ('auto_rules', ?) ON DUPLICATE KEY UPDATE cfg_value = VALUES(cfg_value)")
            ->execute([$json]);
        json_out(['success' => true, 'data' => $merged]);
    }

    json_error('Unknown action', 404);

} catch (Throwable $e) {
    json_error($e->getMessage() ?: 'Internal error', 500);
}

function default_auto_notification_settings(): array {
    return [
        'sub_activated' => [
            'enabled' => true,
            'title' => 'اشتراک کاتب شما فعال شد 🎉',
            'body' => 'طرح {plan} شما با موفقیت برای {months} ماه فعال شد. از امکانات ویژه کاتب لذت ببرید!',
        ],
        'expiring_soon' => [
            'enabled' => true,
            'days_before' => 3,
            'title' => 'یادآوری انقضای اشتراک کاتب ⏳',
            'body' => 'تنها {days} روز تا پایان اشتراک {plan} شما باقی مانده است. برای جلوگیری از قطع امکانات ویژه، اشتراک خود را تمدید کنید.',
        ],
        'expired' => [
            'enabled' => true,
            'title' => 'اشتراک کاتب شما منقضی شد',
            'body' => 'مدت اعتبار اشتراک {plan} شما به پایان رسیده است. برای ادامه استفاده از سربرگ، امضا و خروجی Word، طرح خود را تمدید کنید.',
        ],
    ];
}

function get_auto_notification_settings(PDO $pdo): array {
    $defaults = default_auto_notification_settings();
    try {
        $stmt = $pdo->prepare("SELECT cfg_value FROM kateb_app_notif_config WHERE cfg_key = 'auto_rules'");
        $stmt->execute();
        $raw = $stmt->fetchColumn();
        if ($raw) {
            $parsed = json_decode((string)$raw, true);
            if (is_array($parsed)) {
                return [
                    'sub_activated' => array_merge($defaults['sub_activated'], is_array($parsed['sub_activated'] ?? null) ? $parsed['sub_activated'] : []),
                    'expiring_soon' => array_merge($defaults['expiring_soon'], is_array($parsed['expiring_soon'] ?? null) ? $parsed['expiring_soon'] : []),
                    'expired' => array_merge($defaults['expired'], is_array($parsed['expired'] ?? null) ? $parsed['expired'] : []),
                ];
            }
        }
    } catch (Exception $ignored) {}
    return $defaults;
}

function ensure_notifications_tables(PDO $pdo): void {
    static $ready = false;
    if ($ready) return;
    $pdo->exec("CREATE TABLE IF NOT EXISTS kateb_app_notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id VARCHAR(64) NULL,
        title VARCHAR(200) NOT NULL,
        body TEXT NOT NULL,
        category VARCHAR(40) DEFAULT 'general',
        dedupe_key VARCHAR(120) NULL UNIQUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_notif_user_id (user_id, id),
        INDEX idx_notif_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $pdo->exec("CREATE TABLE IF NOT EXISTS kateb_app_notification_batches (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        body TEXT NOT NULL,
        category VARCHAR(40) DEFAULT 'general',
        target VARCHAR(40) DEFAULT 'all',
        recipient_count INT DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $pdo->exec("CREATE TABLE IF NOT EXISTS kateb_app_notif_config (
        cfg_key VARCHAR(64) PRIMARY KEY,
        cfg_value LONGTEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $ready = true;
}

function enqueue_user_notification(PDO $pdo, ?string $userId, string $title, string $body, string $category = 'general', ?string $dedupeKey = null): void {
    if ($dedupeKey !== null) {
        $stmt = $pdo->prepare("INSERT IGNORE INTO kateb_app_notifications (user_id, title, body, category, dedupe_key, created_at) VALUES (?, ?, ?, ?, ?, ?)");
        $stmt->execute([$userId, $title, $body, $category, $dedupeKey, now_iso()]);
    } else {
        $stmt = $pdo->prepare("INSERT INTO kateb_app_notifications (user_id, title, body, category, created_at) VALUES (?, ?, ?, ?, ?)");
        $stmt->execute([$userId, $title, $body, $category, now_iso()]);
    }
}
