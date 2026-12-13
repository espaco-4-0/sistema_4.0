import { attendanceDaySchema } from "@/src/infra/modules/attendance/attendance.schema";
import { listLessonsForDay } from "@/src/infra/modules/attendance/attendance.service";
import { UnauthorizedError } from "@/src/lib/errors/AppError";
import { handleError } from "@/src/lib/errors/errorHandler";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";

import { authOptions } from "../../auth/[...nextauth]/route";

export async function GET(req: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) throw new UnauthorizedError();

        const { date } = attendanceDaySchema.parse({ date: req.nextUrl.searchParams.get("date") });
        const data = await listLessonsForDay({ id: session.user.id, role: session.user.role }, date);

        return NextResponse.json({ data }, { status: 200 });
    } catch (error) {
        return handleError(error);
    }
}
