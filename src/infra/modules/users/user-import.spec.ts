import { invalidateCacheNamespace } from "@/lib/cache";
import { prisma } from "@/src/infra/data/prisma";
import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { importUsers, importUsersSchema } from "./user-import.service";

vi.mock("@/lib/cache", () => ({
    invalidateCacheNamespace: vi.fn(),
}));

vi.mock("@/src/infra/data/prisma", () => ({
    prisma: {
        user: {
            findMany: vi.fn(),
            createMany: vi.fn(),
        },
    },
}));

vi.mock("bcryptjs", () => ({
    default: {
        hash: vi.fn(),
    },
}));

function makeValidRow(overrides: Record<string, string> = {}): Record<string, string> {
    return {
        nomeCompleto: "Maria da Silva",
        email: "maria@teste.com",
        senha: "senha123",
        dataNascimento: "2000-05-10",
        telefone: "82999999999",
        raca: "NOT_DECLARED",
        educacao: "HIGHER_EDUCATION_IN_PROGRESS",
        ifalAfiliacao: "STUDENT",
        ...overrides,
    };
}

describe("user-import.service", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("importUsersSchema", () => {
        it("rejeita lista vazia", () => {
            const result = importUsersSchema.safeParse({ usuarios: [] });
            expect(result.success).toBe(false);
        });

        it("rejeita mais de 500 linhas", () => {
            const usuarios = Array.from({ length: 501 }, (_, i) => makeValidRow({ email: `user${i}@teste.com` }));
            const result = importUsersSchema.safeParse({ usuarios });
            expect(result.success).toBe(false);
        });

        it("aceita payload válido", () => {
            const result = importUsersSchema.safeParse({ usuarios: [makeValidRow()] });
            expect(result.success).toBe(true);
        });
    });

    describe("importUsers()", () => {
        it("retorna falhas para linhas inválidas e não consulta o banco se todas falharem", async () => {
            const invalidRow = makeValidRow({ nomeCompleto: "Abc", email: "invalido" });

            const result = await importUsers([invalidRow]);

            expect(result.importados).toBe(0);
            expect(result.falhas).toHaveLength(1);
            expect(result.falhas[0]).toMatchObject({
                linha: 2,
                email: "invalido",
            });
            expect(prisma.user.findMany).not.toHaveBeenCalled();
            expect(prisma.user.createMany).not.toHaveBeenCalled();
        });

        it("detecta e-mails repetidos no próprio arquivo", async () => {
            const row1 = makeValidRow({ email: "duplicado@teste.com" });
            const row2 = makeValidRow({ email: "DUPLICADO@teste.com" });

            vi.mocked(prisma.user.findMany).mockResolvedValueOnce([] as never);
            vi.mocked(bcrypt.hash).mockResolvedValue("hashed" as never);
            vi.mocked(prisma.user.createMany).mockResolvedValueOnce({ count: 1 } as never);

            const result = await importUsers([row1, row2]);

            expect(result.importados).toBe(1);
            expect(result.falhas).toEqual([
                {
                    linha: 3,
                    email: "duplicado@teste.com",
                    motivo: "E-mail repetido no arquivo",
                },
            ]);
            expect(prisma.user.createMany).toHaveBeenCalledTimes(1);
        });

        it("rejeita e-mails já cadastrados no banco", async () => {
            const existingRow = makeValidRow({ email: "existente@teste.com" });
            const newRow = makeValidRow({ email: "novo@teste.com" });

            vi.mocked(prisma.user.findMany).mockResolvedValueOnce([{ email: "existente@teste.com" }] as never);
            vi.mocked(bcrypt.hash).mockResolvedValue("hashed" as never);
            vi.mocked(prisma.user.createMany).mockResolvedValueOnce({ count: 1 } as never);

            const result = await importUsers([existingRow, newRow]);

            expect(result.importados).toBe(1);
            expect(result.falhas).toEqual([
                {
                    linha: 0,
                    email: "existente@teste.com",
                    motivo: "E-mail já cadastrado",
                },
            ]);
            expect(prisma.user.createMany).toHaveBeenCalledWith({
                data: [expect.objectContaining({ email: "novo@teste.com" })],
                skipDuplicates: true,
            });
        });

        it("faz hash bcrypt, cria usuários em lote e invalida cache users:list", async () => {
            const row1 = makeValidRow({ email: "a@teste.com", role: "MONITOR" });
            const row2 = makeValidRow({ email: "b@teste.com" });

            vi.mocked(prisma.user.findMany).mockResolvedValueOnce([] as never);
            vi.mocked(bcrypt.hash).mockResolvedValue("hashed_pw" as never);
            vi.mocked(prisma.user.createMany).mockResolvedValueOnce({ count: 2 } as never);

            const result = await importUsers([row1, row2]);

            expect(bcrypt.hash).toHaveBeenCalledTimes(2);
            expect(bcrypt.hash).toHaveBeenCalledWith("senha123", 12);
            expect(prisma.user.createMany).toHaveBeenCalledWith({
                data: [
                    expect.objectContaining({
                        email: "a@teste.com",
                        password: "hashed_pw",
                        role: "MONITOR",
                        isActive: true,
                    }),
                    expect.objectContaining({
                        email: "b@teste.com",
                        password: "hashed_pw",
                        role: "VISITOR",
                        isActive: true,
                    }),
                ],
                skipDuplicates: true,
            });
            expect(invalidateCacheNamespace).toHaveBeenCalledWith("users:list");
            expect(result).toEqual({ importados: 2, falhas: [] });
        });
    });
});
