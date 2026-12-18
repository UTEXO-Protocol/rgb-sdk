/**
 * @utexo/rgb-sdk — the shared wallet facade.
 *
 * Platform-independent: no React Native, Node or browser imports. The app
 * installs an engine package (for example `@utexo/rgb-sdk-rn`), creates the
 * engine and passes it in:
 *
 * ```ts
 * const wallet = new UTEXOWallet({ engine: new RgbLibRn(params, keys) });
 * ```
 */

export {
  UTEXOWallet,
  ACCEPTED_CONTRACT_VERSIONS,
  FORWARDED_EXTENSION_METHODS,
} from './utexo-wallet.js';
export type {
  AnyEngine,
  EngineExtensions,
  EngineSharedMethods,
  ForwardedExtensionMethod,
  UnlockParamsOf,
  UTEXOWalletConstructor,
  UTEXOWalletOptions,
} from './utexo-wallet.js';
export { UTEXOWalletError } from './errors.js';
export type { UTEXOWalletErrorCode } from './errors.js';

// Re-exported so apps need not import core for the common checks, and so
// every type in the facade's v2 signatures comes from one package.
export {
  isEngineError,
  assertEngineContract,
  EngineContractError,
  // Amounts (contract v2): bigint out, AmountInput in.
  InvalidAmountError,
  normalizeAmount,
  U64_MAX,
  // WALLET_SETTING_MISMATCH: the error, also inside a wrapping error's cause.
  findWalletSettingMismatch,
  // rgb-lib's invoice and send limits, as the engines check them.
  InvalidParamsError,
  validateTransportEndpoints,
  validateReceiveExpiration,
  validateSendExpiration,
  MAX_TRANSPORT_ENDPOINTS,
  MAX_EXPIRATION_SECONDS,
} from '@utexo/rgb-sdk-core';
export type {
  EngineError,
  SharedEngineErrorCode,
  SharedWalletApi,
  EngineCapabilities,
  AmountInput,
  Balance,
  AssetBalance,
  BtcBalance,
  SatBalance,
  DrainToParams,
  DrainToEndParams,
  OnchainSendBatchRecipient,
  OnchainSendBatchRequestModel,
  OnchainSendBeginResult,
  OnchainSendResponse,
  RefreshOptions,
  RefreshFilter,
  RefreshFilterStatus,
  RefreshTransfersResult,
  WalletSettingMismatchError,
  AddressReuseOptions,
  SendExpirationContext,
  // Assets: an IFA or BFA ticker is string | null (rgb-lib 0.3.0-beta.9).
  ListAssets,
  AssetNIA,
  AssetIfa,
  AssetBfa,
  AssetUDA,
  AssetCFA,
  AssetMetadata,
  IssueAssetNiaRequestModel,
  IssueAssetIfaRequestModel,
} from '@utexo/rgb-sdk-core';
