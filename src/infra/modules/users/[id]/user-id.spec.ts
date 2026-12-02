import { invalidateCacheNamespace } from "@/lib/cache";
import { Prisma } from "@/src/generated/prisma/client";
import { prisma } from "@/src/infra/data/prisma";
import { ConflictError, NotFoundError, ValidationError } from "@/src/lib/errors/AppError";
import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { emailExistsForAnotherUser, getUserById, isPrismaNotFoundError, updateUserById } from "./user-id.service";

vi.mock("@/lib/cache", () => ({
    invalidateCacheNamespace: vi.fn(),
}));

vi.mock("@/src/infra/data/prisma", () => ({
    prisma: {
        user: {
            findUnique: vi.fn(),
            findFirst: vi.fn(),
            update: vi.fn(),
        },
    },
}));

vi.mock("bcryptjs", () => ({
    default: {
        hash: vi.fn(),
    },
}));

function makeFakeUser(overrides: Record<string, unknown> = {}) {
    return {
        id: "1",
        nomeCompleto: "Usuario teste",
        email: "user@test.com",
        role: "professor",
        ativo: true,
        createAt: new Date("2024-01-01"),
        ...overrides,
    };
}

function makeUpdatedUser(overrides: Record<string, unknown> = {}) {
    return {
        id: "user-1",
        fullName: "Usuario Atualizado",
        email: "atualizado@test.com",
        role: "VISITOR",
        isActive: true,
        updatedAt: new Date("2024-02-01"),
        ...overrides,
    };
}

describe("user-id.service", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("getUserById()", () => {
        it("should return user data when user exists", async () => {
            const fakeUser = makeFakeUser();
            vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(fakeUser as never);

            const result = await getUserById(String(fakeUser.id));

            expect(prisma.user.findUnique).toHaveBeenCalledWith({
                where: { id: fakeUser.id },
            });
            expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
            expect(result).toEqual(fakeUser);
        });

        it("should return null when user does not exist", async () => {
            vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(null as never);

            const result = await getUserById("999");

            expect(prisma.user.findUnique).toHaveBeenCalledWith({
                where: { id: "999" },
            });
            expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
            expect(result).toBeNull();
        });

        it("should propagate errors from the database", async () => {
            vi.mocked(prisma.user.findUnique).mockRejectedValueOnce(new Error("DB error"));

            await expect(getUserById("")).rejects.toThrow("DB error");

            expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
        });
    });

    describe("isPrismaNotFoundError()", () => {
        it("retorna true quando o erro possui código P2025", () => {
            expect(isPrismaNotFoundError({ code: "P2025" })).toBe(true);
        });

        it("retorna false para outros códigos ou valores não-objeto", () => {
            expect(isPrismaNotFoundError({ code: "P2002" })).toBe(false);
            expect(isPrismaNotFoundError(null)).toBe(false);
            expect(isPrismaNotFoundError("erro")).toBe(false);
        });
    });

    describe("emailExistsForAnotherUser()", () => {
        it("retorna true quando outro usuário já utiliza o email", async () => {
            vi.mocked(prisma.user.findFirst).mockResolvedValueOnce({ id: "outro-id" } as never);

            const result = await emailExistsForAnotherUser("user-1", "dup@test.com");

            expect(result).toBe(true);
            expect(prisma.user.findFirst).toHaveBeenCalledWith({
                where: {
                    email: "dup@test.com",
                    id: { not: "user-1" },
                },
                select: { id: true },
            });
        });

        it("retorna false quando nenhum outro usuário utiliza o email", async () => {
            vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null as never);

            const result = await emailExistsForAnotherUser("user-1", "livre@test.com");

            expect(result).toBe(false);
        });
    });

    describe("updateUserById()", () => {
        it("lança ValidationError quando id é vazio", async () => {
            await expect(updateUserById("", { nomeCompleto: "Novo Nome" })).rejects.toThrow(ValidationError);
            expect(prisma.user.update).not.toHaveBeenCalled();
        });

        it("lança ConflictError quando email já está em uso por outro usuário", async () => {
            vi.mocked(prisma.user.findFirst).mockResolvedValueOnce({ id: "outro-id" } as never);

            await expect(updateUserById("user-1", { email: "emuso@test.com" })).rejects.toThrow(ConflictError);
            expect(prisma.user.update).not.toHaveBeenCalled();
        });

        it("lança NotFoundError quando Prisma retorna P2025", async () => {
            vi.mocked(prisma.user.update).mockRejectedValueOnce({ code: "P2025" });

            await expect(updateUserById("user-inexistente", { nomeCompleto: "Novo Nome" })).rejects.toThrow(
                NotFoundError
            );
        });

        it("lança ConflictError quando Prisma lança P2002", async () => {
            vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null as never);
            vi.mocked(prisma.user.update).mockRejectedValueOnce(
                new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
                    code: "P2002",
                    clientVersion: "test",
                })
            );

            await expect(updateUserById("user-1", { email: "corrida@test.com" })).rejects.toThrow(ConflictError);
        });

        it("hasheia a senha quando informada, invalida caches e retorna usuário atualizado", async () => {
            const updatedUser = makeUpdatedUser();
            vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null as never);
            vi.mocked(bcrypt.hash).mockResolvedValueOnce("nova_senha_hash" as never);
            vi.mocked(prisma.user.update).mockResolvedValueOnce(updatedUser as never);

            const result = await updateUserById("user-1", {
                nomeCompleto: "Usuario Atualizado",
                email: "atualizado@test.com",
                senha: "novaSenha123",
            });

            expect(bcrypt.hash).toHaveBeenCalledWith("novaSenha123", 12);
            expect(prisma.user.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: "user-1" },
                    data: expect.objectContaining({
                        fullName: "Usuario Atualizado",
                        email: "atualizado@test.com",
                        password: "nova_senha_hash",
                    }),
                })
            );
            expect(invalidateCacheNamespace).toHaveBeenCalledWith("users:list");
            expect(invalidateCacheNamespace).toHaveBeenCalledWith("profile:me");
            expect(result).toEqual(updatedUser);
        });

        it("não chama bcrypt.hash quando senha não é informada", async () => {
            const updatedUser = makeUpdatedUser();
            vi.mocked(prisma.user.update).mockResolvedValueOnce(updatedUser as never);

            const result = await updateUserById("user-1", { ativo: false });

            expect(bcrypt.hash).not.toHaveBeenCalled();
            expect(invalidateCacheNamespace).toHaveBeenCalledWith("users:list");
            expect(invalidateCacheNamespace).toHaveBeenCalledWith("profile:me");
            expect(result).toEqual(updatedUser);
        });
    });
});
