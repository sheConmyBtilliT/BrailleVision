import { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { api } from '../api.js';

/** FR 1.4 — set a new password using a reset link. */
export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    /* Checked here as well as on the server, because a mistyped new password
       that the server accepts locks the learner out of their own account. */
    if (password !== confirm) return setError('The two passwords do not match.');
    if (password.length < 8) return setError('A password must be at least 8 characters.');

    setBusy(true);
    try {
      const out = await api.post('/auth/reset-password', { token, password });
      setDone(out.message);
      setTimeout(() => navigate('/login'), 2500);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="layout" id="main">
      <h2>Set a new password</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {done && <p role="status" className="card">{done} Taking you to sign in…</p>}

      {!done && (
        <form onSubmit={submit} noValidate>
          {!params.get('token') && (
            <div className="field">
              <label htmlFor="token">Reset code</label>
              <input id="token" required value={token}
                     onChange={(e) => setToken(e.target.value)} />
            </div>
          )}
          <div className="field">
            <label htmlFor="pw">New password</label>
            <input id="pw" type="password" autoComplete="new-password" required
                   value={password} onChange={(e) => setPassword(e.target.value)}
                   aria-describedby="pw-help" />
            <p id="pw-help" className="muted" style={{ marginBottom: 0 }}>
              At least 8 characters.
            </p>
          </div>
          <div className="field">
            <label htmlFor="pw2">New password again</label>
            <input id="pw2" type="password" autoComplete="new-password" required
                   value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Change my password'}
          </button>
        </form>
      )}

      <p style={{ marginTop: '1.5rem' }}><Link to="/login">Back to sign in</Link></p>
    </main>
  );
}
