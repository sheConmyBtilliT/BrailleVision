import { useEffect, useState } from 'react';
import { api } from '../api.js';

/**
 * FR 5.10, 4.11, 4.12, 4.13 — the teacher's marking queue.
 *
 * Everything the teacher does to a marked submission is here: change the
 * score, attach a note, and release it to the learner. Keeping them together
 * matters because they are one decision in practice — a teacher who overrides
 * a mark almost always wants to say why, and to release it once they have.
 */
export default function ReviewQueue() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [edits, setEdits] = useState({});

  const load = () => api.get('/review-queue')
    .then((d) => setRows(d.submissions))
    .catch((e) => setError(e.message));

  useEffect(() => { load(); }, []);

  const setEdit = (id, patch) =>
    setEdits((e) => ({ ...e, [id]: { ...(e[id] ?? {}), ...patch } }));

  const override = async (r) => {
    const edit = edits[r.resultId] ?? {};
    setError(null); setNotice(null);
    try {
      await api.patch(`/results/${r.resultId}/override`, {
        scoreAwarded: Number(edit.score ?? r.score),
        teacherNote: edit.note,
      });
      setNotice(`${r.learnerName}'s mark changed to ${edit.score ?? r.score} of ${r.totalWords}.`);
      await load();
    } catch (err) { setError(err.message); }
  };

  const release = async (r) => {
    const edit = edits[r.resultId] ?? {};
    setError(null); setNotice(null);
    try {
      await api.patch(`/results/${r.resultId}`, {
        released: true,
        ...(edit.note !== undefined ? { teacherNote: edit.note } : {}),
      });
      setNotice(`Released to ${r.learnerName}.`);
      await load();
    } catch (err) { setError(err.message); }
  };

  if (error && !rows) return <main className="layout" id="main"><p className="error" role="alert">{error}</p></main>;
  if (!rows) return <main className="layout" id="main"><p>Loading…</p></main>;

  return (
    <main className="layout" id="main">
      <h2>Waiting for review</h2>
      <p className="muted">
        Marked work the learner has not seen yet. Change the mark if the system
        got it wrong, add a note, then release it.
      </p>

      {error && <p className="error" role="alert">{error}</p>}
      <p role="status" className="muted">{notice}</p>

      {rows.length === 0 && (
        <p>Nothing is waiting. Marked work is released to learners as soon as it is marked
           unless you have held it back.</p>
      )}

      <ul className="unit-list">
        {rows.map((r) => {
          const edit = edits[r.resultId] ?? {};
          return (
            <li key={r.submissionId} className="card">
              <h3 style={{ marginTop: 0 }}>{r.learnerName} — {r.assignmentTitle}</h3>
              <p className="muted">
                Attempt {r.attemptNo} · marked {r.score} of {r.totalWords}
                {r.overridden && ' · already changed by a teacher'}
              </p>

              <div className="field">
                <label htmlFor={`score-${r.resultId}`}>Mark out of {r.totalWords}</label>
                <input
                  id={`score-${r.resultId}`} type="number" min="0" max={r.totalWords}
                  value={edit.score ?? r.score}
                  onChange={(e) => setEdit(r.resultId, { score: e.target.value })}
                  style={{ maxWidth: '8rem' }}
                />
              </div>

              <div className="field">
                <label htmlFor={`note-${r.resultId}`}>Note for the learner</label>
                <input
                  id={`note-${r.resultId}`}
                  value={edit.note ?? ''}
                  placeholder="Optional"
                  onChange={(e) => setEdit(r.resultId, { note: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button className="btn btn-secondary btn-small" onClick={() => override(r)}>
                  Save the mark
                </button>
                <button className="btn btn-small" onClick={() => release(r)}>
                  Release to {r.learnerName.split(' ')[0]}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
