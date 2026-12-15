import { createBadgeSchema } from "@/src/infra/modules/gamification/gamification.schema";
import { listPublicBadges } from "@/src/infra/modules/gamification/gamification.service";
import { createBadge } from "@/src/infra/modules/gamification/rules.service";
import { ForbiddenError, UnauthorizedError, ValidationError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

import { authOptions } from "../../auth/[...nextauth]/route";

export async function GET() {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            throw new UnauthorizedError("Não autenticado");
        }

        const data = await listPublicBadges();

        return NextResponse.json({ data }, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}

export async function POST(req: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            throw new UnauthorizedError("Não autenticado");
        }

        if (!["ADMIN", "PROFESSOR"].includes(session.user.role)) {
            throw new ForbiddenError("Sem permissão para criar badges");
        }

        let body: unknown;
        try {
            body = await req.json();
        } catch {
            throw new ValidationError("Body inválido");
        }

        const parsed = createBadgeSchema.parse(body);
        const badge = await createBadge(parsed);

        return NextResponse.json(badge, { status: 201 });
    } catch (error) {
        return handleError(error);
    }
}
