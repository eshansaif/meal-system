import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, "Password is required")
});

export const employeeCreateSchema = z.object({
  name: z.string().min(2, "Name is too short"),
  email: z.string().email(),
  phone: z.string().optional(),
  designation: z.string().optional(),
  departmentId: z.string().min(1, "Department is required"),
  joiningDate: z.coerce.date(),
  role: z.enum(["EMPLOYEE", "HR_ADMIN", "SUPER_ADMIN", "CATERING"]).default("EMPLOYEE"),
  initialPassword: z.string().min(6, "Password must be at least 6 characters")
});

export const employeeUpdateSchema = z.object({
  name: z.string().min(2).optional(),
  phone: z.string().optional(),
  designation: z.string().optional(),
  departmentId: z.string().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional()
});

export const departmentSchema = z.object({
  name: z.string().min(2, "Department name is too short")
});

export const mealPriceSchema = z.object({
  mealTypeId: z.string().min(1),
  // What the EMPLOYEE pays. 0 is allowed (fully subsidised / free meals).
  unitPrice: z.coerce.number().min(0, "Price cannot be negative").max(1000000, "Price is too large"),
  // What the COMPANY pays the caterer per meal (optional; enables subsidy reports).
  unitCost: z.coerce.number().min(0, "Cost cannot be negative").max(1000000, "Cost is too large").optional(),
  effectiveFrom: z.coerce.date()
});

export const mealResponseSchema = z.object({
  mealTypeId: z.string().min(1),
  date: z.coerce.date().optional(), // defaults to today
  status: z.enum(["TAKING", "NOT_TAKING"])
});

export const servingUpdateSchema = z.object({
  mealTypeId: z.string().min(1),
  date: z.coerce.date(),
  employeeIds: z.array(z.string().min(1)).min(1, "Select at least one employee"),
  servingStatus: z.enum(["PENDING", "SERVED", "NOT_SERVED", "CANCELLED", "EXTRA"]),
  remarks: z.string().optional()
});

export const paymentCreateSchema = z.object({
  employeeId: z.string().min(1),
  paymentDate: z.coerce.date(),
  amount: z.coerce.number().positive("Amount must be greater than zero"),
  method: z.enum(["CASH", "BANK_TRANSFER", "MOBILE_BANKING", "OTHER"]),
  referenceNo: z.string().optional(),
  settlementMonth: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM format"),
  remarks: z.string().optional()
});

export const paymentVoidSchema = z.object({
  reason: z.string().min(5, "A reason of at least 5 characters is required")
});

export const holidaySchema = z.object({
  date: z.coerce.date(),
  type: z.enum(["HOLIDAY", "SPECIAL_WORKING_DAY"]),
  label: z.string().min(2)
});

export const mealTypeSettingsSchema = z.object({
  isEnabled: z.boolean().optional(),
  cutoffTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Use HH:mm 24-hour format")
    .optional(),
  chargeOnServedOnly: z.boolean().optional(),
  allowModificationBeforeCutoff: z.boolean().optional(),
  supplyMode: z.enum(["CATERER", "HR_PURCHASE"]).optional(),
  employeeBilling: z.enum(["CHARGED", "FREE"]).optional(),
  trackingMode: z.enum(["PER_EMPLOYEE", "HEADCOUNT"]).optional(),
  expenseCategoryId: z.string().min(1).nullable().optional()
});

// ----------------------------------------------------------------------------
// HR Expenses & Funds
// ----------------------------------------------------------------------------

const moneyAmount = z.coerce
  .number({ invalid_type_error: "Enter a valid amount" })
  .positive("Amount must be greater than zero")
  .max(100000000, "Amount is too large")
  .refine((v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Amount can have at most 2 decimal places");

export const expenseCategorySchema = z.object({
  name: z.string().trim().min(2, "Category name is too short").max(60, "Category name is too long"),
  description: z.string().trim().max(200, "Description is too long").optional()
});

export const expenseCategoryUpdateSchema = z.object({
  name: z.string().trim().min(2, "Category name is too short").max(60, "Category name is too long").optional(),
  description: z.string().trim().max(200, "Description is too long").optional(),
  isActive: z.boolean().optional()
});

export const expenseCreateSchema = z.object({
  categoryId: z.string().min(1, "Select a category"),
  expenseDate: z.coerce.date(),
  amount: moneyAmount,
  paidTo: z.string().trim().max(120, "Paid-to / place is too long").optional(),
  description: z.string().trim().max(300, "Description is too long").optional(),
  billNo: z.string().trim().max(60, "Bill number is too long").optional()
});

export const expenseUpdateSchema = z.object({
  categoryId: z.string().min(1, "Select a category").optional(),
  expenseDate: z.coerce.date().optional(),
  amount: moneyAmount.optional(),
  paidTo: z.string().trim().max(120, "Paid-to / place is too long").optional(),
  description: z.string().trim().max(300, "Description is too long").optional(),
  billNo: z.string().trim().max(60, "Bill number is too long").optional()
});

export const expenseAdjustSchema = z.object({
  ids: z.array(z.string().min(1)).min(1, "Select at least one expense").max(500, "Too many at once (max 500)"),
  adjustmentRef: z.string().trim().min(1, "Enter the Accounts voucher / reference number").max(80, "Reference is too long"),
  adjustedAt: z.coerce.date()
});

export const reasonSchema = z.object({
  reason: z.string().trim().min(5, "A reason of at least 5 characters is required").max(300, "Reason is too long")
});

export const fundCreateSchema = z.object({
  type: z.enum(["RECEIVED", "RETURNED"]),
  txnDate: z.coerce.date(),
  amount: moneyAmount,
  voucherNo: z.string().trim().max(60, "Voucher number is too long").optional(),
  counterparty: z.string().trim().max(120, "Name is too long").optional(),
  remarks: z.string().trim().max(300, "Remarks are too long").optional()
});

// ----------------------------------------------------------------------------
// Catering, extras, menus, user accounts
// ----------------------------------------------------------------------------

export const cateringSendSchema = z.object({
  mealTypeId: z.string().min(1),
  date: z.coerce.date(),
  // Only used for HEADCOUNT meal types, where employees do not respond individually.
  baseQty: z.coerce.number().int("Quantity must be a whole number").min(0).max(100000).optional()
});

export const cateringDeliverSchema = z.object({
  deliveredQty: z.coerce.number({ invalid_type_error: "Enter the delivered quantity" }).int("Quantity must be a whole number").min(0, "Quantity cannot be negative").max(100000),
  remarks: z.string().trim().max(300, "Remarks are too long").optional()
});

export const mealExtraSchema = z.object({
  mealTypeId: z.string().min(1),
  date: z.coerce.date(),
  quantity: z.coerce.number({ invalid_type_error: "Enter a quantity" }).int("Quantity must be a whole number").min(1, "Quantity must be at least 1").max(5000, "Quantity is too large"),
  purpose: z.enum(["GUEST", "RECRUITMENT", "MEETING", "OTHER"]),
  note: z.string().trim().max(200, "Note is too long").optional()
});

export const menuSchema = z.object({
  mealTypeId: z.string().min(1),
  date: z.coerce.date(),
  items: z.string().trim().min(2, "Enter the menu items").max(500, "Menu is too long (500 characters max)"),
  publish: z.boolean().optional()
});

export const userCreateSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  name: z.string().trim().min(2, "Enter a name").max(80, "Name is too long"),
  role: z.enum(["HR_ADMIN", "CATERING", "SUPER_ADMIN"]),
  password: z.string().min(8, "Password must be at least 8 characters").max(100, "Password is too long")
});

export const userUpdateSchema = z.object({
  isActive: z.boolean().optional(),
  name: z.string().trim().min(2, "Enter a name").max(80, "Name is too long").optional()
});

export const passwordResetSchema = z.object({
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(100, "Password is too long")
});

// ----------------------------------------------------------------------------
// Meal alarms
// ----------------------------------------------------------------------------

export const pushSubscribeSchema = z.object({
  endpoint: z.string().url("Invalid subscription").max(1000),
  keys: z.object({
    p256dh: z.string().min(10).max(300),
    auth: z.string().min(5).max(100)
  }),
  userAgent: z.string().max(300).optional()
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().url("Invalid subscription").max(1000)
});

export const reminderPrefsSchema = z.object({
  enabled: z.boolean().optional(),
  alarm1Minutes: z.coerce.number().int("Whole minutes only").min(5, "First alarm: at least 5 minutes before").max(180, "First alarm: at most 180 minutes before").optional(),
  alarm2Minutes: z.coerce.number().int("Whole minutes only").min(2, "Second alarm: at least 2 minutes before").max(120, "Second alarm: at most 120 minutes before").optional(),
  continuousMinutes: z.coerce.number().int("Whole minutes only").min(0).max(15, "Keep alerting for at most 15 minutes").optional()
});
