import { leaderboardQuerySchema } from "@/src/infra/modules/gamification/gamification.schema";
import { getLeaderboard } from "@/src/infra/modules/gamification/gamification.service";
import { UnauthorizedError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

import { authOptions } from "../../auth/[...nextauth]/route";

export async function GET(req: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            throw new UnauthorizedError("Não autenticado");
        }

        const { limit } = leaderboardQuerySchema.parse({
            limit: req.nextUrl.searchParams.get("limit"),
        });

        const data = await getLeaderboard(limit);

        return NextResponse.json({ data }, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}
