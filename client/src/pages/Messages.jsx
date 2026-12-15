import { useEffect, useState } from 'react';
import { api } from '../api.js';

/** FR 5.9, teacher side — messages from caregivers about their learners. */
export default function Messages() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  const load = () => api.get('/messages')
    .then((d) => setRows(d.messages.filter((m) => !m.mine)))
    .catch((e) => setError(e.message));

  useEffect(() => { load(); }, []);

  const markRead = async (id) => {
    try { await api.post(`/messages/${id}/read`); await load(); }
    catch (e) { setError(e.message); }
  };

  if (error) return <main className="layout" id="main"><p className="error" role="alert">{error}</p></main>;
  if (!rows) return <main className="layout" id="main"><p>Loading…</p></main>;

  return (
    <main className="layout" id="main">
      <h2>Messages from caregivers</h2>
      {rows.length === 0 && <p>No messages.</p>}
      <ul className="unit-list">
        {rows.map((m) => (
          <li key={m.messageId} className="card">
            <h3 style={{ marginTop: 0 }}>
              {m.from} — about {m.learner}
            </h3>
            <p className="muted">
              {new Date(m.sentAt).toLocaleString()}
              {/* Read state is in words, not only in styling (WCAG 1.4.1). */}
              {m.read ? ' · read' : ' · new'}
            </p>
            <p>{m.body}</p>
            {!m.read && (
              <button className="btn btn-secondary btn-small" onClick={() => markRead(m.messageId)}>
                Mark as read
              </button>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
