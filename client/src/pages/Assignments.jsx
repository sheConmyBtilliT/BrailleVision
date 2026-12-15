import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';

export default function Assignments() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.get('/assignments').then((d) => setItems(d.assignments)).catch((e) => setError(e.message));
  }, []);

  if (error) return <main className="layout" id="main"><p className="error" role="alert">{error}</p></main>;
  if (!items) return <main className="layout" id="main"><p>Loading…</p></main>;

  return (
    <main className="layout" id="main">
      <h2>Assignments</h2>
      {items.length === 0 && (
        <p className="muted">No assignments have been set yet.</p>
      )}
      <ul className="unit-list">
        {items.map((a) => (
          <li key={a.assignmentId} className="card unit-card">
            <div className="grow">
              <h3>{a.title}</h3>
              <p className="muted" style={{ margin: 0 }}>
                {a.attemptsLeft > 0
                  ? `${a.attemptsLeft} of ${a.maxAttempts} attempts left`
                  : 'No attempts left'}
                {a.dueDate && ` · due ${new Date(a.dueDate).toLocaleDateString()}`}
              </p>
            </div>
            <Link className="btn btn-small" to={`/assignments/${a.assignmentId}`}>
              Open<span className="visually-hidden"> {a.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
