import { createUserSchema } from "@/src/infra/modules/users/user.schema";
import { listUsers, registerAdminUser } from "@/src/infra/modules/users/user.service";
import { ValidationError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { requireAdmin } from "@/src/ui/lib/auth";
import { parsePaginationParams, sanitizeSearch } from "@/src/ui/lib/pagination";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
    const unauthorized = await requireAdmin(request);
    if (unauthorized) return unauthorized;

    try {
        const { searchParams } = request.nextUrl;
        const { page, limit } = parsePaginationParams(searchParams);
        const search = sanitizeSearch(searchParams.get("search"));
        const role = searchParams.get("role");
        const active = searchParams.get("active");

        const result = await listUsers({ page, limit, search, role, active });

        return NextResponse.json(result);
    } catch (error) {
        return handleError(error);
    }
}

export async function POST(request: NextRequest) {
    const unauthorized = await requireAdmin(request);
    if (unauthorized) return unauthorized;

    try {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            throw new ValidationError("Body inválido");
        }

        const parsed = createUserSchema.parse(body);
        const user = await registerAdminUser(parsed);

        return NextResponse.json(
            {
                message: "Usuário criado com sucesso",
                data: user,
            },
            { status: 201 }
        );
    } catch (error) {
        return handleError(error);
    }
}
