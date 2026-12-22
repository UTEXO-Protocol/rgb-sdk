# Changelog

## Unreleased

### Changed (breaking)

- **`UTEXOWallet` pays a fungible invoice the amount you pass, as rgb-lib does**, with engines that do: `onchainSend()`, `onchainSendBatch()` and their `beginEnd` begins send `amount` as given, also when it differs from the invoice's; omit it to pay the invoice's amount. The receiver decides whether it takes another amount (its `receiveAmountPolicy`), and a refused transfer fails without being sent again. If you relied on the refusal to catch a wrong amount, compare it with `decodeRGBInvoice()` before you send. WebRGB dApps are not affected: `decodeRgbInvoice` is unchanged.

### Tests

- The fake rgb-lib native module reports bridge v15.

## 1.0.0-beta.16

Aligned with rgb-lib 0.3.0-beta.9. Breaking, in a prerelease: a `^1.0.0-beta.15` range picks this version up. Needs `@utexo/rgb-sdk-core` `^1.0.0-beta.14`. The engine contract stays `'2'` (`ACCEPTED_CONTRACT_VERSIONS` is unchanged).

### Migration

- **IFA and BFA assets from rgb-lib 0.3.0-beta.8 cannot be used on 0.3.0-beta.9, and there is no migration.** RGB 0.11.2-rc.4 gives IFA and BFA new schema ids, and a wallet knows one schema id per asset type. After the upgrade such an asset is still listed by `listAssets()` with its balance, and `getAssetMetadata()` still answers, but it cannot be received between a beta.8 and a beta.9 wallet in either direction (rgb-lib `UnknownRgbSchema`). Sending, inflating or burning it may fail too; that is not verified yet. NIA, CFA and UDA are not affected.
  - A receive whose consignment the wallet finds only by its invoice may never complete, with no error: rgb-lib drops a consignment of an unknown schema there (it only logs it).
  - A pending incoming IFA/BFA transfer fails on every refresh, and rgb-lib keeps it pending. `UTEXOWallet.refresh()` resolves and reports it as that transfer's `failure`. **WebRGB `refresh()` without `assetId` rejects with `INTERNAL_ERROR` on every call** while it is pending (the message starts `Transfer <idx> failed to refresh:`), and so does `refresh(assetId)` for that asset.
  - Such a transfer cannot always be failed after the upgrade: rgb-lib refreshes it before failing it and rejects with the same error until the receive expires, and a transfer in `WaitingConfirmations` cannot be failed at all. This applies to `failTransfers()` and WebRGB `cancelReceive`.
  - So, before you upgrade a wallet that holds IFA or BFA, on beta.8: send those assets to a wallet that stays on beta.8, let pending IFA/BFA transfers settle, and fail the ones that will not. Upgrade the wallets that exchange IFA/BFA together.
- **Do not run `@utexo/rgb-sdk` 1.0.0-beta.15 or earlier with an engine on rgb-lib 0.3.0-beta.9.** Its WebRGB `listAssets` sends `ticker: null` to dApps, which WebRGB does not allow, and its contract check does not refuse such an engine.
- **An IFA or BFA ticker can be `null`.** `listAssets()` returns `ticker: string | null` for `ifa` and `bfa` (`AssetIfa.ticker`, `AssetBfa.ticker`). As in rgb-lib, the SDK returns it as it is: check it for `null` before you call string methods on it. `getAssetMetadata().ticker` (`AssetMetadata.ticker`) is also `null` when there is no ticker, for CFA too; it was left out. Check it for `null`, not for `undefined` or with `'ticker' in`.
- **`issueAssetIfa()` takes no ticker if you want none.** Omit `ticker` or pass `null`. A given ticker has 1 to 16 Unicode code points and is no longer upper case only; otherwise it rejects with `INVALID_PARAMS`.
- WebRGB dApps: `listAssets` leaves `ticker` out for an asset without one (CFA, and now an IFA or BFA issued without one), as `RgbAsset.ticker?: string` allows. `getAssetMetadata` returns `ticker: null` for it, as before for CFA. An IFA ticker may now be lower case or any Unicode, 1 to 16 code points: do not assume `[A-Z0-9]`.

```ts
// beta.15
label.textContent = asset.ticker.toUpperCase();
// beta.16: IFA and BFA may have no ticker (null)
label.textContent = asset.ticker === null ? '' : asset.ticker.toUpperCase();
```

### Changed (breaking)

- `UTEXOWallet` results follow rgb-lib's shapes, through `@utexo/rgb-sdk-core` `1.0.0-beta.14`:
  - `onchainSend()`, `onchainSendBatch()`, `inflate()` and `burn()` results carry rgb-lib's `entropy` (`bigint`). `beginEnd.onchainSendEnd()` and `beginEnd.inflateEnd()` return `OperationEndResult`, whose `entropy` is absent when an end is repeated after a lost response.
  - `blindReceive()` and `witnessReceive()` return `publicKey`, and `address` for a witness receive; `expirationTimestamp` is never `null`.
  - An assignment `type` is one of rgb-lib's: `'ReplaceRight'` is gone, `'LinkRight'` and `'MintRight'` are in `AssignmentType`.
  - `Media` always has `filePath`, `digest` and `mime`; `AssetBfa.knownCirculatingSupply` is always present.
  - `witnessData.blinding` takes a `bigint` or a decimal string, so a u64 above 2^53 stays exact.
  - WebRGB dApps get the same replies as before: these fields are not sent to them.
- The WebRGB burn journal keeps only `txid` and `batchTransferIdx` of a burn result (`BurnOperationRecord.result` is the new `BurnRecordResult`), so a JSON store can still save it: the `bigint` `entropy` is left out.
- `listAssets()`: `ifa[].ticker` and `bfa[].ticker` are `string | null`.
- `issueAssetIfa()`: `ticker` is optional, `string | null`.
- Peer `@utexo/rgb-sdk-core` is `^1.0.0-beta.14`: with the `1.0.0-beta.13` types (`ticker: string`) an app compiles code that fails at run time on a `null` ticker.

### Added

- `BurnRecordResult` type, exported with the other WebRGB burn journal types.
- Re-exported from `@utexo/rgb-sdk-core`: types `ListAssets`, `AssetNIA`, `AssetIfa`, `AssetBfa`, `AssetUDA`, `AssetCFA`, `AssetMetadata`, `IssueAssetNiaRequestModel`, `IssueAssetIfaRequestModel`.

### Fixed

- WebRGB `listAssets` compiles against `@utexo/rgb-sdk-core` `1.0.0-beta.14` and serves an IFA or BFA without a ticker: a `null` ticker is left out of the result, never sent as `null` and never as the string `"null"`.

### Errors

- `UTEXOWallet` passes engine errors through unchanged, so rgb-lib errors with no shared code, such as `UnknownTransfer`, `CannotEndTransfer` and `UnknownRgbSchema`, reach the app as the engine reports them, with rgb-lib's error as `cause`. rgb-lib 0.3.0-beta.9 raises them in more cases. Through WebRGB a dApp gets `INTERNAL_ERROR` with rgb-lib's message, as for any other native error.

### Tests

- The fake rgb-lib runtimes list an IFA and a BFA with `ticker: null` and follow rgb-lib 0.3.0-beta.9.
- The core conformance suite runs with calls over `UTEXOWallet`, so its ticker check sees a `null` IFA/BFA ticker through this package.
- `UnknownRgbSchema` in a refresh result: `UTEXOWallet.refresh()` resolves with the failure, WebRGB `refresh()` rejects on every call.
- Type tests: `ifa[].ticker` and `bfa[].ticker` are `string | null`, `issueAssetIfa()` without a ticker compiles, and a string method on the ticker without a check does not.

## 1.0.0-beta.15 (2026-12-18)

Aligned with rgb-lib 0.3.0-beta.8 through engine contract 2 of `@utexo/rgb-sdk-core`. Breaking.

Needs `@utexo/rgb-sdk-core` `^1.0.0-beta.13` (contract 2; `1.0.0-beta.12` and earlier are contract 1) and an engine of contract 2: `@utexo/rgb-sdk-rn` `^1.0.0-beta.46` or `@utexo/rgb-sdk-web` `^1.0.0-beta.21`. Publish in that order: core, then the engines, then this package.

### Breaking

- `UTEXOWallet` accepts only engines of contract `'2'` (`ACCEPTED_CONTRACT_VERSIONS` is `['2']`). A contract 1 engine is refused with `ENGINE_CONTRACT_MISMATCH`. Use the `@utexo/rgb-sdk-core`, `@utexo/rgb-sdk-rn` and `@utexo/rgb-sdk-web` releases with contract 2.
- RGB amounts are `bigint` in every result: `getAssetBalance()`, the balances and supplies in `listAssets()`, `issueAsset*()` results, transfer, assignment and invoice amounts, `getAssetMetadata()` supplies and `getReceivedMint().amount`. `TransferAmount.amountBaseUnits` and `WalletAssignment.amountBaseUnits` are gone: `amount` is exact now. Bitcoin amounts (sats) stay `number`.
- `beginEnd.onchainSendBegin()` and `beginEnd.onchainSendBatchBegin()` return `{ psbt, batchTransferIdx }` (core `OnchainSendBeginResult`), not the PSBT string. `onchainSendEnd()` finishes both; `failTransfers({ batchTransferIdx })` abandons one.
- `onchainSendBatch()` has no `skipSync`: a send always syncs.
- `SharedEngineErrorCode` has `WALLET_SETTING_MISMATCH` and `INVALID_AMOUNT`: an exhaustive `switch` over it needs the two cases.
- `drainTo()` spends every UTXO of the wallet, colored ones too, as rgb-lib does, and destroys the wallet's RGB assets. It takes `{ address, feeRate?, destroyAssets: true }` and rejects with `INVALID_PARAMS` without `destroyAssets: true`.
- WebRGB: the `cancelReceive` approval prompt carries `amount` as a decimal string (it was a number, or `null` beyond 2^53 - 1), like `burnAsset`.
- WebRGB: `getAssetBalance` rejects with `INTERNAL_ERROR` when any balance field, not only `spendable`, is beyond 2^53 - 1. `raw` now holds only the balance fields, as numbers.

### Added

- `onchainSendBatch()` on every wallet: several invoices in one transaction. `wallet.beginEnd.onchainSendBatchBegin()` is the two-step form; `onchainSendEnd()` finishes it.
- Inputs take `AmountInput` (`number | bigint | string`): `amount`, `amounts`, `inflationAmounts` and the burn amount. The engine rejects a value outside the u64 range with `INVALID_AMOUNT` before it calls rgb-lib; the facade passes amounts through unchanged.
- `refresh({ filter })` takes rgb-lib's four statuses: `WaitingCounterparty`, `WaitingSafeHeight`, `WaitingBroadcast`, `WaitingConfirmations`, each for incoming or outgoing transfers.
- `WALLET_SETTING_MISMATCH` (with `setting`, `expected`, `provided`) when a setting given at open or restore differs from the wallet's; `findWalletSettingMismatch(error)` finds it in a `cause` chain too.
- `drainTo()` and `deleteTransfers()` are forwarded for `RgbLibWeb` too; `wallet.beginEnd.drainToBegin()` / `drainToEnd()` with both engines.
- Re-exported from core, so the types of the facade's signatures come from one package: `InvalidAmountError`, `normalizeAmount`, `U64_MAX`, `findWalletSettingMismatch`, `InvalidParamsError`, `validateTransportEndpoints`, `validateReceiveExpiration`, `validateSendExpiration`, `MAX_TRANSPORT_ENDPOINTS`, `MAX_EXPIRATION_SECONDS`; types `AmountInput`, `Balance`, `AssetBalance`, `BtcBalance`, `SatBalance`, `DrainToParams`, `DrainToEndParams`, `OnchainSendBatchRecipient`, `OnchainSendBatchRequestModel`, `OnchainSendBeginResult`, `OnchainSendResponse`, `RefreshOptions`, `RefreshFilter`, `RefreshFilterStatus`, `RefreshTransfersResult`, `WalletSettingMismatchError`, `AddressReuseOptions`, `SendExpirationContext`.
- Tests over the real `RgbLibRn` engine (types, and runtime with a fake native module), next to the `RgbLibWeb` ones.

### Fixed

- WebRGB results stay JSON-safe with `bigint` engines: amounts are converted exactly to numbers or decimal strings, never rounded. `listTransfers` omits `amount` beyond 2^53 - 1 and keeps the exact `amountBaseUnits`.
- `BurnOperations` journals the burn amount as a decimal string, whatever `AmountInput` it got, so JSON stores (extension storage, `localStorage`) keep working.

### Migration

```ts
// Balances and supplies are bigint.
const { spendable } = await wallet.getAssetBalance(assetId);
if (spendable >= 100n) {
  /* ... */
}
// Show them with toString(), not Number(): u64 does not fit a JS number.
label.textContent = spendable.toString();
// JSON.stringify throws on bigint: convert first.
storage.setItem('balance', spendable.toString());

// amountBaseUnits is gone: use amount.
const exact = transfer.amount; // bigint | undefined

// Inputs take number, bigint or a decimal string.
await wallet.onchainSend({ invoice, amount: 10n ** 18n, feeRate: 2 });

// drainWalletTo / drainTo(vanilla only) → drainTo, which destroys RGB assets.
await wallet.drainTo({ address, feeRate: 2, destroyAssets: true });
// Bitcoin only: sendBtc().

// deleteFailedTransfers (RgbLibWeb) → deleteTransfers.
await wallet.deleteTransfers({ noAssetOnly: false });

// Send begins return the batch transfer too.
const { psbt, batchTransferIdx } =
  await wallet.beginEnd.onchainSendBegin(params);
// ...sign psbt, then onchainSendEnd({ signedPsbt }), or if the user declines:
await wallet.failTransfers({ batchTransferIdx });
```

Engine changes that reach apps through the facade are in the engines' changelogs. Notably, address reuse follows rgb-lib: `reuseAddresses` and `reuseColoredAddresses` left out adopt the value the wallet (or backup) was created with, and a new wallet gets `false`. Wallets from earlier releases open unchanged when you leave them out; a value you pass is checked strictly and a difference is `WALLET_SETTING_MISMATCH`. On React Native, `drainTo` already spent colored UTXOs in 1.0.0-beta.45; contract 2 documents it and adds `destroyAssets: true`.
