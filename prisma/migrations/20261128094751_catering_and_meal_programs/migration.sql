-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SUPER_ADMIN', 'HR_ADMIN', 'EMPLOYEE', 'CATERING');

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "MealTypeCode" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACKS');

-- CreateEnum
CREATE TYPE "DayType" AS ENUM ('HOLIDAY', 'SPECIAL_WORKING_DAY');

-- CreateEnum
CREATE TYPE "ResponseStatus" AS ENUM ('NO_RESPONSE', 'TAKING', 'NOT_TAKING');

-- CreateEnum
CREATE TYPE "ServingStatus" AS ENUM ('PENDING', 'SERVED', 'NOT_SERVED', 'CANCELLED', 'EXTRA');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'MOBILE_BANKING', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentStatusFlag" AS ENUM ('ACTIVE', 'VOIDED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PAID', 'PARTIALLY_PAID', 'UNPAID', 'OVERPAID');

-- CreateEnum
CREATE TYPE "RecordStatus" AS ENUM ('ACTIVE', 'VOIDED');

-- CreateEnum
CREATE TYPE "AdjustmentStatus" AS ENUM ('PENDING', 'ADJUSTED');

-- CreateEnum
CREATE TYPE "FundTxnType" AS ENUM ('RECEIVED', 'RETURNED');

-- CreateEnum
CREATE TYPE "SupplyMode" AS ENUM ('CATERER', 'HR_PURCHASE');

-- CreateEnum
CREATE TYPE "EmployeeBilling" AS ENUM ('CHARGED', 'FREE');

-- CreateEnum
CREATE TYPE "TrackingMode" AS ENUM ('PER_EMPLOYEE', 'HEADCOUNT');

-- CreateEnum
CREATE TYPE "CateringOrderStatus" AS ENUM ('SENT', 'CONFIRMED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ExtraPurpose" AS ENUM ('GUEST', 'RECRUITMENT', 'MEETING', 'OTHER');

-- CreateEnum
CREATE TYPE "MenuStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "designation" TEXT,
    "departmentId" TEXT NOT NULL,
    "joiningDate" TIMESTAMP(3) NOT NULL,
    "leavingDate" TIMESTAMP(3),
    "status" "EmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealType" (
    "id" TEXT NOT NULL,
    "code" "MealTypeCode" NOT NULL,
    "name" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "cutoffTime" TEXT NOT NULL,
    "chargeOnServedOnly" BOOLEAN NOT NULL DEFAULT true,
    "allowModificationBeforeCutoff" BOOLEAN NOT NULL DEFAULT true,
    "supplyMode" "SupplyMode" NOT NULL DEFAULT 'CATERER',
    "employeeBilling" "EmployeeBilling" NOT NULL DEFAULT 'CHARGED',
    "trackingMode" "TrackingMode" NOT NULL DEFAULT 'PER_EMPLOYEE',
    "expenseCategoryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MealType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealPriceHistory" (
    "id" TEXT NOT NULL,
    "mealTypeId" TEXT NOT NULL,
    "unitPrice" DECIMAL(10,2) NOT NULL,
    "unitCost" DECIMAL(10,2),
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MealPriceHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarException" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "type" "DayType" NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealResponse" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "mealTypeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "status" "ResponseStatus" NOT NULL DEFAULT 'NO_RESPONSE',
    "isLocked" BOOLEAN NOT NULL DEFAULT false,
    "respondedAt" TIMESTAMP(3),
    "lastModifiedAt" TIMESTAMP(3),
    "isOverride" BOOLEAN NOT NULL DEFAULT false,
    "overriddenByUserId" TEXT,
    "isMonthlyDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MealResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealConsumption" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "mealTypeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "servingStatus" "ServingStatus" NOT NULL DEFAULT 'PENDING',
    "servedAt" TIMESTAMP(3),
    "unitPriceApplied" DECIMAL(10,2),
    "priceHistoryId" TEXT,
    "isChargeable" BOOLEAN NOT NULL DEFAULT false,
    "chargeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "settlementMonth" TEXT,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MealConsumption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "referenceNo" TEXT,
    "settlementMonth" TEXT NOT NULL,
    "remarks" TEXT,
    "status" "PaymentStatusFlag" NOT NULL DEFAULT 'ACTIVE',
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedByUserId" TEXT,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Settlement" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "settlementMonth" TEXT NOT NULL,
    "mealsServed" INTEGER NOT NULL DEFAULT 0,
    "mealCost" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "previousOutstanding" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "paymentsThisMonth" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "totalPaid" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "outstanding" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "isFinalized" BOOLEAN NOT NULL DEFAULT false,
    "finalizedAt" TIMESTAMP(3),
    "finalizedByUserId" TEXT,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "previousValue" JSONB,
    "newValue" JSONB,
    "reason" TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "expenseDate" TIMESTAMP(3) NOT NULL,
    "expenseMonth" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paidTo" TEXT,
    "description" TEXT,
    "billNo" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedByUserId" TEXT,
    "adjustmentStatus" "AdjustmentStatus" NOT NULL DEFAULT 'PENDING',
    "adjustedAt" TIMESTAMP(3),
    "adjustmentRef" TEXT,
    "adjustedByUserId" TEXT,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FundTransaction" (
    "id" TEXT NOT NULL,
    "type" "FundTxnType" NOT NULL,
    "txnDate" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "voucherNo" TEXT,
    "counterparty" TEXT,
    "remarks" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedByUserId" TEXT,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FundTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CateringOrder" (
    "id" TEXT NOT NULL,
    "mealTypeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "employeeQty" INTEGER NOT NULL,
    "extraQty" INTEGER NOT NULL DEFAULT 0,
    "totalQty" INTEGER NOT NULL,
    "previousQty" INTEGER,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "status" "CateringOrderStatus" NOT NULL DEFAULT 'SENT',
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentByUserId" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "confirmedByUserId" TEXT,
    "deliveredQty" INTEGER,
    "deliveredAt" TIMESTAMP(3),
    "deliveredByUserId" TEXT,
    "vendorRemarks" TEXT,
    "cancelReason" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CateringOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealExtra" (
    "id" TEXT NOT NULL,
    "mealTypeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "purpose" "ExtraPurpose" NOT NULL DEFAULT 'GUEST',
    "note" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedByUserId" TEXT,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MealExtra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyMenu" (
    "id" TEXT NOT NULL,
    "mealTypeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "items" TEXT NOT NULL,
    "status" "MenuStatus" NOT NULL DEFAULT 'DRAFT',
    "editedBy" TEXT NOT NULL DEFAULT 'HR',
    "updatedByUserId" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "publishedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyMenu_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE UNIQUE INDEX "Department_name_key" ON "Department"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_employeeCode_key" ON "Employee"("employeeCode");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_email_key" ON "Employee"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_userId_key" ON "Employee"("userId");

-- CreateIndex
CREATE INDEX "Employee_departmentId_idx" ON "Employee"("departmentId");

-- CreateIndex
CREATE INDEX "Employee_status_idx" ON "Employee"("status");

-- CreateIndex
CREATE INDEX "Employee_name_idx" ON "Employee"("name");

-- CreateIndex
CREATE UNIQUE INDEX "MealType_code_key" ON "MealType"("code");

-- CreateIndex
CREATE INDEX "MealPriceHistory_mealTypeId_effectiveFrom_idx" ON "MealPriceHistory"("mealTypeId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarException_date_key" ON "CalendarException"("date");

-- CreateIndex
CREATE UNIQUE INDEX "OrgSetting_key_key" ON "OrgSetting"("key");

-- CreateIndex
CREATE INDEX "MealResponse_date_idx" ON "MealResponse"("date");

-- CreateIndex
CREATE INDEX "MealResponse_mealTypeId_date_idx" ON "MealResponse"("mealTypeId", "date");

-- CreateIndex
CREATE INDEX "MealResponse_status_idx" ON "MealResponse"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MealResponse_employeeId_mealTypeId_date_key" ON "MealResponse"("employeeId", "mealTypeId", "date");

-- CreateIndex
CREATE INDEX "MealConsumption_date_idx" ON "MealConsumption"("date");

-- CreateIndex
CREATE INDEX "MealConsumption_mealTypeId_date_idx" ON "MealConsumption"("mealTypeId", "date");

-- CreateIndex
CREATE INDEX "MealConsumption_servingStatus_idx" ON "MealConsumption"("servingStatus");

-- CreateIndex
CREATE INDEX "MealConsumption_settlementMonth_idx" ON "MealConsumption"("settlementMonth");

-- CreateIndex
CREATE INDEX "MealConsumption_employeeId_settlementMonth_idx" ON "MealConsumption"("employeeId", "settlementMonth");

-- CreateIndex
CREATE UNIQUE INDEX "MealConsumption_employeeId_mealTypeId_date_key" ON "MealConsumption"("employeeId", "mealTypeId", "date");

-- CreateIndex
CREATE INDEX "Payment_employeeId_settlementMonth_idx" ON "Payment"("employeeId", "settlementMonth");

-- CreateIndex
CREATE INDEX "Payment_settlementMonth_idx" ON "Payment"("settlementMonth");

-- CreateIndex
CREATE INDEX "Payment_paymentDate_idx" ON "Payment"("paymentDate");

-- CreateIndex
CREATE INDEX "Payment_status_idx" ON "Payment"("status");

-- CreateIndex
CREATE INDEX "Payment_referenceNo_idx" ON "Payment"("referenceNo");

-- CreateIndex
CREATE INDEX "Settlement_settlementMonth_idx" ON "Settlement"("settlementMonth");

-- CreateIndex
CREATE INDEX "Settlement_paymentStatus_idx" ON "Settlement"("paymentStatus");

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_employeeId_settlementMonth_key" ON "Settlement"("employeeId", "settlementMonth");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_userId_idx" ON "AuditLog"("userId");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseCategory_name_key" ON "ExpenseCategory"("name");

-- CreateIndex
CREATE INDEX "Expense_expenseMonth_idx" ON "Expense"("expenseMonth");

-- CreateIndex
CREATE INDEX "Expense_expenseDate_idx" ON "Expense"("expenseDate");

-- CreateIndex
CREATE INDEX "Expense_categoryId_idx" ON "Expense"("categoryId");

-- CreateIndex
CREATE INDEX "Expense_status_adjustmentStatus_idx" ON "Expense"("status", "adjustmentStatus");

-- CreateIndex
CREATE INDEX "FundTransaction_txnDate_idx" ON "FundTransaction"("txnDate");

-- CreateIndex
CREATE INDEX "FundTransaction_type_status_idx" ON "FundTransaction"("type", "status");

-- CreateIndex
CREATE INDEX "CateringOrder_date_idx" ON "CateringOrder"("date");

-- CreateIndex
CREATE INDEX "CateringOrder_status_idx" ON "CateringOrder"("status");

-- CreateIndex
CREATE UNIQUE INDEX "CateringOrder_mealTypeId_date_key" ON "CateringOrder"("mealTypeId", "date");

-- CreateIndex
CREATE INDEX "MealExtra_date_idx" ON "MealExtra"("date");

-- CreateIndex
CREATE INDEX "MealExtra_mealTypeId_date_idx" ON "MealExtra"("mealTypeId", "date");

-- CreateIndex
CREATE INDEX "DailyMenu_date_idx" ON "DailyMenu"("date");

-- CreateIndex
CREATE UNIQUE INDEX "DailyMenu_mealTypeId_date_key" ON "DailyMenu"("mealTypeId", "date");

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealPriceHistory" ADD CONSTRAINT "MealPriceHistory_mealTypeId_fkey" FOREIGN KEY ("mealTypeId") REFERENCES "MealType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealResponse" ADD CONSTRAINT "MealResponse_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealResponse" ADD CONSTRAINT "MealResponse_mealTypeId_fkey" FOREIGN KEY ("mealTypeId") REFERENCES "MealType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealConsumption" ADD CONSTRAINT "MealConsumption_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealConsumption" ADD CONSTRAINT "MealConsumption_mealTypeId_fkey" FOREIGN KEY ("mealTypeId") REFERENCES "MealType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealConsumption" ADD CONSTRAINT "MealConsumption_priceHistoryId_fkey" FOREIGN KEY ("priceHistoryId") REFERENCES "MealPriceHistory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CateringOrder" ADD CONSTRAINT "CateringOrder_mealTypeId_fkey" FOREIGN KEY ("mealTypeId") REFERENCES "MealType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealExtra" ADD CONSTRAINT "MealExtra_mealTypeId_fkey" FOREIGN KEY ("mealTypeId") REFERENCES "MealType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyMenu" ADD CONSTRAINT "DailyMenu_mealTypeId_fkey" FOREIGN KEY ("mealTypeId") REFERENCES "MealType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
