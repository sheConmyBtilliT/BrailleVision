/**
 * Spoken output and haptics (FR 1.10, 1.11, 2.5, 3.10, 4.7).
 *
 * Uses the browser's own speech synthesis rather than recorded audio files.
 * That is a deliberate trade. Recorded audio would sound better, but it would
 * mean producing and shipping a clip for every character, every assignment
 * word and every generated feedback sentence — and feedback sentences are
 * generated at marking time from the learner's own mistakes, so they cannot
 * be recorded in advance at all. Synthesis covers all three uniformly.
 *
 * Everything here degrades to nothing. A browser without speech synthesis, or
 * a device without a vibration motor, simply does not speak or buzz; no call
 * throws and no screen depends on either working.
 */

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

export const speechSupported = () => Boolean(synth);
export const hapticsSupported = () =>
  typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

/**
 * Speak a line, cancelling anything still being said.
 *
 * Cancelling first matters: without it, moving quickly between characters
 * queues every one of them and the learner hears a backlog of letters they
 * have already left behind.
 */
export function speak(text, { enabled = true, rate = 0.95 } = {}) {
  if (!enabled || !synth || !text) return false;
  try {
    synth.cancel();
    const u = new SpeechSynthesisUtterance(String(text));
    /* A little slower than default. The content is dot numbers and single
       letters, where being clear matters more than being quick. */
    u.rate = rate;
    u.lang = 'en-GB';
    synth.speak(u);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking() {
  try { synth?.cancel(); } catch { /* nothing to stop */ }
}

/**
 * A short vibration pattern.
 *
 * Three meanings only, because a learner cannot be expected to learn a
 * vocabulary of buzzes: something was right, something was wrong, something
 * needs attention.
 */
const PATTERNS = {
  correct: [40],
  wrong: [80, 60, 80],
  attention: [30, 40, 30, 40, 30],
};

export function vibrate(kind, { enabled = true } = {}) {
  if (!enabled || !hapticsSupported()) return false;
  try {
    return navigator.vibrate(PATTERNS[kind] ?? PATTERNS.attention);
  } catch {
    return false;
  }
}

/**
 * Report what actually happens when we ask this device to vibrate.
 *
 * Saying "this device cannot vibrate" was overconfident: the only thing the
 * code can see is whether navigator.vibrate exists. A phone with a working
 * motor can still produce nothing, for reasons that live well outside this
 * page, and they need telling apart before anyone starts changing code:
 *
 *   - the browser never exposes the API (iOS Safari, and every browser on
 *     iOS, because they all use WebKit underneath);
 *   - a privacy or anti-fingerprinting setting has removed it, which some
 *     Chromium-based browsers do;
 *   - the API is there and returns false, which in Chrome means the page has
 *     not been tapped yet: since Chrome 60 vibration needs a real user
 *     gesture on the page first;
 *   - the API returns true and nothing is felt, which means the browser did
 *     its part and the phone silenced it — Do Not Disturb, a system-wide
 *     "touch feedback" or vibration-intensity setting turned down, or
 *     battery saver.
 *
 * Only the third is something this project could have caused, so the button
 * that calls this reports the four apart rather than guessing between them.
 */
export function vibrationDiagnosis() {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return {
      outcome: 'unavailable',
      message: 'This browser does not offer vibration at all, so nothing can be felt here.',
      detail: 'Every browser on iPhone and iPad is in this group. Some privacy-focused '
        + 'browsers on Android also switch it off. Your setting is still saved, and will '
        + 'work on a browser that offers it.',
    };
  }
  let returned;
  try {
    returned = navigator.vibrate([120, 60, 120]);
  } catch (err) {
    return {
      outcome: 'error',
      message: 'The browser refused the request.',
      detail: String(err?.message ?? err),
    };
  }
  if (returned === false) {
    return {
      outcome: 'refused',
      message: 'The browser has vibration but refused this request.',
      detail: 'Chrome only allows it after you have tapped the page itself. Tap anywhere '
        + 'on this page, then press the button again.',
    };
  }
  return {
    outcome: 'sent',
    message: 'The browser accepted it — you should have felt two short buzzes.',
    detail: 'If you felt nothing, the phone stopped it rather than the page. Check Do Not '
      + 'Disturb, battery saver, and your phone\'s own vibration or touch-feedback '
      + 'strength: on many Android phones the slider for touch feedback is separate from '
      + 'the one for ringing, and can be at zero while ringing still vibrates.',
  };
}

/**
 * How a Braille character should be read aloud.
 *
 * The letter first, then the dots, then how it feels. That order is the one a
 * teacher uses: name the thing, then describe it, because a learner who
 * already knows the letter can stop listening after the first word.
 */
export function describeCharacter(c) {
  if (!c) return '';
  const parts = [`The letter ${c.letter}.`, `${c.dotsSpoken ?? ''}.`];
  if (c.tactileDescription) parts.push(c.tactileDescription);
  return parts.filter(Boolean).join(' ');
}

/** The assignment word list, read out so a learner knows what to write. */
export function describeWordList(title, words = []) {
  if (!words.length) return `${title}. No words have been set.`;
  return `${title}. ${words.length} word${words.length === 1 ? '' : 's'} to write. ` +
    words.map((w, i) => `${i + 1}. ${w}.`).join(' ');
}

/**
 * A marked result, read out.
 *
 * The score first, then only the words that were wrong and why. Reading the
 * correct words back would make a learner sit through their own successes to
 * reach the part they need.
 */
export function describeResult(result) {
  if (!result) return '';
  const lines = [
    `${result.scoreAwarded} of ${result.totalWords} words correct.`,
  ];
  const wrong = (result.words ?? []).filter((w) => !w.correct);
  if (!wrong.length) {
    lines.push('Everything was written correctly.');
  } else {
    for (const w of wrong) {
      lines.push(`The word ${w.expectedWord}.`);
      for (const cell of w.cells.filter((c) => c.type !== 'correct')) {
        lines.push(cell.learnerMessage);
      }
      if (w.suggestion) lines.push(w.suggestion);
    }
  }
  return lines.join(' ');
}
