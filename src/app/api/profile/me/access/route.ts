import { authOptions } from "@/src/app/api/auth/[...nextauth]/route";
import { getMyCourseAccess } from "@/src/infra/modules/profile/me/profile-me.service";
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

        const data = await getMyCourseAccess(session.user.id);
        return NextResponse.json({ data }, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}
