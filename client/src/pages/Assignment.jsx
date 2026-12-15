import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, postImage } from '../api.js';
import { useAuth } from '../auth.jsx';
import { speak, describeWordList, speechSupported } from '../speech.js';
import MarkedResult from '../components/MarkedResult.jsx';
import { stashPhoto, recoverPhoto, clearPhoto } from '../photoStash.js';

/* While the partner recognition module is not callable, the learner picks a
   scenario instead of photographing a sheet. Each one drives the stub to
   produce a different read, which is what lets the whole marking path be
   demonstrated end to end. With RECOGNITION_MODE=live this is replaced by the
   capture control and the scenario is ignored. */
const SCENARIOS = [
  { id: 'perfect',        label: 'Written correctly' },
  { id: 'substitution',   label: 'One letter written wrongly' },
  { id: 'omission',       label: 'A letter left out' },
  { id: 'low_confidence', label: 'A blurred cell the camera is unsure of' },
];

export default function Assignment() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [scenario, setScenario] = useState('perfect');
  /* Which input to show is decided by the server, not guessed: with the real
     recognition service connected the learner photographs their work, and
     with the stub they choose what to simulate. */
  const [live, setLive] = useState(false);
  const [mode, setMode] = useState('stub');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const { user } = useAuth();
  const speechOn = Boolean(user?.preferences?.speechEnabled);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  /* Set when a photograph came back from the stash rather than the camera,
     so the learner is told why a picture is already attached. */
  const [recovered, setRecovered] = useState(false);
  const photoInput = useRef(null);

  const load = () => api.get(`/assignments/${id}`).then(setData).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    api.get('/health')
      .then((h) => { setLive(Boolean(h.needsPhoto)); setMode(h.recognition); })
      .catch(() => {});
    /* If the page was reloaded while the camera had the screen, the picture
       taken just before is still in the stash. Put it back rather than making
       the learner photograph the same sheet again. */
    recoverPhoto(id).then((f) => {
      if (!f) return;
      setFile(f);
      setRecovered(true);
    });
    /* eslint-disable-next-line */
  }, [id]);

  /* Put a recovered photograph back into the file control itself, not just
     into our own state. Otherwise the browser's own box reads "No file
     chosen" directly above a line saying a photograph is attached, and the
     learner has no way to tell which to believe.

     This has to wait for an effect rather than run where the photograph is
     recovered: the control only exists once the server has told us a photo
     is wanted, and that answer usually arrives after the stash has been
     read, so the ref is still empty at that point. A file input cannot be
     given a path, but it will accept a FileList built through DataTransfer. */
  useEffect(() => {
    if (!recovered || !file || !photoInput.current) return;
    if (photoInput.current.files?.length) return;
    try {
      const box = new DataTransfer();
      box.items.add(file);
      photoInput.current.files = box.files;
    } catch {
      /* Older browsers refuse this. The wording under the control still
         explains what is attached, which is the part that matters. */
    }
  }, [recovered, file, live]);

  const submit = async (e) => {
    e.preventDefault();
    setError(null); setResult(null); setBusy(true);
    try {
      setResult(live
        ? await postImage(`/assignments/${id}/submissions`, file)
        : await api.post(`/assignments/${id}/submissions`, { scenario }));
      await clearPhoto(id);
      setFile(null);
      setPreview(null);
      setRecovered(false);
      await load();
    } catch (err) {
      setError(err.body?.retake
        ? `${err.message} Nothing was recorded against this attempt.`
        : err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error && !data) {
    return <main className="layout" id="main"><p className="error" role="alert">{error}</p></main>;
  }
  if (!data) return <main className="layout" id="main"><p>Loading…</p></main>;

  const used = data.attempts.length;
  const left = data.assignment.maxAttempts - used;

  return (
    <main className="layout" id="main">
      <p><Link to="/assignments">← All assignments</Link></p>
      <h2>{data.assignment.title}</h2>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Write these words</h3>
        <ol>
          {data.words.map((w) => <li key={w} style={{ fontSize: '1.2rem' }}>{w}</li>)}
        </ol>
        {/* FR 3.10 — a learner who cannot see the list needs to hear it. */}
        {speechSupported() && (
          <button
            className="btn btn-secondary btn-small"
            onClick={() => speak(describeWordList(data.assignment.title, data.words), { enabled: true })}
          >
            Read the word list aloud
          </button>
        )}
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {left > 0 ? (
        <form onSubmit={submit} className="card">
          <h3 style={{ marginTop: 0 }}>Send your work</h3>
          {live ? (
            <div className="field">
              <label htmlFor="photo">Photograph of your work</label>
              <input
                id="photo" type="file" accept="image/*" capture="environment"
                ref={photoInput}
                onChange={(e) => {
                  const chosen = e.target.files?.[0] ?? null;
                  setFile(chosen);
                  setRecovered(false);
                  /* Put it away immediately. Waiting until the work is sent
                     is too late: the reload this guards against happens
                     between choosing the photograph and sending it. */
                  if (chosen) stashPhoto(id, chosen); else clearPhoto(id);
                }}
                aria-describedby="photo-help"
              />
              <p id="photo-help" className="muted" style={{ marginBottom: 0 }}>
                Fit the whole page inside the frame. If part of the writing is cut
                off you will be asked to take it again, and the attempt will not
                be counted against you.
              </p>
              {/* Said plainly on screen: a replayed reading is a real reading
                  the recognition service produced earlier, not a live one. */}
              {mode === 'replay' && (
                <p className="muted" style={{ marginBottom: 0 }}>
                  <strong>Recorded reading.</strong> The recognition service is
                  not running, so this uses the reading it produced for this
                  sheet earlier. Everything after the reading is live.
                </p>
              )}
              {file && (
                <p className="muted" style={{ marginBottom: 0 }}>
                  Chosen: {file.name}
                  {recovered && (
                    <> — kept from before the page reloaded. Send it, or take
                    another photograph to replace it.</>
                  )}
                </p>
              )}
            </div>
          ) : (
            <fieldset style={{ border: 0, padding: 0, margin: '0 0 1rem' }}>
              <legend className="muted">
                The camera module is not connected. Choose what to simulate:
              </legend>
              {SCENARIOS.map((s) => (
                <div key={s.id}>
                  <label htmlFor={`sc-${s.id}`} style={{ fontWeight: 400 }}>
                    <input
                      id={`sc-${s.id}`} type="radio" name="scenario" value={s.id}
                      checked={scenario === s.id}
                      onChange={() => setScenario(s.id)}
                      style={{ width: 'auto', minHeight: 0, marginRight: '0.5rem' }}
                    />
                    {s.label}
                  </label>
                </div>
              ))}
            </fieldset>
          )}
          {/* FR 3.12, 3.13 — check what the camera read before committing an
              attempt. Deliberately shows only what was read, never the mark:
              a preview that marked would be a free attempt, and a learner
              could retake until the system agreed with them. */}
          {live && preview && (
            <div className="card" style={{ background: 'var(--bg)' }}>
              <h4 style={{ marginTop: 0 }}>What the camera read</h4>
              <table>
                <caption className="visually-hidden">The words as read from your photograph</caption>
                <thead><tr>
                  <th scope="col">Word set</th>
                  <th scope="col">Read as</th>
                  <th scope="col">Clear?</th>
                </tr></thead>
                <tbody>
                  {preview.words.map((w) => (
                    <tr key={w.expected}>
                      <th scope="row" style={{ textAlign: 'left', fontWeight: 400 }}>{w.expected}</th>
                      <td>
                        {/* Mark the doubtful cells in place. A learner cannot
                            act on "2 cells are unclear"; they can act on
                            seeing which letter the camera struggled with. */}
                        {w.detail?.length
                          ? w.detail.map((c) => (
                            <span
                              key={c.position}
                              className={c.status === 'unreadable' ? 'cell-unreadable'
                                : c.status === 'review' ? 'cell-doubtful' : undefined}
                              title={`${c.confidence}% sure`}
                            >
                              {c.status === 'unreadable' ? '?' : c.character}
                            </span>
                          ))
                          : (w.read || '(nothing)')}
                      </td>
                      <td>
                        {w.unreadable > 0
                          ? `${w.unreadable} cannot be read`
                          : w.doubtful > 0 ? `${w.doubtful} unclear` : 'Yes'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {(preview.unreadableCells > 0 || preview.doubtfulCells > 0) && (
                <p role="status" className={preview.unreadableCells ? 'error' : 'muted'}>
                  {preview.advice}
                </p>
              )}
              <p className="muted">{preview.note}</p>
              <p className="muted">
                If that is not what you wrote, take the photograph again before sending.
              </p>
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {live && (
              <button
                className="btn btn-secondary" type="button" disabled={busy || !file}
                onClick={async () => {
                  setError(null); setBusy(true);
                  try {
                    setPreview(await postImage(`/assignments/${id}/preview`, file));
                  } catch (err) {
                    setPreview(null);
                    setError(err.message);
                  } finally { setBusy(false); }
                }}
              >
                Check the photo first
              </button>
            )}
            <button className="btn" type="submit" disabled={busy || (live && !file)}>
              {busy ? 'Reading your work…' : `Send (${left} attempt${left === 1 ? '' : 's'} left)`}
            </button>
          </div>
          {busy && live && (
            <p role="status" className="muted">
              Reading the photograph. This takes a moment.
            </p>
          )}
        </form>
      ) : (
        <p className="muted">You have used all {data.assignment.maxAttempts} attempts.</p>
      )}

      {/* FR 4.13 — the teacher chose to check this before the learner sees
          it, so there is no mark to show yet. Saying so plainly beats an
          empty space, which reads as a failed submission. */}
      {result?.held && (
        <div className="card" role="status">
          <h3>Your work has been sent</h3>

          {result.heldReason === 'unread' ? (
            <>
              {/* Say plainly that the camera failed, not the learner. Being
                  told "your teacher is checking" with no reason reads as
                  having done something wrong. */}
              <p>
                The camera could not read{' '}
                {result.unreadWords?.length === 1
                  ? <>the word <strong>{result.unreadWords[0]}</strong></>
                  : <><strong>{result.wordsUnread}</strong> of your words</>}
                {' '}clearly enough to mark.
                {result.unreadWords?.length > 1 && (
                  <> They were: <strong>{result.unreadWords.join(', ')}</strong>.</>
                )}
              </p>
              <p>
                That is not counted against you. Your teacher will look at the
                photograph and confirm your mark.
              </p>
              {result.attemptsLeft > 0 && (
                <p className="muted">
                  You can also photograph the page again in better light and send
                  it — you have {result.attemptsLeft} attempt
                  {result.attemptsLeft === 1 ? '' : 's'} left.
                </p>
              )}
            </>
          ) : (
            <>
              <p>
                Your teacher is checking it. Your mark and the notes about each word
                will appear here once your teacher releases them.
              </p>
              <p className="muted">
                {result.totalWords} word{result.totalWords === 1 ? '' : 's'} were read
                from your sheet. Nothing more to do for now.
              </p>
            </>
          )}
        </div>
      )}
      {result && !result.held && <MarkedResult result={result} />}

      {data.attempts.length > 0 && (
        <>
          <h3>Past attempts</h3>
          <table>
            <caption className="visually-hidden">Your previous attempts</caption>
            <thead>
              <tr><th scope="col">Attempt</th><th scope="col">Score</th></tr>
            </thead>
            <tbody>
              {data.attempts.map((a) => (
                <tr key={a.submissionId}>
                  <th scope="row" style={{ textAlign: 'left', fontWeight: 400 }}>
                    {a.attemptNo}
                  </th>
                  <td>
                    {a.held
                      ? 'Waiting for your teacher'
                      : a.score === null ? '—' : `${a.score} of ${a.totalWords}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
