<?php
declare(strict_types=1);

class ApiError extends Exception
{
    public int $status;
    public array $fields;

    public function __construct(int $status, string $message, array $fields = [])
    {
        parent::__construct($message);
        $this->status = $status;
        $this->fields = $fields;
    }
}

function json_out($data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
    exit;
}

function read_json(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        throw new ApiError(400, 'Request body must be valid JSON.');
    }
    return $data;
}

/** Character count that works with or without the mbstring extension. */
function char_len(string $s): int
{
    if (function_exists('mb_strlen')) {
        return mb_strlen($s, 'UTF-8');
    }
    return preg_match_all('/./us', $s) ?: strlen($s);
}

/** Trimmed optional/required string with a maximum length (counted in characters). */
function v_string(array $in, string $key, string $label, int $max, bool $required, array &$errors): ?string
{
    $value = $in[$key] ?? null;
    if ($value === null || (is_string($value) && trim($value) === '')) {
        if ($required) {
            $errors[$key] = "$label is required.";
        }
        return null;
    }
    if (!is_string($value) && !is_numeric($value)) {
        $errors[$key] = "$label must be text.";
        return null;
    }
    $value = trim((string)$value);
    if (char_len($value) > $max) {
        $errors[$key] = "$label must be at most $max characters.";
        return null;
    }
    return $value;
}

function v_number(array $in, string $key, string $label, float $min, float $max, bool $required, array &$errors): ?float
{
    $value = $in[$key] ?? null;
    if ($value === null || (is_string($value) && trim($value) === '')) {
        if ($required) {
            $errors[$key] = "$label is required.";
        }
        return null;
    }
    if (!is_numeric($value)) {
        $errors[$key] = "$label must be a number.";
        return null;
    }
    $n = (float)$value;
    if ($n < $min || $n > $max) {
        $errors[$key] = "$label must be between $min and $max.";
        return null;
    }
    return $n;
}

function v_int(array $in, string $key, string $label, int $min, int $max, bool $required, array &$errors): ?int
{
    $value = $in[$key] ?? null;
    if ($value === null || (is_string($value) && trim($value) === '')) {
        if ($required) {
            $errors[$key] = "$label is required.";
        }
        return null;
    }
    if (filter_var($value, FILTER_VALIDATE_INT) === false) {
        $errors[$key] = "$label must be a whole number.";
        return null;
    }
    $n = (int)$value;
    if ($n < $min || $n > $max) {
        $errors[$key] = "$label must be between $min and $max.";
        return null;
    }
    return $n;
}

function throw_if_errors(array $errors): void
{
    if ($errors) {
        throw new ApiError(422, 'Please correct the highlighted fields.', $errors);
    }
}

/** Convert a duplicate-key or foreign-key PDOException into a clear ApiError. */
function translate_db_error(PDOException $e, string $duplicateField, string $duplicateMessage): ApiError
{
    $code = (int)($e->errorInfo[1] ?? 0);
    if ($code === 1062) {
        return new ApiError(409, $duplicateMessage, [$duplicateField => $duplicateMessage]);
    }
    if ($code === 1452) {
        return new ApiError(422, 'A referenced record does not exist.');
    }
    throw $e;
}
