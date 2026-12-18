// Type tests: checked by `npm run typecheck`, never run.
import { UTEXOWallet, UTEXOWalletError } from '../../src/index.js';
import type { AnyEngine } from '../../src/index.js';
import type {
  BackupExportApi,
  BackupRestoreApi,
  BurnApi,
  FileBackupApi,
  RestartableWalletApi,
  SharedWalletApi,
  Transaction,
  TxidLookupApi,
  VssBackupApi,
  VssRestoreApi,
  WalletBackupResponse,
  WalletTransfer,
} from '@utexo/rgb-sdk-core';
import type { RgbLibWeb } from '@utexo/rgb-sdk-web';
import { findWalletSettingMismatch } from '../../src/index.js';
import type {
  OnchainSendBeginResult,
  RefreshFilterStatus,
  SharedEngineErrorCode,
  WalletSettingMismatchError,
} from '../../src/index.js';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
const assertType = <T extends true>(value: T) => value;

interface Unlock {
  indexerUrl: string;
}

declare const rgbLike: SharedWalletApi<Unlock> &
  RestartableWalletApi<Unlock> &
  FileBackupApi &
  BackupExportApi &
  BackupRestoreApi &
  VssBackupApi &
  VssRestoreApi &
  BurnApi &
  TxidLookupApi & {
    listOnchainTransfers(assetId?: string): Promise<WalletTransfer[]>;
  };
declare const bare: SharedWalletApi<void>;
declare const legacy: SharedWalletApi<void> & {
  goOnline(params: { url: string }): Promise<void>;
};

const wallet = new UTEXOWallet({ engine: rgbLike });

// unlock() takes the engine's own parameters.
void wallet.unlock({ indexerUrl: 'tcp://x' });
// @ts-expect-error wrong unlock parameters
void wallet.unlock({ url: 'x' });
void wallet.reinit();
void wallet.reinit({ indexerUrl: 'tcp://x' });

// Extensions with their exact types.
assertType<
  Equal<
    ReturnType<typeof wallet.exportBackupToFile>,
    Promise<WalletBackupResponse>
  >
>(true);
assertType<Equal<typeof wallet.burn, BurnApi['burn']>>(true);
assertType<Equal<typeof wallet.exportBackup, BackupExportApi['exportBackup']>>(
  true
);
assertType<Equal<ReturnType<typeof wallet.backupToVss>, Promise<number>>>(true);
void wallet.restoreFromVss();
void wallet.restoreFromVss({ overwrite: true });
// @ts-expect-error not an extension of this engine
void wallet.getVssBackupInfo();
void wallet.restoreBackup({ bytes: new Uint8Array(1), password: 'p' });
// @ts-expect-error bytes, not a path
void wallet.restoreBackup({ backupPath: '/b', password: 'p' });
void wallet.shutdown();

assertType<
  Equal<
    ReturnType<typeof wallet.listTransactionsByTxid>,
    Promise<Transaction[]>
  >
>(true);
void wallet.listTransactionsByTxid('t', { skipSync: true });
// @ts-expect-error not an extension of this engine
void wallet.rotateVanillaAddress();
// refresh() is shared: every engine has it.
void wallet.refresh({ skipSync: true });

// Not an extension: only through wallet.engine.
// @ts-expect-error engine-specific method, not forwarded
void wallet.listOnchainTransfers();
void wallet.engine.listOnchainTransfers();
assertType<Equal<typeof wallet.engine, typeof rgbLike>>(true);

// An engine without extensions has none on the facade.
const plain = new UTEXOWallet({ engine: bare });
void plain.unlock();
// @ts-expect-error no FileBackupApi
void plain.exportBackupToFile({ filePath: '/b', password: 'p' });
// @ts-expect-error no RestartableWalletApi
void plain.shutdown();
// @ts-expect-error no BackupExportApi
void plain.exportBackup({ password: 'p' });
// @ts-expect-error no VssRestoreApi
void plain.restoreFromVss();
// @ts-expect-error no goOnline
void plain.goOnline();
// @ts-expect-error no TxidLookupApi
void plain.listTransfersByTxid('t');

// goOnline only when the engine has it, with its own signature.
const old = new UTEXOWallet({ engine: legacy });
void old.goOnline({ url: 'x' });
// @ts-expect-error wrong goOnline parameters
void old.goOnline();

// Aliases and read-only properties.
void wallet.initialize();
void wallet.dispose();
// @ts-expect-error protocol is read-only
wallet.protocol = 'RGB_LN';
// @ts-expect-error capabilities is read-only
wallet.capabilities = rgbLike.capabilities;

// The facade itself satisfies the shared contract.
const asContract: SharedWalletApi<Unlock> = wallet;
void asContract;

// @ts-expect-error an engine is required
new UTEXOWallet({});

assertType<
  Equal<UTEXOWalletError['code'], 'INVALID_CONFIG' | 'UNSUPPORTED_CAPABILITY'>
>(true);
declare const unknownValue: unknown;
if (unknownValue instanceof UTEXOWallet) {
  void unknownValue.init();
}

// ── Exact engine signatures (review: Parameters/ReturnType lost these) ──────

interface OverloadedEngine extends SharedWalletApi<string> {
  unlock(params: string): Promise<void>;
  unlock(params: { url: string }): Promise<void>;
  listTransfers<T extends string>(assetId?: T): Promise<WalletTransfer[]>;
  getNetwork(): 'regtest';
}
declare const overloaded: OverloadedEngine;
const over = new UTEXOWallet({ engine: overloaded });
void over.unlock('tcp://x');
void over.unlock({ url: 'x' });
// @ts-expect-error neither overload
void over.unlock(1);
assertType<Equal<typeof over.unlock, OverloadedEngine['unlock']>>(true);
assertType<Equal<typeof over.listTransfers, OverloadedEngine['listTransfers']>>(
  true
);
assertType<Equal<ReturnType<typeof over.getNetwork>, 'regtest'>>(true);
assertType<Equal<typeof over.initialize, OverloadedEngine['init']>>(true);

// Methods are read-only on the facade (extensions are non-writable at runtime).
// @ts-expect-error extension is read-only
wallet.burn = rgbLike.burn;
// @ts-expect-error shared method is read-only
wallet.getAddress = rgbLike.getAddress;

// `beginEnd` keeps the engine's own type, with methods core does not require.
interface CancelBegin {
  abortPendingVanillaTx(txid: string): Promise<void>;
}
declare const cancelable: Omit<SharedWalletApi<void>, 'beginEnd'> & {
  readonly beginEnd: NonNullable<SharedWalletApi<void>['beginEnd']> &
    CancelBegin;
};
const withCancel = new UTEXOWallet({ engine: cancelable });
void withCancel.beginEnd.abortPendingVanillaTx('txid');
void withCancel.beginEnd.sendBtcBegin({ address: 'a', amount: 1, feeRate: 1 });
// @ts-expect-error the base engine may have no beginEnd
void new UTEXOWallet({ engine: bare }).beginEnd.sendBtcBegin;

// ── Subclassing: not supported beyond adding members to a concrete facade ──

class Named extends UTEXOWallet<typeof rgbLike> {
  readonly label = 'main';
}
const named = new Named({ engine: rgbLike });
void named.exportBackupToFile({ filePath: '/b', password: 'p' });
void named.label;

class Overriding extends UTEXOWallet<typeof rgbLike> {
  // @ts-expect-error TS2425: shared methods cannot be overridden
  init() {
    return Promise.resolve();
  }
}
void Overriding;

// @ts-expect-error TS2509: a generic subclass has no statically known base
class GenericSub<E extends AnyEngine> extends UTEXOWallet<E> {}
void GenericSub;

// ── Core contract v2 ─────────────────────────────────────────────────────────

// RGB amounts are bigint out and AmountInput in.
assertType<
  Equal<
    Awaited<ReturnType<typeof wallet.getAssetBalance>>['spendable'],
    bigint | undefined
  >
>(true);
void wallet.issueAssetNia({
  ticker: 'T',
  name: 'T',
  precision: 0,
  amounts: [1, 2n, '18446744073709551615'],
});
// Batch send is shared: every engine has it.
void plain.onchainSendBatch({
  recipients: [{ invoice: 'rgb:a', amount: 2n ** 60n }, { invoice: 'rgb:b' }],
  feeRate: 2,
});

// The real web engine, through the facade.
declare const web: RgbLibWeb;
const overWeb = new UTEXOWallet({ engine: web });
void overWeb.drainTo({ address: 'bcrt1q', destroyAssets: true });
// @ts-expect-error drainTo destroys the RGB assets: destroyAssets: true is required
void overWeb.drainTo({ address: 'bcrt1q' });
// @ts-expect-error only the literal true
void overWeb.drainTo({ address: 'bcrt1q', destroyAssets: false });
void overWeb.deleteTransfers({ noAssetOnly: true });
void overWeb.beginEnd.drainToBegin({ address: 'a', destroyAssets: true });
void overWeb.beginEnd.drainToEnd({ signedPsbt: 'p' });
void overWeb.beginEnd.onchainSendBatchBegin({ recipients: [{ invoice: 'i' }] });
// @ts-expect-error removed from the web engine: use drainTo
void overWeb.drainWalletTo;
// @ts-expect-error removed from the web engine: use deleteTransfers
void overWeb.deleteFailedTransfers;
assertType<
  Equal<
    Awaited<ReturnType<typeof overWeb.getBtcBalance>>['vanilla']['settled'],
    number
  >
>(true);

// rgb-lib 0.3.0-beta.9: an IFA or BFA may have no ticker.
type WebAssets = Awaited<ReturnType<typeof overWeb.listAssets>>;
assertType<Equal<WebAssets['ifa'][number]['ticker'], string | null>>(true);
assertType<Equal<WebAssets['bfa'][number]['ticker'], string | null>>(true);
assertType<Equal<WebAssets['nia'][number]['ticker'], string>>(true);
void overWeb.issueAssetIfa({
  name: 'No ticker',
  precision: 0,
  amounts: [1],
  inflationAmounts: [],
  rejectListUrl: null,
});
void overWeb.issueAssetIfa({
  ticker: null,
  name: 'No ticker',
  precision: 0,
  amounts: [1],
  inflationAmounts: [],
  rejectListUrl: null,
});
declare const ifa: WebAssets['ifa'][number];
// The asset types come from the facade too.
assertType<Equal<typeof ifa, import('../../src/index.js').AssetIfa>>(true);
assertType<
  Equal<import('../../src/index.js').AssetBfa['ticker'], string | null>
>(true);
// @ts-expect-error the ticker may be null: check it before string methods
void ifa.ticker.toUpperCase();
void ifa.ticker?.toUpperCase();

// Send begins return the PSBT and the batch transfer to fail if abandoned.
assertType<
  Equal<
    Awaited<ReturnType<typeof overWeb.beginEnd.onchainSendBatchBegin>>,
    OnchainSendBeginResult
  >
>(true);
assertType<
  Equal<OnchainSendBeginResult, { psbt: string; batchTransferIdx: number }>
>(true);
void plain.onchainSendBatch({
  recipients: [{ invoice: 'rgb:a' }],
  // @ts-expect-error a batch send always syncs: no skipSync
  skipSync: true,
});

// The refresh filter takes rgb-lib's four statuses.
assertType<
  Equal<
    RefreshFilterStatus,
    | 'WaitingCounterparty'
    | 'WaitingSafeHeight'
    | 'WaitingBroadcast'
    | 'WaitingConfirmations'
  >
>(true);
void overWeb.refresh({
  filter: [
    { status: 'WaitingSafeHeight', incoming: true },
    { status: 'WaitingBroadcast', incoming: false },
  ],
});
// @ts-expect-error Settled is not a refresh filter status
void overWeb.refresh({ filter: [{ status: 'Settled', incoming: true }] });

// WALLET_SETTING_MISMATCH is a shared code with its setting.
assertType<
  'WALLET_SETTING_MISMATCH' extends SharedEngineErrorCode ? true : false
>(true);
declare const caught: unknown;
const mismatch = findWalletSettingMismatch(caught);
assertType<Equal<typeof mismatch, WalletSettingMismatchError | undefined>>(
  true
);
void mismatch?.setting;
