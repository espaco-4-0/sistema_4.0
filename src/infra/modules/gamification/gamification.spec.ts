import { Prisma } from "@/src/generated/prisma/client";
import { prisma } from "@/src/infra/data/prisma";
import { ConflictError, NotFoundError, ValidationError } from "@/src/lib/errors/AppError";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
    MAX_LEADERBOARD_LIMIT,
    createBadgeSchema,
    grantBadgeSchema,
    leaderboardQuerySchema,
    patchBadgeSchema,
    saveRulesSchema,
} from "./gamification.schema";
import {
    getLeaderboard,
    getUserGamification,
    grantXp,
    levelFromXp,
    listPublicBadges,
    xpForLevel,
} from "./gamification.service";
import {
    awardForEvent,
    createBadge,
    deleteBadge,
    evaluateBadges,
    grantBadgeManually,
    listRules,
    saveRules,
    updateBadge,
} from "./rules.service";

vi.mock("@/src/infra/data/prisma", () => ({
    prisma: {
        $transaction: vi.fn(),
        gamification: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            count: vi.fn(),
            upsert: vi.fn(),
        },
        userBadge: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            create: vi.fn(),
        },
        badge: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        },
        gamificationRule: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            upsert: vi.fn(),
        },
        presence: { count: vi.fn() },
        enrollment: { count: vi.fn() },
        projectMember: { count: vi.fn() },
        task: { count: vi.fn() },
    },
}));

describe("gamification module", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("gamification.schema", () => {
        describe("leaderboardQuerySchema", () => {
            it("aplica default 10 quando limit é null, undefined ou string vazia", () => {
                expect(leaderboardQuerySchema.parse({ limit: null })).toEqual({ limit: 10 });
                expect(leaderboardQuerySchema.parse({ limit: undefined })).toEqual({ limit: 10 });
                expect(leaderboardQuerySchema.parse({ limit: "" })).toEqual({ limit: 10 });
                expect(leaderboardQuerySchema.parse({})).toEqual({ limit: 10 });
            });

            it("aceita valores inteiros válidos entre 1 e MAX_LEADERBOARD_LIMIT", () => {
                expect(leaderboardQuerySchema.parse({ limit: "1" })).toEqual({ limit: 1 });
                expect(leaderboardQuerySchema.parse({ limit: "25" })).toEqual({ limit: 25 });
                expect(leaderboardQuerySchema.parse({ limit: String(MAX_LEADERBOARD_LIMIT) })).toEqual({
                    limit: MAX_LEADERBOARD_LIMIT,
                });
            });

            it("rejeita valores menores que 1", () => {
                expect(() => leaderboardQuerySchema.parse({ limit: "0" })).toThrow(
                    `Parâmetro 'limit' deve estar entre 1 e ${MAX_LEADERBOARD_LIMIT}`
                );
                expect(() => leaderboardQuerySchema.parse({ limit: "-5" })).toThrow(
                    `Parâmetro 'limit' deve estar entre 1 e ${MAX_LEADERBOARD_LIMIT}`
                );
            });

            it("rejeita valores maiores que MAX_LEADERBOARD_LIMIT", () => {
                expect(() => leaderboardQuerySchema.parse({ limit: String(MAX_LEADERBOARD_LIMIT + 1) })).toThrow(
                    `Parâmetro 'limit' deve estar entre 1 e ${MAX_LEADERBOARD_LIMIT}`
                );
            });

            it("rejeita strings inválidas e decimais", () => {
                expect(() => leaderboardQuerySchema.parse({ limit: "abc" })).toThrow(
                    `Parâmetro 'limit' deve estar entre 1 e ${MAX_LEADERBOARD_LIMIT}`
                );
                expect(() => leaderboardQuerySchema.parse({ limit: "10.5" })).toThrow(
                    `Parâmetro 'limit' deve estar entre 1 e ${MAX_LEADERBOARD_LIMIT}`
                );
            });
        });

        describe("saveRulesSchema", () => {
            it("valida lista de regras válida", () => {
                const parsed = saveRulesSchema.parse({
                    rules: [
                        {
                            event: "PRESENCE_CONFIRMED",
                            xp: 50,
                            points: 10,
                            isActive: true,
                        },
                    ],
                });

                expect(parsed.rules).toHaveLength(1);
                expect(parsed.rules[0].event).toBe("PRESENCE_CONFIRMED");
            });

            it("rejeita lista vazia ou valores fora do intervalo", () => {
                expect(() => saveRulesSchema.parse({ rules: [] })).toThrow("Envie ao menos uma regra");
                expect(() =>
                    saveRulesSchema.parse({
                        rules: [{ event: "PRESENCE_CONFIRMED", xp: -1, points: 0, isActive: true }],
                    })
                ).toThrow("XP não pode ser negativo");
                expect(() =>
                    saveRulesSchema.parse({
                        rules: [{ event: "PRESENCE_CONFIRMED", xp: 10, points: -5, isActive: true }],
                    })
                ).toThrow("Pontos não podem ser negativos");
            });
        });

        describe("createBadgeSchema", () => {
            it("aceita badge MANUAL sem criteriaValue", () => {
                const parsed = createBadgeSchema.parse({
                    name: "  Destaque do Mês  ",
                    points: 100,
                    criteria: "MANUAL",
                });

                expect(parsed).toEqual({
                    name: "Destaque do Mês",
                    points: 100,
                    criteria: "MANUAL",
                });
            });

            it("rejeita badge automática sem criteriaValue", () => {
                expect(() =>
                    createBadgeSchema.parse({
                        name: "Maratonista",
                        points: 50,
                        criteria: "PRESENCE_COUNT",
                    })
                ).toThrow("Critérios automáticos exigem um valor limite");

                expect(() =>
                    createBadgeSchema.parse({
                        name: "Maratonista",
                        points: 50,
                        criteria: "XP_TOTAL",
                        criteriaValue: null,
                    })
                ).toThrow("Critérios automáticos exigem um valor limite");
            });

            it("aceita badge automática com criteriaValue positivo", () => {
                const parsed = createBadgeSchema.parse({
                    name: "Veterano",
                    points: 200,
                    criteria: "XP_TOTAL",
                    criteriaValue: 1000,
                    isActive: false,
                });

                expect(parsed.criteriaValue).toBe(1000);
                expect(parsed.isActive).toBe(false);
            });
        });

        describe("patchBadgeSchema", () => {
            it("rejeita objeto vazio", () => {
                expect(() => patchBadgeSchema.parse({})).toThrow("Nenhum campo para atualizar");
            });

            it("aceita atualização parcial válida", () => {
                const parsed = patchBadgeSchema.parse({ name: "  Novo Nome  ", isActive: false });
                expect(parsed).toEqual({ name: "Novo Nome", isActive: false });
            });
        });

        describe("grantBadgeSchema", () => {
            it("valida userId e badgeId não vazios", () => {
                expect(grantBadgeSchema.parse({ userId: " user-1 ", badgeId: " badge-1 " })).toEqual({
                    userId: "user-1",
                    badgeId: "badge-1",
                });
            });

            it("rejeita userId ou badgeId vazios", () => {
                expect(() => grantBadgeSchema.parse({ userId: "  ", badgeId: "badge-1" })).toThrow(
                    "userId é obrigatório"
                );
                expect(() => grantBadgeSchema.parse({ userId: "user-1", badgeId: "" })).toThrow(
                    "badgeId é obrigatório"
                );
            });
        });
    });

    describe("gamification.service", () => {
        describe("levelFromXp e xpForLevel", () => {
            it("calcula nível corretamente a partir do XP", () => {
                expect(levelFromXp(-10)).toBe(1);
                expect(levelFromXp(0)).toBe(1);
                expect(levelFromXp(99)).toBe(1);
                expect(levelFromXp(100)).toBe(2);
                expect(levelFromXp(399)).toBe(2);
                expect(levelFromXp(400)).toBe(3);
            });

            it("calcula XP mínimo necessário para cada nível", () => {
                expect(xpForLevel(1)).toBe(0);
                expect(xpForLevel(2)).toBe(100);
                expect(xpForLevel(3)).toBe(400);
                expect(xpForLevel(4)).toBe(900);
            });
        });

        describe("getLeaderboard", () => {
            it("retorna ranking ordenado com posições 1-based", async () => {
                vi.mocked(prisma.gamification.findMany).mockResolvedValueOnce([
                    {
                        userId: "u1",
                        xp: 500,
                        points: 300,
                        level: 3,
                        user: { id: "u1", fullName: "Ana", avatarUrl: "https://img/ana.png", role: "ALUNO" },
                    },
                    {
                        userId: "u2",
                        xp: 250,
                        points: 150,
                        level: 2,
                        user: { id: "u2", fullName: "Bruno", avatarUrl: null, role: "ALUNO" },
                    },
                ] as never);

                const result = await getLeaderboard(5);

                expect(prisma.gamification.findMany).toHaveBeenCalledWith({
                    where: { user: { isActive: true } },
                    orderBy: [{ xp: "desc" }, { updatedAt: "asc" }],
                    take: 5,
                    include: {
                        user: { select: { id: true, fullName: true, avatarUrl: true, role: true } },
                    },
                });
                expect(result).toEqual([
                    {
                        position: 1,
                        userId: "u1",
                        fullName: "Ana",
                        avatarUrl: "https://img/ana.png",
                        xp: 500,
                        points: 300,
                        level: 3,
                    },
                    {
                        position: 2,
                        userId: "u2",
                        fullName: "Bruno",
                        avatarUrl: null,
                        xp: 250,
                        points: 150,
                        level: 2,
                    },
                ]);
            });
        });

        describe("getUserGamification", () => {
            it("retorna dados completos quando usuário possui registro de gamificação", async () => {
                const earnedAt = new Date("2026-06-01T10:00:00.000Z");

                vi.mocked(prisma.gamification.findUnique).mockResolvedValueOnce({
                    userId: "u1",
                    xp: 450,
                    points: 200,
                    level: 3,
                    user: { id: "u1", fullName: "Ana", avatarUrl: null },
                } as never);

                vi.mocked(prisma.userBadge.findMany).mockResolvedValueOnce([
                    {
                        earnedAt,
                        badge: {
                            id: "b1",
                            name: "Primeira Presença",
                            description: "Confirmou 1 presença",
                            iconUrl: null,
                            points: 20,
                        },
                    },
                ] as never);

                vi.mocked(prisma.gamification.count).mockResolvedValueOnce(2);

                const result = await getUserGamification("u1");

                expect(prisma.gamification.count).toHaveBeenCalledWith({
                    where: { user: { isActive: true }, xp: { gt: 450 } },
                });
                expect(result).toEqual({
                    userId: "u1",
                    xp: 450,
                    points: 200,
                    level: 3,
                    xpCurrentLevel: 400,
                    xpNextLevel: 900,
                    position: 3,
                    badges: [
                        {
                            id: "b1",
                            name: "Primeira Presença",
                            description: "Confirmou 1 presença",
                            iconUrl: null,
                            points: 20,
                            earnedAt,
                        },
                    ],
                });
            });

            it("retorna valores padrão e position null quando usuário não possui registro", async () => {
                vi.mocked(prisma.gamification.findUnique).mockResolvedValueOnce(null);
                vi.mocked(prisma.userBadge.findMany).mockResolvedValueOnce([]);

                const result = await getUserGamification("u-novo");

                expect(prisma.gamification.count).not.toHaveBeenCalled();
                expect(result).toEqual({
                    userId: "u-novo",
                    xp: 0,
                    points: 0,
                    level: 1,
                    xpCurrentLevel: 0,
                    xpNextLevel: 100,
                    position: null,
                    badges: [],
                });
            });
        });

        describe("listPublicBadges", () => {
            it("retorna lista pública de badges com totalEarned", async () => {
                vi.mocked(prisma.badge.findMany).mockResolvedValueOnce([
                    {
                        id: "b1",
                        name: "Pioneiro",
                        description: "Primeiro acesso",
                        iconUrl: "https://img/b1.png",
                        points: 50,
                        criteria: "MANUAL",
                        criteriaValue: null,
                        isActive: true,
                        _count: { userBadges: 7 },
                    },
                ] as never);

                const result = await listPublicBadges();

                expect(result).toEqual([
                    {
                        id: "b1",
                        name: "Pioneiro",
                        description: "Primeiro acesso",
                        iconUrl: "https://img/b1.png",
                        points: 50,
                        totalEarned: 7,
                    },
                ]);
            });
        });

        describe("grantXp", () => {
            it("incrementa XP e pontos recalculando o nível", async () => {
                vi.mocked(prisma.gamification.findUnique).mockResolvedValueOnce({
                    userId: "u1",
                    xp: 80,
                    points: 30,
                    level: 1,
                } as never);
                vi.mocked(prisma.gamification.upsert).mockResolvedValueOnce({
                    userId: "u1",
                    xp: 130,
                    points: 80,
                    level: 2,
                } as never);

                await grantXp("u1", 50);

                expect(prisma.gamification.upsert).toHaveBeenCalledWith({
                    where: { userId: "u1" },
                    create: { userId: "u1", xp: 130, points: 80, level: 2 },
                    update: { xp: 130, points: 80, level: 2 },
                });
            });

            it("aplica piso em 0 quando delta negativo excede o saldo atual", async () => {
                vi.mocked(prisma.gamification.findUnique).mockResolvedValueOnce({
                    userId: "u1",
                    xp: 20,
                    points: 10,
                    level: 1,
                } as never);
                vi.mocked(prisma.gamification.upsert).mockResolvedValueOnce({
                    userId: "u1",
                    xp: 0,
                    points: 0,
                    level: 1,
                } as never);

                await grantXp("u1", -100, -50);

                expect(prisma.gamification.upsert).toHaveBeenCalledWith({
                    where: { userId: "u1" },
                    create: { userId: "u1", xp: 0, points: 0, level: 1 },
                    update: { xp: 0, points: 0, level: 1 },
                });
            });
        });
    });

    describe("rules.service", () => {
        describe("listRules", () => {
            it("retorna todos os eventos mesclando regras salvas e padrões", async () => {
                vi.mocked(prisma.gamificationRule.findMany).mockResolvedValueOnce([
                    { event: "PRESENCE_CONFIRMED", xp: 30, points: 15, isActive: true },
                    { event: "TASK_COMPLETED", xp: 50, points: 25, isActive: false },
                ] as never);

                const result = await listRules();

                expect(result).toHaveLength(6);
                expect(result.find((r) => r.event === "PRESENCE_CONFIRMED")).toEqual({
                    event: "PRESENCE_CONFIRMED",
                    xp: 30,
                    points: 15,
                    isActive: true,
                });
                expect(result.find((r) => r.event === "COURSE_ENROLLED")).toEqual({
                    event: "COURSE_ENROLLED",
                    xp: 0,
                    points: 0,
                    isActive: false,
                });
            });
        });

        describe("saveRules", () => {
            it("salva regras via $transaction e retorna listagem atualizada", async () => {
                vi.mocked(prisma.gamificationRule.upsert).mockReturnValue({} as never);
                vi.mocked(prisma.$transaction).mockResolvedValueOnce([]);
                vi.mocked(prisma.gamificationRule.findMany).mockResolvedValueOnce([
                    { event: "PRESENCE_CONFIRMED", xp: 40, points: 20, isActive: true },
                ] as never);

                const rulesInput = [{ event: "PRESENCE_CONFIRMED" as const, xp: 40, points: 20, isActive: true }];
                const result = await saveRules(rulesInput);

                expect(prisma.gamificationRule.upsert).toHaveBeenCalledWith({
                    where: { event: "PRESENCE_CONFIRMED" },
                    create: rulesInput[0],
                    update: { xp: 40, points: 20, isActive: true },
                });
                expect(prisma.$transaction).toHaveBeenCalledTimes(1);
                expect(result.find((r) => r.event === "PRESENCE_CONFIRMED")?.xp).toBe(40);
            });
        });

        describe("evaluateBadges", () => {
            it("retorna vazio quando não há badges automáticas ativas", async () => {
                vi.mocked(prisma.badge.findMany).mockResolvedValueOnce([]);

                const result = await evaluateBadges("u1");

                expect(result).toEqual([]);
                expect(prisma.userBadge.findMany).not.toHaveBeenCalled();
            });

            it("concede badges elegíveis e credita pontos extras", async () => {
                vi.mocked(prisma.badge.findMany).mockResolvedValueOnce([
                    { id: "b-xp", name: "XP 100", criteria: "XP_TOTAL", criteriaValue: 100, points: 25 },
                    { id: "b-pres", name: "5 Presenças", criteria: "PRESENCE_COUNT", criteriaValue: 5, points: 0 },
                    { id: "b-task", name: "10 Tarefas", criteria: "TASK_COUNT", criteriaValue: 10, points: 50 },
                ] as never);
                vi.mocked(prisma.userBadge.findMany).mockResolvedValueOnce([{ badgeId: "b-pres" }] as never);

                vi.mocked(prisma.gamification.findUnique)
                    .mockResolvedValueOnce({ xp: 150 } as never)
                    .mockResolvedValueOnce({ userId: "u1", xp: 150, points: 10, level: 2 } as never);
                vi.mocked(prisma.task.count).mockResolvedValueOnce(3);
                vi.mocked(prisma.userBadge.create).mockResolvedValueOnce({ id: "ub1" } as never);
                vi.mocked(prisma.gamification.upsert).mockResolvedValueOnce({} as never);

                const result = await evaluateBadges("u1");

                expect(result).toEqual(["XP 100"]);
                expect(prisma.userBadge.create).toHaveBeenCalledTimes(1);
                expect(prisma.userBadge.create).toHaveBeenCalledWith({
                    data: { userId: "u1", badgeId: "b-xp" },
                });
                expect(prisma.gamification.upsert).toHaveBeenCalledWith({
                    where: { userId: "u1" },
                    create: { userId: "u1", xp: 150, points: 35, level: 2 },
                    update: { xp: 150, points: 35, level: 2 },
                });
            });
        });

        describe("awardForEvent", () => {
            it("credita XP e pontos quando regra está ativa", async () => {
                vi.mocked(prisma.gamificationRule.findUnique).mockResolvedValueOnce({
                    event: "PRESENCE_CONFIRMED",
                    xp: 50,
                    points: 20,
                    isActive: true,
                } as never);
                vi.mocked(prisma.gamification.findUnique).mockResolvedValueOnce({
                    userId: "u1",
                    xp: 0,
                    points: 0,
                    level: 1,
                } as never);
                vi.mocked(prisma.gamification.upsert).mockResolvedValueOnce({} as never);
                vi.mocked(prisma.badge.findMany).mockResolvedValueOnce([]);

                const result = await awardForEvent("u1", "PRESENCE_CONFIRMED");

                expect(result).toEqual({
                    applied: true,
                    xp: 50,
                    points: 20,
                    badges: [],
                });
            });

            it("não aplica XP da regra quando regra está inativa, mas avalia badges", async () => {
                vi.mocked(prisma.gamificationRule.findUnique).mockResolvedValueOnce({
                    event: "COURSE_ENROLLED",
                    xp: 50,
                    points: 20,
                    isActive: false,
                } as never);
                vi.mocked(prisma.badge.findMany).mockResolvedValueOnce([
                    { id: "b-course", name: "1 Curso", criteria: "COURSE_COUNT", criteriaValue: 1, points: 0 },
                ] as never);
                vi.mocked(prisma.userBadge.findMany).mockResolvedValueOnce([]);
                vi.mocked(prisma.enrollment.count).mockResolvedValueOnce(1);
                vi.mocked(prisma.userBadge.create).mockResolvedValueOnce({} as never);

                const result = await awardForEvent("u1", "COURSE_ENROLLED");

                expect(prisma.gamification.upsert).not.toHaveBeenCalled();
                expect(result).toEqual({
                    applied: false,
                    xp: 0,
                    points: 0,
                    badges: ["1 Curso"],
                });
            });

            it("nunca lança exceção quando ocorre erro de banco", async () => {
                const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
                vi.mocked(prisma.gamificationRule.findUnique).mockRejectedValueOnce(new Error("DB down"));

                const result = await awardForEvent("u1", "TASK_COMPLETED");

                expect(result).toEqual({
                    applied: false,
                    xp: 0,
                    points: 0,
                    badges: [],
                });
                expect(consoleSpy).toHaveBeenCalled();
                consoleSpy.mockRestore();
            });
        });

        describe("createBadge", () => {
            it("cria badge com sucesso", async () => {
                const created = { id: "b1", name: "Nova Badge", criteria: "MANUAL", criteriaValue: null };
                vi.mocked(prisma.badge.create).mockResolvedValueOnce(created as never);

                const result = await createBadge({
                    name: "Nova Badge",
                    points: 50,
                    criteria: "MANUAL",
                    criteriaValue: 10,
                });

                expect(prisma.badge.create).toHaveBeenCalledWith({
                    data: {
                        name: "Nova Badge",
                        description: null,
                        points: 50,
                        criteria: "MANUAL",
                        criteriaValue: null,
                        isActive: true,
                    },
                });
                expect(result).toEqual(created);
            });

            it("lança ConflictError quando Prisma retorna P2002", async () => {
                const prismaError = new Prisma.PrismaClientKnownRequestError("Unique constraint", {
                    code: "P2002",
                    clientVersion: "test",
                });
                vi.mocked(prisma.badge.create).mockRejectedValueOnce(prismaError);

                await expect(createBadge({ name: "Duplicada", points: 10, criteria: "MANUAL" })).rejects.toThrow(
                    ConflictError
                );
            });
        });

        describe("updateBadge", () => {
            it("lança ValidationError quando ID é inválido", async () => {
                await expect(updateBadge("   ", { name: "Teste" })).rejects.toThrow(ValidationError);
                expect(prisma.badge.update).not.toHaveBeenCalled();
            });

            it("atualiza badge com sucesso", async () => {
                const updated = { id: "b1", name: "Atualizada" };
                vi.mocked(prisma.badge.update).mockResolvedValueOnce(updated as never);

                const result = await updateBadge("b1", { name: "Atualizada" });

                expect(prisma.badge.update).toHaveBeenCalledWith({
                    where: { id: "b1" },
                    data: { name: "Atualizada" },
                });
                expect(result).toEqual(updated);
            });

            it("lança NotFoundError quando Prisma retorna P2025", async () => {
                const prismaError = new Prisma.PrismaClientKnownRequestError("Not found", {
                    code: "P2025",
                    clientVersion: "test",
                });
                vi.mocked(prisma.badge.update).mockRejectedValueOnce(prismaError);

                await expect(updateBadge("inexistente", { name: "Teste" })).rejects.toThrow(NotFoundError);
            });

            it("lança ConflictError quando Prisma retorna P2002", async () => {
                const prismaError = new Prisma.PrismaClientKnownRequestError("Unique constraint", {
                    code: "P2002",
                    clientVersion: "test",
                });
                vi.mocked(prisma.badge.update).mockRejectedValueOnce(prismaError);

                await expect(updateBadge("b1", { name: "Existente" })).rejects.toThrow(ConflictError);
            });
        });

        describe("deleteBadge", () => {
            it("lança ValidationError quando ID é inválido", async () => {
                await expect(deleteBadge("")).rejects.toThrow(ValidationError);
                expect(prisma.badge.delete).not.toHaveBeenCalled();
            });

            it("remove badge com sucesso", async () => {
                vi.mocked(prisma.badge.delete).mockResolvedValueOnce({ id: "b1" } as never);

                await expect(deleteBadge("b1")).resolves.toBeUndefined();
                expect(prisma.badge.delete).toHaveBeenCalledWith({ where: { id: "b1" } });
            });

            it("lança NotFoundError quando Prisma retorna P2025", async () => {
                const prismaError = new Prisma.PrismaClientKnownRequestError("Not found", {
                    code: "P2025",
                    clientVersion: "test",
                });
                vi.mocked(prisma.badge.delete).mockRejectedValueOnce(prismaError);

                await expect(deleteBadge("inexistente")).rejects.toThrow(NotFoundError);
            });
        });

        describe("grantBadgeManually", () => {
            it("lança NotFoundError quando badge não existe", async () => {
                vi.mocked(prisma.badge.findUnique).mockResolvedValueOnce(null);

                await expect(grantBadgeManually("u1", "b-inexistente")).rejects.toThrow(NotFoundError);
            });

            it("lança ConflictError quando aluno já possui a badge", async () => {
                vi.mocked(prisma.badge.findUnique).mockResolvedValueOnce({ id: "b1", points: 50 } as never);
                vi.mocked(prisma.userBadge.findUnique).mockResolvedValueOnce({ id: "ub1" } as never);

                await expect(grantBadgeManually("u1", "b1")).rejects.toThrow(ConflictError);
            });

            it("concede badge manualmente e credita pontos da badge", async () => {
                const createdUserBadge = { id: "ub1", userId: "u1", badgeId: "b1" };
                vi.mocked(prisma.badge.findUnique).mockResolvedValueOnce({ id: "b1", points: 40 } as never);
                vi.mocked(prisma.userBadge.findUnique).mockResolvedValueOnce(null);
                vi.mocked(prisma.userBadge.create).mockResolvedValueOnce(createdUserBadge as never);
                vi.mocked(prisma.gamification.findUnique).mockResolvedValueOnce({
                    userId: "u1",
                    xp: 100,
                    points: 10,
                    level: 2,
                } as never);
                vi.mocked(prisma.gamification.upsert).mockResolvedValueOnce({} as never);

                const result = await grantBadgeManually("u1", "b1");

                expect(result).toEqual(createdUserBadge);
                expect(prisma.userBadge.create).toHaveBeenCalledWith({
                    data: { userId: "u1", badgeId: "b1" },
                });
                expect(prisma.gamification.upsert).toHaveBeenCalledWith({
                    where: { userId: "u1" },
                    create: { userId: "u1", xp: 100, points: 50, level: 2 },
                    update: { xp: 100, points: 50, level: 2 },
                });
            });
        });
    });
});
