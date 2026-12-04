<?php
declare(strict_types=1);

// Entry point for every frontend action. The config and source files live outside public/.
require __DIR__ . '/../src/db.php';
require __DIR__ . '/../src/helpers.php';
require __DIR__ . '/../src/wsm.php';

set_exception_handler(function (Throwable $e) {
    if ($e instanceof ApiError) {
        json_out(['error' => $e->getMessage(), 'fields' => (object)$e->fields], $e->status);
    }
    error_log('[dss] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    $hint = $e instanceof PDOException && in_array((int)($e->errorInfo[1] ?? 0), [1049, 2002, 1045], true)
        ? 'Cannot reach the database. Check config/config.php and that MySQL is running.'
        : 'Unexpected server error.';
    json_out(['error' => $hint, 'fields' => (object)[]], 500);
});

$method   = $_SERVER['REQUEST_METHOD'];
$resource = (string)($_GET['resource'] ?? '');
$action   = (string)($_GET['action'] ?? '');
$id       = isset($_GET['id']) ? (int)$_GET['id'] : 0;

// Writes must be JSON, which browsers will not send cross-site without a CORS preflight.
if ($method !== 'GET') {
    $ct = strtolower((string)($_SERVER['CONTENT_TYPE'] ?? ''));
    if (strpos($ct, 'application/json') !== 0 && $method !== 'DELETE') {
        throw new ApiError(415, 'Content-Type must be application/json.');
    }
}

$pdo = db();

switch ($resource) {
    case 'students':        handle_students($pdo, $method, $id); break;
    case 'specializations': handle_specializations($pdo, $method, $id); break;
    case 'criteria':        handle_criteria($pdo, $method, $id, $action); break;
    case 'evaluations':     handle_evaluations($pdo, $method, $id, $action); break;
    case 'calculate':
        if ($method !== 'GET') throw new ApiError(405, 'Use GET.');
        $sid = (int)($_GET['student_id'] ?? 0);
        if ($sid <= 0) throw new ApiError(422, 'Choose a student first.');
        json_out(wsm_calculate($pdo, $sid));
        break;
    default:
        throw new ApiError(404, 'Unknown resource.');
}

// ---------------------------------------------------------------- students
function student_row(array $r): array
{
    $r['id'] = (int)$r['id'];
    $r['gpa'] = $r['gpa'] === null ? null : (float)$r['gpa'];
    if (isset($r['scores_count'])) $r['scores_count'] = (int)$r['scores_count'];
    return $r;
}

function student_input(array $in): array
{
    $e = [];
    $d = [
        'full_name'   => v_string($in, 'full_name', 'Full name', 120, true, $e),
        'email'       => v_string($in, 'email', 'Email', 160, false, $e),
        'gpa'         => v_number($in, 'gpa', 'GPA', 0, 20, false, $e),
        'strengths'   => v_string($in, 'strengths', 'Strengths', 255, false, $e),
        'interests'   => v_string($in, 'interests', 'Interests', 255, false, $e),
        'career_goal' => v_string($in, 'career_goal', 'Career goal', 255, false, $e),
    ];
    if ($d['email'] !== null && !filter_var($d['email'], FILTER_VALIDATE_EMAIL)) {
        $e['email'] = 'Enter a valid email address.';
    }
    throw_if_errors($e);
    return $d;
}

function handle_students(PDO $pdo, string $m, int $id): void
{
    $cols = 's.id, s.full_name, s.email, s.gpa, s.strengths, s.interests, s.career_goal';
    if ($m === 'GET') {
        if ($id) {
            $st = $pdo->prepare("SELECT $cols FROM students s WHERE s.id = ?");
            $st->execute([$id]);
            $r = $st->fetch();
            if (!$r) throw new ApiError(404, 'Student not found.');
            json_out(student_row($r));
        }
        $rows = $pdo->query("SELECT $cols, (SELECT COUNT(*) FROM evaluations e WHERE e.student_id = s.id) AS scores_count FROM students s ORDER BY s.full_name")->fetchAll();
        json_out(array_map('student_row', $rows));
    }
    if ($m === 'POST') {
        $d = student_input(read_json());
        try {
            $pdo->prepare('INSERT INTO students (full_name, email, gpa, strengths, interests, career_goal) VALUES (?,?,?,?,?,?)')
                ->execute(array_values($d));
        } catch (PDOException $e) { throw translate_db_error($e, 'email', 'Another student already uses this email.'); }
        json_out(['id' => (int)$pdo->lastInsertId()], 201);
    }
    if ($id <= 0) throw new ApiError(422, 'Missing record id.');
    if ($m === 'PUT') {
        $d = student_input(read_json());
        try {
            $st = $pdo->prepare('UPDATE students SET full_name=?, email=?, gpa=?, strengths=?, interests=?, career_goal=? WHERE id=?');
            $st->execute([...array_values($d), $id]);
        } catch (PDOException $e) { throw translate_db_error($e, 'email', 'Another student already uses this email.'); }
        json_out(['id' => $id]);
    }
    if ($m === 'DELETE') {
        $st = $pdo->prepare('DELETE FROM students WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() === 0) throw new ApiError(404, 'Student not found.');
        json_out(['deleted' => $id]);
    }
    throw new ApiError(405, 'Method not allowed.');
}

// --------------------------------------------------------- specializations
function spec_input(array $in): array
{
    $e = [];
    $d = [
        'name'        => v_string($in, 'name', 'Name', 120, true, $e),
        'description' => v_string($in, 'description', 'Description', 500, false, $e),
    ];
    throw_if_errors($e);
    return $d;
}

function handle_specializations(PDO $pdo, string $m, int $id): void
{
    if ($m === 'GET') {
        if ($id) {
            $st = $pdo->prepare('SELECT id, name, description FROM specializations WHERE id = ?');
            $st->execute([$id]);
            $r = $st->fetch();
            if (!$r) throw new ApiError(404, 'Specialization not found.');
            $r['id'] = (int)$r['id'];
            json_out($r);
        }
        $rows = $pdo->query('SELECT id, name, description FROM specializations ORDER BY id')->fetchAll();
        foreach ($rows as &$r) $r['id'] = (int)$r['id'];
        json_out($rows);
    }
    if ($m === 'POST') {
        $d = spec_input(read_json());
        try {
            $pdo->prepare('INSERT INTO specializations (name, description) VALUES (?,?)')->execute(array_values($d));
        } catch (PDOException $e) { throw translate_db_error($e, 'name', 'A specialization with this name already exists.'); }
        json_out(['id' => (int)$pdo->lastInsertId()], 201);
    }
    if ($id <= 0) throw new ApiError(422, 'Missing record id.');
    if ($m === 'PUT') {
        $d = spec_input(read_json());
        try {
            $pdo->prepare('UPDATE specializations SET name=?, description=? WHERE id=?')->execute([...array_values($d), $id]);
        } catch (PDOException $e) { throw translate_db_error($e, 'name', 'A specialization with this name already exists.'); }
        json_out(['id' => $id]);
    }
    if ($m === 'DELETE') {
        $st = $pdo->prepare('DELETE FROM specializations WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() === 0) throw new ApiError(404, 'Specialization not found.');
        json_out(['deleted' => $id]);
    }
    throw new ApiError(405, 'Method not allowed.');
}

// ---------------------------------------------------------------- criteria
function criterion_row(array $r): array
{
    $r['id'] = (int)$r['id'];
    $r['weight'] = (float)$r['weight'];
    $r['sort_order'] = (int)$r['sort_order'];
    return $r;
}

function criterion_input(array $in): array
{
    $e = [];
    $d = [
        'name'       => v_string($in, 'name', 'Name', 120, true, $e),
        'direction'  => v_string($in, 'direction', 'Direction', 3, true, $e),
        'weight'     => v_number($in, 'weight', 'Weight', 0, 1, true, $e),
        'sort_order' => v_int($in, 'sort_order', 'Order', 0, 1000, false, $e) ?? 0,
    ];
    if ($d['direction'] !== null && !in_array($d['direction'], ['max', 'min'], true)) {
        $e['direction'] = 'Direction must be maximize or minimize.';
    }
    throw_if_errors($e);
    $d['weight'] = round($d['weight'], 4);
    return $d;
}

function handle_criteria(PDO $pdo, string $m, int $id, string $action): void
{
    if ($m === 'GET') {
        $rows = $pdo->query('SELECT id, name, direction, weight, sort_order FROM criteria ORDER BY sort_order, id')->fetchAll();
        $rows = array_map('criterion_row', $rows);
        $sum = array_sum(array_column($rows, 'weight'));
        json_out(['items' => $rows, 'weight_sum' => round($sum, 6),
                  'valid' => abs($sum - 1.0) <= (float)app_config()['weight_tolerance']]);
    }
    if ($m === 'PUT' && $action === 'weights') {
        // Replace all weights in one transaction so the set is valid when it is saved.
        $in = read_json();
        $w = $in['weights'] ?? null;
        if (!is_array($w) || !$w) throw new ApiError(422, 'No weights supplied.');
        $ids = array_map('intval', $pdo->query('SELECT id FROM criteria')->fetchAll(PDO::FETCH_COLUMN));
        $sum = 0.0;
        $errors = [];
        foreach ($ids as $cid) {
            $v = $w[(string)$cid] ?? null;
            if ($v === null || !is_numeric($v)) { $errors["w$cid"] = 'Enter a weight.'; continue; }
            if ((float)$v < 0 || (float)$v > 1) { $errors["w$cid"] = 'Weight must be between 0 and 1.'; continue; }
            $sum += round((float)$v, 4);
        }
        throw_if_errors($errors);
        if (abs($sum - 1.0) > (float)app_config()['weight_tolerance']) {
            throw new ApiError(422, sprintf('Weights add up to %.4f. They must add up to 1.', $sum));
        }
        $pdo->beginTransaction();
        $up = $pdo->prepare('UPDATE criteria SET weight = ? WHERE id = ?');
        foreach ($ids as $cid) $up->execute([round((float)$w[(string)$cid], 4), $cid]);
        $pdo->commit();
        json_out(['saved' => count($ids)]);
    }
    if ($m === 'POST') {
        $d = criterion_input(read_json());
        try {
            $pdo->prepare('INSERT INTO criteria (name, direction, weight, sort_order) VALUES (?,?,?,?)')->execute(array_values($d));
        } catch (PDOException $e) { throw translate_db_error($e, 'name', 'A criterion with this name already exists.'); }
        json_out(['id' => (int)$pdo->lastInsertId()], 201);
    }
    if ($id <= 0) throw new ApiError(422, 'Missing record id.');
    if ($m === 'PUT') {
        $d = criterion_input(read_json());
        try {
            $pdo->prepare('UPDATE criteria SET name=?, direction=?, weight=?, sort_order=? WHERE id=?')->execute([...array_values($d), $id]);
        } catch (PDOException $e) { throw translate_db_error($e, 'name', 'A criterion with this name already exists.'); }
        json_out(['id' => $id]);
    }
    if ($m === 'DELETE') {
        $st = $pdo->prepare('DELETE FROM criteria WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() === 0) throw new ApiError(404, 'Criterion not found.');
        json_out(['deleted' => $id]);
    }
    throw new ApiError(405, 'Method not allowed.');
}

// ------------------------------------------------------------- evaluations
function eval_exists(PDO $pdo, string $table, int $id): bool
{
    $allowed = ['students', 'specializations', 'criteria'];
    if (!in_array($table, $allowed, true)) throw new LogicException('bad table');
    $st = $pdo->prepare("SELECT 1 FROM $table WHERE id = ?");
    $st->execute([$id]);
    return (bool)$st->fetchColumn();
}

function eval_cell(PDO $pdo, array $in, array &$errors, string $prefix = ''): ?array
{
    $e = [];
    $sid = v_int($in, 'student_id', 'Student', 1, PHP_INT_MAX, true, $e);
    $pid = v_int($in, 'specialization_id', 'Specialization', 1, PHP_INT_MAX, true, $e);
    $cid = v_int($in, 'criterion_id', 'Criterion', 1, PHP_INT_MAX, true, $e);
    $score = v_int($in, 'score', 'Score', 1, 10, true, $e);
    if (!$e) {
        if (!eval_exists($pdo, 'students', $sid)) $e['student_id'] = 'Student not found.';
        if (!eval_exists($pdo, 'specializations', $pid)) $e['specialization_id'] = 'Specialization not found.';
        if (!eval_exists($pdo, 'criteria', $cid)) $e['criterion_id'] = 'Criterion not found.';
    }
    foreach ($e as $k => $v) $errors[$prefix . $k] = $v;
    return $e ? null : [$sid, $pid, $cid, $score];
}

function handle_evaluations(PDO $pdo, string $m, int $id, string $action): void
{
    $upsert = 'INSERT INTO evaluations (student_id, specialization_id, criterion_id, score) VALUES (?,?,?,?)
               ON DUPLICATE KEY UPDATE score = VALUES(score)';
    if ($m === 'GET') {
        $sid = (int)($_GET['student_id'] ?? 0);
        if ($sid <= 0) throw new ApiError(422, 'Choose a student first.');
        $st = $pdo->prepare('SELECT id, student_id, specialization_id, criterion_id, score FROM evaluations WHERE student_id = ?');
        $st->execute([$sid]);
        $rows = $st->fetchAll();
        foreach ($rows as &$r) foreach ($r as $k => $v) $r[$k] = (int)$v;
        json_out($rows);
    }
    if ($m === 'POST' && $action === 'bulk') {
        // cells: [{specialization_id, criterion_id, score}] ; score null deletes the saved value.
        $in = read_json();
        $e = [];
        $sid = v_int($in, 'student_id', 'Student', 1, PHP_INT_MAX, true, $e);
        throw_if_errors($e);
        if (!eval_exists($pdo, 'students', $sid)) throw new ApiError(404, 'Student not found.');
        $cells = $in['cells'] ?? null;
        if (!is_array($cells) || !$cells) throw new ApiError(422, 'No changes to save.');
        $save = []; $drop = []; $errors = [];
        foreach ($cells as $i => $cell) {
            if (!is_array($cell)) { $errors["c$i"] = 'Invalid entry.'; continue; }
            $key = ($cell['specialization_id'] ?? '') . '-' . ($cell['criterion_id'] ?? '');
            $cell['student_id'] = $sid;
            if (($cell['score'] ?? null) === null || $cell['score'] === '') {
                $ce = [];
                $pid = v_int($cell, 'specialization_id', 'Specialization', 1, PHP_INT_MAX, true, $ce);
                $cid = v_int($cell, 'criterion_id', 'Criterion', 1, PHP_INT_MAX, true, $ce);
                if ($ce) { $errors[$key] = 'Invalid cell.'; continue; }
                $drop[] = [$sid, $pid, $cid];
                continue;
            }
            $ce = [];
            $row = eval_cell($pdo, $cell, $ce);
            if ($row === null) { $errors[$key] = reset($ce) ?: 'Invalid cell.'; continue; }
            $save[] = $row;
        }
        throw_if_errors($errors);
        $pdo->beginTransaction();
        try {
            $up = $pdo->prepare($upsert);
            foreach ($save as $row) $up->execute($row);
            $del = $pdo->prepare('DELETE FROM evaluations WHERE student_id=? AND specialization_id=? AND criterion_id=?');
            foreach ($drop as $row) $del->execute($row);
            $pdo->commit();
        } catch (Throwable $t) { $pdo->rollBack(); throw $t; }
        json_out(['saved' => count($save), 'deleted' => count($drop)]);
    }
    if ($m === 'POST' || $m === 'PUT') {
        // Single score; creates it or replaces the saved value.
        $in = read_json();
        if ($m === 'PUT' && $id > 0) {
            $st = $pdo->prepare('SELECT student_id, specialization_id, criterion_id FROM evaluations WHERE id = ?');
            $st->execute([$id]);
            $cur = $st->fetch();
            if (!$cur) throw new ApiError(404, 'Evaluation not found.');
            $in = array_merge($cur, ['score' => $in['score'] ?? null]);
        }
        $errors = [];
        $row = eval_cell($pdo, $in, $errors);
        throw_if_errors($errors);
        $pdo->prepare($upsert)->execute($row);
        json_out(['saved' => 1], $m === 'POST' ? 201 : 200);
    }
    if ($m === 'DELETE') {
        if ($action === 'student') {
            $sid = (int)($_GET['student_id'] ?? 0);
            if ($sid <= 0) throw new ApiError(422, 'Choose a student first.');
            $st = $pdo->prepare('DELETE FROM evaluations WHERE student_id = ?');
            $st->execute([$sid]);
            json_out(['deleted' => $st->rowCount()]);
        }
        if ($id <= 0) throw new ApiError(422, 'Missing record id.');
        $st = $pdo->prepare('DELETE FROM evaluations WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() === 0) throw new ApiError(404, 'Evaluation not found.');
        json_out(['deleted' => $id]);
    }
    throw new ApiError(405, 'Method not allowed.');
}
