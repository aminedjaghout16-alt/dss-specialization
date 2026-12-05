<?php
declare(strict_types=1);

// Vercel serverless entrypoint.
// On Vercel, PHP functions must live in the /api directory, so this file proxies
// every /api.php request to the real application API in public/api.php.
require dirname(__DIR__) . '/public/api.php';
