import { authOptions } from "@/src/app/api/auth/[...nextauth]/route";
import { listPresenceEventsByUser } from "@/src/infra/modules/presences/me/presence-me.service";
import { UnauthorizedError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

export async function GET() {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.id) {
            throw new UnauthorizedError("Não autenticado");
        }

        const events = await listPresenceEventsByUser(session.user.id);

        return NextResponse.json({ data: events });
    } catch (error) {
        return handleError(error);
    }
}
