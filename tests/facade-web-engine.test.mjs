// UTEXOWallet over the real RgbLibWeb engine (@utexo/rgb-sdk-web), on a fake
// rgb-lib-wasm runtime: core contract v2 end to end through the facade.
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RgbLibWeb } from '@utexo/rgb-sdk-web';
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
    const { wallet, names } = await ready();
    assert.equal(
      await wallet.drainTo({
        address: 'bcrt1qdest',
        feeRate: 2,
        destroyAssets: true,
      }),
      TXID
    );
    assert.deepEqual(names().slice(-3), [
      'drainToBegin',
      'signPsbt',
      'drainToEnd',
    ]);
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
      assert.deepEqual(result, { txid: TXID, batchTransferIdx: 9 });
      const map = args('sendBegin')[1];
      assert.deepEqual(Object.keys(map), [ASSET_ID]);
      assert.deepEqual(
        map[ASSET_ID].map((r) => [r.recipientId, r.assignment]),
        [
          ['utxob:a', { Fungible: 2n ** 53n + 1n }],
          ['utxob:b', { Fungible: 7n }],
        ]
      );
      assert.deepEqual(names().slice(-3), ['sendBegin', 'signPsbt', 'sendEnd']);
    });

    it('takes amounts as decimal strings, and refuses beyond u64', async () => {
      const { wallet, args, names } = await ready({ invoice });
      await wallet.onchainSendBatch({
        recipients: [{ invoice: 'rgb:a', amount: '18446744073709551615' }],
      });
      assert.deepEqual(args('sendBegin')[1][ASSET_ID][0].assignment, {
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
      assert.equal(names().slice(before).includes('sendBegin'), false);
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
