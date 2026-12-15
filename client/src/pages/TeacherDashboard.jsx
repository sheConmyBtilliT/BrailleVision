import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ScrollTable from '../components/ScrollTable.jsx';

/**
 * The teacher's view: classes, the learners in them, and assignments.
 *
 * Creating an assignment lives here rather than in a separate page because it
 * is the one thing a teacher must do before anything else in the system has
 * anything to show.
 */
export default function TeacherDashboard() {
  const [classes, setClasses] = useState(null);
  const [classId, setClassId] = useState(null);
  const [overview, setOverview] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [errorRates, setErrorRates] = useState(null);
  const [support, setSupport] = useState(null);
  const [keyPreview, setKeyPreview] = useState(null);

  const [title, setTitle] = useState('');
  const [words, setWords] = useState('cab, dad, bed');
  const [busy, setBusy] = useState(false);
  /* FR 4.13 — hold results back for review instead of releasing them the
     moment they are marked. */
  const [holdBack, setHoldBack] = useState(false);
  /* FR 3.6 — '' means the whole class; otherwise one learner's id. */
  const [forLearner, setForLearner] = useState('');

  const loadAssignments = () =>
    api.get('/assignments/mine').then((d) => setAssignments(d.assignments)).catch(() => {});

  useEffect(() => {
    api.get('/classes')
      .then((d) => {
        setClasses(d.classes);
        if (d.classes.length) setClassId(d.classes[0].classId);
      })
      .catch((e) => setError(e.message));
    loadAssignments();
  }, []);

  useEffect(() => {
    if (!classId) return;
    setOverview(null);
    api.get(`/classes/${classId}/overview`).then(setOverview).catch((e) => setError(e.message));
    api.get(`/classes/${classId}/error-rates`).then(setErrorRates).catch(() => {});
    api.get(`/classes/${classId}/support`).then((d) => setSupport(d.learners)).catch(() => {});
  }, [classId]);

  const create = (publish) => async (e) => {
    e.preventDefault();
    setError(null); setNotice(null); setBusy(true);
    try {
      const list = words.split(',').map((w) => w.trim()).filter(Boolean);
      const made = await api.post('/assignments', {
        title, words: list, classId, publish, releaseFeedback: !holdBack,
        learnerId: forLearner || null,
      });
      const who = forLearner
        ? ` for ${overview?.learners.find((l) => String(l.learnerId) === forLearner)?.name
            ?? 'one learner'} only`
        : '';
      setNotice(publish
        ? `"${title}" published${who} with ${made.words.length} words.`
          + (holdBack ? ' Results will wait in Review.' : '')
        : `"${title}" saved as a draft. Learners cannot see it until you publish it.`);
      setTitle('');
      await loadAssignments();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const publishExisting = async (a) => {
    setError(null); setNotice(null);
    try {
      await api.post(`/assignments/${a.assignmentId}/publish`);
      setNotice(`"${a.title}" published.`);
      await loadAssignments();
    } catch (err) { setError(err.message); }
  };

  if (error && !classes) {
    return <main className="layout" id="main"><p className="error" role="alert">{error}</p></main>;
  }
  if (!classes) return <main className="layout" id="main"><p>Loading…</p></main>;

  return (
    <main className="layout" id="main">
      <h2>Class dashboard</h2>

      {error && <p className="error" role="alert">{error}</p>}
      <p role="status" className="muted">{notice}</p>

      {classes.length > 1 && (
        <div className="field">
          <label htmlFor="class">Class</label>
          <select id="class" value={classId ?? ''} onChange={(e) => setClassId(Number(e.target.value))}>
            {classes.map((c) => (
              <option key={c.classId} value={c.classId}>{c.name}</option>
            ))}
          </select>
        </div>
      )}

      {overview && (
        <>
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{overview.class?.name}</h3>
            <p style={{ margin: 0 }}>
              {overview.totals.learners} learners ·{' '}
              {overview.totals.notStarted} not started ·{' '}
              class average{' '}
              {overview.totals.averagePercent === null
                ? 'not available yet'
                : `${overview.totals.averagePercent}%`}
            </p>
          </section>

          <ScrollTable label="Learners in this class"><table>
            <caption className="visually-hidden">Learners in this class</caption>
            <thead>
              <tr>
                <th scope="col">Learner</th>
                <th scope="col">Mastered</th>
                <th scope="col">Attempts</th>
                <th scope="col">Average</th>
              </tr>
            </thead>
            <tbody>
              {overview.learners.map((l) => (
                <tr key={l.learnerId}>
                  <th scope="row" style={{ textAlign: 'left', fontWeight: 400 }}>{l.name}</th>
                  <td>{l.charactersMastered} / {l.charactersTotal}</td>
                  <td>{l.attempts}</td>
                  {/* "Not started" rather than 0%, which would read as a score */}
                  <td>{l.averagePercent === null ? 'Not started' : `${l.averagePercent}%`}</td>
                </tr>
              ))}
            </tbody>
          </table></ScrollTable>
        </>
      )}

      {support && support.length > 0 && (
        <section className="card" aria-labelledby="support-heading">
          <h3 id="support-heading" style={{ marginTop: 0 }}>Learners who may need help</h3>
          {/* FR 5.13 — reasons, not a score. Each one calls for a different
              response, and a combined number would hide which. */}
          <ul>
            {support.map((l) => (
              <li key={l.learnerId}>
                <strong>{l.name}</strong> — {l.reasons.join('; ')}
              </li>
            ))}
          </ul>
        </section>
      )}

      {errorRates && (
        <section className="card" aria-labelledby="rates-heading">
          <h3 id="rates-heading" style={{ marginTop: 0 }}>Hardest characters for this class</h3>
          <p className="muted">{errorRates.note}</p>
          {errorRates.characters.length > 0 && (
            <ScrollTable label="Characters ranked by class error rate"><table>
              <caption className="visually-hidden">Characters ranked by class error rate</caption>
              <thead>
                <tr>
                  <th scope="col">Character</th><th scope="col">Attempts</th>
                  <th scope="col">Mistakes</th><th scope="col">Error rate</th>
                </tr>
              </thead>
              <tbody>
                {errorRates.characters.slice(0, 10).map((c) => (
                  <tr key={c.letter ?? c.pattern}>
                    <th scope="row" style={{ textAlign: 'left', fontWeight: 400 }}>
                      {c.letter ?? c.pattern}
                    </th>
                    <td>{c.attempts}</td><td>{c.mistakes}</td><td>{c.errorRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table></ScrollTable>
          )}
        </section>
      )}

      {classId && (
        <p>
          {/* FR 5.14 — a plain link, so the browser handles the download and
              the filename the server sets is honoured. */}
          <a className="btn btn-secondary" href={`/api/classes/${classId}/report.csv`}
             onClick={(e) => {
               /* The API needs the token, which a plain link cannot carry, so
                  the file is fetched and handed to the browser instead. */
               e.preventDefault();
               fetch(`/api/classes/${classId}/report.csv`, {
                 headers: { authorization: `Bearer ${localStorage.getItem('braillevision.token')}` },
               })
                 .then((r) => r.blob())
                 .then((b) => {
                   const url = URL.createObjectURL(b);
                   const a2 = document.createElement('a');
                   a2.href = url;
                   a2.download = 'class-progress.csv';
                   a2.click();
                   URL.revokeObjectURL(url);
                 })
                 .catch(() => setError('Could not download the report.'));
             }}>
            Download class report (CSV)
          </a>
        </p>
      )}

      {/* FR 1.6 — put a learner into this class. */}
      {classId && (
        <details className="card">
          <summary><strong>Add a learner to this class</strong></summary>
          <form
            style={{ marginTop: '1rem' }}
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null); setNotice(null);
              const email = new FormData(e.target).get('learnerEmail');
              try {
                await api.post(`/classes/${classId}/learners`, { learnerEmail: email });
                setNotice(`${email} added to the class.`);
                e.target.reset();
                const o = await api.get(`/classes/${classId}/overview`);
                setOverview(o);
              } catch (err) { setError(err.message); }
            }}
          >
            <div className="field">
              <label htmlFor="enrol">The learner's email address</label>
              <input id="enrol" name="learnerEmail" type="email" required />
            </div>
            <button className="btn" type="submit">Add to class</button>
          </form>
        </details>
      )}

      <h3>Set an assignment</h3>
      <form onSubmit={create(true)} className="card">
        <div className="field">
          <label htmlFor="title">Title</label>
          <input id="title" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="words">Words, separated by commas</label>
          <input id="words" required value={words} onChange={(e) => setWords(e.target.value)} />
          <p className="muted" style={{ marginBottom: 0 }}>
            Lowercase letters only — the recognition module does not read digits
            or punctuation yet. The answer key is generated from the engine, so
            there is no Braille to type.
          </p>
        </div>
        {overview?.learners?.length > 0 && (
          <div className="field">
            <label htmlFor="forlearner">Who is this for?</label>
            <select
              id="forlearner" value={forLearner}
              onChange={(e) => setForLearner(e.target.value)}
            >
              <option value="">Everyone in this class</option>
              {overview.learners.map((l) => (
                <option key={l.learnerId} value={String(l.learnerId)}>
                  {l.name} only
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="field">
          <label htmlFor="hold" style={{ fontWeight: 400 }}>
            <input
              id="hold" type="checkbox" checked={holdBack}
              onChange={(e) => setHoldBack(e.target.checked)}
              style={{ width: 'auto', minHeight: 0, marginRight: '0.5rem' }}
            />
            Hold results for me to review before the learner sees them
          </label>
          <p className="muted" style={{ marginBottom: 0 }}>
            Leave this unticked and marked work goes straight to the learner.
            Tick it and each result waits under <strong>Review</strong>, where you
            can change the mark and add a note first.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Publishing…' : 'Create and publish'}
          </button>
          {/* FR 3.5 — a draft is invisible to learners until published. */}
          <button
            className="btn btn-secondary" type="button" disabled={busy}
            onClick={create(false)}
          >
            Save as draft
          </button>
        </div>
      </form>

      {assignments.length > 0 && (
        <>
          <h3>Your assignments</h3>
          {keyPreview && (
            <div className="card">
              <h4 style={{ marginTop: 0 }}>Answer key — {keyPreview.title}</h4>
              {/* FR 3.3 — spelled out, so a teacher who cannot read Braille
                  can still check the key before setting the work. */}
              <ul>
                {keyPreview.words.map((w) => (
                  <li key={w.word}>
                    <strong>{w.word}</strong> — {w.dots.join('; ')}
                  </li>
                ))}
              </ul>
              <button className="btn btn-secondary btn-small" onClick={() => setKeyPreview(null)}>
                Close
              </button>
            </div>
          )}
          <ScrollTable label="Assignments you have set"><table>
            <caption className="visually-hidden">Assignments you have set</caption>
            <thead>
              <tr>
                <th scope="col">Title</th><th scope="col">Status</th>
                <th scope="col">Attempts allowed</th>
                <th scope="col"><span className="visually-hidden">Publish</span></th>
                <th scope="col"><span className="visually-hidden">Answer key</span></th>
                <th scope="col"><span className="visually-hidden">Delete</span></th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((a) => (
                <tr key={a.assignmentId}>
                  <th scope="row" style={{ textAlign: 'left', fontWeight: 400 }}>{a.title}</th>
                  <td>
                    {a.status}
                    {a.status === 'published' && !a.releaseFeedback && (
                      <><br /><span className="muted">results held for review</span></>
                    )}
                    {a.learnerId && (
                      <><br /><span className="muted">
                        {overview?.learners.find((l) => l.learnerId === a.learnerId)?.name
                          ?? 'one learner'} only
                      </span></>
                    )}
                  </td>
                  <td>{a.maxAttempts}</td>
                  <td>
                    {a.status === 'draft' && (
                      <button className="btn btn-small" onClick={() => publishExisting(a)}>
                        Publish
                      </button>
                    )}
                  </td>
                  <td>
                    <button
                      className="btn btn-secondary btn-small"
                      onClick={async () => {
                        try {
                          const k = await api.get(`/assignments/${a.assignmentId}/answer-key`);
                          setKeyPreview({ title: a.title, words: k.words });
                        } catch (e) { setError(e.message); }
                      }}
                    >
                      Answer key
                    </button>
                  </td>
                  <td>
                    <button
                      className="btn btn-secondary btn-small"
                      onClick={async () => {
                        setError(null); setNotice(null);
                        try {
                          await api.del(`/assignments/${a.assignmentId}`);
                        } catch (e) {
                          /* 409 means learners have already answered. Say what
                             would be lost and ask again rather than refusing
                             outright or deleting their work silently. */
                          if (e.status === 409) {
                            if (!window.confirm(`${e.message}\n\nDelete it anyway?`)) return;
                            try {
                              await api.del(`/assignments/${a.assignmentId}?force=true`);
                            } catch (e2) { setError(e2.message); return; }
                          } else { setError(e.message); return; }
                        }
                        setNotice(`"${a.title}" deleted.`);
                        await loadAssignments();
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></ScrollTable>
        </>
      )}
    </main>
  );
}
