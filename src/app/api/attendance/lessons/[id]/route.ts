import { markAttendanceSchema } from "@/src/infra/modules/attendance/attendance.schema";
import { getLessonRoster, markAttendance } from "@/src/infra/modules/attendance/attendance.service";
import { awardForEvent } from "@/src/infra/modules/gamification/rules.service";
import { UnauthorizedError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

import { authOptions } from "../../../auth/[...nextauth]/route";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) throw new UnauthorizedError();

        const { id } = await params;
        const data = await getLessonRoster({ id: session.user.id, role: session.user.role }, id);

        return NextResponse.json({ data }, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}

export async function PATCH(req: NextRequest, { params }: Params) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) throw new UnauthorizedError();

        const { id } = await params;
        const input = markAttendanceSchema.parse(await req.json().catch(() => ({})));

        const { presence, becameConfirmed } = await markAttendance(
            { id: session.user.id, role: session.user.role },
            id,
            input
        );

        // Só a primeira confirmação pontua; alternar o status não rende XP em dobro.
        const gamification = becameConfirmed ? await awardForEvent(input.userId, "PRESENCE_CONFIRMED") : null;

        return NextResponse.json({ data: presence, gamification }, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}
