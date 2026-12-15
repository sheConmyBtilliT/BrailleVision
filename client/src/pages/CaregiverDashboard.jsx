import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Trend from '../components/Trend.jsx';

export default function CaregiverDashboard() {
  const [learners, setLearners] = useState(null);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.get('/me/learners')
      .then((d) => {
        /* Normalised once here rather than guessed at each use site: the API
           returns userId, and silently reading an absent learnerId left the
           page stuck on "Loading" with nothing in the console to explain it. */
        const list = (d.learners ?? []).map((l) => ({ id: l.userId, name: l.name }));
        setLearners(list);
        if (list.length) setSelected(list[0].id);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!selected) return;
    setDetail(null);
    api.get(`/learners/${selected}/report`).then(setDetail).catch((e) => setError(e.message));
  }, [selected]);

  if (error) return <main className="layout" id="main"><p className="error" role="alert">{error}</p></main>;
  if (!learners) return <main className="layout" id="main"><p>Loading…</p></main>;

  if (!learners.length) {
    return (
      <main className="layout" id="main">
        <h2>Your learners</h2>
        <p>No learners are linked to your account yet. Ask the school to link them.</p>
      </main>
    );
  }

  return (
    <main className="layout" id="main">
      <h2>How they are getting on</h2>

      {learners.length > 1 && (
        <div className="field">
          <label htmlFor="learner">Learner</label>
          <select id="learner" value={selected ?? ''} onChange={(e) => setSelected(Number(e.target.value))}>
            {learners.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        </div>
      )}

      {!detail ? <p>Loading…</p> : (
        <>
          <section className="card" aria-labelledby="report-heading">
            <h3 id="report-heading" style={{ marginTop: 0 }}>{detail.learner.name}</h3>
            {detail.report.map((line, i) => (
              <p key={i} style={{ fontSize: i === 0 ? '1.1rem' : undefined }}>{line}</p>
            ))}
          </section>

          {detail.summary.weakest.length > 0 && (
            <section className="card">
              <h3 style={{ marginTop: 0 }}>What to practise</h3>
              <ul>
                {detail.summary.weakest.map((w) => (
                  <li key={w.letter ?? w.pattern}>
                    <strong>{w.letter ?? w.pattern}</strong> — got wrong {w.times} time
                    {w.times === 1 ? '' : 's'}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <h3 style={{ marginTop: 0 }}>Accuracy so far</h3>
            <Trend series={detail.summary.series} />
          </section>
          {/* FR 5.9 — write to the teacher about this learner. */}
          <MessageTeacher learnerId={selected} name={detail.learner.name} />
        </>
      )}

      {/* FR 1.7 — link another learner. */}
      <LinkLearner onLinked={() => window.location.reload()} />
    </main>
  );
}

/**
 * FR 5.9 — a caregiver writes to the teacher of their learner's class.
 *
 * One box, no threading. A caregiver wanting to raise something about their
 * child does not need a messaging product; they need the message to arrive
 * and to see that it did.
 */
function MessageTeacher({ learnerId, name }) {
  const [body, setBody] = useState('');
  const [sent, setSent] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    api.get('/messages')
      .then((d) => setHistory(d.messages.filter((m) => m.mine)))
      .catch(() => {});
  }, [sent]);

  const submit = async (e) => {
    e.preventDefault();
    setError(null); setSent(null); setBusy(true);
    try {
      const out = await api.post('/messages', { learnerId, body });
      setSent(`Sent to ${out.to}.`);
      setBody('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-labelledby="msg-heading">
      <h3 id="msg-heading" style={{ marginTop: 0 }}>Write to the teacher</h3>
      {error && <p className="error" role="alert">{error}</p>}

      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="msg">Your message about {name}</label>
          <textarea
            id="msg" rows="4" required value={body}
            onChange={(e) => setBody(e.target.value)}
            style={{ width: '100%', font: 'inherit', padding: '0.5rem 0.65rem',
                     border: '2px solid var(--border)', borderRadius: 'var(--radius)',
                     background: 'var(--bg)', color: 'var(--ink)' }}
          />
        </div>
        <button className="btn" type="submit" disabled={busy || !body.trim()}>
          {busy ? 'Sending…' : 'Send'}
        </button>
        <p role="status" className="muted">{sent}</p>
      </form>

      {history.length > 0 && (
        <>
          <h4>What you have sent</h4>
          <ul>
            {history.map((m) => (
              <li key={m.messageId}>
                <span className="muted">
                  {new Date(m.sentAt).toLocaleDateString()} ·{' '}
                  {m.read ? 'read' : 'not read yet'}
                </span>
                <br />{m.body}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** FR 1.7 — link a caregiver to a learner by the learner's email address. */
function LinkLearner({ onLinked }) {
  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState('parent');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(null); setBusy(true);
    try {
      await api.post('/me/learners', { learnerEmail: email, relationship });
      onLinked?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="card">
      <summary><strong>Link another learner</strong></summary>
      {error && <p className="error" role="alert">{error}</p>}
      <form onSubmit={submit} style={{ marginTop: '1rem' }}>
        <div className="field">
          <label htmlFor="le">The learner's email address</label>
          <input id="le" type="email" required value={email}
                 onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="rel">Your relationship to them</label>
          <select id="rel" value={relationship} onChange={(e) => setRelationship(e.target.value)}>
            <option value="parent">Parent</option>
            <option value="guardian">Guardian</option>
            <option value="carer">Carer</option>
          </select>
        </div>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Linking…' : 'Link this learner'}
        </button>
      </form>
    </details>
  );
}
