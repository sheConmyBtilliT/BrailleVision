import { useEffect } from 'react';
import BrailleCell from './BrailleCell.jsx';
import { useAuth } from '../auth.jsx';
import { speak, vibrate, describeResult, speechSupported } from '../speech.js';

/**
 * The marked result of one submission.
 *
 * The score is announced with role="status" so a screen-reader user is told
 * the outcome without having to go hunting for it after the page updates.
 *
 * Each wrong cell shows what was written beside what was expected, with both
 * cells drawn and both described in words. The drawing is for sighted
 * supervisors; the sentence is what a blind learner actually uses, which is
 * why the sentence is never a caption on the picture but the primary content.
 */
export default function MarkedResult({ result }) {
  const { user } = useAuth();
  const perfect = result.scoreAwarded === result.totalWords;
  const speechOn = Boolean(user?.preferences?.speechEnabled);
  const hapticOn = Boolean(user?.preferences?.hapticEnabled);

  /* FR 4.7, 1.11 — the result is announced and felt, not only shown. For a
     blind learner the mark appearing on screen is not an event at all. */
  useEffect(() => {
    speak(describeResult(result), { enabled: speechOn });
    vibrate(perfect ? 'correct' : 'wrong', { enabled: hapticOn });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  return (
    <section className="card" aria-labelledby="result-heading">
      <h3 id="result-heading" style={{ marginTop: 0 }}>Your result</h3>

      <p role="status" style={{ fontSize: '1.2rem', margin: '0 0 0.5rem' }}>
        {result.scoreAwarded} of {result.totalWords} words correct
        {perfect && ' — all correct.'}
      </p>
      <p className="muted" style={{ marginTop: 0 }}>
        Attempt {result.attemptNo} · the camera read these cells with{' '}
        {result.overallConfidence}% average confidence.
      </p>

      {speechSupported() && (
        <p>
          <button
            className="btn btn-secondary btn-small"
            onClick={() => speak(describeResult(result), { enabled: true })}
          >
            Read my result aloud
          </button>
        </p>
      )}

      {result.notices?.length > 0 && (
        <div className="error" role="alert">
          {result.notices.map((n) => <div key={n}>{n}</div>)}
        </div>
      )}

      {result.words.map((word, i) => (
        <article key={i} style={{ marginTop: '1.25rem' }}>
          <h4 style={{ marginBottom: '0.25rem' }}>
            {word.expectedWord} — {word.correct ? 'correct' : 'not yet'}
          </h4>

          {word.correct ? (
            <p className="muted" style={{ marginTop: 0 }}>
              Every cell matches.
            </p>
          ) : (
            <>
              <p className="muted" style={{ marginTop: 0 }}>
                You wrote “{word.writtenWord || '(nothing)'}”.
              </p>
              <ul style={{ paddingLeft: '1.1rem' }}>
                {word.cells.filter((c) => c.type !== 'correct').map((c) => (
                  <li key={c.position} style={{ marginBottom: '0.75rem' }}>
                    <p style={{ margin: '0 0 0.35rem' }}>{c.learnerMessage}</p>
                    <span
                      style={{ display: 'inline-flex', gap: '1rem', alignItems: 'center' }}
                      aria-hidden="true"
                    >
                      {c.submitted && (
                        <span style={{ textAlign: 'center' }}>
                          <BrailleCell pattern={c.submitted} size="small" label="" />
                          <br /><small>you wrote</small>
                        </span>
                      )}
                      {c.expected && (
                        <span style={{ textAlign: 'center' }}>
                          <BrailleCell pattern={c.expected} size="small" label="" />
                          <br /><small>expected</small>
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="muted"><strong>To practise:</strong> {word.suggestion}</p>
            </>
          )}
        </article>
      ))}

      {result.drillId && (
        <p style={{ marginBottom: 0 }}>
          A practice drill has been added for the letters you missed.{' '}
          <a href="/drills">Go to drills</a>
        </p>
      )}
    </section>
  );
}
