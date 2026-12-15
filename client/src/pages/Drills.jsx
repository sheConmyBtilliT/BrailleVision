import { useEffect, useState } from 'react';
import { api } from '../api.js';

/* SM-2 quality ratings, phrased as a learner would judge their own recall
   rather than as the algorithm's 0-5 scale. */
const RATINGS = [
  { q: 5, label: 'Easy — I knew it straight away' },
  { q: 4, label: 'Right, after a moment' },
  { q: 3, label: 'Right, but it was hard' },
  { q: 1, label: 'I got it wrong' },
];

export default function Drills() {
  const [drills, setDrills] = useState(null);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(null);

  const load = () => api.get('/drills').then((d) => setDrills(d.drills)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const review = async (drillId, quality) => {
    setError(null);
    try {
      const r = await api.post(`/drills/${drillId}/review`, { quality });
      setSaved(`Saved. This comes back on ${r.nextDueAt}.`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (error) return <main className="layout" id="main"><p className="error" role="alert">{error}</p></main>;
  if (!drills) return <main className="layout" id="main"><p>Loading…</p></main>;

  return (
    <main className="layout" id="main">
      <h2>Practice drills</h2>
      <p className="muted">
        Drills are generated from the letters you have got wrong, and come back
        on a spacing schedule rather than all at once.
      </p>

      <p role="status" className="muted">{saved}</p>

      {drills.length === 0 && (
        <div className="card">
          <p style={{ marginTop: 0 }}>No drills waiting.</p>
          {/* An empty page with no explanation reads as broken. */}
          <p className="muted" style={{ marginBottom: 0 }}>
            Drills appear here after you send in an assignment with a mistake in
            it. They are built from the characters you actually got wrong, so
            there is nothing to practise until then.
          </p>
        </div>
      )}

      <ul className="unit-list">
        {drills.map((d) => (
          <li key={d.drill_id} className="card">
            <h3 style={{ marginTop: 0 }}>
              Letters: {d.letters || '—'}
            </h3>
            <p className="muted">
              Due {d.next_due_at ?? 'now'} · seen {d.repetition} time
              {d.repetition === 1 ? '' : 's'} · status {d.status}
            </p>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="muted">How did that go?</legend>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {RATINGS.map((r) => (
                  <button
                    key={r.q} className="btn btn-secondary btn-small"
                    onClick={() => review(d.drill_id, r.q)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>
    </main>
  );
}
