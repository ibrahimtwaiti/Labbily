'use strict';

// Only these JSON read models may survive a route transition. Keep object details,
// permissions, exports, signed links, billing and provider operations network-only.
const workspaceReadModels = new Map([
  ['/v2/crm/contacts', ['contacts', 45]],
  ['/v2/crm/settings', ['crm-settings', 180]],
  ['/v2/workspace/team-options', ['teams', 90]],
  ['/v2/workspace/teams', ['teams', 90]],
  ['/v2/workspace/fields', ['fields', 120]],
  ['/v2/tickets', ['tickets', 7]],
  ['/tasks', ['tasks', 15]],
  ['/v2/replies', ['replies', 60]],
  ['/v2/inbox-views', ['inbox-views', 60]],
  ['/v2/agents', ['agents', 20]],
  ['/v2/workflows', ['workflows', 20]],
  ['/v2/campaigns', ['campaigns', 20]]
]);

function dirtyWorkspaceModels(path) {
  const parts = path.split('?')[0].split('/').filter(Boolean);
  if (parts[0] === 'v2') parts.shift();
  const [resource, subresource] = parts;
  if (resource === 'workspace') {
    if (subresource === 'fields') return ['fields', 'contacts'];
    if (subresource === 'teams') return ['teams', 'workflows', 'tickets'];
  }
  const affected = {
    crm: ['contacts', 'crm-settings'], contacts: ['contacts'], team: ['teams', 'tickets', 'tasks'], tasks: ['tasks'],
    identities: ['contacts', 'tickets'], tickets: ['tickets'], replies: ['replies'],
    'inbox-views': ['inbox-views'], workflows: ['workflows'], agents: ['agents', 'tickets'],
    campaigns: ['campaigns'], conversations: ['tickets']
  };
  // Unknown mutations can affect multiple models (bulk import and privacy jobs).
  return affected[resource] || null;
}

class WorkspaceQueryCache {
  constructor({now = Date.now, maxEntries = 80, maxAge = 300000} = {}) {
    this.now = now;
    this.maxEntries = maxEntries;
    this.maxAge = maxAge;
    this.entries = new Map();
    this.pending = new Map();
    this.scope = null;
    this.metrics = {hits: 0, misses: 0, stale: 0, joined: 0};
  }
  setScope(scope) {
    if (scope !== this.scope) {
      this.clear();
      this.scope = scope;
    }
  }
  clear(tags = null) {
    for (const [key, entry] of this.entries) {
      if (!tags || tags.includes(entry.tag)) this.entries.delete(key);
    }
    for (const [key, flight] of this.pending) {
      if (!tags || tags.includes(flight.tag)) {
        this.pending.delete(key);
        // A write marks the request stale; a scope change (tenant, member, sign-out) does not, so its readers fail.
        if (tags) flight.stale = true;
        flight.controller.abort();
      }
    }
  }
  collect() {
    for (const [key, entry] of this.entries) {
      if (this.now() - entry.time >= this.maxAge) this.entries.delete(key);
    }
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value);
  }
  read(path, model, load, {signal, onUpdate} = {}) {
    signal?.throwIfAborted();
    this.collect();
    const [tag, ttl] = model;
    const url = new URL(path, 'https://workspace.invalid');
    url.searchParams.sort();
    const scope = this.scope;
    const key = JSON.stringify([scope, url.pathname, url.search]);
    const entry = this.entries.get(key);
    if (entry && this.now() - entry.time < ttl * 1000) {
      this.metrics.hits++;
      return Promise.resolve(structuredClone(entry.value));
    }
    let flight = this.pending.get(key);
    if (flight) this.metrics.joined++;
    if (!flight) {
      this.metrics.misses++;
      const controller = new AbortController();
      flight = {controller, users: 0, tag};
      this.pending.set(key, flight);
      flight.promise = Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return load(controller.signal);
      }).then(value => {
        controller.signal.throwIfAborted();
        this.entries.delete(key);
        this.entries.set(key, {value, time: this.now(), tag});
        this.collect();
        return value;
      }).finally(() => {
        if (this.pending.get(key) === flight) this.pending.delete(key);
      });
    }
    const receive = new Promise((resolve, reject) => {
      flight.users++;
      const leave = () => {
        signal?.removeEventListener('abort', cancelled);
        if (--flight.users === 0 && this.pending.get(key) === flight) {
          this.pending.delete(key);
          flight.controller.abort();
        }
      };
      const cancelled = () => {leave(); reject(signal.reason)};
      signal?.addEventListener('abort', cancelled, {once: true});
      flight.promise.then(value => {
        if (!signal?.aborted) {leave(); resolve(structuredClone(value))}
      }, error => {
        if (signal?.aborted) return;
        leave();
        // Never deliver a value requested before a write: read again after it instead of failing the caller.
        if (flight.stale && this.scope === scope) resolve(this.read(path, model, load, {signal}));
        else reject(error);
      });
    });
    // Only callers which can repaint in place opt in to stale-while-revalidate.
    if (entry && onUpdate) {
      this.metrics.stale++;
      receive.then(fresh => {if (!signal?.aborted) onUpdate(fresh)}).catch(() => {});
      return Promise.resolve(structuredClone(entry.value));
    }
    return receive;
  }
}

// A manual button remains available to keyboard and assistive-technology users.
// Only an actual scroll can request another page. Rendering short lists does not drain cursors.
function bindCursorScroll() {
  let scheduled = false;
  document.addEventListener('scroll', event => {
    const button = document.querySelector('#main [data-cursor-more]');
    if (!button || button.hidden || button.disabled || scheduled) return;
    const viewport = event.target;
    if (viewport !== document && !(viewport instanceof Element && viewport.contains(button))) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (!button.isConnected || button.disabled || button.hidden) return;
      const boundary = viewport === document ? innerHeight : Math.min(innerHeight, viewport.getBoundingClientRect().bottom);
      const box = button.getBoundingClientRect();
      if (box.height && box.bottom > 0 && box.top <= boundary + 80) button.click();
    });
  }, {capture:true, passive:true});
}
if (typeof document !== 'undefined') bindCursorScroll();

class TicketUpdates {
  constructor({connect, active, onState, onChange, onDenied, verifyAccess, snapshot, schedule = (callback, delay) => setTimeout(callback, delay), cancel = timer => clearTimeout(timer), jitter = Math.random}) {
    Object.assign(this, {connect, active, onState, onChange, onDenied, verifyAccess, schedule, cancel, jitter});
    this.last = snapshot;
    this.failures = 0;
    this.source = null;
    this.timer = null;
  }
  stop() {
    this.cancel(this.timer);
    this.timer = null;
    this.source?.close();
    this.source = null;
  }
  start() {
    if (!this.active() || this.source || this.timer !== null) return;
    const source = this.source = this.connect();
    let opened = false;
    source.onopen = () => {
      if (this.source !== source) return;
      opened = true;
      this.onState(true);
    };
    source.addEventListener('access_revoked', () => {
      if (this.source !== source) return;
      this.stop();
      this.onDenied();
    });
    source.addEventListener('update', event => {
      if (this.source !== source || !this.active()) return;
      let next;
      try { next = JSON.parse(event.data); } catch { return; }
      if (!Number.isInteger(next.version) || typeof next.messages !== 'string') return;
      this.failures = 0;
      if (this.last && next.version < this.last.version) return;
      const changed = !this.last || next.version !== this.last.version || next.messages !== this.last.messages;
      this.last = next;
      if (changed) this.onChange();
    });
    source.onerror = async () => {
      if (this.source !== source) return;
      source.close();
      this.onState(false);
      // EventSource hides the HTTP status on a failed handshake. A normal
      // authenticated read distinguishes revoked access from a temporary outage.
      if (!opened && this.verifyAccess && this.active()) {
        try {
          await this.verifyAccess();
        } catch (error) {
          if (this.source !== source) return;
          if ([401, 403, 404].includes(error.status)) {
            this.stop();
            this.onDenied();
            return;
          }
        }
      }
      if (this.source !== source) return;
      this.stop();
      if (!this.active()) return;
      const wait = Math.min(30000, 1000 * 2 ** Math.min(this.failures++, 5)) + this.jitter() * 300;
      this.timer = this.schedule(() => {this.timer = null; this.start()}, wait);
    };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {WorkspaceQueryCache, TicketUpdates, dirtyWorkspaceModels, workspaceReadModels};
}
