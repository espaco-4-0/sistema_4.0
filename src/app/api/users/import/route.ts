import { importUsers, importUsersSchema } from "@/src/infra/modules/users/user-import.service";
import { ForbiddenError, UnauthorizedError, ValidationError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

import { authOptions } from "../../auth/[...nextauth]/route";

export async function POST(req: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            throw new UnauthorizedError("Não autenticado");
        }

        if (session.user.role !== "ADMIN") {
            throw new ForbiddenError("Apenas admins podem importar usuários");
        }

        let body: unknown;
        try {
            body = await req.json();
        } catch {
            throw new ValidationError("Body inválido");
        }

        const parsed = importUsersSchema.parse(body);
        const result = await importUsers(parsed.usuarios);

        return NextResponse.json(result, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}
