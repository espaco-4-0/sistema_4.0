import { invalidateCacheNamespace } from "@/lib/cache";
import { Prisma } from "@/src/generated/prisma/client";
import { prisma } from "@/src/infra/data/prisma";
import { buildPresenceUpdateData } from "@/src/infra/modules/presences/[id]/presence-id.service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/src/lib/errors/AppError";

import { MarkAttendanceInput } from "./attendance.schema";

export type AttendanceActor = { id: string; role: string };

export type AttendanceStatus = "present" | "absent" | "pending";

export type AttendanceStudent = {
    userId: string;
    name: string;
    status: AttendanceStatus;
    checkInTime: string | null;
};

const STAFF_ROLES = ["ADMIN", "PROFESSOR", "MONITOR"];

function assertStaff(actor: AttendanceActor) {
    if (!STAFF_ROLES.includes(actor.role)) throw new ForbiddenError();
}

// Administrador vê tudo; professor, as aulas dos próprios cursos; monitor, as aulas em que está escalado.
function accessFilter(actor: AttendanceActor): Prisma.LessonWhereInput {
    if (actor.role === "ADMIN") return {};
    if (actor.role === "PROFESSOR") {
        return { OR: [{ professorId: actor.id }, { course: { professorId: actor.id } }] };
    }
    return { LessonMonitor: { some: { monitorId: actor.id } } };
}

export function toAttendanceStatus(presence: { confirmed: boolean; confirmedAt: Date | null } | undefined) {
    if (!presence) return "pending" as const;
    if (presence.confirmed) return "present" as const;
    return presence.confirmedAt ? ("absent" as const) : ("pending" as const);
}

function formatTime(date: Date | null): string | null {
    if (!date) return null;
    return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

export async function listLessonsForDay(actor: AttendanceActor, date: string) {
    assertStaff(actor);

    const dayStart = new Date(`${date}T00:00:00`);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const lessons = await prisma.lesson.findMany({
        where: { AND: [{ startDate: { gte: dayStart, lt: dayEnd } }, accessFilter(actor)] },
        orderBy: { startDate: "asc" },
        select: {
            id: true,
            title: true,
            startDate: true,
            durationMin: true,
            course: { select: { id: true, title: true } },
            location: { select: { name: true } },
        },
    });

    return lessons.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        startDate: lesson.startDate.toISOString(),
        durationMin: lesson.durationMin,
        courseId: lesson.course.id,
        courseTitle: lesson.course.title,
        locationName: lesson.location?.name ?? null,
    }));
}

async function findAccessibleLesson(actor: AttendanceActor, lessonId: string) {
    assertStaff(actor);

    const lesson = await prisma.lesson.findFirst({
        where: { AND: [{ id: lessonId }, accessFilter(actor)] },
        select: { id: true, courseId: true },
    });

    if (!lesson) throw new NotFoundError("Aula", lessonId);
    return lesson;
}

export async function getLessonRoster(actor: AttendanceActor, lessonId: string): Promise<AttendanceStudent[]> {
    const lesson = await findAccessibleLesson(actor, lessonId);

    const [enrollments, presences] = await Promise.all([
        prisma.enrollment.findMany({
            where: { courseId: lesson.courseId, status: { not: "CANCELLED" } },
            select: { userId: true, user: { select: { fullName: true } } },
            orderBy: { user: { fullName: "asc" } },
        }),
        prisma.presence.findMany({
            where: { lessonId },
            select: { userId: true, confirmed: true, confirmedAt: true },
        }),
    ]);

    const presenceByUser = new Map(presences.map((p) => [p.userId, p]));

    return enrollments.map(({ userId, user }) => {
        const presence = presenceByUser.get(userId);
        const status = toAttendanceStatus(presence);

        return {
            userId,
            name: user.fullName,
            status,
            checkInTime: status === "present" ? formatTime(presence?.confirmedAt ?? null) : null,
        };
    });
}

export async function markAttendance(actor: AttendanceActor, lessonId: string, input: MarkAttendanceInput) {
    const lesson = await findAccessibleLesson(actor, lessonId);

    const enrollment = await prisma.enrollment.findFirst({
        where: { userId: input.userId, courseId: lesson.courseId, status: { not: "CANCELLED" } },
        select: { id: true },
    });

    if (!enrollment) throw new ValidationError("Aluno não está matriculado neste curso");

    const data = buildPresenceUpdateData(input.situation) as { confirmed: boolean; confirmedAt: Date | null };

    const previous = await prisma.presence.findUnique({
        where: { userId_lessonId: { userId: input.userId, lessonId } },
        select: { confirmed: true },
    });

    const presence = await prisma.presence.upsert({
        where: { userId_lessonId: { userId: input.userId, lessonId } },
        create: { userId: input.userId, lessonId, enrollmentId: enrollment.id, ...data },
        update: data,
        select: { id: true, confirmed: true, confirmedAt: true, userId: true },
    });

    await invalidateCacheNamespace("presences:me");

    return { presence, becameConfirmed: data.confirmed && !previous?.confirmed };
}
