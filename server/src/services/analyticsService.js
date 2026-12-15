/**
 * Shaping the numbers the three dashboards show.
 *
 * Pure functions over rows the repository has already fetched, for the same
 * reason the marker is pure: the figures a supervisor and a caregiver act on
 * should be checkable against a table of inputs, not only by looking at a
 * chart and trusting it.
 *
 * A deliberate restraint throughout: where there is too little evidence to say
 * anything, these return "not enough yet" rather than a confident number from
 * two data points. A dashboard that reports a trend from one attempt invites a
 * caregiver to act on noise.
 */

import { MasteryState } from './progressService.js';

/** Below this many attempts, a per-character figure is not reported as settled. */
export const MIN_ATTEMPTS_FOR_TREND = 3;

/**
 * The characters a learner gets wrong most often.
 *
 * Counted from stored mistakes rather than recomputed from submissions, so the
 * caregiver report and the drill schedule are driven by the same record.
 */
export function weakestCharacters(mistakeRows, limit = 5) {
  const counts = new Map();
  for (const m of mistakeRows) {
    const key = m.expected_letter ?? m.expected_pattern;
    if (!key) continue;
    const entry = counts.get(key)
      ?? { letter: m.expected_letter ?? null, pattern: m.expected_pattern, times: 0, types: new Map() };
    entry.times++;
    entry.types.set(m.error_type, (entry.types.get(m.error_type) ?? 0) + 1);
    counts.set(key, entry);
  }

  return [...counts.values()]
    .sort((a, b) => b.times - a.times
      || String(a.letter ?? a.pattern).localeCompare(String(b.letter ?? b.pattern)))
    .slice(0, limit)
    .map((e) => ({
      letter: e.letter,
      pattern: e.pattern,
      times: e.times,
      /* The commonest way this character goes wrong, which is what tells a
         caregiver whether to work on counting dots or on placing them. */
      commonestError: [...e.types.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    }));
}

/**
 * Accuracy over successive attempts, oldest first.
 *
 * Returns one point per submission. The caller plots it; this only orders and
 * converts to a percentage, so an empty or single-attempt history produces an
 * empty or single-point series rather than a fabricated line.
 */
export function accuracySeries(resultRows) {
  return [...resultRows]
    .sort((a, b) => new Date(a.submitted_at ?? 0) - new Date(b.submitted_at ?? 0)
      || a.submission_id - b.submission_id)
    .map((r) => ({
      submissionId: r.submission_id,
      attemptNo: r.attempt_no,
      assignmentTitle: r.title ?? null,
      submittedAt: r.submitted_at ?? null,
      percent: r.total_words
        ? Math.round((r.score_awarded / r.total_words) * 1000) / 10
        : 0,
    }));
}

/**
 * Is the learner getting better, worse, or is it too early to say?
 *
 * Compares the mean of the first half of the series with the mean of the
 * second. Deliberately crude, and deliberately refuses to answer below
 * MIN_ATTEMPTS_FOR_TREND: with two attempts, "improving" and "declining" are
 * the same single difference, and a caregiver should not be told a direction
 * that one bad morning would reverse.
 */
export const VOLATILE_SPREAD = 40;

export function trend(series) {
  if (series.length < MIN_ATTEMPTS_FOR_TREND) {
    return { direction: 'unknown', change: null, basis: series.length };
  }

  const values = series.map((p) => p.percent);
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

  const half = Math.floor(series.length / 2);
  const before = mean(values.slice(0, half));
  const after = mean(values.slice(-half));
  const change = Math.round((after - before) * 10) / 10;

  /**
   * A direction is only reported when the series is settled enough to have
   * one.
   *
   * Comparing the mean of each half is too crude on its own for a short,
   * swinging series: scores of 0, 0, 100, 0 produce a +50 "improving" while
   * the most recent attempt scored nothing, and a caregiver reading
   * "accuracy is going up" under a 0% result is being misled by arithmetic.
   *
   * So a wide spread is reported as what it is — results swinging about —
   * which for a learner is a more useful thing to know than a direction
   * invented from four points. Saying "not steady yet" is honest; claiming a
   * direction the next attempt would reverse is not.
   */
  const spread = Math.max(...values) - Math.min(...values);

  /* How much of the movement actually goes one way.
   *
   * Net change over total travel: a steady climb from 0 to 100 covers 100
   * points of travel and nets 100, giving 1.0, while 0-0-100-0 travels 200
   * and nets 0, giving 0.0. Spread alone cannot tell those apart — both are
   * wide — which is why the first attempt at this guard swallowed genuine
   * improvement along with the noise. */
  const steps = values.slice(1).map((v, i) => v - values[i]);
  const net = values[values.length - 1] - values[0];
  const travel = steps.reduce((sum, d) => sum + Math.abs(d), 0);
  const directionality = travel === 0 ? 1 : Math.abs(net) / travel;

  if (spread >= VOLATILE_SPREAD && directionality < 0.34) {
    return {
      direction: 'erratic', change, basis: series.length,
      spread: Math.round(spread * 10) / 10,
      directionality: Math.round(directionality * 100) / 100,
      latest: values[values.length - 1],
    };
  }

  /* A five-point band counted as level: below that the movement is within the
     noise of a short series. */
  const direction = change > 5 ? 'improving' : change < -5 ? 'declining' : 'steady';
  return { direction, change, basis: series.length };
}

/** A learner's headline figures, for any of the three dashboards. */
export function learnerSummary({ masteryRows, resultRows, mistakeRows, characterTotal }) {
  const mastered = masteryRows.filter((m) => m.state === MasteryState.MASTERED).length;
  const needsWork = masteryRows.filter((m) => m.state === MasteryState.NEEDS_WORK).length;
  const series = accuracySeries(resultRows);
  const latest = series[series.length - 1] ?? null;

  return {
    charactersMastered: mastered,
    charactersNeedingWork: needsWork,
    charactersTotal: characterTotal,
    attempts: series.length,
    latestPercent: latest?.percent ?? null,
    averagePercent: series.length
      ? Math.round((series.reduce((s, p) => s + p.percent, 0) / series.length) * 10) / 10
      : null,
    trend: trend(series),
    weakest: weakestCharacters(mistakeRows),
    series,
  };
}

/**
 * The caregiver's narrative.
 *
 * Written in the caregiver voice described in Chapter 2: plain sentences about
 * what to do next, no dot numbers, no jargon. A caregiver supporting a blind
 * child often cannot read Braille themselves, so "dot 4 is missing" is not
 * something they can act on.
 */
export function caregiverReport(name, summary) {
  const lines = [];
  const first = name?.split(' ')[0] ?? 'Your learner';

  if (!summary.attempts) {
    return [`${first} has not sent in any written work yet. ` +
      `Once they do, this page will show how it went and what to practise.`];
  }

  lines.push(
    `${first} has sent in ${summary.attempts} piece${summary.attempts === 1 ? '' : 's'} of work, ` +
    `and got ${summary.latestPercent}% of the words right in the most recent one.`
  );

  lines.push(
    `So far ${first} has learned ${summary.charactersMastered} of ` +
    `${summary.charactersTotal} characters confidently.`
  );

  if (summary.trend.direction === 'erratic') {
    lines.push(
      `Results are swinging a lot between pieces of work — anywhere from ` +
      `${Math.min(...summary.series.map((p) => p.percent))}% to ` +
      `${Math.max(...summary.series.map((p) => p.percent))}%. ` +
      `That usually means the letters are not secure yet rather than that ` +
      `progress has stopped, so short regular practice will help more than ` +
      `one long session.`
    );
  } else if (summary.trend.direction === 'improving') {
    lines.push(`Accuracy is going up — about ${summary.trend.change} points better than when they started.`);
  } else if (summary.trend.direction === 'declining') {
    lines.push(
      `Accuracy has slipped by about ${Math.abs(summary.trend.change)} points recently. ` +
      `It may be worth sitting with them for the next piece of work.`
    );
  } else if (summary.trend.direction === 'steady') {
    lines.push(`Accuracy is holding steady.`);
  } else {
    lines.push(
      `There is not enough work yet to say whether accuracy is going up or down — ` +
      `that needs at least ${MIN_ATTEMPTS_FOR_TREND} pieces.`
    );
  }

  if (summary.weakest.length) {
    const letters = summary.weakest.slice(0, 3)
      .map((w) => `"${w.letter ?? w.pattern}"`).join(', ');
    lines.push(
      `The letters giving the most trouble are ${letters}. ` +
      `Practising those few, rather than the whole alphabet, is the fastest way to help.`
    );
  } else {
    lines.push(`Nothing has gone wrong often enough to need extra practice.`);
  }

  return lines;
}

/** One row per learner for a teacher's class list. */
export function classOverview(rows, characterTotal) {
  return rows.map((r) => ({
    learnerId: r.learner_id,
    name: r.name,
    charactersMastered: Number(r.mastered ?? 0),
    charactersTotal: characterTotal,
    attempts: Number(r.attempts ?? 0),
    averagePercent: r.avg_percent === null || r.avg_percent === undefined
      ? null
      : Math.round(Number(r.avg_percent) * 10) / 10,
    lastActive: r.last_active ?? null,
  }));
}

/**
 * The learner's practice streak (FR 5.3).
 *
 * Consecutive days, counting back from today, on which the learner did
 * something — submitted work or completed a lesson. A gap ends the streak.
 *
 * Counting back from today rather than forward from the first day matters: a
 * learner who practised every day in October and nothing since does not have
 * a streak, they have a history. Today itself not being present does not end
 * it, because a streak should not collapse at midnight before the learner has
 * had the day; it ends if yesterday is missing too.
 */
export function practiceStreak(activityDates, today = new Date()) {
  const days = new Set(
    activityDates
      .filter(Boolean)
      .map((d) => new Date(d).toISOString().slice(0, 10))
  );
  if (!days.size) return { days: 0, lastActive: null };

  const iso = (d) => d.toISOString().slice(0, 10);
  const cursor = new Date(today);
  cursor.setUTCHours(0, 0, 0, 0);

  /* Allow today to be missing without ending the streak. */
  if (!days.has(iso(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);

  let count = 0;
  while (days.has(iso(cursor))) {
    count++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  const lastActive = [...days].sort().pop();
  return { days: count, lastActive };
}

/**
 * Characters ranked by how often a class gets them wrong (FR 5.12).
 *
 * The rate, not the count. A character that appears in every assignment will
 * accumulate the most mistakes simply by being common, and ranking by count
 * would send a teacher to re-teach the letter "e" every week. Dividing by how
 * often it was attempted finds the characters that are actually hard.
 *
 * Characters attempted fewer than `minAttempts` times are left out rather than
 * ranked: one mistake out of one attempt is a 100% error rate and means
 * nothing.
 */
export const MIN_ATTEMPTS_FOR_RATE = 5;

export function classErrorRates(rows, minAttempts = MIN_ATTEMPTS_FOR_RATE) {
  return rows
    .map((r) => ({
      letter: r.letter ?? null,
      pattern: r.dot_pattern ?? null,
      attempts: Number(r.attempts ?? 0),
      mistakes: Number(r.mistakes ?? 0),
      errorRate: Number(r.attempts) > 0
        ? Math.round((Number(r.mistakes) / Number(r.attempts)) * 1000) / 10
        : 0,
    }))
    .filter((r) => r.attempts >= minAttempts)
    .sort((a, b) => b.errorRate - a.errorRate
      || String(a.letter).localeCompare(String(b.letter)));
}

/**
 * Which learners need a teacher's attention (FR 5.13).
 *
 * Three separate reasons, reported as reasons rather than as a single score,
 * because they call for different responses: a learner who has not started
 * needs chasing, one whose accuracy is low needs teaching, and one who has
 * stopped needs asking why. A composite "risk score" would hide which.
 */
export const SUPPORT_ACCURACY_BELOW = 50;
export const SUPPORT_SILENT_DAYS = 14;

export function learnersNeedingSupport(learners, today = new Date()) {
  const out = [];
  for (const l of learners) {
    const reasons = [];
    if (l.attempts === 0) {
      reasons.push('has not submitted any work yet');
    } else {
      if (l.averagePercent !== null && l.averagePercent < SUPPORT_ACCURACY_BELOW) {
        reasons.push(`average accuracy is ${l.averagePercent}%`);
      }
      if (l.lastActive) {
        const days = Math.floor((today - new Date(l.lastActive)) / 86_400_000);
        if (days >= SUPPORT_SILENT_DAYS) {
          reasons.push(`nothing submitted for ${days} days`);
        }
      }
    }
    if (reasons.length) out.push({ ...l, reasons });
  }
  return out;
}

/**
 * A class progress report as CSV (FR 5.14).
 *
 * CSV because a teacher's next step is almost always a spreadsheet, and
 * because it opens anywhere without this system being installed.
 */
export function classReportCsv(klass, learners) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['Learner', 'Characters mastered', 'Characters total',
    'Attempts', 'Average accuracy (%)', 'Last active'];
  const lines = [header.map(esc).join(',')];
  for (const l of learners) {
    lines.push([
      l.name, l.charactersMastered, l.charactersTotal, l.attempts,
      l.averagePercent === null ? '' : l.averagePercent,
      l.lastActive ? new Date(l.lastActive).toISOString().slice(0, 10) : '',
    ].map(esc).join(','));
  }
  return `# ${klass?.name ?? 'Class'} progress report\n`
    + `# Generated ${new Date().toISOString().slice(0, 10)}\n`
    + lines.join('\n') + '\n';
}
