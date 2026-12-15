import { getUserGamification } from "@/src/infra/modules/gamification/gamification.service";
import { UnauthorizedError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import { authOptions } from "../../auth/[...nextauth]/route";

export async function GET() {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.id) {
            throw new UnauthorizedError("Não autenticado");
        }

        const data = await getUserGamification(session.user.id);

        return NextResponse.json({ data }, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}
