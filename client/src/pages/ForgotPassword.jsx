import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';

/**
 * FR 1.4 — ask for a reset link.
 *
 * The reply is the same whether or not the address has an account, so this
 * page cannot be used to find out which children are registered. That makes
 * the message vaguer than it might be, which is the right trade here.
 */
export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(null); setResult(null); setBusy(true);
    try {
      setResult(await api.post('/auth/forgot-password', { email }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="layout" id="main">
      <h2>Forgotten your password</h2>
      {error && <p className="error" role="alert">{error}</p>}

      <form onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" autoComplete="username" required
                 value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Sending…' : 'Send a reset link'}
        </button>
      </form>

      {result && (
        <div className="card" style={{ marginTop: '1.5rem' }}>
          <p role="status" style={{ marginTop: 0 }}>{result.message}</p>

          {/* Shown only when the server is configured to return the token,
              which is for a local installation. In anything else the token
              goes to the registered address and never appears here. */}
          {result.token && (
            <>
              <p className="error">
                This system has no email account, so the reset link is shown here
                instead of being sent. That is only acceptable on your own machine.
              </p>
              <p>
                <Link to={`/reset-password?token=${encodeURIComponent(result.token)}`}>
                  Continue to set a new password
                </Link>
              </p>
            </>
          )}
        </div>
      )}

      <p style={{ marginTop: '1.5rem' }}><Link to="/login">Back to sign in</Link></p>
    </main>
  );
}
