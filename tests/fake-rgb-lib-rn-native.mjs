// A fake native transport (TurboModule 'RgbLib', bridge 13) for the real
// RgbLibRn engine from @utexo/rgb-sdk-rn, passed as its `loadBinding`. No
// native code, no network. Like the bridge, u64 values travel as decimal
// strings. Shapes follow rgb-lib-rn's src/native/NativeRgbLib.ts.

export const ASSET_ID = 'rgb:fake-asset';
export const TXID = 'ab'.repeat(32);
/** The PSBT magic in base64: enough for a begin result. */
export const PSBT = 'cHNidP8=';
/** u64::MAX as the bridge sends it. */
export const U64_MAX_TEXT = '18446744073709551615';

// rgb-lib-rn's iOS pins (src/wallet/rgb-lib/config.ts); the react-native stub
// reports Platform.OS 'node', so the engine checks these.
const RUNTIME = {
  version: '0.3.0-beta.9',
  sourceRevision: 'be7ce810fa56f4390b49dde83f7a6481821538e8',
  bridgeVersion: 13,
  burn: true,
  consignment: true,
  bfa: true,
};

const balance = (n) => ({ settled: n, future: n, spendable: n });

/**
 * `overrides` replaces native methods by name; `invoices` maps an invoice
 * string to what `decodeInvoice` returns.
 */
export function createFakeNative({ overrides = {}, invoices = {} } = {}) {
  const calls = [];
  const methods = {
    getRuntimeInfo: async () => RUNTIME,
    openWallet: async () => 'handle-1',
    closeWallet: async () => undefined,
    getWalletIdentity: async () => ({
      id: 'identity',
      network: 'regtest',
      masterFingerprint: 'a1b2c3d4',
      reuseAddresses: false,
      reuseColoredAddresses: false,
    }),
    goOnline: async () => undefined,
    getAddress: async () => 'bcrt1qfake',
    getBtcBalance: async () => ({
      vanilla: balance('5000'),
      colored: balance('7000'),
    }),
    getAssetBalance: async () => balance(U64_MAX_TEXT),
    listAssets: async () => [
      {
        schema: 'Nia',
        assetId: ASSET_ID,
        ticker: 'BIG',
        name: 'Big supply',
        details: null,
        precision: 0,
        issuedSupply: U64_MAX_TEXT,
        initialSupply: null,
        maxSupply: null,
        knownCirculatingSupply: null,
        timestamp: '1700000000',
        addedAt: '1700000001',
        balance: balance(U64_MAX_TEXT),
        media: null,
        token: null,
        rejectListUrl: null,
      },
      // rgb-lib 0.3.0-beta.9: an IFA and a BFA issued without a ticker.
      ...['Ifa', 'Bfa'].map((schema) => ({
        schema,
        assetId: `rgb:fake-${schema.toLowerCase()}`,
        ticker: null,
        name: `Fake ${schema.toUpperCase()}`,
        details: null,
        precision: 0,
        issuedSupply: null,
        initialSupply: '10',
        maxSupply: schema === 'Ifa' ? '20' : null,
        knownCirculatingSupply: '10',
        timestamp: '1700000000',
        addedAt: '1700000001',
        balance: balance('10'),
        media: null,
        token: null,
        rejectListUrl: null,
      })),
    ],
    decodeInvoice: async (_handle, invoice) => {
      const data = invoices[invoice];
      if (!data) throw new Error(`unknown invoice ${invoice}`);
      return data;
    },
    sendBatch: async () => ({
      txid: TXID,
      batchTransferIdx: 9,
      entropy: U64_MAX_TEXT,
    }),
    sendBatchBegin: async () => ({ psbt: PSBT, batchTransferIdx: 9 }),
    sendEnd: async () => ({ txid: TXID, batchTransferIdx: 9, entropy: '7' }),
    signPsbt: async (_handle, psbt) => `signed:${psbt}`,
    drainTo: async () => TXID,
    drainToBegin: async () => 'psbt-drain',
    drainToEnd: async () => TXID,
    deleteTransfers: async () => true,
    backupInfo: async () => ({ required: false, vssState: null }),
    ...overrides,
  };
  const native = {};
  for (const [name, fn] of Object.entries(methods)) {
    if (fn === undefined) continue;
    native[name] = (...args) => {
      calls.push({ name, args });
      return fn(...args);
    };
  }
  return { native, calls };
}

/** A native invoice of `ASSET_ID` (`assignment` null amount: any amount). */
export function nativeInvoice(recipientId, over = {}) {
  return {
    recipientId,
    assetSchema: 'Nia',
    assetId: ASSET_ID,
    assignment: { type: 'Any', amount: null },
    assignmentName: null,
    network: 'regtest',
    expirationTimestamp: null,
    transportEndpoints: ['rpc://proxy'],
    publicKey: 'pk',
    encryption: 'Required',
    unknownQueryParams: [],
    ...over,
  };
}
