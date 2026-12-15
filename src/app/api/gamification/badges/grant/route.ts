import { getAuthenticatedUser, requireRole } from "@/lib/auth-helpers";
import { grantBadgeSchema } from "@/src/infra/modules/gamification/gamification.schema";
import { grantBadgeManually } from "@/src/infra/modules/gamification/rules.service";
import { ValidationError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
    try {
        const { user, error } = await getAuthenticatedUser();
        if (error) return error;

        const roleError = requireRole(user.role, "admin", "professor");
        if (roleError) return roleError;

        let body: unknown;
        try {
            body = await req.json();
        } catch {
            throw new ValidationError("Body inválido");
        }

        const parsed = grantBadgeSchema.parse(body);
        const granted = await grantBadgeManually(parsed.userId, parsed.badgeId);

        return NextResponse.json(granted, { status: 201 });
    } catch (error) {
        return handleError(error);
    }
}
