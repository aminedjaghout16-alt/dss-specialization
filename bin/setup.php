<?php
declare(strict_types=1);
// Usage: php bin/setup.php [--reset]
// Creates the database, applies database/schema.sql and loads database/seed.sql.
// --reset drops the database first.

require __DIR__ . '/../src/db.php';

$c = app_config()['db'];
$reset = in_array('--reset', $argv, true);

try {
    $server = new PDO(sprintf('mysql:host=%s;port=%d;charset=%s', $c['host'], $c['port'], $c['charset']), $c['user'], $c['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    ]);
} catch (PDOException $e) {
    fwrite(STDERR, "Cannot connect to MySQL: " . $e->getMessage() . "\nCheck config/config.php or the DB_* environment variables.\n");
    exit(1);
}

$name = '`' . str_replace('`', '', $c['name']) . '`';
if ($reset) {
    $server->exec("DROP DATABASE IF EXISTS $name");
    echo "Dropped database.\n";
}
$server->exec("CREATE DATABASE IF NOT EXISTS $name CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
$server->exec("USE $name");

$run = function (string $file) use ($server) {
    $sql = file_get_contents($file);
    $sql = preg_replace('/^\s*--.*$/m', '', $sql);
    foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) {
        $server->exec($stmt);
    }
};
$run(__DIR__ . '/../database/schema.sql');
echo "Schema applied.\n";

$empty = (int)$server->query('SELECT COUNT(*) FROM specializations')->fetchColumn() === 0
      && (int)$server->query('SELECT COUNT(*) FROM criteria')->fetchColumn() === 0;
if ($empty) {
    $run(__DIR__ . '/../database/seed.sql');
    echo "Example data loaded.\n";
} else {
    echo "Tables already contain data, seed skipped (use --reset to start over).\n";
}
echo "Done. Start the app with: php -S localhost:8000 -t public\n";
