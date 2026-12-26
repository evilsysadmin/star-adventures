import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STARADVS_PROTECTED_ORIGIN, bindGameStorageScope, pauseBoundGameStorage,
  recheckBoundGameStorage, revokeBoundGameStorage, activeAccountSubject,
} from '../src/identityStorage.ts';

// Separate module instance: the page-level binding is one-shot.
const alice = '123e4567-e89b-42d3-a456-426614174000';
const bob = '123e4567-e89b-42d3-a456-426614174001';
const identityReply = subject => new Response(JSON.stringify({
  identity: 'staradvs', subject, expires_at: Math.floor(Date.now() / 1000) + 75,
}), { status: 200, headers: { 'Content-Type': 'application/json' } });

test('an unavailable recheck keeps the bound account; a later success resumes saving', async () => {
  const scope = { mode: 'account', subject: alice, expiresAt: Math.floor(Date.now() / 1000) + 110 };
  assert.equal(bindGameStorageScope(scope), true);
  pauseBoundGameStorage();
  assert.equal(await recheckBoundGameStorage(STARADVS_PROTECTED_ORIGIN,
    async () => new Response(null, { status: 503 })), 'unavailable');
  assert.equal(activeAccountSubject(), null);
  assert.equal(await recheckBoundGameStorage(STARADVS_PROTECTED_ORIGIN,
    async () => identityReply(alice)), 'valid');
  assert.equal(activeAccountSubject(), alice);
  assert.equal(await recheckBoundGameStorage(STARADVS_PROTECTED_ORIGIN,
    async () => identityReply(bob)), 'denied');
  assert.equal(activeAccountSubject(), null);
  revokeBoundGameStorage();
});
