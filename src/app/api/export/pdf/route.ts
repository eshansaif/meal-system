import { requireRole, ApiError, isNextControlFlowError } from "@/lib/api";
import { normalizeDate, todayInOrgTz, currentSettlementMonth } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { buildDailyPdf, buildMonthlyPdf, buildDepartmentPdf, buildEmployeeBillPdf, buildExpensesPdf, buildCateringPdf } from "@/lib/export/pdf";
import { writeAudit } from "@/lib/audit";
import { isValidMonth } from "@/lib/expenses";

/** GET /api/export/pdf?report=daily|monthly|department|employee-bill|expenses&... */
export async function GET(req: Request) {
  try {
    const user = await requireRole("SUPER_ADMIN", "HR_ADMIN", "EMPLOYEE", "CATERING");
    const { searchParams } = new URL(req.url);
    const report = searchParams.get("report");
    // The caterer may only download the (quantities-only) catering statement — nothing else.
    if (user.role === "CATERING" && report !== "catering") throw new ApiError("Not permitted", "FORBIDDEN", 403);
    const month = searchParams.get("month") || currentSettlementMonth();

    let buffer: Buffer;
    let filename: string;

    if (report === "daily") {
      if (user.role === "EMPLOYEE") throw new ApiError("Not permitted", "FORBIDDEN", 403);
      const date = searchParams.get("date") ? normalizeDate(searchParams.get("date")!) : todayInOrgTz();
      const mealTypeId = searchParams.get("mealTypeId") || (await prisma.mealType.findFirstOrThrow({ where: { code: "LUNCH" } })).id;
      buffer = await buildDailyPdf(mealTypeId, date);
      filename = `daily-report-${date.toISOString().slice(0, 10)}.pdf`;
    } else if (report === "monthly") {
      if (user.role === "EMPLOYEE") throw new ApiError("Not permitted", "FORBIDDEN", 403);
      buffer = await buildMonthlyPdf(month, searchParams.get("departmentId") || undefined);
      filename = `monthly-report-${month}.pdf`;
    } else if (report === "department") {
      if (user.role === "EMPLOYEE") throw new ApiError("Not permitted", "FORBIDDEN", 403);
      buffer = await buildDepartmentPdf(month);
      filename = `department-report-${month}.pdf`;
    } else if (report === "employee-bill") {
      const employeeId = searchParams.get("employeeId") || user.employee?.id;
      if (!employeeId) throw new ApiError("employeeId is required", "VALIDATION_ERROR", 422);
      if (user.role === "EMPLOYEE" && user.employee?.id !== employeeId) {
        throw new ApiError("You can only export your own bill", "FORBIDDEN", 403);
      }
      buffer = await buildEmployeeBillPdf(employeeId, month);
      filename = `bill-${employeeId}-${month}.pdf`;
    } else if (report === "expenses") {
      // HR expenses & funds. `month` may be empty ("") to mean all time; when the
      // parameter is missing entirely we default to the current month.
      if (user.role === "EMPLOYEE") throw new ApiError("Not permitted", "FORBIDDEN", 403);
      const rawMonth = searchParams.get("month");
      const expMonth = rawMonth === null ? currentSettlementMonth() : rawMonth;
      if (expMonth && !isValidMonth(expMonth)) throw new ApiError("Month must be in YYYY-MM format", "VALIDATION_ERROR", 422);
      const adjustmentParam = searchParams.get("adjustment");
      const adjustment = adjustmentParam === "PENDING" || adjustmentParam === "ADJUSTED" ? adjustmentParam : undefined;
      buffer = await buildExpensesPdf({
        month: expMonth || undefined,
        categoryId: searchParams.get("categoryId") || undefined,
        adjustment
      });
      filename = `expenses-${expMonth || "all-time"}.pdf`;
    } else if (report === "catering") {
      // Quantities only: ordered vs delivered. Available to HR and to the caterer.
      if (user.role === "EMPLOYEE") throw new ApiError("Not permitted", "FORBIDDEN", 403);
      if (!isValidMonth(month)) throw new ApiError("Month must be in YYYY-MM format", "VALIDATION_ERROR", 422);
      buffer = await buildCateringPdf(month, searchParams.get("mealTypeId") || undefined);
      filename = `catering-${month}.pdf`;
    } else {
      throw new ApiError("Unknown report type", "VALIDATION_ERROR", 422);
    }

    await writeAudit({ userId: user.id, action: "REPORT_EXPORT", entity: "Report", reason: `${report} (pdf)` });

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`
      }
    });
  } catch (err: any) {
    if (isNextControlFlowError(err)) {
      throw err;
    }
    if (err instanceof ApiError) {
      return Response.json({ success: false, message: err.message, code: err.code }, { status: err.status });
    }
    console.error(err);
    return Response.json({ success: false, message: "Export failed", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
