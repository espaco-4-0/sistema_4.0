import { getAuthenticatedUser, requireRole } from "@/lib/auth-helpers";
import { saveRulesSchema } from "@/src/infra/modules/gamification/gamification.schema";
import { listRules, saveRules } from "@/src/infra/modules/gamification/rules.service";
import { ValidationError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { NextRequest, NextResponse } from "next/server";

export async function GET() {
    try {
        const { user, error } = await getAuthenticatedUser();
        if (error) return error;

        const roleError = requireRole(user.role, "admin", "professor");
        if (roleError) return roleError;

        return NextResponse.json({ data: await listRules() }, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}

export async function PUT(req: NextRequest) {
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

        const parsed = saveRulesSchema.parse(body);

        return NextResponse.json({ data: await saveRules(parsed.rules) }, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}
