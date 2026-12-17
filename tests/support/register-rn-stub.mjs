// Stubs `react-native` for the Node test run, so the real @utexo/rgb-sdk-rn
// engine loads; its tests pass a fake native transport. Synchronous hooks
// where Node has them (22.15+), the loader thread otherwise.
import * as nodeModule from 'node:module';
import { STUB_URL, STUB_SOURCE } from './rn-stub-loader.mjs';

if (typeof nodeModule.registerHooks === 'function') {
  nodeModule.registerHooks({
    resolve: (specifier, context, next) =>
      specifier === 'react-native'
        ? { url: STUB_URL, shortCircuit: true }
        : next(specifier, context),
    load: (url, context, next) =>
      url === STUB_URL
        ? { format: 'module', source: STUB_SOURCE, shortCircuit: true }
        : next(url, context),
  });
} else {
  nodeModule.register('./rn-stub-loader.mjs', import.meta.url);
}
