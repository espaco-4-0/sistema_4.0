import { getAuthenticatedUser, requireRole } from "@/lib/auth-helpers";
import { patchBadgeSchema } from "@/src/infra/modules/gamification/gamification.schema";
import { deleteBadge, updateBadge } from "@/src/infra/modules/gamification/rules.service";
import { ValidationError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { NextRequest, NextResponse } from "next/server";

type Params = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Params) {
    try {
        const { user, error } = await getAuthenticatedUser();
        if (error) return error;

        const roleError = requireRole(user.role, "admin", "professor");
        if (roleError) return roleError;

        const { id } = await params;
        if (!id?.trim()) {
            throw new ValidationError("ID inválido");
        }

        let body: unknown;
        try {
            body = await req.json();
        } catch {
            throw new ValidationError("Body inválido");
        }

        const parsed = patchBadgeSchema.parse(body);

        return NextResponse.json(await updateBadge(id, parsed), { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
    try {
        const { user, error } = await getAuthenticatedUser();
        if (error) return error;

        const roleError = requireRole(user.role, "admin");
        if (roleError) return roleError;

        const { id } = await params;
        if (!id?.trim()) {
            throw new ValidationError("ID inválido");
        }

        await deleteBadge(id);

        return new NextResponse(null, { status: 204 });
    } catch (error) {
        return handleError(error);
    }
}
