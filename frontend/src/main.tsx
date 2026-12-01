import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { VersionNotice } from './components/VersionNotice';
import {
  bindGameStorageScope, pauseBoundGameStorage, recheckBoundGameStorage,
  revokeBoundGameStorage, resolveGameStorageScope, type SessionRecheck,
} from './identityStorage';
import './styles.css';
import './components/isoScenarioPlay.css';
import './bridge/bridgePresentation.css';
import './identityGate.css';

// The camera proof is opt-in; it is not an authorization bypass on staging.
const TacticalCameraProbe = React.lazy(() => import('./tactical/TacticalCameraProbe'));
const isCameraProbe = new URLSearchParams(window.location.search).get('tactical') === 'probe';

const mountNode = document.getElementById('root');
if (!mountNode) throw new Error('Cannot mount Star Adventures without #root');
const node: HTMLElement = mountNode;
const root = createRoot(node);

function blockedIdentity() {
  root.render(<main className="identity-gate-screen" role="alert" data-testid="game-identity-blocked">
    <section className="identity-gate-panel" aria-labelledby="identity-gate-title">
      <div className="identity-gate-mark" aria-hidden="true">✧</div>
      <p className="identity-gate-eyebrow">SHADOWOPS ID <span aria-hidden="true">·</span> STAR ADVENTURES</p>
      <h1 id="identity-gate-title">Tu sesión necesita verificarse.</h1>
      <p className="identity-gate-description">
        No podemos confirmar tu acceso a Star Adventures. Para proteger las
        partidas de otras cuentas, el juego permanece bloqueado.
      </p>
      <div className="identity-gate-actions">
        <a className="identity-gate-primary" href="https://id-staging.shadowops.dpdns.org/login?app=staradvs">
          Entrar con ShadowOps ID
        </a>
        <button type="button" onClick={() => window.location.reload()}>Reintentar</button>
      </div>
      <p className="identity-gate-footnote">Tu progreso local no se ha borrado.</p>
    </section>
  </main>);
}

// A tab left open while another tab changes account must never continue
// reading/writing its previous owner's checkpoints. Foreground transitions
// suspend the lease BEFORE the first asynchronous network request.
function monitorProtectedSession() {
  let pending = false;
  let queued = false;
  let stopped = false;
  let unfocused = false;
  let interval = 0;
  let retry = 0;
  let failures = 0;
  let notice: HTMLParagraphElement | null = null;

  const mask = () => {
    node.inert = true;
    node.style.visibility = 'hidden';
    if (notice) return;
    notice = document.createElement('p');
    notice.dataset.testid = 'game-identity-rechecking';
    notice.setAttribute('role', 'status');
    notice.textContent = 'Comprobando de nuevo tu cuenta ShadowOps ID…';
    notice.className = 'identity-gate-rechecking';
    node.insertAdjacentElement('afterend', notice);
  };
  const unmask = () => {
    notice?.remove();
    notice = null;
    node.inert = false;
    node.style.visibility = '';
  };
  // Transient Identity/network trouble: keep the game on screen (storage
  // stays paused until verified) and say so quietly, then retry soon.
  const reconnecting = () => {
    unmask();
    notice = document.createElement('p');
    notice.dataset.testid = 'game-identity-reconnecting';
    notice.setAttribute('role', 'status');
    notice.textContent = 'Reconectando con ShadowOps ID…';
    notice.className = 'identity-gate-reconnecting';
    node.insertAdjacentElement('afterend', notice);
  };
  const stop = () => {
    stopped = true;
    window.clearInterval(interval);
    window.clearTimeout(retry);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('blur', onBlur);
  };
  const deny = () => {
    revokeBoundGameStorage();
    stop();
    unmask();
    blockedIdentity();
  };
  // blocking: suspend storage BEFORE the request (generation fence).
  // hide: also cover the game; only for returning from a hidden tab.
  const check = async (blocking: boolean, hide = blocking) => {
    if (stopped) return;
    if (blocking) { pauseBoundGameStorage(); if (hide) mask(); }
    if (document.hidden || unfocused) return;
    if (pending) { queued = true; return; }
    pending = true;
    let result: SessionRecheck = 'unavailable';
    try { result = await recheckBoundGameStorage(window.location.origin); }
    catch { /* An unexpected exception is retried, never treated as sign-in. */ }
    pending = false;
    if (stopped) return;
    if (document.hidden || unfocused) {
      pauseBoundGameStorage();
      return;
    }
    // A visibility/focus transition superseded this in-flight response.
    if (queued) { queued = false; void check(true, hide); return; }
    if (result === 'denied') { deny(); return; }
    window.clearTimeout(retry);
    if (result === 'unavailable') {
      failures += 1;
      reconnecting();
      retry = window.setTimeout(() => void check(false), Math.min(25_000, 2_000 * 2 ** (failures - 1)));
      return;
    }
    failures = 0;
    unmask();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      pauseBoundGameStorage(); mask();
    } else void check(true);
  };
  // Losing focus (another window, devtools, a second monitor) pauses saving
  // but no longer hides the game; regaining it rechecks in the background.
  const onBlur = () => { unfocused = true; pauseBoundGameStorage(); };
  const onFocus = () => { unfocused = false; if (document.visibilityState === 'visible') void check(true, false); };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', onFocus);
  window.addEventListener('blur', onBlur);
  // A continuously foreground tab also checks freshness. Hidden-tab timers
  // are not trusted; returning to visibility always runs a new check.
  interval = window.setInterval(() => {
    if (document.visibilityState === 'visible' && !unfocused) void check(false);
  }, 25_000);
}

root.render(<p role="status" style={{ fontFamily: 'system-ui', padding: '2rem' }}>
  Comprobando acceso a Star Adventures…
</p>);

// Nothing that can read or write a checkpoint mounts before this decision.
// On public/local development origins, existing unprefixed offline saves keep
// working. On protected staging the SSO subject is the only save namespace.
void (async () => {
  const scope = await resolveGameStorageScope(window.location.origin);
  if (scope.mode === 'blocked' || !bindGameStorageScope(scope)) {
    blockedIdentity();
    return;
  }
  root.render(
    <React.StrictMode>
      {isCameraProbe
        ? <React.Suspense fallback={<p>Iniciando prueba táctica…</p>}><TacticalCameraProbe /></React.Suspense>
        : <><App /><VersionNotice /></>}
    </React.StrictMode>,
  );
  if (scope.mode === 'account') monitorProtectedSession();
})();
