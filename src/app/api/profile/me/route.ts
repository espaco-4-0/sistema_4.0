import { authOptions } from "@/src/app/api/auth/[...nextauth]/route";
import { updateProfileSchema } from "@/src/infra/modules/profile/me/profile-me.schema";
import { getMyProfile, updateMyProfile } from "@/src/infra/modules/profile/me/profile-me.service";
import { UnauthorizedError, ValidationError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

async function requireUserId(): Promise<string> {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
        throw new UnauthorizedError("Não autenticado");
    }
    return userId;
}

export async function GET() {
    try {
        const userId = await requireUserId();
        const profile = await getMyProfile(userId);
        return NextResponse.json({ data: profile });
    } catch (error) {
        return handleError(error);
    }
}

export async function PATCH(request: NextRequest) {
    try {
        const userId = await requireUserId();

        let body: unknown;
        try {
            body = await request.json();
        } catch {
            throw new ValidationError("Body inválido");
        }

        const payload = updateProfileSchema.parse(body);
        const updated = await updateMyProfile(userId, payload);

        return NextResponse.json({ message: "Perfil atualizado com sucesso", data: updated });
    } catch (error) {
        return handleError(error);
    }
}
