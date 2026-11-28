import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { userCreateSchema } from "@/lib/validation";
import { hashPassword } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { Prisma } from "@prisma/client";

/** GET /api/users?search=&role=&page=&pageSize= — every login account (Super Admin only). Never returns password hashes. */
export const GET = withRoute(async (req: Request) => {
  await requireRole("SUPER_ADMIN");
  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search")?.trim();
  const role = searchParams.get("role") || undefined;
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const pageSize = Math.min(100, Math.max(10, parseInt(searchParams.get("pageSize") || "25", 10)));

  const where: Prisma.UserWhereInput = {
    ...(role === "STAFF" ? { role: { not: "EMPLOYEE" } } : role === "EMPLOYEE" || role === "HR_ADMIN" || role === "SUPER_ADMIN" || role === "CATERING" ? { role } : {}),
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: "insensitive" } },
            { name: { contains: search, mode: "insensitive" } },
            { employee: { name: { contains: search, mode: "insensitive" } } },
            { employee: { employeeCode: { contains: search, mode: "insensitive" } } }
          ]
        }
      : {})
  };

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        createdAt: true,
        employee: { select: { name: true, employeeCode: true } }
      },
      orderBy: [{ role: "asc" }, { email: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize
    })
  ]);
  return ok({ users, total, page, pageSize, totalPages: Math.ceil(total / pageSize) });
});

/** POST — create an HR / Catering / Super Admin account. (Employee accounts are created from the Employees page.) */
export const POST = withRoute(async (req: Request) => {
  const actor = await requireRole("SUPER_ADMIN");
  const body = userCreateSchema.parse(await req.json());
  const email = body.email.toLowerCase();

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new ApiError("An account with this email already exists", "DUPLICATE_EMAIL", 409);

  const created = await prisma.user.create({
    data: { email, name: body.name, role: body.role, passwordHash: await hashPassword(body.password) },
    select: { id: true, email: true, name: true, role: true, isActive: true }
  });
  await writeAudit({ userId: actor.id, action: "USER_CREATE", entity: "User", entityId: created.id, newValue: created });
  return ok(created, "Account created", 201);
});
