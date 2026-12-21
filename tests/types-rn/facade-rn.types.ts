// Type tests over the real React Native engine: `npm run typecheck`, never run.
import { UTEXOWallet } from '../../src/index.js';
import type {
  OnchainSendBeginResult,
  SharedWalletApi,
} from '../../src/index.js';
import type { RgbLibRn } from '@utexo/rgb-sdk-rn';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
const assertType = <T extends true>(value: T) => value;

// Not `any`: a property RgbLibRn does not have is an error.
declare const rn: RgbLibRn;
// @ts-expect-error RgbLibRn has no such method
void rn.noSuchMethod;

const overRn = new UTEXOWallet({ engine: rn });
assertType<Equal<typeof overRn.contractVersion, '2'>>(true);
void overRn.drainTo({ address: 'bc1q', destroyAssets: true });
// @ts-expect-error drainTo destroys the RGB assets: destroyAssets: true is required
void overRn.drainTo({ address: 'bc1q' });
void overRn.deleteTransfers({ noAssetOnly: true });
void overRn.beginEnd.drainToBegin({ address: 'bc1q', destroyAssets: true });
void overRn.exportBackupToFile({ filePath: '/b', password: 'p' });
void overRn.goOnline();
void overRn.shutdown();
assertType<
  Equal<
    Awaited<ReturnType<typeof overRn.getAssetBalance>>['spendable'],
    bigint | undefined
  >
>(true);
assertType<
  Equal<
    Awaited<ReturnType<typeof overRn.beginEnd.onchainSendBatchBegin>>,
    OnchainSendBeginResult
  >
>(true);
void overRn.onchainSendBatch({
  recipients: [{ invoice: 'rgb:a', amount: '18446744073709551615' }],
});
void overRn.refresh({
  filter: [{ status: 'WaitingSafeHeight', incoming: true }],
});
// rgb-lib 0.3.0-beta.9: an IFA or BFA may have no ticker.
type RnAssets = Awaited<ReturnType<typeof overRn.listAssets>>;
assertType<Equal<RnAssets['ifa'][number]['ticker'], string | null>>(true);
assertType<Equal<RnAssets['bfa'][number]['ticker'], string | null>>(true);
void overRn.issueAssetIfa({
  ticker: null,
  name: 'No ticker',
  precision: 0,
  amounts: [1],
  inflationAmounts: [],
  rejectListUrl: null,
});
const asContract: SharedWalletApi<Parameters<RgbLibRn['unlock']>[0]> = overRn;
void asContract;
