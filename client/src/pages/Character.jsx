import { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import BrailleCell from '../components/BrailleCell.jsx';
import { speak, stopSpeaking, vibrate, describeCharacter, speechSupported } from '../speech.js';

export default function Character() {
  const { letter } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [c, setC] = useState(null);
  const [neighbours, setNeighbours] = useState(null);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(null);

  const speechOn = Boolean(user?.preferences?.speechEnabled);
  const hapticOn = Boolean(user?.preferences?.hapticEnabled);

  useEffect(() => {
    setC(null); setError(null); setSaved(null); setNeighbours(null);
    let cancelled = false;

    api.get(`/characters/${letter}`)
      .then((d) => {
        if (cancelled) return;
        setC(d.character);
        /* FR 2.5 — read the character aloud on arrival when the learner has
           asked for spoken feedback. They are here to learn what it sounds
           like described, so waiting for a button press would make the
           feature useless to the people who need it. */
        speak(describeCharacter(d.character), { enabled: speechOn });
        /* Opening the page is the lesson being viewed (FR 2.5/2.7). */
        return api.post(`/characters/${letter}/progress`, { status: 'viewed' });
      })
      .catch((e) => !cancelled && setError(e.message));

    api.get(`/characters/${letter}/neighbours`).then((n) => !cancelled && setNeighbours(n)).catch(() => {});

    return () => { cancelled = true; stopSpeaking(); };
  }, [letter, speechOn]);

  const markCompleted = useCallback(async () => {
    try {
      await api.post(`/characters/${letter}/progress`, { status: 'completed' });
      /* The button's effect has to be visible, not just announced. Before
         this, marking a character changed one line of grey text and nothing
         else, which is indistinguishable from the button not working. */
      setC((prev) => (prev ? { ...prev, lessonStatus: 'completed' } : prev));
      setSaved('Marked as learned.');
      vibrate('correct', { enabled: hapticOn });
      speak('Marked as learned.', { enabled: speechOn });
    } catch (e) {
      setError(e.message);
      vibrate('wrong', { enabled: hapticOn });
    }
  }, [letter, hapticOn, speechOn]);

  /* FR 2.6 — left and right arrows move between characters. Keyboard
     navigation is how a screen-reader user moves, so it is not a shortcut
     for power users here; it is the primary way through a unit. */
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.matches?.('input, textarea, select')) return;
      if (e.key === 'ArrowRight' && neighbours?.next) navigate(`/characters/${neighbours.next}`);
      if (e.key === 'ArrowLeft' && neighbours?.previous) navigate(`/characters/${neighbours.previous}`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [neighbours, navigate]);

  if (error) {
    return (
      <main className="layout" id="main">
        <p className="error" role="alert">{error}</p>
        <Link className="btn btn-secondary" to="/units">Back to units</Link>
      </main>
    );
  }
  if (!c) return <main className="layout" id="main"><p>Loading…</p></main>;

  return (
    <main className="layout" id="main">
      <p>
        <Link to={neighbours?.unitCode ? `/units/${neighbours.unitCode}` : '/units'}>
          ← Back to the unit
        </Link>
      </p>

      <h2>The letter {c.letter}</h2>
      {neighbours && (
        <p className="muted">Character {neighbours.position} of {neighbours.of}</p>
      )}

      <div className="character-detail">
        <div>
          <BrailleCell
            pattern={c.dotPattern} size="large" showNumbers
            label={`The letter ${c.letter}, ${c.dotsSpoken}`}
          />
        </div>

        <div style={{ flex: '1 1 18rem' }}>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Which dots</h3>
            <p style={{ fontSize: '1.15rem', margin: 0 }}>{c.dotsSpoken}</p>
            <p className="muted" style={{ marginBottom: 0 }}>
              Dots 1, 2 and 3 run down the left of the cell; 4, 5 and 6 down the right.
            </p>
          </div>

          {c.tactileDescription && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>How it feels</h3>
              <p style={{ margin: 0 }}>{c.tactileDescription}</p>
            </div>
          )}

          {/* Where this character stands, in words, so the state is on the
              page rather than only in a toast that disappears. */}
          {/* Said as two separate facts, because they are. */}
          <p className="muted">
            {c.lessonStatus === 'completed'
              ? 'You have marked this one as learned.'
              : 'You have not marked this one as learned yet.'}
            <br />
            {c.state === 'not_attempted'
              ? 'You have not written it in an assignment yet.'
              : `In assignments you have written it correctly ${c.accuracy}% of the time.`}
          </p>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button className="btn" onClick={markCompleted} disabled={c.lessonStatus === 'completed'}>
              {c.lessonStatus === 'completed' ? 'Marked as learned' : 'Mark as learned'}
            </button>
            {speechSupported() && (
              <button
                className="btn btn-secondary"
                onClick={() => speak(describeCharacter(c), { enabled: true })}
              >
                Read this aloud
              </button>
            )}
          </div>
          <p role="status" className="muted">{saved}</p>
        </div>
      </div>

      {/* FR 2.6 — and the same navigation as visible controls, because a
          keyboard shortcut nobody can see is not an affordance. */}
      <nav aria-label="Characters in this unit"
           style={{ display: 'flex', gap: '0.5rem', marginTop: '1.5rem' }}>
        <button
          className="btn btn-secondary"
          disabled={!neighbours?.previous}
          onClick={() => navigate(`/characters/${neighbours.previous}`)}
        >
          ← Previous{neighbours?.previous ? `: ${neighbours.previous}` : ''}
        </button>
        <button
          className="btn btn-secondary"
          disabled={!neighbours?.next}
          onClick={() => navigate(`/characters/${neighbours.next}`)}
        >
          Next{neighbours?.next ? `: ${neighbours.next}` : ''} →
        </button>
      </nav>
      <p className="muted">You can also use the left and right arrow keys.</p>
    </main>
  );
}
