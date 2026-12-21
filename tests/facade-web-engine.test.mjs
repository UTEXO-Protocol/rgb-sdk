// UTEXOWallet over the real RgbLibWeb engine (@utexo/rgb-sdk-web), on a fake
// rgb-lib-wasm runtime: core contract v2 end to end through the facade.
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RgbLibWeb } from '@utexo/rgb-sdk-web';
import {
  ENGINE_EXTENSIONS,
  runEngineConformanceChecks,
} from '@utexo/rgb-sdk-core/conformance';
import { UTEXOWallet, isEngineError } from '../lib/index.js';
import { BurnOperations, WebRgbProvider } from '../lib/webrgb/index.js';
import {
  ASSET_ID,
  MNEMONIC,
  TXID,
  U64_MAX,
  createFakeRuntime,
} from './fake-rgb-lib-wasm.mjs';

const PROXY = 'rpc://127.0.0.1:3000/json-rpc';
// The engine locks the wallet's storage until it is destroyed.
const open = [];
afterEach(async () => {
  for (const wallet of open.splice(0)) await wallet.destroy();
});

async function ready(fake) {
  const runtime = createFakeRuntime(fake);
  const engine = new RgbLibWeb({
    network: 'regtest',
    indexerUrl: 'http://127.0.0.1:3002',
    proxyEndpoint: PROXY,
    vssUrl: null,
    keys: MNEMONIC,
    runtime,
  });
  const wallet = new UTEXOWallet({ engine });
  open.push(wallet);
  await wallet.init();
  const names = () => runtime.calls.map((c) => c.name);
  const args = (name) => runtime.calls.find((c) => c.name === name)?.args;
  return { wallet, engine, runtime, names, args };
}

const invalidParams = (e) => isEngineError(e, 'INVALID_PARAMS');

describe('UTEXOWallet over RgbLibWeb (contract v2)', () => {
  it('wraps a contract 2 engine', async () => {
    const { wallet, engine } = await ready();
    assert.equal(wallet.contractVersion, '2');
    assert.equal(wallet.engine, engine);
    // Removed from the engines with contract v2: nothing to forward.
    for (const name of [
      'drainWalletTo',
      'drainWalletToBegin',
      'drainWalletToEnd',
      'deleteFailedTransfers',
    ])
      assert.equal(name in wallet, false, name);
  });

  it('returns RGB amounts beyond 2^53 as exact bigints', async () => {
    const { wallet } = await ready();
    const balance = await wallet.getAssetBalance(ASSET_ID);
    assert.equal(balance.spendable, U64_MAX);
    assert.equal(balance.settled, U64_MAX);
    const assets = await wallet.listAssets();
    assert.equal(assets.nia[0].issuedSupply, U64_MAX);
    assert.equal(assets.nia[0].balance.future, U64_MAX);
    // Sats stay numbers.
    const btc = await wallet.getBtcBalance({ skipSync: true });
    assert.equal(btc.vanilla.settled, 5000);
    assert.equal(btc.colored.spendable, 7000);
  });

  it('drainTo spends everything with destroyAssets: true', async () => {
    const { wallet, names, args } = await ready();
    assert.equal(
      await wallet.drainTo({
        address: 'bcrt1qdest',
        feeRate: 2,
        destroyAssets: true,
      }),
      TXID
    );
    // One call to rgb-lib-wasm's drainTo: begin, signing and end inside it.
    assert.equal(names().at(-1), 'drainTo');
    assert.equal(args('drainTo')[1], 'bcrt1qdest');
    assert.equal(names().includes('drainToBegin'), false);
  });

  it('drainTo without destroyAssets: true is refused before the runtime', async () => {
    const { wallet, names } = await ready();
    const before = names().length;
    for (const params of [
      { address: 'bcrt1qdest' },
      { address: 'bcrt1qdest', destroyAssets: false },
      { address: 'bcrt1qdest', destroyAssets: 'true' },
    ]) {
      await assert.rejects(wallet.drainTo(params), invalidParams);
      await assert.rejects(wallet.beginEnd.drainToBegin(params), invalidParams);
    }
    assert.equal(names().length, before);
  });

  it('beginEnd.drainToBegin and drainToEnd through the facade', async () => {
    const { wallet, args } = await ready();
    const psbt = await wallet.beginEnd.drainToBegin({
      address: 'bcrt1qdest',
      destroyAssets: true,
    });
    assert.equal(psbt, 'psbt-drain');
    assert.ok(args('drainToBegin').includes('bcrt1qdest'));
    assert.equal(
      await wallet.beginEnd.drainToEnd({ signedPsbt: 'signed' }),
      TXID
    );
    assert.ok(args('drainToEnd').includes('signed'));
  });

  it('lists an IFA and a BFA without a ticker as ticker: null', async () => {
    const { wallet } = await ready();
    const assets = await wallet.listAssets();
    assert.equal(assets.ifa[0].assetId, 'rgb:fake-ifa');
    assert.equal(assets.ifa[0].ticker, null);
    assert.equal(assets.bfa[0].ticker, null);
    assert.equal(assets.nia[0].ticker, 'BIG');
  });

  it('passes rgb-lib UnknownTransfer through as NATIVE_ERROR with its cause', async () => {
    const unknown = Object.assign(new Error('Unknown transfer: x'), {
      name: 'UnknownTransfer',
      code: 'UnknownTransfer',
      txid: 'x',
    });
    const { wallet } = await ready({
      overrides: {
        sendEnd: async () => {
          throw unknown;
        },
      },
    });
    await assert.rejects(
      wallet.beginEnd.onchainSendEnd({ signedPsbt: 'psbt-send' }),
      (e) =>
        isEngineError(e, 'NATIVE_ERROR') &&
        e.message === 'Unknown transfer: x' &&
        e.cause?.code === 'UnknownTransfer'
    );
  });

  it('forwards deleteTransfers', async () => {
    const { wallet, names } = await ready();
    assert.equal(await wallet.deleteTransfers({ noAssetOnly: true }), true);
    assert.ok(names().includes('deleteTransfers'));
  });

  describe('onchainSendBatch', () => {
    const data = (recipientId, over = {}) => ({
      recipientId,
      assetSchema: 'Nia',
      assetId: ASSET_ID,
      assignment: 'Any',
      assignmentName: null,
      network: 'Regtest',
      expirationTimestamp: null,
      transportEndpoints: ['rpc://proxy'],
      publicKey: 'pk',
      encryption: 'Required',
      unknownQueryParams: {},
      ...over,
    });
    const invoice = {
      'rgb:a': data('utxob:a'),
      'rgb:b': data('utxob:b', { assignment: { Fungible: 7n } }),
    };

    it('sends to several invoices in one transaction', async () => {
      const { wallet, args, names } = await ready({ invoice });
      const result = await wallet.onchainSendBatch({
        recipients: [
          { invoice: 'rgb:a', amount: 2n ** 53n + 1n },
          { invoice: 'rgb:b' },
        ],
        feeRate: 3,
      });
      assert.deepEqual(result, {
        txid: TXID,
        batchTransferIdx: 9,
        entropy: 7n,
      });
      const map = args('send')[1];
      assert.deepEqual(Object.keys(map), [ASSET_ID]);
      assert.deepEqual(
        map[ASSET_ID].map((r) => [r.recipientId, r.assignment]),
        [
          ['utxob:a', { Fungible: 2n ** 53n + 1n }],
          ['utxob:b', { Fungible: 7n }],
        ]
      );
      // One call to rgb-lib-wasm's send: no dry-run begin before an end.
      assert.equal(names().at(-1), 'send');
      assert.equal(names().includes('sendBegin'), false);
    });

    it('takes amounts as decimal strings, and refuses beyond u64', async () => {
      const { wallet, args, names } = await ready({ invoice });
      await wallet.onchainSendBatch({
        recipients: [{ invoice: 'rgb:a', amount: '18446744073709551615' }],
      });
      assert.deepEqual(args('send')[1][ASSET_ID][0].assignment, {
        Fungible: U64_MAX,
      });
      const before = names().length;
      await assert.rejects(
        wallet.onchainSendBatch({
          recipients: [{ invoice: 'rgb:a', amount: U64_MAX + 1n }],
        }),
        (e) => isEngineError(e, 'INVALID_AMOUNT')
      );
      await assert.rejects(
        wallet.onchainSendBatch({ recipients: [] }),
        invalidParams
      );
      assert.equal(names().slice(before).includes('send'), false);
    });

    it('beginEnd.onchainSendBatchBegin returns { psbt, batchTransferIdx }; onchainSendEnd ends it', async () => {
      const { wallet, names } = await ready({ invoice });
      const begun = await wallet.beginEnd.onchainSendBatchBegin({
        recipients: [{ invoice: 'rgb:a', amount: 1 }],
      });
      assert.deepEqual(begun, { psbt: 'psbt-send', batchTransferIdx: 9 });
      assert.equal(names().includes('sendEnd'), false);
      const sent = await wallet.beginEnd.onchainSendEnd({
        signedPsbt: begun.psbt,
      });
      assert.equal(sent.txid, TXID);
    });
  });
});

describe('WebRGB over UTEXOWallet<RgbLibWeb>', () => {
  const provider = (wallet) =>
    new WebRgbProvider(wallet, {
      origin: 'https://dapp.example',
      sessionApproved: true,
      confirm: async () => true,
      burn: {
        operations: new BurnOperations(wallet, {
          readAll: async () => [],
          write: async () => {},
        }),
      },
    });

  it('listAssets leaves ticker out for an IFA or BFA without one', async () => {
    const { wallet } = await ready();
    const assets = await provider(wallet).listAssets();
    const byId = Object.fromEntries(assets.map((a) => [a.id, a]));
    assert.equal(byId[ASSET_ID].ticker, 'BIG');
    for (const id of ['rgb:fake-ifa', 'rgb:fake-bfa']) {
      assert.ok(byId[id], id);
      assert.equal('ticker' in byId[id], false, id);
    }
    assert.deepEqual(byId['rgb:fake-ifa'], {
      id: 'rgb:fake-ifa',
      schema: 'ifa',
      name: 'Fake IFA',
      precision: 0,
    });
    assert.deepEqual(JSON.parse(JSON.stringify(assets)), assets);
  });

  // rgb-lib beta.9 fails a receive of an IFA/BFA from beta.8 (or to it) with
  // UnknownRgbSchema in refresh, rolls it back, and fails it again on every
  // refresh. UTEXOWallet reports it as that transfer's failure; WebRGB
  // refresh() rejects, every time, while the transfer is pending.
  const stuckReceive = () => {
    const unknown = Object.assign(new Error('Unknown RGB schema: x'), {
      name: 'UnknownRgbSchema',
      code: 'UnknownRgbSchema',
      schemaId: 'x',
    });
    return {
      overrides: {
        refresh: async () =>
          new Map([[7, { updatedStatus: null, failure: unknown }]]),
      },
    };
  };

  it('UnknownRgbSchema in refresh: UTEXOWallet resolves with the failure', async () => {
    const { wallet } = await ready(stuckReceive());
    const result = await wallet.refresh();
    const failure = Object.values(result.transfers ?? result)[0]?.failure;
    assert.ok(failure, JSON.stringify(Object.keys(result)));
    assert.match(`${failure.name}: ${failure.message}`, /UnknownRgbSchema/);
  });

  it('UnknownRgbSchema in refresh: WebRGB refresh() rejects with INTERNAL_ERROR on every call', async () => {
    const { wallet } = await ready(stuckReceive());
    const dapp = provider(wallet);
    for (let i = 0; i < 2; i++)
      await assert.rejects(dapp.refresh(), (e) => {
        assert.equal(e.code, 'INTERNAL_ERROR');
        assert.match(
          e.message,
          /^Transfer 7 failed to refresh: RGB_LIB_UnknownRgbSchema: /
        );
        return true;
      });
  });

  it('serves balances as exact JSON numbers and refuses u64 ones', async () => {
    const { wallet } = await ready({
      overrides: {
        getAssetBalance: (assetId) =>
          assetId === ASSET_ID
            ? { settled: U64_MAX, future: U64_MAX, spendable: U64_MAX }
            : { settled: 12n, future: 12n, spendable: 10n },
      },
    });
    const dapp = provider(wallet);
    await assert.rejects(dapp.getAssetBalance(ASSET_ID), {
      code: 'INTERNAL_ERROR',
    });
    const small = await dapp.getAssetBalance('rgb:small');
    assert.equal(small.balance, 10);
    assert.deepEqual(JSON.parse(JSON.stringify(small)), small);
  });
});

// Core's conformance suite with calls, through the facade over the real web
// engine: its ticker check sees the fake's IFA and BFA with `ticker: null`.
{
  const expect = (actual) => ({
    toBe: (expected) => assert.equal(actual, expected),
    toContain: (expected) => assert.ok(actual.includes(expected)),
  });
  const build = () =>
    new UTEXOWallet({
      engine: new RgbLibWeb({
        network: 'regtest',
        indexerUrl: 'http://127.0.0.1:3002',
        proxyEndpoint: PROXY,
        vssUrl: null,
        keys: MNEMONIC,
        // The invoice the fake blindReceive returns, for 5 units.
        runtime: createFakeRuntime({
          invoice: {
            'rgb:invoice': {
              recipientId: 'utxob:fake',
              assetSchema: 'Nia',
              assetId: ASSET_ID,
              assignment: { Fungible: 5n },
              assignmentName: null,
              network: 'Regtest',
              expirationTimestamp: null,
              transportEndpoints: ['rpc://proxy'],
              publicKey: 'pk',
              encryption: 'Required',
              unknownQueryParams: {},
            },
          },
        }),
      }),
    });
  const sample = build();
  // The extensions the facade exposes for this engine; forwarding itself is
  // tested in utexo-wallet.test.mjs.
  const extensions = Object.entries(ENGINE_EXTENSIONS)
    .filter(([, methods]) =>
      methods.every((m) => typeof sample[m] === 'function')
    )
    .map(([name]) => name);
  await sample.destroy();
  runEngineConformanceChecks({
    name: 'UTEXOWallet<RgbLibWeb> over a fake rgb-lib-wasm 1.0.0-beta.9',
    engineClass: { prototype: build() },
    createEngineSync: build,
    extensions,
    createEngine: async () => {
      const wallet = build();
      open.push(wallet);
      await wallet.init();
      return wallet;
    },
    describe,
    it,
    expect,
  });
}
