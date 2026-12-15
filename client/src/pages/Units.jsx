import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';

export default function Units() {
  const [units, setUnits] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.get('/units').then((d) => setUnits(d.units)).catch((e) => setError(e.message));
  }, []);

  if (error) return <main className="layout" id="main"><p className="error" role="alert">{error}</p></main>;
  if (!units) return <main className="layout" id="main"><p>Loading units…</p></main>;

  return (
    <main className="layout" id="main">
      <h2>Units</h2>
      <p className="muted">
        Master {units[0]?.unlockThreshold ?? 80}% of a unit's characters to open the next one.
      </p>

      <ul className="unit-list">
        {units.map((u) => (
          <li key={u.unitCode} className={`card unit-card ${u.unlocked ? '' : 'locked'}`}>
            <div className="grow">
              <h3>{u.unitCode} — {u.title}</h3>

              {u.unlocked ? (
                <>
                  <p className="muted" style={{ margin: 0 }}>
                    {u.mastered} of {u.total} characters mastered ({u.percent}%)
                    {u.complete && ' — complete'}
                  </p>
                  {/* The meter is decorative; the sentence above carries the
                      same information in text (WCAG 1.4.1). */}
                  <div className="meter" aria-hidden="true">
                    <span style={{ width: `${u.percent}%` }} />
                  </div>
                </>
              ) : (
                <p className="muted" style={{ margin: 0 }}>{u.lockReason}</p>
              )}
            </div>

            {u.unlocked ? (
              <Link className="btn btn-small" to={`/units/${u.unitCode}`}>
                Open<span className="visually-hidden"> {u.title}</span>
              </Link>
            ) : (
              <button className="btn btn-small" disabled aria-describedby={`why-${u.unitCode}`}>
                Locked
              </button>
            )}
            <span id={`why-${u.unitCode}`} className="visually-hidden">{u.lockReason}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
