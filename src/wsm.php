<?php
declare(strict_types=1);

/**
 * Weighted Sum Model for one student.
 *
 * Normalization (per criterion, across the specializations being compared):
 *   maximize: value / highest value
 *   minimize: lowest value / value
 * Weighted score = sum(weight * normalized value).
 *
 * Returns ['status' => 'ok'|'incomplete'|'invalid', ...]. Missing scores are never treated as 0.
 */
function wsm_calculate(PDO $pdo, int $studentId): array
{
    $cfg = app_config();
    $precision = (int)$cfg['tie_precision'];
    $tolerance = (float)$cfg['weight_tolerance'];

    $st = $pdo->prepare('SELECT id, full_name, email, gpa, strengths, interests, career_goal FROM students WHERE id = ?');
    $st->execute([$studentId]);
    $student = $st->fetch();
    if (!$student) {
        throw new ApiError(404, 'Student not found.');
    }

    $specs = $pdo->query('SELECT id, name FROM specializations ORDER BY id')->fetchAll();
    $criteria = $pdo->query('SELECT id, name, direction, weight FROM criteria ORDER BY sort_order, id')->fetchAll();
    foreach ($criteria as &$c) {
        $c['id'] = (int)$c['id'];
        $c['weight'] = (float)$c['weight'];
    }
    unset($c);
    foreach ($specs as &$s) {
        $s['id'] = (int)$s['id'];
    }
    unset($s);

    $base = [
        'student' => $student,
        'criteria' => $criteria,
        'tie_precision' => $precision,
        'method' => [
            'max' => 'value / highest value among the specializations',
            'min' => 'lowest value among the specializations / value',
        ],
    ];

    // Structural checks
    $problems = [];
    if (count($specs) < 2) {
        $problems[] = 'At least two specializations are needed to compare options.';
    }
    if (count($criteria) < 1) {
        $problems[] = 'At least one criterion is needed.';
    }
    $weightSum = array_sum(array_column($criteria, 'weight'));
    if ($criteria) {
        foreach ($criteria as $c) {
            if ($c['weight'] < 0) {
                $problems[] = "Weight of \"{$c['name']}\" is negative.";
            }
        }
        if (abs($weightSum - 1.0) > $tolerance) {
            $problems[] = sprintf('Weights add up to %.4f, but they must add up to 1. Adjust them on the Criteria page.', $weightSum);
        }
    }
    $base['weight_sum'] = round($weightSum, 6);
    if ($problems) {
        return $base + ['status' => 'invalid', 'problems' => $problems];
    }

    // Saved evaluations for this student
    $ev = $pdo->prepare('SELECT specialization_id, criterion_id, score FROM evaluations WHERE student_id = ?');
    $ev->execute([$studentId]);
    $scores = [];
    foreach ($ev->fetchAll() as $row) {
        $scores[(int)$row['specialization_id']][(int)$row['criterion_id']] = (int)$row['score'];
    }

    $missing = [];
    foreach ($specs as $s) {
        foreach ($criteria as $c) {
            $v = $scores[$s['id']][$c['id']] ?? null;
            if ($v === null || $v < 1 || $v > 10) {
                $missing[] = [
                    'specialization_id' => $s['id'], 'specialization' => $s['name'],
                    'criterion_id' => $c['id'], 'criterion' => $c['name'],
                ];
            }
        }
    }
    if ($missing) {
        return $base + [
            'status' => 'incomplete',
            'problems' => [count($missing) . ' evaluation score(s) are missing for this student. No ranking is produced until every cell is filled.'],
            'missing' => $missing,
        ];
    }

    // Normalization reference per criterion
    $ref = [];
    foreach ($criteria as $c) {
        $col = array_map(fn($s) => $scores[$s['id']][$c['id']], $specs);
        $ref[$c['id']] = $c['direction'] === 'max' ? max($col) : min($col);
    }

    $rows = [];
    foreach ($specs as $s) {
        $total = 0.0;
        $parts = [];
        foreach ($criteria as $c) {
            $raw = $scores[$s['id']][$c['id']];
            $norm = $c['direction'] === 'max' ? $raw / $ref[$c['id']] : $ref[$c['id']] / $raw;
            $contrib = $c['weight'] * $norm;
            $total += $contrib;
            $parts[] = [
                'criterion_id' => $c['id'], 'criterion' => $c['name'], 'direction' => $c['direction'],
                'raw' => $raw, 'normalized' => $norm, 'weight' => $c['weight'], 'contribution' => $contrib,
            ];
        }
        $rows[] = [
            'specialization_id' => $s['id'], 'name' => $s['name'],
            'score' => $total, 'score_rounded' => round($total, $precision), 'breakdown' => $parts,
        ];
    }

    usort($rows, function ($a, $b) {
        $cmp = $b['score_rounded'] <=> $a['score_rounded'];
        return $cmp !== 0 ? $cmp : strcmp($a['name'], $b['name']);
    });

    // Competition ranking: equal rounded scores share a rank.
    $rank = 0;
    $prev = null;
    foreach ($rows as $i => &$r) {
        if ($prev === null || abs($r['score_rounded'] - $prev) > 1e-12) {
            $rank = $i + 1;
        }
        $r['rank'] = $rank;
        $prev = $r['score_rounded'];
    }
    unset($r);
    foreach ($rows as &$r) {
        $r['tied'] = count(array_filter($rows, fn($x) => $x['rank'] === $r['rank'])) > 1;
    }
    unset($r);

    $top = array_values(array_filter($rows, fn($r) => $r['rank'] === 1));
    $recommendation = [
        'type' => count($top) > 1 ? 'tie' : 'single',
        'specializations' => array_map(fn($r) => ['id' => $r['specialization_id'], 'name' => $r['name']], $top),
        'explanation' => wsm_explain($rows, $top, $precision),
    ];

    return $base + [
        'status' => 'ok',
        'ranking' => $rows,
        'recommendation' => $recommendation,
    ];
}

function wsm_explain(array $rows, array $top, int $precision): array
{
    $lead = $top[0];
    $parts = $lead['breakdown'];
    usort($parts, fn($a, $b) => $b['contribution'] <=> $a['contribution']);
    $drivers = array_slice($parts, 0, 3);

    // Weighted points lost against a perfect normalized value of 1.
    $lost = $lead['breakdown'];
    usort($lost, fn($a, $b) => ($b['weight'] * (1 - $b['normalized'])) <=> ($a['weight'] * (1 - $a['normalized'])));
    $weak = $lost[0];
    $weakLoss = $weak['weight'] * (1 - $weak['normalized']);

    $others = array_values(array_filter($rows, fn($r) => $r['rank'] > 1));
    $margin = $others ? round($lead['score'] - $others[0]['score'], $precision) : null;

    $lines = [];
    if (count($top) > 1) {
        $names = implode(' and ', array_map(fn($t) => $t['name'], $top));
        $lines[] = sprintf('%s share the top score of %s at %d decimal places, so the model cannot separate them.', $names, number_format($lead['score_rounded'], $precision), $precision);
    } else {
        $lines[] = sprintf('%s has the highest weighted score (%s).', $lead['name'], number_format($lead['score'], $precision));
        if ($margin !== null) {
            $lines[] = sprintf('It leads %s by %s.', $others[0]['name'], number_format($margin, $precision));
        }
    }
    $lines[] = 'Largest contributions: ' . implode(', ', array_map(
        fn($d) => sprintf('%s (%s)', $d['criterion'], number_format($d['contribution'], $precision)), $drivers
    )) . '.';
    if ($weakLoss > 0.00005) {
        $lines[] = sprintf('Weakest point: %s costs %s against a perfect result on that criterion.', $weak['criterion'], number_format($weakLoss, $precision));
    }
    return ['lines' => $lines, 'drivers' => array_map(fn($d) => $d['criterion'], $drivers), 'margin' => $margin];
}
