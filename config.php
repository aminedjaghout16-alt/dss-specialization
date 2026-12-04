<?php
// Lives outside public/, so the web server never serves it.
// Override any value with environment variables: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS.
return [
    'db' => [
        'host'    => getenv('DB_HOST') ?: '127.0.0.1',
        'port'    => (int)(getenv('DB_PORT') ?: 3306),
        'name'    => getenv('DB_NAME') ?: 'specialization_dss',
        'user'    => getenv('DB_USER') ?: 'root',
        'pass'    => getenv('DB_PASS') !== false ? getenv('DB_PASS') : '',
        'charset' => 'utf8mb4',
    ],
    'tie_precision'    => 4,      // decimals used to decide ties
    'weight_tolerance' => 0.0001, // allowed distance of the weight sum from 1
];
