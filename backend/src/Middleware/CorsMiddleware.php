<?php

namespace App\Middleware;

class CorsMiddleware
{
    public static function handle(): void
    {
        $config = require __DIR__ . '/../../config/config.php';
        $origin = rtrim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''), '/');
        $allowed = array_map(static fn($o) => rtrim((string) $o, '/'), $config['cors']['allowed_origins']);

        $isWildcard = in_array('*', $allowed, true);
        $isListed = $origin !== '' && in_array($origin, $allowed, true);
        $isDevOrigin = $origin !== '' && (bool) preg_match(
            '/^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$/i',
            $origin
        );
        $isHostedFrontend = $origin !== '' && (bool) preg_match(
            '/^https:\/\/[a-z0-9-]+\.(vercel\.app|ethiodeploy\.app)$/i',
            $origin
        );

        if ($origin !== '' && ($isWildcard || $isListed || $isDevOrigin || $isHostedFrontend)) {
            header("Access-Control-Allow-Origin: {$origin}");
            header('Access-Control-Allow-Credentials: true');
            header('Vary: Origin');
        } elseif ($isWildcard) {
            header('Access-Control-Allow-Origin: *');
        }

        header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization');
        header('Access-Control-Max-Age: 86400');

        if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
    }
}
