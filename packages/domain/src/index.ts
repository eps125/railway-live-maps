export {
  PARSE_STATUSES,
  FRAME_PARSE_STATUSES,
  type ParseStatus,
  type FrameParseStatus,
} from "./parseStatus.js";
export { FEED_NAMES, type FeedName } from "./feedName.js";
export { ARCHIVE_SOURCE_KINDS, type ArchiveSourceKind } from "./archiveSourceKind.js";
export {
  TD_MESSAGE_CLASSES,
  type TdMessageClass,
  TD_C_CLASS_MESSAGE_TYPES,
  type TdCClassMessageType,
} from "./tdMessageClass.js";
export type { SourceLineage } from "./lineage.js";
export {
  applyCA,
  applyCB,
  applyCC,
  type OpenOccupancySnapshot,
  type BerthEffect,
  type BerthReducerResult,
  type ApplyCAInput,
  type ApplyCBInput,
  type ApplyCCInput,
} from "./td/berthReducer.js";
export {
  berthChangesForEvent,
  type BerthChange,
  type TdBerthEventInput,
} from "./td/berthChanges.js";
export {
  S_REFRESH_SNAPSHOT_LEAD_MS,
  TD_S_DECODE_VERSION,
  TD_S_STATE_PROJECTION_VERSION,
  decodeSClassPayload,
  foldSClassEvents,
  formatSAddress,
  isStaleRefreshByte,
  sBit,
  sBits,
  sByteKey,
  sClassMessageType,
  trackRefreshSweep,
  type DecodedSByte,
  type SBitTransition,
  type SByteState,
  type SByteWrite,
  type SClassDecodeErrorCode,
  type SClassDecodeResult,
  type SClassFoldEvent,
  type SClassFoldResult,
  type SClassMessageType,
  type SClassSourceKind,
} from "./td/sClass.js";
export {
  SIGNAL_GAP_TOLERANCE_MS,
  SIGNAL_STATE_LOOKBACK_MS,
  TD_RECEIVE_SILENCE_REASON,
  TD_SHORT_RECEIVE_SILENCE_REASON,
  TD_INGEST_LAG_REASON,
  TD_INGEST_LAG_LOSS_REASON,
  ADMIN_ONLY_FEED_GAP_REASONS,
  TD_SHORT_SILENCE_MIN_MS,
  computeSignalStates,
  detectReceiveSilences,
  receiveSilenceReason,
  shortSilenceDelivered,
  resolveSignalStates,
  sByteTrustedAt,
  signalBindingsFromIndex,
  signalStateForBit,
  barrierActiveMeansAsSignal,
  barrierBindingsFromIndex,
  barrierStateFromSignalState,
  inferredBarrierState,
  routeActiveMeansAsSignal,
  routeBindingsFromIndex,
  routeStateFromSignalState,
  trtsActiveMeansAsSignal,
  trtsBindingsFromIndex,
  trtsStateFromSignalState,
  trtsStateKey,
  inferredCrossingStates,
  inferredInputBindings,
  inferredInputElementId,
  type BarrierDisplayState,
  type RouteDisplayState,
  type TrtsDisplayState,
  type InferredBarrierInput,
  type RawSClassOverlayRow,
  type ReceiveSilence,
  type ReceivedRow,
  type ResolveSignalStatesInput,
  type SByteFact,
  type SignalBinding,
  type SignalDisplayState,
  type SignalFactsPort,
  type SilenceStart,
} from "./td/signalState.js";
export {
  S_CLASS_DEFINITION_KINDS,
  inferSClassKind,
  parseSClassDefinitionTable,
  type ParsedSClassDefinition,
  type SClassByteRadix,
  type SClassDefinitionKind,
  type SClassImportIssue,
  type SClassImportParseResult,
} from "./td/sClassDefinitions.js";
export { TD_NORMALIZATION_VERSION } from "./td/normalizationVersion.js";
export { TD_PROJECTION_NAME, TD_PROJECTION_VERSION } from "./td/projectionVersion.js";
export {
  MAP_DELTA_PROJECTION_NAME,
  MAP_DELTA_PROJECTION_VERSION,
} from "./mapDelta/projectionVersion.js";
export {
  joinCombinedBerthState,
  type CombinedBerthMember,
  type CombinedBerthState,
} from "./mapDelta/combinedBerth.js";
export {
  VSTP_NORMALIZATION_VERSION,
  VSTP_PROJECTION_NAME,
  VSTP_PROJECTION_VERSION,
} from "./vstp/vstpNormalizationVersion.js";
export {
  selectEffectiveSchedule,
  candidatesRunningOn,
  runsOnDate,
  candidatesRunningOnAny,
  governsDate,
  selectEffectiveScheduleAcrossDates,
  type ScheduleCandidate,
  type StpPrecedenceResult,
  type DatedCandidate,
  type ServiceDateChoice,
} from "./schedule/resolveStpPrecedence.js";
export {
  resolveRunMatch,
  type RunMatchBasis,
  type RunMatchResult,
  type RunMatchCandidate,
  type StationTiming,
} from "./schedule/resolveRunMatch.js";
export {
  parseCifTimeToMinutes,
  circularDiffMinutes,
  closestToNow,
} from "./schedule/stationBerthTiming.js";
export {
  confidenceForBasis,
  capInheritedConfidence,
  evaluateStepChain,
  evaluateBoundaryCrossing,
  isSameRunIdentity,
  type RunMatchBasisExtended,
  type MatchConfidence,
  type StepChainInput,
  type StepChainVerdict,
  type BoundaryCrossingInput,
  type BoundaryCrossingVerdict,
  type ResolvedRunIdentity,
} from "./schedule/runLineage.js";
export {
  mapToScheduleRow,
  type ScheduleSourceRecord,
  type ScheduleSourceLocation,
  type ScheduleRowValues,
  type ScheduleLocationRowValues,
  type ScheduleLocationType,
  type MappedSchedule,
} from "./schedule/mapToScheduleRow.js";
export {
  applyActivation,
  applyMovement,
  applyCancellation,
  applyReinstatement,
  applyChangeOfOrigin,
  applyChangeOfLocation,
  applyChangeOfIdentity,
  applyUnidentified,
  type TrainRunLifecycleState,
  type TrainRunSnapshot,
  type TrustRunEffect,
  type TrustReducerResult,
  type ApplyActivationInput,
  type RunLookupInput,
  type ApplyChangeOfIdentityInput,
  type ApplyUnidentifiedInput,
} from "./trust/runReducer.js";
export { computeServiceDate } from "./trust/serviceDate.js";
export { headcodeFromTrustId } from "./trust/trustId.js";
export {
  extractMovementReport,
  runningIndicationText,
  type MovementReport,
} from "./trust/runningIndication.js";
export {
  decodeTrustMovementFlags,
  signedVariationMinutes,
  type DecodedTrustMovementFlags,
  type TrustMovementEventKind,
  type TrustMovementVariation,
} from "./trust/garnerMovement.js";
export { cancellationRulesOutRun, type LatestTrustCancellation } from "./trust/cancellation.js";
export {
  ESTIMATE_CARRY_LIMIT_MINUTES,
  estimateHeldDelay,
  londonWallClockToInstant,
  nextRunEstimate,
  parseCifAllowanceMinutes,
  scheduleDayOffset,
  trafficDayFromTrustId,
  type HeldDelayBlockReason,
  type HeldDelayInput,
  type HeldDelayResult,
  type RunEstimateChange,
  type RunEstimateState,
} from "./trust/heldDelay.js";
export {
  BERTH_ALLOWANCE_DEFAULT_MINUTES,
  BERTH_ALLOWANCE_FLOOR_MINUTES,
  BERTH_ALLOWANCE_MIN_SAMPLES,
  berthAllowance,
  percentileOfSorted,
  type BerthAllowance,
} from "./td/berthAllowance.js";
export {
  delayBandForMinutesLate,
  delayBandForMovement,
  legacyMinutesForBand,
  minutesLateForMovement,
  type DelayBand,
} from "./trust/delayBand.js";
export {
  DEFAULT_DELAY_BAND_CONFIG,
  DEFAULT_DELAY_BAND_SETTINGS,
  MAX_BAND_FROM_MINUTES,
  MAX_BAND_LABEL_LENGTH,
  MAX_DELAY_BANDS,
  MIN_BAND_FROM_MINUTES,
  delayBandConfigFromStored,
  delayBandFor,
  delayBandRangeText,
  validateDelayBandSettings,
  type DelayBandConfig,
  type DelayBandDefinition,
  type DelayBandNoInfo,
  type DelayBandSettings,
  type DelayBandValidation,
} from "./trust/delayBandConfig.js";
export {
  TRUST_NORMALIZATION_VERSION,
  TRUST_PROJECTION_NAME,
  TRUST_PROJECTION_VERSION,
} from "./trust/trustNormalizationVersion.js";
// The original berth-run resolver (`./resolver/`) was removed by ADR 0002 (2026-09-01) —
// run↔schedule correlation was deferred to a later phase built on garner's data. See
// docs/adr/0002 and docs/IMPLEMENTATION_PLAN.md Milestone 15. Rebuilt (Milestone 34) as
// `resolveRunMatch` above, per docs/adr/0006 — a pure decision function only, no persisted
// resolution table or daemon this time.
