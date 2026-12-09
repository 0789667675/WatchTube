-- Add financial settlement and multi-currency schema represented by schema.prisma.
-- This migration intentionally excludes financial immutability triggers and changes
-- to PaymentWebhookEvent's existing ON DELETE behavior.

CREATE TYPE "ProviderSettlementStatus" AS ENUM (
    'ESTIMATED',
    'CONFIRMED',
    'PAYMENT_INITIATED',
    'PARTIAL_RECEIVED',
    'FUNDS_RECEIVED',
    'CONVERTED',
    'ALLOCATION_READY',
    'ALLOCATED',
    'DISPUTED'
);

CREATE TYPE "ProviderReconciliationStatus" AS ENUM (
    'UNRECONCILED',
    'PENDING_EVIDENCE',
    'PARTIAL_DISCREPANCY',
    'RECONCILED',
    'DISCREPANCY_DETECTED'
);

ALTER TABLE "WalletTransaction"
    ADD COLUMN "currency" VARCHAR(10) NOT NULL DEFAULT 'RWF';

CREATE INDEX "WalletTransaction_channelId_currency_createdAt_idx"
    ON "WalletTransaction"("channelId", "currency", "createdAt");

CREATE TABLE "ProviderSettlement" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountRef" TEXT NOT NULL DEFAULT '',
    "providerSettlementRef" TEXT NOT NULL,
    "periodMonth" VARCHAR(7) NOT NULL,
    "settlementCurrency" VARCHAR(10) NOT NULL,
    "reportedGrossRevenueUnits" BIGINT NOT NULL,
    "providerFeeUnits" BIGINT NOT NULL DEFAULT 0,
    "providerFeeCurrency" VARCHAR(10) NOT NULL,
    "invalidTrafficDeductionUnits" BIGINT NOT NULL DEFAULT 0,
    "otherDeductionUnits" BIGINT NOT NULL DEFAULT 0,
    "netSettlementAmountUnits" BIGINT NOT NULL,
    "settlementStatus" "ProviderSettlementStatus" NOT NULL DEFAULT 'ESTIMATED',
    "reconciliationStatus" "ProviderReconciliationStatus" NOT NULL DEFAULT 'UNRECONCILED',
    "conversionStatus" VARCHAR(30) NOT NULL DEFAULT 'NOT_REQUIRED',
    "reportedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "expectedPaymentDate" TIMESTAMP(3),
    "settlementDate" TIMESTAMP(3),
    "actualReceivedAmountUnits" BIGINT,
    "actualReceivedCurrency" VARCHAR(10),
    "actualReceivedAt" TIMESTAMP(3),
    "bankReference" TEXT,
    "supportingEvidenceRef" TEXT,
    "discrepancyAmountUnits" BIGINT NOT NULL DEFAULT 0,
    "discrepancyNotes" TEXT,
    "importMetadata" JSONB,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProviderSettlement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_provider_settlement_ref"
    ON "ProviderSettlement"("provider", "providerAccountRef", "periodMonth", "providerSettlementRef");
CREATE INDEX "ProviderSettlement_periodMonth_provider_idx"
    ON "ProviderSettlement"("periodMonth", "provider");
CREATE INDEX "ProviderSettlement_status_recon_idx"
    ON "ProviderSettlement"("settlementStatus", "reconciliationStatus");
CREATE INDEX "ProviderSettlement_currency_createdAt_idx"
    ON "ProviderSettlement"("settlementCurrency", "createdAt");

CREATE TABLE "ProviderSettlementEvent" (
    "id" UUID NOT NULL,
    "settlementId" UUID NOT NULL,
    "eventType" VARCHAR(40) NOT NULL,
    "previousStatus" VARCHAR(30),
    "newStatus" VARCHAR(30),
    "actorId" UUID,
    "actorRole" VARCHAR(30),
    "reason" TEXT,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProviderSettlementEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProviderSettlementEvent_settlementId_createdAt_idx"
    ON "ProviderSettlementEvent"("settlementId", "createdAt");
CREATE INDEX "ProviderSettlementEvent_eventType_createdAt_idx"
    ON "ProviderSettlementEvent"("eventType", "createdAt");

ALTER TABLE "RevenueReconciliation"
    ADD COLUMN "currency" VARCHAR(10) NOT NULL DEFAULT 'RWF',
    ADD COLUMN "providerSettlementId" UUID,
    ADD COLUMN "revisionNumber" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN "supersedesReconciliationId" UUID;

CREATE INDEX "RevenueReconciliation_monthYear_currency_idx"
    ON "RevenueReconciliation"("monthYear", "currency");
CREATE INDEX "RevenueReconciliation_providerSettlementId_idx"
    ON "RevenueReconciliation"("providerSettlementId");
CREATE INDEX "RevenueReconciliation_supersedesReconciliationId_idx"
    ON "RevenueReconciliation"("supersedesReconciliationId");

CREATE TABLE "RevenueReconciliationEvent" (
    "id" UUID NOT NULL,
    "reconciliationId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "eventType" VARCHAR(40) NOT NULL,
    "previousStatus" "ReconStatus",
    "newStatus" "ReconStatus" NOT NULL,
    "grossProviderRevenueCents" BIGINT NOT NULL,
    "platformShareCents" BIGINT NOT NULL,
    "creatorPoolCents" BIGINT NOT NULL,
    "currency" VARCHAR(10) NOT NULL,
    "providerSettlementId" UUID,
    "supersedesReconciliationId" UUID,
    "actorId" UUID,
    "actorRole" VARCHAR(30),
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevenueReconciliationEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RevenueReconciliationEvent_reconciliationId_createdAt_idx"
    ON "RevenueReconciliationEvent"("reconciliationId", "createdAt");
CREATE INDEX "RevenueReconciliationEvent_eventType_createdAt_idx"
    ON "RevenueReconciliationEvent"("eventType", "createdAt");

ALTER TABLE "AdRevenueAttributionLine"
    ADD COLUMN "providerSettlementId" UUID,
    ADD COLUMN "currency" VARCHAR(10) NOT NULL DEFAULT 'RWF',
    ADD COLUMN "originalCurrency" VARCHAR(10),
    ADD COLUMN "originalGrossRevenue" BIGINT,
    ADD COLUMN "originalNetRevenue" BIGINT;

CREATE INDEX "AdRevenueAttributionLine_providerSettlementId_idx"
    ON "AdRevenueAttributionLine"("providerSettlementId");
CREATE INDEX "AdRevenueAttributionLine_channelId_currency_periodMonth_idx"
    ON "AdRevenueAttributionLine"("channelId", "currency", "periodMonth");

CREATE TABLE "ChannelWalletPreference" (
    "id" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "earningsCurrency" VARCHAR(10) NOT NULL DEFAULT 'USD',
    "designatedById" UUID,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChannelWalletPreference_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChannelWalletPreference_channelId_key"
    ON "ChannelWalletPreference"("channelId");
CREATE INDEX "ChannelWalletPreference_earningsCurrency_idx"
    ON "ChannelWalletPreference"("earningsCurrency");

CREATE TABLE "ActualCurrencyConversion" (
    "id" UUID NOT NULL,
    "settlementId" UUID,
    "reconciliationId" UUID,
    "sourceCurrency" VARCHAR(10) NOT NULL,
    "sourceAmountUnits" BIGINT NOT NULL,
    "destinationCurrency" VARCHAR(10) NOT NULL,
    "destinationAmountUnits" BIGINT NOT NULL,
    "actualExchangeRate" VARCHAR(60) NOT NULL,
    "rateNumerator" BIGINT NOT NULL,
    "rateDenominator" BIGINT NOT NULL,
    "rateDirection" VARCHAR(30) NOT NULL,
    "conversionTimestamp" TIMESTAMP(3) NOT NULL,
    "conversionSource" TEXT NOT NULL,
    "conversionFeeUnits" BIGINT NOT NULL DEFAULT 0,
    "conversionFeeCurrency" VARCHAR(10) NOT NULL,
    "externalTransactionRef" TEXT NOT NULL,
    "supportingEvidenceRef" TEXT NOT NULL,
    "verificationStatus" VARCHAR(30) NOT NULL DEFAULT 'VERIFIED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActualCurrencyConversion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ActualCurrencyConversion_settlementId_idx"
    ON "ActualCurrencyConversion"("settlementId");
CREATE INDEX "ActualCurrencyConversion_reconciliationId_idx"
    ON "ActualCurrencyConversion"("reconciliationId");
CREATE INDEX "ActualCurrencyConversion_externalTransactionRef_idx"
    ON "ActualCurrencyConversion"("externalTransactionRef");
CREATE INDEX "ActualCurrencyConversion_sourceCurrency_destinationCurrency_idx"
    ON "ActualCurrencyConversion"("sourceCurrency", "destinationCurrency");

ALTER TABLE "EscrowHold"
    ADD COLUMN "currency" VARCHAR(10) NOT NULL DEFAULT 'RWF';

CREATE INDEX "EscrowHold_status_currency_idx"
    ON "EscrowHold"("status", "currency");

CREATE TABLE "EscrowHoldEvent" (
    "id" UUID NOT NULL,
    "escrowHoldId" UUID NOT NULL,
    "eventType" VARCHAR(40) NOT NULL,
    "previousStatus" "EscrowStatus",
    "newStatus" "EscrowStatus" NOT NULL,
    "amountDeltaCents" BIGINT NOT NULL DEFAULT 0,
    "heldAfterCents" BIGINT NOT NULL,
    "currency" VARCHAR(10) NOT NULL,
    "actorId" UUID,
    "actorRole" VARCHAR(30),
    "referenceId" TEXT,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EscrowHoldEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EscrowHoldEvent_escrowHoldId_createdAt_idx"
    ON "EscrowHoldEvent"("escrowHoldId", "createdAt");
CREATE INDEX "EscrowHoldEvent_eventType_createdAt_idx"
    ON "EscrowHoldEvent"("eventType", "createdAt");

ALTER TABLE "ProviderSettlementEvent"
    ADD CONSTRAINT "ProviderSettlementEvent_settlementId_fkey"
    FOREIGN KEY ("settlementId") REFERENCES "ProviderSettlement"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "RevenueReconciliation"
    ADD CONSTRAINT "RevenueReconciliation_providerSettlementId_fkey"
    FOREIGN KEY ("providerSettlementId") REFERENCES "ProviderSettlement"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT "RevenueReconciliation_supersedesReconciliationId_fkey"
    FOREIGN KEY ("supersedesReconciliationId") REFERENCES "RevenueReconciliation"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "RevenueReconciliationEvent"
    ADD CONSTRAINT "RevenueReconciliationEvent_reconciliationId_fkey"
    FOREIGN KEY ("reconciliationId") REFERENCES "RevenueReconciliation"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "AdRevenueAttributionLine"
    ADD CONSTRAINT "AdRevenueAttributionLine_providerSettlementId_fkey"
    FOREIGN KEY ("providerSettlementId") REFERENCES "ProviderSettlement"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "ChannelWalletPreference"
    ADD CONSTRAINT "ChannelWalletPreference_channelId_fkey"
    FOREIGN KEY ("channelId") REFERENCES "Channel"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "ActualCurrencyConversion"
    ADD CONSTRAINT "ActualCurrencyConversion_settlementId_fkey"
    FOREIGN KEY ("settlementId") REFERENCES "ProviderSettlement"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT "ActualCurrencyConversion_reconciliationId_fkey"
    FOREIGN KEY ("reconciliationId") REFERENCES "RevenueReconciliation"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "EscrowHoldEvent"
    ADD CONSTRAINT "EscrowHoldEvent_escrowHoldId_fkey"
    FOREIGN KEY ("escrowHoldId") REFERENCES "EscrowHold"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;
