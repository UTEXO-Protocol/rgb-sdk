# Changelog

## 1.0.0-beta.15 (unreleased)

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
