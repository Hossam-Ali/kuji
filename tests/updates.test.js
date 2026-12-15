import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, checkForUpdate, getUpdateInfo, CHECK_EVERY_MS, RELEASES_PAGE } from '../src/core/updates.js';

/** Minimal chrome.* stub: storage areas plus the installed version. */
function fakeChrome(version, sync = {}) {
  const area = (data) => ({
    data,
    async get(k) { return typeof k === 'string' ? (k in data ? { [k]: data[k] } : {}) : { ...data }; },
    async set(o) { Object.assign(data, o); },
  });
  globalThis.chrome = {
    runtime: { getManifest: () => ({ version }) },
    storage: { local: area({}), sync: area(sync) },
  };
  return globalThis.chrome;
}

const reply = (status, body) => {
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push({ url, opts });
    return { status, ok: status >= 200 && status < 300, json: async () => body };
  };
  return { fetchFn, calls };
};

test('compareVersions', () => {
  assert.ok(compareVersions('0.2.0', '0.1.0') > 0);
  assert.ok(compareVersions('v0.10.0', '0.9.9') > 0);
  assert.ok(compareVersions('1.0', '1.0.1') < 0);
  assert.equal(compareVersions('v1.2.3', '1.2.3'), 0);
});

test('newer release -> update available, with release link', async () => {
  fakeChrome('0.2.0');
  const { fetchFn, calls } = reply(200, { tag_name: 'v0.3.0', html_url: 'https://github.com/Hossam-Ali/kuji/releases/tag/v0.3.0' });
  await checkForUpdate({ fetchFn, now: 1000 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].opts.credentials, 'omit');
  const info = await getUpdateInfo();
  assert.deepEqual(info, { available: true, current: '0.2.0', latest: '0.3.0', url: 'https://github.com/Hossam-Ali/kuji/releases/tag/v0.3.0' });
});

test('same or older release -> nothing to show', async () => {
  fakeChrome('0.2.0');
  await checkForUpdate({ fetchFn: reply(200, { tag_name: 'v0.2.0' }).fetchFn });
  assert.equal((await getUpdateInfo()).available, false);
});

test('checks at most once a day unless forced', async () => {
  fakeChrome('0.2.0');
  const r = reply(200, { tag_name: 'v0.2.0' });
  await checkForUpdate({ fetchFn: r.fetchFn, now: 0 });
  await checkForUpdate({ fetchFn: r.fetchFn, now: CHECK_EVERY_MS - 1 });
  assert.equal(r.calls.length, 1);
  await checkForUpdate({ fetchFn: r.fetchFn, now: CHECK_EVERY_MS - 1, force: true });
  await checkForUpdate({ fetchFn: r.fetchFn, now: 2 * CHECK_EVERY_MS });
  assert.equal(r.calls.length, 3);
});

test('turned off -> no request and no notice', async () => {
  const c = fakeChrome('0.2.0', { checkUpdates: false });
  const r = reply(200, { tag_name: 'v9.0.0' });
  assert.equal(await checkForUpdate({ fetchFn: r.fetchFn }), null);
  assert.equal(r.calls.length, 0);
  c.storage.local.data.update = { latest: '9.0.0', checkedAt: 0 };
  assert.equal((await getUpdateInfo()).available, false);
});

test('offline, rate-limited, no release yet or odd link -> safe', async () => {
  fakeChrome('0.2.0');
  const boom = async () => { throw new TypeError('offline'); };
  assert.equal(await checkForUpdate({ fetchFn: boom }), null);
  assert.equal(await checkForUpdate({ fetchFn: reply(403, {}).fetchFn }), null);
  const none = await checkForUpdate({ fetchFn: reply(404, {}).fetchFn });
  assert.equal(none.latest, null);
  await checkForUpdate({ force: true, fetchFn: reply(200, { tag_name: 'v1.0.0', html_url: 'https://evil.example/x' }).fetchFn });
  assert.equal((await getUpdateInfo()).url, RELEASES_PAGE);
});

test('Chrome Web Store installs never check GitHub or show the notice', async () => {
  const c = fakeChrome('0.2.0');
  c.runtime.getManifest = () => ({ version: '0.2.0', update_url: 'https://clients2.google.com/service/update2/crx' });
  const r = reply(200, { tag_name: 'v9.0.0' });
  assert.equal(await checkForUpdate({ fetchFn: r.fetchFn, force: true }), null);
  assert.equal(r.calls.length, 0);
  c.storage.local.data.update = { latest: '9.0.0', checkedAt: 0 };
  assert.equal((await getUpdateInfo()).available, false);
});
