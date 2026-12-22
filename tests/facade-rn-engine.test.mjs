// UTEXOWallet over the real RgbLibRn engine (@utexo/rgb-sdk-rn) with a fake
// native transport: core contract v2 end to end through the facade.
// `react-native` is stubbed by tests/support/register-rn-stub.mjs.
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UTEXOWallet, isEngineError } from '../lib/index.js';
import { BurnOperations, WebRgbProvider } from '../lib/webrgb/index.js';
import {
  ASSET_ID,
  PSBT,
  TXID,
  createFakeNative,
  nativeInvoice,
} from './fake-rgb-lib-rn-native.mjs';

// The RN engine is a test-only install until it is a devDependency (see the
// CHANGELOG): without it this suite is skipped, visibly.
let RgbLibRn;
try {
  ({ RgbLibRn } = await import('@utexo/rgb-sdk-rn'));
} catch (error) {
  if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  console.warn('SKIPPED facade-rn-engine: @utexo/rgb-sdk-rn is not installed');
}

const U64_MAX = 2n ** 64n - 1n;
const open = [];
afterEach(async () => {
  for (const wallet of open.splice(0)) await wallet.destroy();
});

async function ready(fake) {
  const { native, calls } = createFakeNative(fake);
  const engine = new RgbLibRn(
    {
      network: 'regtest',
      storageDirPath: '/wallets/facade-test',
      indexerUrl: 'http://127.0.0.1:3002',
      proxyEndpoint: 'rpc://127.0.0.1:3000/json-rpc',
    },
    'abandon '.repeat(11) + 'about',
    () => native
  );
  const wallet = new UTEXOWallet({ engine });
  open.push(wallet);
  await wallet.init();
  const names = () => calls.map((c) => c.name);
  const args = (name) => calls.find((c) => c.name === name)?.args;
  return { wallet, engine, calls, names, args };
}

const invalidParams = (e) => isEngineError(e, 'INVALID_PARAMS');

describe(
  'UTEXOWallet over RgbLibRn (contract v2)',
  { skip: RgbLibRn ? false : '@utexo/rgb-sdk-rn is not installed' },
  () => {
    it('wraps a contract 2 engine with its extensions', async () => {
      const { wallet, engine } = await ready();
      assert.equal(wallet.contractVersion, '2');
      assert.equal(wallet.engine, engine);
      for (const name of ['drainTo', 'deleteTransfers', 'exportBackupToFile'])
        assert.equal(typeof wallet[name], 'function', name);
    });

    it('returns RGB amounts beyond 2^53 as exact bigints', async () => {
      const { wallet } = await ready();
      const balance = await wallet.getAssetBalance(ASSET_ID);
      assert.equal(balance.spendable, U64_MAX);
      const assets = await wallet.listAssets();
      assert.equal(assets.nia[0].issuedSupply, U64_MAX);
      const btc = await wallet.getBtcBalance({ skipSync: true });
      assert.equal(btc.vanilla.settled, 5000);
      assert.equal(btc.colored.spendable, 7000);
    });

    it('lists an IFA and a BFA without a ticker as ticker: null', async () => {
      const { wallet } = await ready();
      const assets = await wallet.listAssets();
      assert.equal(assets.ifa[0].assetId, 'rgb:fake-ifa');
      assert.equal(assets.ifa[0].ticker, null);
      assert.equal(assets.bfa[0].ticker, null);
      assert.equal(assets.nia[0].ticker, 'BIG');
    });

    it('gives a metadata ticker of null through UTEXOWallet and WebRGB', async () => {
      const metadata = (assetSchema, ticker) => ({
        assetSchema,
        name: `Fake ${assetSchema}`,
        precision: 0,
        ticker,
        details: null,
        timestamp: '1700000000',
        initialSupply: '10',
        maxSupply: '10',
        knownCirculatingSupply: '10',
        rejectListUrl: null,
        linkedFromContract: null,
        linkedToContract: null,
      });
      const native = {
        'rgb:cfa': metadata('Cfa', null),
        'rgb:ifa': metadata('Ifa', null),
        // The iOS bridge may leave a null field out.
        'rgb:bfa': Object.fromEntries(
          Object.entries(metadata('Bfa', null)).filter(([k]) => k !== 'ticker')
        ),
        'rgb:nia': metadata('Nia', 'BIG'),
      };
      const { wallet } = await ready({
        overrides: {
          getAssetMetadata: async (_handle, assetId) => native[assetId],
        },
      });
      const provider = new WebRgbProvider(wallet, {
        origin: 'https://dapp.example',
        sessionApproved: true,
        confirm: async () => true,
        burn: {
          operations: new BurnOperations(wallet, {
            readAll: async () => [],
            write: async () => undefined,
          }),
        },
      });
      for (const [assetId, ticker] of [
        ['rgb:cfa', null],
        ['rgb:ifa', null],
        ['rgb:bfa', null],
        ['rgb:nia', 'BIG'],
      ]) {
        const read = await wallet.getAssetMetadata(assetId);
        assert.ok('ticker' in read, assetId);
        assert.equal(read.ticker, ticker, assetId);
        const served = await provider.getAssetMetadata(assetId);
        assert.equal(served.ticker, ticker, assetId);
      }
    });

    it('drainTo with destroyAssets: true reaches native drainTo', async () => {
      const { wallet, args } = await ready();
      assert.equal(
        await wallet.drainTo({
          address: 'bcrt1qdest',
          feeRate: 2,
          destroyAssets: true,
        }),
        TXID
      );
      assert.ok(args('drainTo').includes('bcrt1qdest'));
    });

    it('drainTo without destroyAssets: true is refused before native', async () => {
      const { wallet, names } = await ready();
      for (const params of [
        { address: 'bcrt1qdest' },
        { address: 'bcrt1qdest', destroyAssets: false },
      ]) {
        await assert.rejects(wallet.drainTo(params), invalidParams);
        await assert.rejects(
          wallet.beginEnd.drainToBegin(params),
          invalidParams
        );
      }
      assert.equal(names().includes('drainTo'), false);
      assert.equal(names().includes('drainToBegin'), false);
    });

    it('forwards deleteTransfers', async () => {
      const { wallet, args } = await ready();
      assert.equal(await wallet.deleteTransfers({ noAssetOnly: true }), true);
      assert.ok(args('deleteTransfers').includes(true));
    });

    describe('onchainSendBatch', () => {
      const invoices = {
        'rgb:a': nativeInvoice('utxob:a'),
        'rgb:b': nativeInvoice('utxob:b', {
          assignment: { type: 'Fungible', amount: '7' },
        }),
      };

      it('sends several invoices in one native call, amounts as decimal text', async () => {
        const { wallet, args } = await ready({ invoices });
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
          entropy: 2n ** 64n - 1n,
        });
        const [, sentInvoices, , amounts] = args('sendBatch');
        assert.deepEqual(sentInvoices, ['rgb:a', 'rgb:b']);
        assert.equal(amounts[0], '9007199254740993');
      });

      it('sends another amount than a fungible invoice requests, as rgb-lib does', async () => {
        const { wallet, args } = await ready({ invoices });
        await wallet.onchainSendBatch({
          recipients: [{ invoice: 'rgb:b', amount: 9n }],
        });
        assert.deepEqual(args('sendBatch')[3], ['9']);
      });

      it('passes rgb-lib UnknownTransfer through as NATIVE_ERROR with its cause', async () => {
        const { wallet } = await ready({
          invoices,
          overrides: {
            sendBatch: async () => {
              throw Object.assign(new Error('Unknown transfer: x'), {
                code: 'RGB_LIB_UnknownTransfer',
              });
            },
          },
        });
        await assert.rejects(
          wallet.onchainSendBatch({ recipients: [{ invoice: 'rgb:b' }] }),
          (e) =>
            isEngineError(e, 'NATIVE_ERROR') &&
            e.cause?.code === 'RGB_LIB_UnknownTransfer'
        );
      });

      it('refuses bad batches before native', async () => {
        const { wallet, names } = await ready({ invoices });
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
        assert.equal(names().includes('sendBatch'), false);
      });

      it('beginEnd.onchainSendBatchBegin returns { psbt, batchTransferIdx }', async () => {
        const { wallet } = await ready({ invoices });
        const begun = await wallet.beginEnd.onchainSendBatchBegin({
          recipients: [{ invoice: 'rgb:a', amount: 1 }],
        });
        assert.deepEqual(begun, { psbt: PSBT, batchTransferIdx: 9 });
        // onchainSendEnd parses the signed PSBT: the web engine test ends it.
      });
    });
  }
);
