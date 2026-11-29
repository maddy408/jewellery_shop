<?php

function get_pdo(): PDO
{
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }

    $config = require __DIR__ . '/config.php';
    $db = $config['db'];
    date_default_timezone_set($config['app']['timezone']);

    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $db['host'], $db['port'], $db['database']);
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];
    if (!empty($db['ssl'])) {
        if (!empty($db['ssl_ca'])) {
            $options[PDO::MYSQL_ATTR_SSL_CA] = $db['ssl_ca'];
        } elseif (file_exists('/etc/ssl/certs/ca-certificates.crt')) {
            $options[PDO::MYSQL_ATTR_SSL_CA] = '/etc/ssl/certs/ca-certificates.crt';
        } else {
            $options[PDO::MYSQL_ATTR_SSL_CIPHER] = 'DEFAULT';
        }
        $options[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = !empty($db['ssl_verify']);
    }
    $pdo = new PDO($dsn, $db['username'], $db['password'], $options);
    $pdo->exec("SET time_zone = '+05:30'");

    return $pdo;
}
