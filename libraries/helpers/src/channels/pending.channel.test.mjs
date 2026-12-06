import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isOfflineChannel,
  isPendingChannel,
  notAtPfm,
  offlineInternalId,
  pendingAccountId,
  pendingInternalId,
  postsByHand,
} from './pending.channel.ts';

test('an onboarding account has a pending channel until PfM knows it', () => {
  const id = pendingInternalId('acc1');
  assert.equal(id, 'pending:acc1');
  assert.equal(isPendingChannel(id), true);
  assert.equal(isPendingChannel({ internalId: id }), true);
  assert.equal(pendingAccountId(id), 'acc1');
  assert.equal(pendingAccountId({ internalId: id }), 'acc1');
});

test('a PfM id is a connected channel', () => {
  for (const channel of ['spc_123', { internalId: 'spc_123' }, '', null]) {
    assert.equal(isPendingChannel(channel), false);
    assert.equal(pendingAccountId(channel), null);
  }
  assert.equal(pendingAccountId('pending:'), null);
});

test('a pending channel is always posted by hand', () => {
  assert.equal(postsByHand({ internalId: 'pending:a', manualOnly: false }), true);
  assert.equal(postsByHand({ internalId: 'spc_1', manualOnly: true }), true);
  assert.equal(postsByHand({ internalId: 'spc_1', manualOnly: false }), false);
});

test('a channel without a connection is offline, not pending', () => {
  const id = offlineInternalId('c1');
  assert.equal(id, 'offline:c1');
  assert.equal(isOfflineChannel(id), true);
  assert.equal(isOfflineChannel({ internalId: id }), true);
  assert.equal(isPendingChannel(id), false);
  assert.equal(pendingAccountId(id), null);
  for (const channel of ['spc_123', 'pending:a', '', null]) {
    assert.equal(isOfflineChannel(channel), false);
  }
});

test('a channel without a connection never resolves to a clipper account', () => {
  // even an id that carries a clipper account id or the pending prefix
  for (const id of ['acc1', 'pending:acc1']) {
    const channel = offlineInternalId(id);
    assert.notEqual(channel, pendingInternalId('acc1'));
    assert.equal(isPendingChannel(channel), false);
    assert.equal(pendingAccountId(channel), null);
  }
});

test('PfM knows neither pending nor offline channels', () => {
  assert.equal(notAtPfm('pending:a'), true);
  assert.equal(notAtPfm('offline:c1'), true);
  assert.equal(notAtPfm({ internalId: 'offline:c1' }), true);
  assert.equal(notAtPfm('spc_1'), false);
  assert.equal(notAtPfm(null), false);
});

test('an offline channel is always posted by hand', () => {
  assert.equal(
    postsByHand({ internalId: 'offline:c1', manualOnly: false }),
    true
  );
});
