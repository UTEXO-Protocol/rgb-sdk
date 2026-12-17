# Changelog

## Unreleased

Aligned with rgb-lib 0.3.0-beta.8 through engine contract 2 of `@utexo/rgb-sdk-core`. Breaking.

### Breaking

- `UTEXOWallet` accepts only engines of contract `'2'` (`ACCEPTED_CONTRACT_VERSIONS` is `['2']`). A contract 1 engine is refused with `ENGINE_CONTRACT_MISMATCH`. Use the `@utexo/rgb-sdk-core`, `@utexo/rgb-sdk-rn` and `@utexo/rgb-sdk-web` releases with contract 2.
- RGB amounts are `bigint` in every result: `getAssetBalance()`, the balances and supplies in `listAssets()`, `issueAsset*()` results, transfer, assignment and invoice amounts, `getAssetMetadata()` supplies and `getReceivedMint().amount`. `TransferAmount.amountBaseUnits` and `WalletAssignment.amountBaseUnits` are gone: `amount` is exact now. Bitcoin amounts (sats) stay `number`.
- `drainTo()` spends every UTXO of the wallet, colored ones too, as rgb-lib does, and destroys the wallet's RGB assets. It takes `{ address, feeRate?, destroyAssets: true }` and rejects with `INVALID_PARAMS` without `destroyAssets: true`.
- WebRGB: the `cancelReceive` approval prompt carries `amount` as a decimal string (it was a number, or `null` beyond 2^53 - 1), like `burnAsset`.
- WebRGB: `getAssetBalance` rejects with `INTERNAL_ERROR` when any balance field, not only `spendable`, is beyond 2^53 - 1. `raw` now holds only the balance fields, as numbers.

### Added

- `onchainSendBatch()` on every wallet: several invoices in one transaction. `wallet.beginEnd.onchainSendBatchBegin()` is the two-step form; `onchainSendEnd()` finishes it.
- Inputs take `AmountInput` (`number | bigint | string`): `amount`, `amounts`, `inflationAmounts` and the burn amount. Values outside the u64 range reject with `INVALID_AMOUNT` before the engine is called.
- `drainTo()` and `deleteTransfers()` are forwarded for `RgbLibWeb` too; `wallet.beginEnd.drainToBegin()` / `drainToEnd()` with both engines.
- Re-exported types: `AmountInput`, `DrainToParams`, `OnchainSendBatchRecipient`, `OnchainSendBatchRequestModel`.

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
```

Engine changes that reach apps through the facade are in the engines' changelogs. Notably, `reuseAddresses` now defaults to `false` in both engines, as in rgb-lib: a `@utexo/rgb-sdk-web` 1.0.0-beta.20 wallet created with the old default needs `reuseAddresses: true` to open.
