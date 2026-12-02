import { authOptions } from "@/src/app/api/auth/[...nextauth]/route";
import { changePasswordSchema } from "@/src/infra/modules/profile/me/profile-me.schema";
import { changeMyPassword } from "@/src/infra/modules/profile/me/profile-me.service";
import { UnauthorizedError, ValidationError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

export async function PATCH(req: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.id) {
            throw new UnauthorizedError("Não autenticado");
        }

        let body: unknown;
        try {
            body = await req.json();
        } catch {
            throw new ValidationError("Body inválido");
        }

        const parsed = changePasswordSchema.parse(body);
        const result = await changeMyPassword(session.user.id, parsed);

        return NextResponse.json(result, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}
