import { authOptions } from "@/src/app/api/auth/[...nextauth]/route";
import { updatePresenceSchema } from "@/src/infra/modules/presences/[id]/presence-id.schema";
import { updateUserPresenceSituation } from "@/src/infra/modules/presences/[id]/presence-id.service";
import { UnauthorizedError, ValidationError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

type RouteParams = {
    params: Promise<{ id: string }>;
};

export async function PATCH(request: NextRequest, { params }: RouteParams) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.id) {
            throw new UnauthorizedError("Não autenticado");
        }

        const { id } = await params;
        if (!id) {
            throw new ValidationError("ID inválido");
        }

        let body: unknown;
        try {
            body = await request.json();
        } catch {
            throw new ValidationError("Body inválido");
        }

        const { situation } = updatePresenceSchema.parse(body);
        const { data, gamification } = await updateUserPresenceSituation(id, session.user.id, situation);

        return NextResponse.json({ message: "Presenca atualizada com sucesso", data, gamification });
    } catch (error) {
        return handleError(error);
    }
}
