// A small fake @utexo/rgb-lib-wasm (1.0.0-beta.9) runtime, so the real
// RgbLibWeb engine from @utexo/rgb-sdk-web runs under the facade in Node.
// No WASM, no network. Values come back as the binding builds them: u64 as
// BigInt. Trimmed from rgb-sdk-web's own fake (tests/fake-rgb-lib-wasm.mjs).

export const MNEMONIC = 'abandon '.repeat(11) + 'about';
export const ASSET_ID = 'rgb:fake-asset';
export const TXID = 'ab'.repeat(32);
/** u64::MAX: beyond every JS number. */
export const U64_MAX = 2n ** 64n - 1n;

const KEYS = {
  accountXpubVanilla: 'tpubVanillaFake',
  accountXpubColored: 'tpubColoredFake',
  masterFingerprint: 'a1b2c3d4',
};
const balance = (n) => ({ settled: n, future: n, spendable: n });

/**
 * `overrides` replaces wallet methods by name; `invoice` maps an invoice
 * string to what `Invoice#invoiceData()` returns.
 */
export function createFakeRuntime({ overrides = {}, invoice = {} } = {}) {
  const calls = [];
  const record = (name, args) => calls.push({ name, args });
  const methods = {
    free: () => undefined,
    flush: async () => undefined,
    goOnline: async () => ({ id: 1n, indexerUrl: 'http://esplora' }),
    sync: async () => undefined,
    getAddress: () => 'bcrt1qfake',
    getBtcBalance: async () => ({
      vanilla: balance(5000n),
      colored: balance(7000n),
    }),
    getAssetBalance: () => balance(U64_MAX),
    listAssets: () => ({
      nia: [
        {
          assetId: ASSET_ID,
          ticker: 'BIG',
          name: 'Big supply',
          details: null,
          precision: 0,
          issuedSupply: U64_MAX,
          timestamp: 1700000000n,
          addedAt: 1700000001n,
          balance: balance(U64_MAX),
          media: null,
        },
      ],
      uda: null,
      cfa: null,
      // beta.9: an IFA and a BFA issued without a ticker (null).
      ifa: [
        {
          assetId: 'rgb:fake-ifa',
          ticker: null,
          name: 'Fake IFA',
          details: null,
          precision: 0,
          initialSupply: 10n,
          maxSupply: 20n,
          knownCirculatingSupply: 10n,
          timestamp: 1700000000n,
          addedAt: 1700000001n,
          balance: balance(10n),
          media: null,
          rejectList: null,
        },
      ],
      bfa: [
        {
          assetId: 'rgb:fake-bfa',
          ticker: null,
          name: 'Fake BFA',
          details: null,
          precision: 0,
          knownCirculatingSupply: 0n,
          timestamp: 1700000000n,
          addedAt: 1700000001n,
          balance: balance(0n),
          media: null,
          bridgeLocation: {
            Evm: { chainId: 1n, address: `0x${'e'.repeat(40)}` },
          },
          rejectList: null,
        },
      ],
    }),
    listUnspents: async () => [],
    blindReceive: async (...args) => ({
      invoice: 'rgb:invoice',
      recipientId: 'utxob:fake',
      expirationTimestamp: args[4],
      batchTransferIdx: 4,
      publicKey: 'pk',
      address: null,
    }),
    refresh: async () => new Map(),
    listTransfers: () => [],
    sendBegin: async () => ({
      psbt: 'psbt-send',
      batchTransferIdx: 9,
      details: {},
    }),
    sendEnd: async () => ({ txid: TXID, batchTransferIdx: 9, entropy: 7n }),
    // beta.9: the engine's one-step operations call rgb-lib-wasm's own
    // one-step methods (a real begin, signing and the end in one call).
    send: async () => ({ txid: TXID, batchTransferIdx: 9, entropy: 7n }),
    drainTo: async () => TXID,
    signPsbt: (psbt) => `signed:${psbt}`,
    drainToBegin: async () => 'psbt-drain',
    drainToEnd: async () => TXID,
    deleteTransfers: () => true,
    getFeeEstimation: async () => 1.2,
    configureVssBackup: () => undefined,
    disableBackupStore: () => undefined,
    backupInfo: () => false,
    ...overrides,
  };
  const wallet = {};
  for (const [name, fn] of Object.entries(methods)) {
    if (fn === undefined) continue;
    wallet[name] = (...args) => {
      record(name, args);
      return fn(...args);
    };
  }
  return {
    calls,
    wallet,
    Wallet: {
      create: async (data, keys) => {
        record('create', [data, keys]);
        return wallet;
      },
    },
    Invoice: class {
      constructor(value) {
        record('Invoice', [value]);
        this.value = value;
      }
      invoiceData() {
        const data = invoice[this.value];
        if (!data) throw new Error(`unknown invoice ${this.value}`);
        return data;
      }
      free() {}
    },
    restoreKeys: (network, mnemonic, witnessVersion) => {
      record('restoreKeys', [network, mnemonic, witnessVersion]);
      return { ...KEYS, mnemonic, witnessVersion };
    },
    checkIndexerUrl: async (url, network) => {
      record('checkIndexerUrl', [url, network]);
      return 'Esplora';
    },
    checkProxyUrl: async (url) => {
      record('checkProxyUrl', [url]);
    },
  };
}
