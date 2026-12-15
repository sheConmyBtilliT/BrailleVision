import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Trend from '../components/Trend.jsx';

export default function Progress() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const [analytics, setAnalytics] = useState(null);

  useEffect(() => {
    api.get('/me/progress').then(setData).catch((e) => setError(e.message));
    api.get('/me/analytics').then((d) => setAnalytics(d.summary)).catch(() => {});
  }, []);

  if (error) return <main className="layout" id="main"><p className="error" role="alert">{error}</p></main>;
  if (!data) return <main className="layout" id="main"><p>Loading…</p></main>;

  const s = data.summary;
  return (
    <main className="layout" id="main">
      <h2>My progress</h2>

      <div className="card">
        <p style={{ fontSize: '1.15rem', margin: 0 }}>
          {s.charactersMastered} of {s.charactersTotal} characters mastered.
        </p>
        <p className="muted" style={{ marginBottom: 0 }}>
          {s.unitsComplete} of {s.unitsTotal} units complete · {s.unitsOpen} open.
        </p>
      </div>

      {analytics && analytics.attempts > 0 && (
        <>
          <h3>Your assignment scores</h3>
          <div className="card">
            <p style={{ marginTop: 0 }}>
              {analytics.attempts} attempt{analytics.attempts === 1 ? '' : 's'} ·
              {' '}average {analytics.averagePercent}% ·{' '}
              {analytics.trend.direction === 'unknown'
                ? `not enough work yet to show a direction`
                : analytics.trend.direction === 'erratic'
                  ? 'scores are still swinging about'
                  : `${analytics.trend.direction}`}
            </p>
            <Trend series={analytics.series} />
          </div>

          {analytics.weakest.length > 0 && (
            <>
              <h3>Worth practising</h3>
              <ul>
                {analytics.weakest.map((w) => (
                  <li key={w.letter ?? w.pattern}>
                    <strong>{w.letter ?? w.pattern}</strong> — {w.times} mistake
                    {w.times === 1 ? '' : 's'}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      <h3>By unit</h3>
      <table>
        <caption className="visually-hidden">Progress for each unit</caption>
        <thead>
          <tr>
            <th scope="col">Unit</th>
            <th scope="col">Mastered</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {data.units.map((u) => (
            <tr key={u.unitCode}>
              <th scope="row" style={{ textAlign: 'left', fontWeight: 400 }}>
                {u.unitCode} — {u.title}
              </th>
              <td>{u.mastered} / {u.total}</td>
              <td>{u.complete ? 'Complete' : u.unlocked ? 'In progress' : 'Locked'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
