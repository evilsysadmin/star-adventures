import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STARADVS_PROTECTED_ORIGIN, isAccountSubject, resolveGameStorageScope,
  createAccountStorage, createAccountLease, ACCOUNT_LEASE_MS,
  bindGameStorageScope, pauseBoundGameStorage, revalidateBoundGameStorage,
  revokeBoundGameStorage, activeAccountSubject,
} from '../src/identityStorage.ts';
import {
  GAME_PREFERENCES_KEY, readGamePreferences, saveGamePreferences,
} from '../src/gamePreferences.ts';

const alice = '123e4567-e89b-42d3-a456-426614174000';
const bob = '123e4567-e89b-42d3-a456-426614174001';

function nativeStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(index) { return [...map.keys()][index] ?? null; },
    getItem(key) { return map.get(String(key)) ?? null; },
    setItem(key, value) { map.set(String(key), String(value)); },
    removeItem(key) { map.delete(String(key)); },
    clear() { map.clear(); },
    entries() { return [...map.entries()]; },
  };
}

function identityReply(subject, overrides = {}) {
  return new Response(JSON.stringify({
    identity: 'staradvs', subject,
    expires_at: Math.floor(Date.now() / 1000) + 75,
    ...overrides,
  }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}

test('protected staging resolves only the exact fresh staradvs session before game starts', async () => {
  const requests = [];
  const scope = await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, (url, init) => {
    requests.push({ url, init });
    return Promise.resolve(identityReply(alice));
  });
  assert.equal(scope.mode, 'account');
  assert.equal(scope.subject, alice);
  assert.ok(scope.expiresAt >= Math.floor(Date.now() / 1000) + 70);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/staradvs/session');
  assert.equal(requests[0].init.method, 'GET');
  assert.equal(requests[0].init.credentials, 'same-origin');
  assert.equal(requests[0].init.cache, 'no-store');
  assert.equal(requests[0].init.redirect, 'error');
  assert.equal(requests[0].init.signal.aborted, false);
});

test('untrusted, expired, broken, and offline responses cannot adopt legacy saves', async () => {
  const responses = [
    identityReply(alice, { identity: 'snooker' }),
    identityReply(alice, { expires_at: 0 }),
    identityReply(alice, { expires_at: 'far future' }),
    identityReply('garbage'),
    identityReply('123e4567-e89b-12d3-a456-426614174000'),
    new Response('<html>SPA fallback</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    new Response('no session', { status: 401, headers: { 'Content-Type': 'application/json' } }),
    new Response('outage', { status: 503 }),
    new Response('{bad', { status: 200, headers: { 'Content-Type': 'application/json' } }),
  ];
  for (const response of responses) {
    assert.deepEqual(await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => response),
      { mode: 'blocked' });
  }
  assert.deepEqual(await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => {
    throw Error('network unavailable');
  }), { mode: 'blocked' });
  assert.equal(isAccountSubject(alice), true);
  assert.equal(isAccountSubject(alice.toUpperCase()), false);
});

test('legacy local development keeps its existing save keys; protected aliases never fall back', async () => {
  for (const origin of ['http://127.0.0.1:4173', 'http://localhost:5173', 'https://preview.example.invalid']) {
    assert.deepEqual(await resolveGameStorageScope(origin, () => {
      throw Error('local and public builds must not query Identity');
    }), { mode: 'local' });
  }
  for (const origin of [
    'http://staging.staradvs.shadowops.dpdns.org',
    'https://staging.staradvs.shadowops.dpdns.org:8443',
    'https://staradvs-staging.pages.dev',
    'https://deadbeef.staradvs-staging.pages.dev',
    'not a URL',
  ]) {
    assert.deepEqual(await resolveGameStorageScope(origin, () => {
      throw Error('a noncanonical origin must not request an SSO session');
    }), { mode: 'blocked' }, origin);
  }
});

test('account A -> logout -> B -> A restores only its own real checkpoint and preferences', async () => {
  const backing = nativeStorage();
  const legacy = 'shadowops.star-adventures.border-signal.v2';
  const sharedKeys = [
    legacy, 'shadowops.star-adventures.spatial.v1',
    'shadowops.star-adventures.away-team.v1',
    'shadowops.star-adventures.physical-perimeter.v1',
    'shadowops.star-adventures.ground-squad.v1',
    'shadowops.star-adventures.training.v1',
    'shadowops.star-adventures.tactical-view.v1',
    GAME_PREFERENCES_KEY,
  ];
  backing.setItem(legacy, 'legacy-unattributed-checkpoint');
  const modeA = await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => identityReply(alice));
  const a = createAccountStorage(backing, modeA.subject);
  for (const key of sharedKeys) assert.equal(a.getItem(key), null, 'SSO cannot inherit a legacy checkpoint');
  a.setItem(legacy, 'alice-mission');
  a.setItem(sharedKeys[1], 'alice-position');
  const alicePrefs = { version: 1, layout: 'journal', hints: false, muted: true, volume: .4, prototypes: true, ambience: false };
  assert.equal(saveGamePreferences(a, alicePrefs), true);

  const modeB = await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => identityReply(bob));
  const b = createAccountStorage(backing, modeB.subject);
  for (const key of sharedKeys) assert.equal(b.getItem(key), null, `Bob inherited ${key}`);
  assert.equal(readGamePreferences(b).layout, 'game');
  b.setItem(legacy, 'bob-mission');
  b.setItem(sharedKeys[2], 'bob-team');
  assert.equal(a.getItem(legacy), 'alice-mission');
  assert.equal(a.getItem(sharedKeys[2]), null);
  assert.equal(readGamePreferences(a).layout, 'journal');

  const reloggedA = createAccountStorage(backing, alice);
  assert.equal(reloggedA.getItem(legacy), 'alice-mission');
  assert.equal(reloggedA.getItem(sharedKeys[1]), 'alice-position');
  assert.equal(reloggedA.getItem(sharedKeys[2]), null);
  assert.deepEqual(readGamePreferences(reloggedA), alicePrefs);
  assert.equal(backing.getItem(legacy), 'legacy-unattributed-checkpoint');
  assert.ok(backing.entries().length >= 6);
});

test('remove, key(), length and clear never touch another account or legacy saves', () => {
  const backing = nativeStorage();
  backing.setItem('old-global-save', 'keep');
  const a = createAccountStorage(backing, alice);
  const b = createAccountStorage(backing, bob);
  a.setItem('crew', 'alice');
  a.setItem('position', '2,4');
  b.setItem('crew', 'bob');
  assert.equal(a.length, 2);
  assert.deepEqual(new Set([a.key(0), a.key(1)]), new Set(['crew', 'position']));
  assert.equal(a.key(2), null);
  assert.equal(a.key(-1), null);
  a.removeItem('crew');
  assert.equal(a.getItem('crew'), null);
  assert.equal(b.getItem('crew'), 'bob');
  a.clear();
  assert.equal(a.length, 0);
  assert.equal(b.length, 1);
  assert.equal(b.getItem('crew'), 'bob');
  assert.equal(backing.getItem('old-global-save'), 'keep');
  assert.throws(() => createAccountStorage(backing, 'fake-user'));
});

test('cached account storage handles fail closed on blur, renewal and session revocation', () => {
  let clock = 1_900_000_000_000;
  const now = () => clock;
  const a = createAccountLease(alice, Math.floor(clock / 1000) + 120, now);
  const backing = nativeStorage();
  const storageA = createAccountStorage(backing, alice, a.allowed);
  const storageB = createAccountStorage(backing, bob);
  storageA.setItem('campaign', 'alice-1');
  storageB.setItem('campaign', 'bob-1');

  a.pause();
  assert.equal(storageA.getItem('campaign'), null);
  assert.equal(storageA.length, 0);
  assert.equal(storageA.key(0), null);
  assert.throws(() => storageA.setItem('campaign', 'stale-writer'));
  assert.throws(() => storageA.removeItem('campaign'));
  assert.throws(() => storageA.clear());
  assert.equal(storageB.getItem('campaign'), 'bob-1');

  assert.equal(a.renew({
    mode: 'account', subject: alice, expiresAt: Math.floor(clock / 1000) + 100,
  }), true);
  assert.equal(storageA.getItem('campaign'), 'alice-1');
  storageA.setItem('campaign', 'alice-2');
  clock += ACCOUNT_LEASE_MS + 1;
  assert.equal(a.allowed(), false, 'no unchecked writes after the bounded lease');
  assert.throws(() => storageA.setItem('campaign', 'expired-write'));
  assert.equal(storageA.getItem('campaign'), null);

  assert.equal(a.renew({
    mode: 'account', subject: bob, expiresAt: Math.floor(clock / 1000) + 100,
  }), false);
  assert.equal(a.allowed(), false);
  assert.equal(a.renew({
    mode: 'account', subject: alice, expiresAt: Math.floor(clock / 1000) + 100,
  }), false, 'a mismatched account irreversibly revokes this page load');
  assert.equal(backing.getItem('shadowops.star-adventures.account.v1.' + alice + '.campaign'), 'alice-2');
  assert.equal(storageB.getItem('campaign'), 'bob-1');
});

test('out-of-order rechecks cannot revive a paused or revoked storage lease', () => {
  let clock = 1_900_000_000_000;
  const a = createAccountLease(alice, Math.floor(clock / 1000) + 100, () => clock);
  const generation = a.generation();
  a.pause();
  assert.notEqual(a.generation(), generation);
  assert.equal(a.allowed(), false);
  // A stale network response must be rejected by the caller's generation guard.
  assert.equal(generation === a.generation(), false);
  a.renew({ mode: 'account', subject: alice, expiresAt: Math.floor(clock / 1000) + 50 });
  assert.equal(a.allowed(), true);
  a.revoke();
  assert.equal(a.allowed(), false);
  assert.equal(a.renew({ mode: 'account', subject: alice, expiresAt: Math.floor(clock / 1000) + 50 }), false);
});

test('an in-flight Worker reply cannot reactivate suspended account storage', async () => {
  const scope = { mode: 'account', subject: alice, expiresAt: Math.floor(Date.now() / 1000) + 110 };
  assert.equal(bindGameStorageScope(scope), true);
  assert.equal(activeAccountSubject(), alice);
  let release;
  const reply = new Promise(resolve => { release = resolve; });
  const verification = revalidateBoundGameStorage(STARADVS_PROTECTED_ORIGIN, () => reply);
  pauseBoundGameStorage();
  assert.equal(activeAccountSubject(), null);
  release(identityReply(alice));
  assert.equal(await verification, false);
  assert.equal(activeAccountSubject(), null);
  // A fresh, same-subject check may resume; an unrelated subject may not.
  assert.equal(await revalidateBoundGameStorage(STARADVS_PROTECTED_ORIGIN,
    async () => identityReply(alice)), true);
  assert.equal(activeAccountSubject(), alice);
  assert.equal(await revalidateBoundGameStorage(STARADVS_PROTECTED_ORIGIN,
    async () => identityReply(bob)), false);
  assert.equal(activeAccountSubject(), null);
  assert.equal(await revalidateBoundGameStorage(STARADVS_PROTECTED_ORIGIN,
    async () => identityReply(alice)), false);
  revokeBoundGameStorage();
});

test('bound session renews near expiry or after cookie expiry using central token and subject fence', async () => {
  for (const initial of [
    identityReply(alice, { expires_at: Math.floor(Date.now() / 1000) + 15 }),
    new Response(null, { status: 401 }),
  ]) {
    const calls = [];
    const scope = await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async (url, init) => {
      calls.push([url, init]);
      if (calls.length === 1) return initial;
      if (calls.length === 2) return Response.json({ token: 'synthetic-signed-token' });
      return identityReply(alice);
    }, { subject: alice, current: () => true });
    assert.equal(scope.mode, 'account');
    assert.equal(scope.subject, alice);
    assert.equal(calls.length, 3);
    assert.equal(calls[1][0], 'https://id-staging.shadowops.dpdns.org/api/identity/token');
    assert.equal(calls[1][1].credentials, 'include');
    assert.equal(calls[1][1].redirect, 'error');
    assert.equal(calls[2][0], '/api/staradvs/session/renew');
    assert.equal(calls[2][1].credentials, 'same-origin');
    assert.deepEqual(JSON.parse(calls[2][1].body), { token: 'synthetic-signed-token', expected_subject: alice });
  }
});

test('renewal never exchanges on wrong account, upstream failure, stale generation or invalid token reply', async () => {
  for (const [initial, expected] of [
    [identityReply(bob), 'blocked'],
    // Upstream failure is transient, not a sign-out; it still never exchanges.
    [new Response(null, { status: 503 }), 'unavailable'],
  ]) {
    let calls = 0;
    const result = await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => {
      calls++; return initial;
    }, { subject: alice, current: () => true });
    assert.deepEqual(result, { mode: expected });
    assert.equal(calls, 1);
  }
  for (const central of [Response.json({ token: 'synthetic' }), Response.json({ token: null })]) {
    let calls = 0, current = true;
    const result = await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => {
      calls++;
      if (calls === 1) return new Response(null, { status: 401 });
      if (central.headers.get('Content-Type') && calls === 2) {
        current = false;
        return central;
      }
      throw Error('stale exchange must not run');
    }, { subject: alice, current: () => current });
    assert.deepEqual(result, { mode: 'blocked' });
    assert.equal(calls, 2);
  }
  let calls = 0;
  const result = await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 401 });
    if (calls === 2) return Response.json({ token: 'synthetic' });
    return identityReply(bob);
  }, { subject: alice, current: () => true });
  assert.deepEqual(result, { mode: 'blocked' });
  assert.equal(calls, 3);
});

test('transient renewal trouble is unavailable; only real Identity answers deny', async () => {
  const renewal = { subject: alice, current: () => true };
  const run = async (...replies) => {
    let calls = 0;
    const result = await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => {
      const reply = replies[calls++];
      if (reply instanceof Error) throw reply;
      return reply;
    }, renewal);
    return { mode: result.mode, calls };
  };
  // Dropped connection on the Worker check.
  assert.deepEqual(await run(new TypeError('network')), { mode: 'unavailable', calls: 1 });
  // Cookie expired, Identity briefly down or throttled.
  assert.deepEqual(await run(new Response(null, { status: 401 }), new Response(null, { status: 502 })),
    { mode: 'unavailable', calls: 2 });
  assert.deepEqual(await run(new Response(null, { status: 401 }), new Response(null, { status: 429 })),
    { mode: 'unavailable', calls: 2 });
  // Worker could not reach freshness while exchanging.
  assert.deepEqual(await run(new Response(null, { status: 401 }), Response.json({ token: 't' }),
    new Response(null, { status: 503 })), { mode: 'unavailable', calls: 3 });
  // A real central sign-out and a rejected exchange still deny.
  assert.deepEqual(await run(new Response(null, { status: 401 }), new Response(null, { status: 401 })),
    { mode: 'blocked', calls: 2 });
  assert.deepEqual(await run(new Response(null, { status: 401 }), Response.json({ token: 't' }),
    new Response(null, { status: 401 })), { mode: 'blocked', calls: 3 });
  // The very first bootstrap still fails closed on a network error.
  assert.deepEqual(await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => {
    throw new TypeError('network');
  }), { mode: 'blocked' });
});


test('a device clock running fast never mistakes a live edge session for an expired one', async () => {
  // This device runs 49 s ahead of the edge (no NTP). The edge says the
  // session has 30 s left; by the local clock it "expired" 19 s ago.
  const serverNow = Math.floor(Date.now() / 1000) - 49;
  const reply = new Response(JSON.stringify({
    identity: 'staradvs', subject: alice, expires_at: serverNow + 30,
  }), { status: 200, headers: {
    'Content-Type': 'application/json', Date: new Date(serverNow * 1000).toUTCString(),
  } });
  const scope = await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => reply);
  assert.equal(scope.mode, 'account');
  // Expiry is re-expressed in the local clock: about 30 s from now here.
  const left = scope.expiresAt - Date.now() / 1000;
  assert.ok(left > 27 && left <= 31, 'remaining ' + left);
  // And the lease built from it is valid right now.
  assert.equal(createAccountLease(alice, scope.expiresAt).allowed(), true);
});

test('the edge clock still decides expiry: a session it reports as expired is refused', async () => {
  // Device clock 49 s BEHIND: locally the session still looks alive.
  const serverNow = Math.floor(Date.now() / 1000) + 49;
  const reply = new Response(JSON.stringify({
    identity: 'staradvs', subject: alice, expires_at: serverNow - 1,
  }), { status: 200, headers: {
    'Content-Type': 'application/json', Date: new Date(serverNow * 1000).toUTCString(),
  } });
  const scope = await resolveGameStorageScope(STARADVS_PROTECTED_ORIGIN, async () => reply);
  assert.equal(scope.mode, 'blocked');
});
