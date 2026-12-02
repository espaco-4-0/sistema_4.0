import { patchUserSchema } from "@/src/infra/modules/users/[id]/user-id.schema";
import { updateUserById } from "@/src/infra/modules/users/[id]/user-id.service";
import { ValidationError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { requireAdmin } from "@/src/ui/lib/auth";
import { NextRequest, NextResponse } from "next/server";

type RouteParams = {
    params: Promise<{ id: string }>;
};

export async function PATCH(request: NextRequest, { params }: RouteParams) {
    const unauthorized = await requireAdmin(request);
    if (unauthorized) return unauthorized;

    try {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            throw new ValidationError("Body inválido");
        }

        const { id } = await params;

        if (!id || typeof id !== "string") {
            throw new ValidationError("ID inválido");
        }

        const data = patchUserSchema.parse(body);
        const updated = await updateUserById(id, data);

        return NextResponse.json({ message: "Usuario atualizado com sucesso", data: updated });
    } catch (error) {
        return handleError(error);
    }
}
