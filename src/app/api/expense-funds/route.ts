import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { fundCreateSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";
import { normalizeDate } from "@/lib/dates";
import { assertNotFuture, cleanText, getCashInHand, isValidMonth, monthBounds } from "@/lib/expenses";
import { Prisma } from "@prisma/client";

/**
 * GET /api/expense-funds?search=&month=&type=&status=&page=&pageSize=
 * Cash taken from Accounts (RECEIVED) and leftover cash given back (RETURNED).
 */
export const GET = withRoute(async (req: Request) => {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search")?.trim();
  const month = searchParams.get("month") || undefined;
  const type = searchParams.get("type") || undefined;
  const status = searchParams.get("status") || "ACTIVE";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const pageSize = Math.min(100, Math.max(10, parseInt(searchParams.get("pageSize") || "25", 10)));

  if (month && !isValidMonth(month)) throw new ApiError("Month must be in YYYY-MM format", "VALIDATION_ERROR", 422);

  const where: Prisma.FundTransactionWhereInput = {
    ...(month ? { txnDate: monthBounds(month) } : {}),
    ...(type === "RECEIVED" || type === "RETURNED" ? { type } : {}),
    ...(status === "ACTIVE" || status === "VOIDED" ? { status } : {}),
    ...(search
      ? {
          OR: [
            { voucherNo: { contains: search, mode: "insensitive" } },
            { counterparty: { contains: search, mode: "insensitive" } },
            { remarks: { contains: search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const [total, funds] = await Promise.all([
    prisma.fundTransaction.count({ where }),
    prisma.fundTransaction.findMany({
      where,
      orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize
    })
  ]);

  return ok({ funds, total, page, pageSize, totalPages: Math.ceil(total / pageSize) });
});

export const POST = withRoute(async (req: Request) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = fundCreateSchema.parse(await req.json());

  const txnDate = normalizeDate(body.txnDate);
  assertNotFuture(txnDate, "Date");

  // You cannot hand back more cash than you are actually holding.
  if (body.type === "RETURNED") {
    const cash = await getCashInHand();
    if (body.amount > cash + 0.001) {
      throw new ApiError(
        `You can return at most ৳${Math.max(cash, 0).toFixed(2)} — that is the cash currently in hand`,
        "INSUFFICIENT_CASH_IN_HAND",
        409
      );
    }
  }

  const created = await prisma.fundTransaction.create({
    data: {
      type: body.type,
      txnDate,
      amount: body.amount,
      voucherNo: cleanText(body.voucherNo),
      counterparty: cleanText(body.counterparty),
      remarks: cleanText(body.remarks),
      recordedByUserId: user.id
    }
  });

  await writeAudit({
    userId: user.id,
    action: body.type === "RECEIVED" ? "FUND_RECEIVED" : "FUND_RETURNED",
    entity: "FundTransaction",
    entityId: created.id,
    newValue: created
  });
  return ok(created, body.type === "RECEIVED" ? "Cash received from Accounts recorded" : "Cash returned to Accounts recorded", 201);
});
