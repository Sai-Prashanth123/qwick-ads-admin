<?php
/* Creates the tables. Runs from the command line only: php install.php */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$c = require getenv('QWICK_CONFIG') ?: dirname(__DIR__, 2) . '/qwick-config.php';
$db = new PDO("mysql:host={$c['db_host']};port=3306;dbname={$c['db_name']};charset=utf8mb4", $c['db_user'], $c['db_password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
foreach (array_filter(array_map('trim', explode(';', file_get_contents(__DIR__ . '/schema.sql')))) as $sql) $db->exec($sql);
echo 'Tables ready: ' . implode(', ', $db->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN)) . PHP_EOL;
