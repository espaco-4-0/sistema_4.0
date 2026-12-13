import { prisma } from "@/src/infra/data/prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { attendanceDaySchema, markAttendanceSchema } from "./attendance.schema";
import { getLessonRoster, listLessonsForDay, markAttendance, toAttendanceStatus } from "./attendance.service";

vi.mock("@/lib/cache", () => ({ invalidateCacheNamespace: vi.fn() }));
vi.mock("@/src/infra/data/prisma", () => ({
    prisma: {
        lesson: { findMany: vi.fn(), findFirst: vi.fn() },
        enrollment: { findMany: vi.fn(), findFirst: vi.fn() },
        presence: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
    },
}));

const admin = { id: "admin-1", role: "ADMIN" };
const professor = { id: "prof-1", role: "PROFESSOR" };

beforeEach(() => vi.clearAllMocks());

describe("schemas", () => {
    it("valida o formato da data e da situação", () => {
        expect(attendanceDaySchema.safeParse({ date: "2026-12-12" }).success).toBe(true);
        expect(attendanceDaySchema.safeParse({ date: "12/12/2026" }).success).toBe(false);
        expect(markAttendanceSchema.safeParse({ userId: "u1", situation: "late" }).success).toBe(false);
    });
});

describe("toAttendanceStatus", () => {
    it("deriva o status do registro de presença", () => {
        expect(toAttendanceStatus(undefined)).toBe("pending");
        expect(toAttendanceStatus({ confirmed: true, confirmedAt: new Date() })).toBe("present");
        expect(toAttendanceStatus({ confirmed: false, confirmedAt: new Date() })).toBe("absent");
        expect(toAttendanceStatus({ confirmed: false, confirmedAt: null })).toBe("pending");
    });
});

describe("controle de acesso", () => {
    it("bloqueia papéis fora da equipe", async () => {
        await expect(listLessonsForDay({ id: "v1", role: "VISITOR" }, "2026-12-12")).rejects.toMatchObject({
            statusCode: 403,
        });
        expect(prisma.lesson.findMany).not.toHaveBeenCalled();
    });

    it("professor só enxerga as próprias aulas", async () => {
        vi.mocked(prisma.lesson.findMany).mockResolvedValue([]);

        await listLessonsForDay(professor, "2026-12-12");

        const where = JSON.stringify(vi.mocked(prisma.lesson.findMany).mock.calls[0][0]?.where);
        expect(where).toContain("prof-1");
    });

    it("administrador não recebe filtro de dono", async () => {
        vi.mocked(prisma.lesson.findMany).mockResolvedValue([]);

        await listLessonsForDay(admin, "2026-12-12");

        const where = JSON.stringify(vi.mocked(prisma.lesson.findMany).mock.calls[0][0]?.where);
        expect(where).not.toContain("professorId");
    });

    it("aula de outro professor responde 404", async () => {
        vi.mocked(prisma.lesson.findFirst).mockResolvedValue(null);
        await expect(getLessonRoster(professor, "l1")).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("getLessonRoster", () => {
    it("junta matrículas e presenças, com pendente para quem não tem registro", async () => {
        vi.mocked(prisma.lesson.findFirst).mockResolvedValue({ id: "l1", courseId: "c1" } as never);
        vi.mocked(prisma.enrollment.findMany).mockResolvedValue([
            { userId: "u1", user: { fullName: "Ana Lima" } },
            { userId: "u2", user: { fullName: "Bruno Souza" } },
        ] as never);
        vi.mocked(prisma.presence.findMany).mockResolvedValue([
            { userId: "u1", confirmed: true, confirmedAt: new Date("2026-12-12T11:05:00Z") },
        ] as never);

        const roster = await getLessonRoster(admin, "l1");

        expect(roster.map((s) => [s.userId, s.status])).toEqual([
            ["u1", "present"],
            ["u2", "pending"],
        ]);
        expect(roster[0].checkInTime).toMatch(/^\d{2}:\d{2}$/);
        expect(roster[1].checkInTime).toBeNull();
    });
});

describe("markAttendance", () => {
    beforeEach(() => {
        vi.mocked(prisma.lesson.findFirst).mockResolvedValue({ id: "l1", courseId: "c1" } as never);
        vi.mocked(prisma.presence.upsert).mockResolvedValue({ id: "p1" } as never);
    });

    it("recusa aluno que não está matriculado no curso", async () => {
        vi.mocked(prisma.enrollment.findFirst).mockResolvedValue(null);

        await expect(markAttendance(admin, "l1", { userId: "u9", situation: "confirmed" })).rejects.toMatchObject({
            statusCode: 422,
        });
        expect(prisma.presence.upsert).not.toHaveBeenCalled();
    });

    it("informa becameConfirmed só na primeira confirmação", async () => {
        vi.mocked(prisma.enrollment.findFirst).mockResolvedValue({ id: "e1" } as never);

        vi.mocked(prisma.presence.findUnique).mockResolvedValueOnce(null);
        const first = await markAttendance(admin, "l1", { userId: "u1", situation: "confirmed" });
        expect(first.becameConfirmed).toBe(true);

        vi.mocked(prisma.presence.findUnique).mockResolvedValueOnce({ confirmed: true } as never);
        const again = await markAttendance(admin, "l1", { userId: "u1", situation: "confirmed" });
        expect(again.becameConfirmed).toBe(false);

        vi.mocked(prisma.presence.findUnique).mockResolvedValueOnce(null);
        const absent = await markAttendance(admin, "l1", { userId: "u1", situation: "absent" });
        expect(absent.becameConfirmed).toBe(false);
    });
});
