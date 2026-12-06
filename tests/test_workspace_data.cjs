const test = require('node:test');
const assert = require('node:assert/strict');
const {WorkspaceQueryCache, TicketUpdates, dirtyWorkspaceModels, workspaceReadModels} =
  require('../labbily/static/workspace-data.js');

function deferred() {
  let resolve;
  const promise = new Promise(r => {resolve = r});
  return {resolve, promise};
}
const contacts = ['contacts', 10];

test('joins equivalent query keys, returns isolated values, and preserves independent consumers', async () => {
  const cache = new WorkspaceQueryCache();
  cache.setScope('tenant-a/user-a');
  const value = deferred(), first = new AbortController();
  let calls = 0;
  const load = () => {calls++; return value.promise};
  const a = cache.read('/contacts?b=2&a=1', contacts, load, {signal:first.signal});
  const b = cache.read('/contacts?a=1&b=2', contacts, load);
  first.abort();
  await assert.rejects(a, {name:'AbortError'});
  value.resolve([{id:1}]);
  (await b)[0].id = 5;
  assert.equal((await cache.read('/contacts?a=1&b=2', contacts, load))[0].id, 1);
  assert.equal(calls, 1);
});

test('identity and tag invalidation never deliver pending late values even if transport ignores cancellation', async () => {
  for (const [invalidate, scoped] of [[c => c.setScope('B'), true], [c => c.clear(['contacts']), false]]) {
    const cache = new WorkspaceQueryCache();
    cache.setScope('A');
    const old = deferred();
    let calls = 0;
    const flight = cache.read('/contacts', contacts, () => ++calls === 1 ? old.promise : 'new');
    await Promise.resolve();
    invalidate(cache);
    old.resolve('old');
    if (scoped) {
      // Another tenant or member: the reader fails and nothing from the old scope is reused.
      await assert.rejects(flight, {name:'AbortError'});
      assert.equal(await cache.read('/contacts', contacts, () => 'new'), 'new');
    } else {
      // A write in the same scope: the waiting reader reads again after it instead of failing.
      assert.equal(await flight, 'new');
      assert.equal(calls, 2);
    }
    assert.equal(cache.entries.size, 1);
  }
});

test('per-model expiry revalidates in place, isolates unrelated tags and bounds memory', async () => {
  let clock = 0;
  const cache = new WorkspaceQueryCache({now:() => clock, maxEntries:2, maxAge:30000});
  await cache.read('/contacts', contacts, () => 'before');
  clock = 11000;
  const refreshed = deferred();
  assert.equal(await cache.read('/contacts', contacts, () => 'fresh', {onUpdate:refreshed.resolve}), 'before');
  assert.equal(await refreshed.promise, 'fresh');
  await cache.read('/teams', ['teams',90], () => []);
  cache.clear(['contacts']);
  assert.equal(cache.entries.size, 1);
  for (let i=0; i<8; i++) await cache.read('/contacts?q='+i, contacts, () => []);
  assert.equal(cache.entries.size, 2);
  clock = 50000;
  cache.collect();
  assert.equal(cache.entries.size, 0);
  for (const path of ['/me','/team','/v2/export','/v2/attachments/1/download','/admin/tenants']) {
    assert.equal(workspaceReadModels.has(path), false);
  }
  assert.deepEqual(dirtyWorkspaceModels('/v2/tickets/12/messages'), ['tickets']);
  assert.equal(dirtyWorkspaceModels('/unknown'), null);
  const [taskTag] = workspaceReadModels.get('/tasks');
  for (const path of ['/tasks', '/tasks/1', '/team/2']) {
    assert.ok(dirtyWorkspaceModels(path).includes(taskTag));
  }
});

function streamFixture(verifyAccess) {
  let changes = 0, denials = 0, active = true, timer = null;
  const sockets = [];
  const controller = new TicketUpdates({
    active:() => active, snapshot:{version:1, messages:'a'}, verifyAccess,
    connect:() => {
      const s = {closed:false, close(){this.closed=true}, addEventListener(key, fn){this[key]=fn}};
      sockets.push(s);
      return s;
    },
    onState:() => {}, onChange:() => changes++, onDenied:() => denials++,
    schedule:(fn, ms) => {timer={fn,ms};return timer}, cancel:() => {timer=null}, jitter:() => 0
  });
  return {controller, sockets, get timer(){return timer}, get changes(){return changes},
    get denials(){return denials}, hide(){active=false;controller.stop()}};
}
test('one stream deduplicates snapshots, reconciles message-only changes, and stops on route leave', async () => {
  const f=streamFixture();
  f.controller.start(); f.controller.start();
  assert.equal(f.sockets.length,1);
  const s=f.sockets[0];
  s.onopen();
  for (const [version,messages] of [[1,'a'],[1,'b'],[1,'b'],[2,'c'],[1,'old']]) {
    s.update({data:JSON.stringify({version,messages})});
  }
  assert.equal(f.changes,2);
  await s.onerror();
  assert.equal(f.timer.ms,1000);
  f.timer.fn();
  assert.equal(f.sockets.length,2);
  f.hide();
  s.update({data:'{"version":5,"messages":"late"}'});
  assert.equal(f.changes,2);
  assert.equal(f.sockets[1].closed,true);
});
test('explicit revocation and denied handshake close the stream without reconnection', async () => {
  for (const initial of [true,false]) {
    const f=streamFixture(async()=>{throw Object.assign(new Error(),{status:403})});
    f.controller.start();
    const s=f.sockets[0];
    if(initial) await s.onerror(); else s.access_revoked();
    assert.equal(f.denials,1);
    assert.equal(f.timer,null);
    assert.equal(s.closed,true);
  }
});
