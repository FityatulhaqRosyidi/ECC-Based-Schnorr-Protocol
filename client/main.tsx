import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { enroll, login, post, type Transcript } from './auth.ts';
import './style.css';

function App() {
  const [username, setUsername] = useState('');
  const [account, setAccount] = useState<string>();
  const [message, setMessage] = useState('Your private key stays in this browser profile.');
  const [busy, setBusy] = useState(false);
  const [trace, setTrace] = useState<Transcript>();
  const [isDemo, setIsDemo] = useState(false);
  const abort = useRef<AbortController | null>(null);
  async function refresh() {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (res.ok) setAccount((await res.json()).username); else setAccount(undefined);
    return res.ok;
  }
  useEffect(() => { void refresh().catch(() => setMessage('Cannot reach the local server. Check that it is running.')); }, []);
  async function run(action: 'register' | 'login' | 'demo') {
    setBusy(true); setTrace(undefined); setIsDemo(action === 'demo'); setMessage('Working on your account request...');
    const controller = new AbortController(); abort.current = controller;
    try {
      const name = action === 'demo' ? `demo-${crypto.randomUUID().slice(0, 12)}` : username;
      if (action === 'demo') { await post('/api/auth/logout', {}, controller.signal); setAccount(undefined); setUsername(name); }
      if (action === 'register' || action === 'demo') await enroll(name, controller.signal);
      if (action === 'login' || action === 'demo') {
        const result = await login(name, controller.signal);
        if (action === 'demo') setTrace(result);
        await refresh();
        setMessage('Proof accepted. Your session is active.');
      } else { const active = await refresh(); setMessage(active ? 'Enrollment complete. Your session is active.' : 'Enrollment complete. Choose Log in to open your dashboard.'); }
    } catch (error) {
      setMessage(controller.signal.aborted ? 'Attempt cancelled. Resume enrollment or retry; each attempt uses a fresh commitment.' : error instanceof Error ? error.message : 'Operation failed. Try again.');
      await refresh().catch(() => {});
    } finally { abort.current = null; setBusy(false); }
  }
  async function logout() {
    try { await post('/api/auth/logout', {}); setAccount(undefined); setTrace(undefined); setMessage('Signed out. The server revoked your session.'); }
    catch { setMessage('Sign-out failed. Check the connection and retry.'); }
  }
  return <main>
    <header><a href="/" className="brand">◈ SCHNORR LAB</a><span className="badge">LOCAL RESEARCH PROTOTYPE</span></header>
    <section className="intro"><p className="eyebrow">P-256 · INTERACTIVE IDENTIFICATION</p><h1>A proof.<br/>No password.</h1><p>Enroll a key in this browser, then prove possession to the local server. Explore the public exchange with a disposable demo account.</p></section>
    <div className="columns"><section className="panel">
      {account ? <><p className="eyebrow">PROTECTED AREA</p><h2>Dashboard</h2><p>Signed in as <strong data-testid="account">{account}</strong>.</p><p>Your session was checked by the server. This prototype supports one browser profile per account.</p><button disabled={busy} onClick={() => void logout()}>Log out</button></> : <>
        <p className="eyebrow">YOUR BROWSER IS YOUR KEYRING</p><h2>Get started</h2><label htmlFor="username">Username</label><input id="username" value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" placeholder="e.g. alice-lab" disabled={busy}/><p className="hint">3–32 letters, digits, underscores or hyphens. Names are trimmed and lowercased.</p>
        <div className="actions"><button disabled={busy} onClick={() => void run('login')}>Log in</button><button className="secondary" disabled={busy} onClick={() => void run('register')}>Register / resume</button></div>
      </>}
      <p role="status" className="status">{message}</p>{busy && <button className="secondary" onClick={() => abort.current?.abort()}>Cancel attempt</button>}
    </section><section className="panel demo"><p className="eyebrow">OBSERVE THE EXCHANGE</p><h2>Try a disposable account</h2><p>The local demo enrolls a new account and runs a real HTTPS login. It shows only public proof values and measured timings.</p><button className="secondary" disabled={busy} onClick={() => void run('demo')}>Run local demo</button><ol><li>Browser sends commitment <code>R</code>.</li><li>Server returns fresh challenge <code>c</code>.</li><li>Browser answers with <code>s</code>.</li><li>Server checks <code>R = sG + cX</code>.</li></ol><p className="hint">Schematic sequence above; no simulated measurements. Demo accounts remain in the local database.</p></section></div>
    {isDemo && trace && <section className="panel transcript"><p className="eyebrow">LIVE PUBLIC TRANSCRIPT · BASE64URL</p><h2>{trace.decision}</h2><dl>{(['username', 'X', 'R', 'c', 's', 'reconstructed'] as const).map(k => <React.Fragment key={k}><dt>{k}</dt><dd><code>{trace[k]}</code></dd></React.Fragment>)}</dl><div className="metrics">{Object.entries(trace.timings).map(([name, ms]) => <div key={name}><strong>{ms.toFixed(3)} ms</strong><span>{name}</span></div>)}</div><p className="hint">Single-run observations, not benchmark averages. Session cookies are HttpOnly and never included in this display.</p></section>}
    <footer>Research use only · No account recovery or device synchronization · Not production ready.<br/>Clearing browser storage loses your key. Same-origin scripts can use stored credentials. This exchange does not establish phishing or relay resistance.</footer>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
