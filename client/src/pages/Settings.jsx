import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { vibrate, speak, hapticsSupported, speechSupported, vibrationDiagnosis } from '../speech.js';

/**
 * Accessibility preferences (FR 1.6).
 *
 * These are stored on the account rather than in the browser, so a learner who
 * moves to a different machine — a shared one at school, say — keeps the
 * settings they rely on.
 */
export default function Settings() {
  const { user, updatePreferences } = useAuth();
  const [saved, setSaved] = useState(null);
  const [buzz, setBuzz] = useState(null);
  const [error, setError] = useState(null);
  const p = user.preferences;

  const change = async (patch) => {
    setError(null);
    try {
      await updatePreferences(patch);
      setSaved('Saved.');
    } catch (err) {
      setSaved(null);
      setError(`Could not save that setting: ${err.message}`);
    }
  };

  return (
    <main className="layout" id="main">
      <h2>Accessibility</h2>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="field">
        <label htmlFor="scale">Text size</label>
        <select
          id="scale" value={p.textScale}
          onChange={(e) => change({ textScale: Number(e.target.value) })}
        >
          <option value={1}>Normal</option>
          <option value={1.25}>Large (125%)</option>
          <option value={1.5}>Larger (150%)</option>
          <option value={2}>Largest (200%)</option>
        </select>
      </div>

      <div className="field">
        <label htmlFor="contrast">
          <input
            id="contrast" type="checkbox" checked={p.highContrast}
            onChange={(e) => change({ highContrast: e.target.checked })}
            style={{ width: 'auto', minHeight: 0, marginRight: '0.5rem' }}
          />
          High contrast
        </label>
      </div>

      <div className="field">
        <label htmlFor="speech">
          <input
            id="speech" type="checkbox" checked={p.speechEnabled}
            onChange={(e) => {
              change({ speechEnabled: e.target.checked });
              if (e.target.checked) speak('Spoken feedback is on.', { enabled: true });
            }}
            style={{ width: 'auto', minHeight: 0, marginRight: '0.5rem' }}
          />
          Read lessons and feedback aloud
        </label>
        {!speechSupported() && (
          <p className="muted" style={{ marginBottom: 0 }}>
            This browser cannot speak. The setting is saved, and will work in a
            browser that can.
          </p>
        )}
      </div>

      {/* FR 1.11 — haptics. Saved whatever the device can do, because the
          setting follows the learner to a phone that does have a motor. */}
      <div className="field">
        <label htmlFor="haptic">
          <input
            id="haptic" type="checkbox" checked={p.hapticEnabled}
            onChange={(e) => {
              change({ hapticEnabled: e.target.checked });
              if (e.target.checked) vibrate('correct', { enabled: true });
            }}
            style={{ width: 'auto', minHeight: 0, marginRight: '0.5rem' }}
          />
          Vibrate on right and wrong answers
        </label>
        {/* A test button rather than a verdict. The page cannot feel the
            phone, so it says what the browser reported and leaves the
            conclusion to the person holding it. */}
        <p style={{ margin: '0.5rem 0 0' }}>
          <button
            type="button" className="btn btn-secondary btn-small"
            onClick={() => setBuzz(vibrationDiagnosis())}
          >
            Test vibration now
          </button>
        </p>
        {buzz && (
          <div role="status" style={{ marginTop: '0.5rem' }}>
            <p style={{ marginBottom: '0.25rem' }}><strong>{buzz.message}</strong></p>
            <p className="muted" style={{ marginBottom: 0 }}>{buzz.detail}</p>
          </div>
        )}
        {!hapticsSupported() && (
          <p className="muted" style={{ marginBottom: 0 }}>
            This browser does not offer vibration, so nothing will be felt here.
            The setting is still saved for a device whose browser does.
          </p>
        )}
      </div>

      <h2>Your details</h2>
      <ProfileForm />

      <p role="status" className="muted">{saved}</p>
    </main>
  );
}

/**
 * FR 1.5 — edit your own name and email.
 *
 * Kept on the accessibility page rather than given a page of its own: there
 * are only two fields, and a learner using a screen reader is better served
 * by one settings place than by two.
 */
function ProfileForm() {
  const { user, refresh } = useAuth();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [note, setNote] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setNote(null); setError(null); setBusy(true);
    try {
      await api.patch('/auth/me', { name, email });
      await refresh();
      setNote('Saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card">
      {error && <p className="error" role="alert">{error}</p>}
      <div className="field">
        <label htmlFor="pname">Name</label>
        <input id="pname" required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="pemail">Email address</label>
        <input id="pemail" type="email" required value={email}
               onChange={(e) => setEmail(e.target.value)} />
      </div>
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Saving…' : 'Save details'}
      </button>
      <p role="status" className="muted">{note}</p>
    </form>
  );
}
