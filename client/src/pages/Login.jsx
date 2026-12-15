import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="layout" id="main">
      <h2>Sign in</h2>

      {/* role=alert so a screen reader announces the failure without the user
          having to go looking for it (WCAG 3.3.1). */}
      {error && <p className="error" role="alert">{error}</p>}

      <form onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input
            id="email" type="email" autoComplete="username" required
            value={email} onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password" type="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p style={{ marginTop: '1rem' }}>
        <Link to="/forgot-password">I have forgotten my password</Link>
      </p>

      <div className="card" style={{ marginTop: '2rem' }}>
        <h3 style={{ marginTop: 0 }}>Demo accounts</h3>
        <p className="muted">All use the password <code>braillevision</code>.</p>
        <ul className="muted">
          <li><code>aisyah@demo.my</code> — learner</li>
          <li><code>caregiver@demo.my</code> — caregiver</li>
          <li><code>teacher@demo.my</code> — teacher</li>
        </ul>
      </div>
    </main>
  );
}
