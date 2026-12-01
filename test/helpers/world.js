// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys (a real GladysIntegration on an
// in-memory transport), the integration wired on it by registerHandlers, and
// a fake Joplin.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { MemoryStore } from '../../src/store.js';
import { HOST, NOW, TOKEN, createJoplin, settle } from './fakeJoplin.js';

export const FAST_TIMINGS = { widgetGap: 0, requestTimeout: 200 };
export const CONFIG = { url: HOST, token: TOKEN };

export async function createWorld({
  server = createJoplin(),
  config = CONFIG,
  devices = [],
  connect = true,
  store = new MemoryStore(),
  clock = { now: NOW },
  timings = FAST_TIMINGS,
} = {}) {
  const gladys = createFakeGladys({ config, devices });
  const app = registerHandlers(gladys, {
    fetch: server.fetch,
    timings,
    now: () => clock.now,
    store,
  });
  if (connect) {
    await gladys.connect();
    await settle(20);
  }
  return { gladys, app, hub: app.hub, server, store, clock, fake: gladys.fake };
}

export const mainDevice = 'ext:test-integration:joplin:main';
export const mainFeature = (key) => `${mainDevice}:${key}`;
export const notebookDevice = (id) => `ext:test-integration:notebook:${id}`;
export const notebookFeature = (id, key) => `${notebookDevice(id)}:${key}`;

/** Add every discovered device to Gladys, as the user would. */
export async function createAll(fake) {
  for (const device of fake.discoveredDevices) {
    await fake.deviceCreated(device);
  }
  await settle();
}
