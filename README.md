# @utexo/rgb-sdk

[![npm](https://img.shields.io/npm/v/@utexo/rgb-sdk)](https://www.npmjs.com/package/@utexo/rgb-sdk)
[![license](https://img.shields.io/npm/l/@utexo/rgb-sdk)](LICENCE)

One wallet API for RGB on Bitcoin, over the engine of your choice. `UTEXOWallet` wraps an engine, checks that it implements the shared wallet contract, and gives your app one typed API for balances, invoices, transfers and backups. The `/webrgb` entry lets dApps use the wallet through WebRGB.

The package has no React Native, Node or browser imports. It runs wherever its engine runs.

## Engines

| Engine                                                                              | Platform                    | Protocol                |
| ----------------------------------------------------------------------------------- | --------------------------- | ----------------------- |
| [`@utexo/rgb-sdk-rn`](https://github.com/UTEXO-Protocol/rgb-sdk-rn) (`RgbLibRn`)    | React Native (iOS, Android) | RGB on-chain (`RGB_L1`) |
| [`@utexo/rgb-sdk-web`](https://github.com/UTEXO-Protocol/rgb-sdk-web) (`RgbLibWeb`) | Browser                     | RGB on-chain (`RGB_L1`) |

## Installation

```bash
npm install @utexo/rgb-sdk @utexo/rgb-sdk-core

# React Native
npm install @utexo/rgb-sdk-rn

# Browser
npm install @utexo/rgb-sdk-web
```

This version needs engine contract 2 and `@utexo/rgb-sdk-core` `^1.0.0-beta.14`. It is built and tested with the engines on rgb-lib 0.3.0-beta.9: `@utexo/rgb-sdk-rn` `1.0.0-beta.47` and `@utexo/rgb-sdk-web` `1.0.0-beta.22`. Engines of contract 1 are refused with `ENGINE_CONTRACT_MISMATCH`. Engines on rgb-lib 0.3.0-beta.8 and 0.3.0-beta.9 both implement contract 2, so the facade cannot tell them apart: upgrade the engine and this package together (`@utexo/rgb-sdk` 1.0.0-beta.15 and earlier must not run with the beta.9 engines). See [CHANGELOG.md](CHANGELOG.md) for the migration.

> **Upgrading from rgb-lib 0.3.0-beta.8:** IFA and BFA assets issued or received on beta.8 cannot be received on beta.9, and there is no migration. They stay listed with their balance. A pending incoming IFA/BFA transfer fails on every refresh, cannot always be failed after the upgrade, and makes WebRGB `refresh()` reject. So, still on beta.8, move those assets to a wallet that stays on beta.8 and let their pending transfers settle or fail them. NIA, CFA and UDA are not affected. An IFA or BFA ticker can now be `null`: check it before you call string methods on it.

## Quick start

```ts
import { UTEXOWallet } from '@utexo/rgb-sdk';
import { RgbLibRn } from '@utexo/rgb-sdk-rn';

// 1. Create the engine, then wrap it.
const wallet = new UTEXOWallet({
  engine: new RgbLibRn({ network: 'utexo', storageDirPath }, mnemonic),
});

// 2. Open it.
await wallet.init();

// 3. Use it.
const address = await wallet.getAddress();
const balance = await wallet.getBtcBalance();
const { invoice } = await wallet.onchainReceive({ minConfirmations: 1 }); // witness invoice: needs no free UTXOs

// 4. Close it.
await wallet.destroy();
```

The same in the browser, with `@utexo/rgb-sdk-web`:

```ts
import { RgbLibWeb } from '@utexo/rgb-sdk-web';

const wallet = new UTEXOWallet({
  engine: new RgbLibWeb({ network: 'utexo', mnemonic, dataDir: 'my-app' }),
});
```

For a custom signet, create the engine with `network: 'signet_custom'` and your own `indexerUrl` and `proxyEndpoint`: it has no default endpoints.

The engine connects to the network by itself on the first online call. Engine-specific calls are typed too: with `RgbLibRn`, `wallet.exportBackupToFile()`, `wallet.burn()` or `wallet.goOnline()` are available with the engine's own signatures.

`wallet.beginEnd` is the engine's own. With contract 2 it also has `drainToBegin()` / `drainToEnd()` and `onchainSendBatchBegin()`. `onchainSendBegin()` and `onchainSendBatchBegin()` return `{ psbt, batchTransferIdx }`, and `onchainSendEnd()` finishes both; to abandon one, `failTransfers({ batchTransferIdx })`. On `RgbLibRn` and `RgbLibWeb`, `beginEnd.listPendingVanillaTxs()` and `beginEnd.abortPendingVanillaTx(txid)` cancel a `sendBtcBegin`, `createUtxosBegin` or `drainToBegin` that the user declined and release its inputs, which `failTransfers()` does not do. Get the `txid` from the PSBT the begin returned, with `getPsbtTxid()` from `@utexo/rgb-sdk-core` (from 1.0.0-beta.12). Aborting does not invalidate a signed PSBT, so do not abort after an unclear `sendBtcEnd` or `createUtxosEnd` error.

## How it works

- **The app creates the engine.** `UTEXOWallet` has no factory and no engine dependency, so you only bundle the engine you use.
- **Contract check.** The constructor throws `ENGINE_CONTRACT_MISMATCH` if the engine does not implement the shared contract version this facade supports (`'2'`, `ACCEPTED_CONTRACT_VERSIONS`). It makes no engine call and opens no session.
- **Shared API.** Every shared method forwards to the engine and returns its result or error unchanged, with the engine's own types.
- **Extensions.** Optional engine methods (backup, burn, consignments, message signing and others) appear on the facade only if the engine has them. Anything else is on `wallet.engine`.
- **One owner.** The facade owns the engine session: do not call `init()` or `destroy()` on `wallet.engine` yourself.

## Wallet API

Every engine has these methods, with the same names and types:

| Group     | Methods                                                                                                               |
| --------- | --------------------------------------------------------------------------------------------------------------------- |
| Lifecycle | `init()`, `unlock()`, `destroy()`, `isDisposed()`                                                                     |
| Network   | `getNetwork()`, `getNetworkInfo()`, `getWalletIdentity()`, `estimateFeeRate()`                                        |
| Bitcoin   | `getAddress()`, `getBtcBalance()`, `listUnspents()`, `createUtxos()`, `sendBtc()`                                     |
| Assets    | `listAssets()`, `getAssetBalance()`, `issueAssetNia()`, `issueAssetIfa()`, `inflate()`                                |
| Invoices  | `onchainReceive()`, `witnessReceive()`, `blindReceive()`, `decodeRGBInvoice()`, `onchainSend()`, `onchainSendBatch()` |
| Transfers | `listTransfers()`, `listTransactions()`, `refresh()`, `refreshWallet()`, `syncWallet()`, `failTransfers()`            |

Amounts are in the asset's smallest units, fee rates in sat/vB.

RGB amounts are u64, as in rgb-lib. Results carry them as `bigint` (balances, supplies, transfer and assignment amounts); inputs take `AmountInput`, a safe-integer `number`, a `bigint` or a decimal string. The engine rejects a value outside 0..2^64 - 1 with `INVALID_AMOUNT` before it calls rgb-lib; the facade passes amounts through unchanged. Bitcoin amounts in sats stay `number`. `JSON.stringify` throws on a `bigint`: convert amounts yourself (`amount.toString()`) before you store or send them as JSON.

```ts
const { spendable } = await wallet.getAssetBalance(assetId); // bigint
await wallet.onchainSendBatch({
  recipients: [
    { invoice: invoiceA, amount: 10n ** 18n },
    { invoice: invoiceB, amount: '5' },
  ],
  feeRate: 2,
});
```

`onchainSendBatch()` pays several invoices in one transaction; invoices of the same asset share one recipient map entry.

## Engine extensions

Optional methods, present on the facade only when the engine has them:

| Methods                                                   | `RgbLibRn` | `RgbLibWeb` |
| --------------------------------------------------------- | ---------- | ----------- |
| `burn()`, `getBfaCapabilities()`                          | yes        | yes         |
| `getConsignment()`                                        | yes        | yes         |
| `getConsignmentPath()`                                    | yes        | no          |
| `getReceivedMint()`                                       | yes        | yes         |
| `exportBackup()`                                          | yes        | yes         |
| `restoreBackup()`                                         | no         | yes         |
| `exportBackupToFile()`                                    | yes        | no          |
| `backupToVss()`, `restoreFromVss()`, `getVssBackupInfo()` | yes        | yes         |
| `shutdown()`, `reinit()`                                  | yes        | no          |
| `drainTo()`, `deleteTransfers()`                          | yes        | yes         |
| `issueAssetCfa()`, `issueAssetUda()`                      | yes        | no          |
| `getAssetMetadata()`                                      | yes        | yes         |
| `listTransfersByTxid()`, `listTransactionsByTxid()`       | yes        | no          |
| `checkIndexerUrl()`, `goOnline()`                         | yes        | yes         |
| `rotateVanillaAddress()`                                  | yes        | no          |

`drainTo({ address, feeRate?, destroyAssets: true })` spends **every** UTXO of the wallet, colored ones included, as rgb-lib does: the wallet's RGB assets are destroyed for good. Without `destroyAssets: true` it rejects with `INVALID_PARAMS` before anything else. To move bitcoin only, use `sendBtc()`.

On React Native a local backup restores with `restoreBackupFromFile()` from `@utexo/rgb-sdk-rn`, before the wallet is created. A VSS backup restores with `restoreFromVss()`, after `init()` and before the wallet connects. `RgbLibRn` uploads a VSS backup only when you call `backupToVss()`.

## Error handling

Engine errors pass through unchanged. Each has a stable `code`, the `operation` and the `protocol`:

```ts
import { isEngineError } from '@utexo/rgb-sdk';

try {
  await wallet.onchainSend({ invoice, amount: 100, feeRate: 2 });
} catch (error) {
  if (isEngineError(error, 'INSUFFICIENT_FUNDS')) {
    // fund the wallet
  } else if (isEngineError(error)) {
    console.warn(error.code, error.operation);
  } else {
    throw error;
  }
}
```

The facade's own errors are `UTEXOWalletError`:

| Code                       | When                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------- |
| `INVALID_CONFIG`           | `new UTEXOWallet()` without an engine, or with one missing shared methods             |
| `ENGINE_CONTRACT_MISMATCH` | The engine implements another contract version, for example 1 (`EngineContractError`) |
| `UNSUPPORTED_CAPABILITY`   | A burn on a wallet that cannot burn, for example a watch-only wallet                  |

The engine's README lists its error codes. rgb-lib errors with no shared code, such as `UnknownTransfer`, `CannotEndTransfer` and `UnknownRgbSchema`, are the engine's `NATIVE_ERROR` with rgb-lib's error as `cause`. The engines spell `cause.code` differently: `UnknownTransfer` on `RgbLibWeb`, `RGB_LIB_UnknownTransfer` on `RgbLibRn`; match both.

`WALLET_SETTING_MISMATCH` means a setting passed when opening or restoring differs from the one the wallet was created with; rgb-lib fixes some at creation, such as `reuseAddresses` and `reuseColoredAddresses`. The error has `setting`, `expected` and `provided`. Leave those options out to open a wallet with its stored values. An engine may wrap the error (for example in a restore error), so look it up with `findWalletSettingMismatch(error)`, which also searches the `cause` chain.

## WebRGB for dApps

WebRGB connects a dApp to a wallet. The two sides use different packages:

| You build                            | Use                     | Imports                                                             |
| ------------------------------------ | ----------------------- | ------------------------------------------------------------------- |
| a dApp                               | `@utexo/webrgb` only    | `requestProvider`, `supports`, `toTransferArray`, `isProviderError` |
| a wallet (extension, in-app browser) | `@utexo/rgb-sdk/webrgb` | `WebRgbProvider`, `BurnOperations`                                  |

A dApp never imports a wallet SDK, so it works with any WebRGB wallet. Install the optional peer in the wallet:

```bash
npm install @utexo/webrgb
```

### The wallet side

```ts
import { BurnOperations, WebRgbProvider } from '@utexo/rgb-sdk/webrgb';

// One burn journal per wallet, shared by all sessions. `store` saves records durably.
const operations = new BurnOperations(wallet, store);

// One provider per dApp origin.
const provider = new WebRgbProvider(wallet, {
  origin: 'https://dapp.example.com',
  confirm: async ({ origin, method, params }) =>
    askUser(origin, method, params),
  // The chain and endpoint pairs your bridge deployment pays out on.
  burn: {
    operations,
    destinationRoutes: [{ chainId: 'eip155:42161', dstEid: 0 }],
  },
});
```

- Take `origin` from the browser (for an extension, `sender.origin`), never from the dApp's message.
- Keep keys where the dApp cannot reach them: in an extension, in the service worker, not in the page or the content script.
- `confirm` is called before every action that needs the user's approval; return `true` to allow it.
- `sessionApproved: true` restores a connection the user approved earlier; `revoke()` ends it when the user disconnects the site.
- `store` implements `BurnOperationStore`: `readAll()` and `write(record)`, which resolves only after the record is saved. Use storage that survives a restart.
- `getInfo().methods` lists the methods this wallet can serve. `burnAsset` and `getConsignment` are listed only when the engine can burn and export consignments: a WebRGB burn always shares its proof. `RgbLibWeb` exports consignments from 1.0.0-beta.15 (`@utexo/rgb-lib-wasm` 1.0.0-beta.5); over earlier versions they are not listed and reject with `METHOD_NOT_SUPPORTED`. `burnAsset` also needs `destinationRoutes`.
- `burnAsset` takes one `burnDestination: { version: 1, chainId, address, dstEid }` with a native address. `version: 1` selects the `UtexoBurnDestinationV1` commitment; a missing or other version rejects with `INVALID_PARAMS` before the prompt. The wallet accepts only an exact `chainId` and `dstEid` pair from `destinationRoutes`, validates the address, amount, fee rate and confirmations, and only then asks the user. It passes the SPEC §4.1 commitment to the engine as `burn_reason` (64 hex characters without `0x`; `burnDestinationReason()`), and the result carries the same `burnDestination`. A request with `burnRecipient` or any other extra field rejects with `INVALID_PARAMS`; there is no address-only fallback. Routes are not advertised in `getInfo()`. The journal stores only this format: a record whose `burnRecipient` is not the commitment of its `burnDestination`, or a record in an earlier SDK format, is not read, and the journal fails closed.
- The provider implements WebRGB 0.2 (`@utexo/webrgb` `^0.2.0`): every `RgbProvider` method is defined, and one the wallet cannot serve is left out of `getInfo().methods` and rejects with `METHOD_NOT_SUPPORTED`. `issueAsset`, `sendAsset`, `makeLnInvoice` and `payLnInvoice` always do.
- `createUtxos`, `getBtcBalance`, `refresh` and `getAssetMetadata` are listed when the engine has the method. `createUtxos` asks the user and shows the count, size and fee rate it will use; it never retries, and without enough bitcoin it rejects with `INTERNAL_ERROR` and a message saying so. `feeRate` in `createUtxos` and `burnAsset` may be any positive sat/vB; it is rounded up to whole sat/vB, and the prompt and result show the rounded rate. `getBtcBalance` returns totals and a count of free colorable UTXOs, never outpoints. `refresh(assetId?)` rejects when a transfer in its scope failed to refresh; rgb-lib fails such a transfer again on every refresh, so the rejection repeats while it is pending (see the upgrade note above). `getAssetMetadata` returns `issuedSupply`, the initial supply, as an exact decimal string.
- `cancelReceive(recipientId)` is listed when the engine has `failTransfers()`. It cancels only a receive this wallet created that still waits for the sender, after asking the user; an unknown, moving or finished receive resolves `{ cancelled: false }` with no prompt.
- `signPsbt(psbt)` is listed when the engine has `psbt` signing and `listUnspents()` (`RgbLibWeb` and `RgbLibRn` with keys). It signs first, which changes nothing in the wallet, to learn which inputs are the wallet's. A PSBT with none rejects with `INVALID_PARAMS`, and one whose signed input holds an RGB allocation, settled or pending, rejects with `UNSAFE_PSBT`; both happen before the prompt. The prompt shows the outputs (address, script, amount), the fee when every input carries `witness_utxo`, and the input indexes. rgb-lib finalizes every input it fully signs, so the returned PSBT is finalized even with `finalize: false`.
- `on('transferReceived' | 'transferSettled', listener)` reads the local transfer list every `eventPollMs` (default 10 s) while a listener is attached and the session is enabled. `transferReceived` fires when a receive leaves `WaitingCounterparty`, `transferSettled` when a transfer reaches `Settled`. `revoke()` drops the listeners.
- The WebRGB 0.2 wire carries amounts as JS numbers and decimal strings, never `bigint`, so results stay JSON-safe. The provider converts the engine's `bigint` amounts exactly and never rounds: `getAssetBalance` rejects with `INTERNAL_ERROR` when any balance field is beyond 2^53 - 1, and `raw` holds the balance fields as numbers; `listTransfers` omits `amount` beyond 2^53 - 1 and always sets `amountBaseUnits`, the exact decimal string; `decodeRgbInvoice` rejects an amount beyond 2^53 - 1 with `INTERNAL_ERROR`; `getAssetMetadata().issuedSupply` and `getReceivedMint().amount` are decimal strings. The `cancelReceive` prompt shows `amount` as a decimal string, as `burnAsset` does. `BurnOperations` journals the burn amount as a decimal string.
- `signMessage('')` rejects with `INVALID_PARAMS`.
- A receive with no free allocation slot rejects with `NO_AVAILABLE_UTXOS`: offer `createUtxos` or `witnessReceive`.
- A receive naming an asset the wallet does not know rejects with `ASSET_NOT_FOUND` before the prompt: request an any-asset invoice to receive it for the first time.
- `getReceivedMint({ invoice })` is listed when the engine has `getReceivedMint()`. It does not prompt. It accepts only an invoice this wallet created (the stored invoice must match exactly), refreshes incoming transfers only, and returns the checked mint with the asset and network, or `null` while none is ready. The invoice may omit the asset when the engine reads `assetId` from the consignment it checked, as `RgbLibRn` and `RgbLibWeb` (from 1.0.0-beta.16) do; otherwise a mint for an any-asset invoice rejects with `INVALID_PARAMS`. A dApp must compare `assetId` with the asset it selected before paying. `txid` is added once the wallet links the receive to its witness transaction, which can be only after the lock is paid; `lockId` already commits to it. A refresh failure of this receive rejects. A failed or expired receive, a foreign invoice and an invalid result reject. The engine needs the chain's `evmRpcUrls` entry to check a mint.
- The app provides `crypto.getRandomValues` (used for burn operation IDs).

A complete extension sketch (service worker, content script, page script, manifest) is in [`examples/webrgb-extension/`](examples/webrgb-extension/README.md).

### The dApp side

```ts
import { isProviderError, requestProvider, supports } from '@utexo/webrgb';

export async function askForInvoice(assetId: string) {
  try {
    const rgb = await requestProvider({ enable: true }); // asks the user to connect
    const info = await rgb.getInfo();
    if (!supports(info, 'witnessReceive'))
      throw new Error('This wallet cannot receive');
    const { invoice } = await rgb.witnessReceive({ assetId, amount: 100 });
    return invoice;
  } catch (error) {
    if (isProviderError(error) && error.code === 'USER_REJECTED') return null;
    throw error;
  }
}
```

- Check `getInfo().methods` (or `supports()`) before a call: wallets serve different methods.
- Read-only calls (`listAssets`, `listTransfers`, `getAssetBalance`) raise no prompt, so polling them is fine.

## Related packages

- [`@utexo/rgb-sdk-rn`](https://github.com/UTEXO-Protocol/rgb-sdk-rn): the React Native engine.
- [`@utexo/rgb-sdk-web`](https://github.com/UTEXO-Protocol/rgb-sdk-web): the browser engine.
- [`@utexo/rgb-sdk-core`](https://github.com/UTEXO-Protocol/rgb-sdk-core): shared types, errors, key helpers and the engine contract.

## License

[Apache-2.0](LICENCE)
