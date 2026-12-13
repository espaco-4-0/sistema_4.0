import { invalidateCacheNamespace, rememberCache } from "@/lib/cache";
import { CourseResource } from "@/src/generated/prisma/enums";
import { prisma } from "@/src/infra/data/prisma";
import { listEnabledResourcesForUser } from "@/src/infra/modules/courses/course-admin.service";
import { COURSE_RESOURCES } from "@/src/infra/modules/courses/courses.schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/src/lib/errors/AppError";
import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { UpdateProfilePayload, changePasswordSchema } from "./profile-me.schema";
import {
    ProfileData,
    UpdatedProfileData,
    changeMyPassword,
    emailExistsForAnotherProfile,
    getMyCourseAccess,
    getMyProfile,
    getProfileById,
    updateMyProfile,
    updateProfileById,
} from "./profile-me.service";

vi.mock("@/src/infra/data/prisma", () => ({
    prisma: {
        user: {
            findUnique: vi.fn(),
            findFirst: vi.fn(),
            update: vi.fn(),
        },
    },
}));

vi.mock("@/lib/cache", () => ({
    rememberCache: vi.fn(),
    invalidateCacheNamespace: vi.fn(),
}));

vi.mock("bcryptjs", () => ({
    default: {
        compare: vi.fn(),
        hash: vi.fn(),
    },
}));

vi.mock("@/src/infra/modules/courses/course-admin.service", () => ({
    listEnabledResourcesForUser: vi.fn(),
}));

describe("Profile Schema - changePasswordSchema", () => {
    it("deve validar um payload válido de alteração de senha", () => {
        const result = changePasswordSchema.safeParse({
            senhaAtual: "senhaAntiga123",
            novaSenha: "novaSenha123",
            confirmarSenha: "novaSenha123",
        });

        expect(result.success).toBe(true);
    });

    it("deve falhar quando confirmarSenha for diferente de novaSenha", () => {
        const result = changePasswordSchema.safeParse({
            senhaAtual: "senhaAntiga123",
            novaSenha: "novaSenha123",
            confirmarSenha: "outraSenha123",
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues[0]).toMatchObject({
                message: "As senhas não coincidem",
                path: ["confirmarSenha"],
            });
        }
    });

    it("deve falhar quando novaSenha for igual à senhaAtual", () => {
        const result = changePasswordSchema.safeParse({
            senhaAtual: "mesmaSenha123",
            novaSenha: "mesmaSenha123",
            confirmarSenha: "mesmaSenha123",
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues[0]).toMatchObject({
                message: "A nova senha deve ser diferente da atual",
                path: ["novaSenha"],
            });
        }
    });

    it("deve falhar quando novaSenha tiver menos de 6 caracteres", () => {
        const result = changePasswordSchema.safeParse({
            senhaAtual: "senhaAntiga123",
            novaSenha: "12345",
            confirmarSenha: "12345",
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues[0]).toMatchObject({
                message: "A nova senha deve ter no mínimo 6 caracteres",
                path: ["novaSenha"],
            });
        }
    });
});

describe("Profile Service", () => {
    const mockUserId = "user-123";

    const buildMockProfile = (overrides?: Partial<ProfileData>): ProfileData => ({
        id: mockUserId,
        fullName: "João Silva",
        email: "joao@teste.com",
        role: "VISITOR",
        avatarUrl: null,
        phone: "82999999999",
        birthDate: new Date("2000-01-01T00:00:00.000Z"),
        race: "NOT_DECLARED",
        education: "HIGH_SCHOOL_COMPLETE",
        ifalAffiliation: "NOT_STUDENT",
        disability: null,
        specialNeed: null,
        createdAt: new Date("2025-01-01T00:00:00.000Z"),
        ...overrides,
    });

    const buildMockUpdatedProfile = (overrides?: Partial<UpdatedProfileData>): UpdatedProfileData => ({
        id: mockUserId,
        fullName: "Maria Silva",
        email: "maria@teste.com",
        role: "VISITOR",
        avatarUrl: null,
        phone: "11999999999",
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        ...overrides,
    });

    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe("getProfileById", () => {
        it("deve retornar os dados de perfil dos mocks", async () => {
            const mockProfile = buildMockProfile();

            vi.mocked(rememberCache).mockImplementation(async (_namespace, _key, callback) => {
                return await callback();
            });

            vi.mocked(prisma.user.findUnique).mockResolvedValue(mockProfile as never);

            const result = await getProfileById(mockUserId);

            expect(rememberCache).toHaveBeenCalledWith("profile:me", mockUserId, expect.any(Function), 120);
            expect(prisma.user.findUnique).toHaveBeenCalledWith({
                where: { id: mockUserId },
                select: expect.any(Object),
            });
            expect(result).toEqual(mockProfile);
        });
    });

    describe("emailExistsForAnotherProfile", () => {
        const testEmail = "teste@tes.com";

        it("deve retornar TRUE se o email já estiver em uso por outro user", async () => {
            vi.mocked(prisma.user.findFirst).mockResolvedValue({ id: "outro-user-id" } as never);

            const result = await emailExistsForAnotherProfile(mockUserId, testEmail);

            expect(prisma.user.findFirst).toHaveBeenCalledWith({
                where: { email: testEmail, id: { not: mockUserId } },
                select: { id: true },
            });
            expect(result).toBe(true);
        });

        it("deve retornar FALSE se o email não estiver em uso por outro usuário", async () => {
            vi.mocked(prisma.user.findFirst).mockResolvedValue(null);

            const result = await emailExistsForAnotherProfile(mockUserId, testEmail);

            expect(result).toBe(false);
        });
    });

    describe("updateProfileById", () => {
        it("deve atualizar os dados do usuário convertendo e invalidando o cache", async () => {
            const payload: UpdateProfilePayload = {
                nomeCompleto: "Maria Silva",
                dataNascimento: "1990-01-01T00:00:00.000Z",
            };

            const mockUpdatedUser = buildMockUpdatedProfile();

            vi.mocked(prisma.user.update).mockResolvedValue(mockUpdatedUser as never);

            const result = await updateProfileById(mockUserId, payload);

            expect(prisma.user.update).toHaveBeenCalledWith({
                where: { id: mockUserId },
                data: {
                    fullName: "Maria Silva",
                    birthDate: new Date("1990-01-01T00:00:00.000Z"),
                },
                select: expect.any(Object),
            });
            expect(invalidateCacheNamespace).toHaveBeenCalledTimes(2);
            expect(invalidateCacheNamespace).toHaveBeenCalledWith("profile:me");
            expect(invalidateCacheNamespace).toHaveBeenCalledWith("users:list");

            expect(result).toEqual(mockUpdatedUser);
        });

        it("deve enviar apenas os campos definidos no payload para o banco (Partial Update)", async () => {
            const payload: UpdateProfilePayload = {
                telefone: "11999999999",
            };

            vi.mocked(prisma.user.update).mockResolvedValue(buildMockUpdatedProfile() as never);

            await updateProfileById(mockUserId, payload);

            expect(prisma.user.update).toHaveBeenCalledWith({
                where: { id: mockUserId },
                data: {
                    phone: "11999999999",
                },
                select: expect.any(Object),
            });
        });
    });

    describe("getMyProfile", () => {
        it("deve retornar o perfil quando encontrado", async () => {
            const mockProfile = buildMockProfile();
            vi.mocked(rememberCache).mockImplementation(async (_namespace, _key, callback) => {
                return await callback();
            });
            vi.mocked(prisma.user.findUnique).mockResolvedValue(mockProfile as never);

            const result = await getMyProfile(mockUserId);

            expect(result).toEqual(mockProfile);
        });

        it("deve lançar NotFoundError quando usuário não existir", async () => {
            vi.mocked(rememberCache).mockImplementation(async (_namespace, _key, callback) => {
                return await callback();
            });
            vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

            await expect(getMyProfile(mockUserId)).rejects.toThrow(NotFoundError);
        });
    });

    describe("updateMyProfile", () => {
        it("deve lançar ValidationError quando payload estiver vazio", async () => {
            await expect(updateMyProfile(mockUserId, {})).rejects.toThrow(ValidationError);
            expect(prisma.user.update).not.toHaveBeenCalled();
        });

        it("deve lançar ConflictError quando e-mail já estiver em uso por outro usuário", async () => {
            vi.mocked(prisma.user.findFirst).mockResolvedValue({ id: "outro-user" } as never);

            await expect(updateMyProfile(mockUserId, { email: "duplicado@teste.com" })).rejects.toThrow(ConflictError);
            expect(prisma.user.update).not.toHaveBeenCalled();
        });

        it("deve atualizar o perfil com sucesso quando payload for válido e e-mail único", async () => {
            const payload: UpdateProfilePayload = {
                nomeCompleto: "Novo Nome",
                email: "novo@teste.com",
            };
            const mockUpdated = buildMockUpdatedProfile({ fullName: "Novo Nome", email: "novo@teste.com" });

            vi.mocked(prisma.user.findFirst).mockResolvedValue(null);
            vi.mocked(prisma.user.update).mockResolvedValue(mockUpdated as never);

            const result = await updateMyProfile(mockUserId, payload);

            expect(prisma.user.findFirst).toHaveBeenCalledWith({
                where: { email: "novo@teste.com", id: { not: mockUserId } },
                select: { id: true },
            });
            expect(prisma.user.update).toHaveBeenCalledTimes(1);
            expect(result).toEqual(mockUpdated);
        });
    });

    describe("changeMyPassword", () => {
        const validPayload = {
            senhaAtual: "senhaAtual123",
            novaSenha: "novaSenha123",
            confirmarSenha: "novaSenha123",
        };

        it("deve lançar NotFoundError se usuário não existir", async () => {
            vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

            await expect(changeMyPassword(mockUserId, validPayload)).rejects.toThrow(NotFoundError);
            expect(bcrypt.compare).not.toHaveBeenCalled();
            expect(prisma.user.update).not.toHaveBeenCalled();
        });

        it("deve lançar ForbiddenError se senha atual estiver incorreta", async () => {
            vi.mocked(prisma.user.findUnique).mockResolvedValue({
                id: mockUserId,
                password: "hashed-password",
            } as never);
            vi.mocked(bcrypt.compare).mockResolvedValue(false as never);

            await expect(changeMyPassword(mockUserId, validPayload)).rejects.toThrow(ForbiddenError);
            expect(bcrypt.compare).toHaveBeenCalledWith("senhaAtual123", "hashed-password");
            expect(bcrypt.hash).not.toHaveBeenCalled();
            expect(prisma.user.update).not.toHaveBeenCalled();
        });

        it("deve fazer hash com SALT_ROUNDS = 12 e atualizar senha no Prisma em caso de sucesso", async () => {
            vi.mocked(prisma.user.findUnique).mockResolvedValue({
                id: mockUserId,
                password: "hashed-password",
            } as never);
            vi.mocked(bcrypt.compare).mockResolvedValue(true as never);
            vi.mocked(bcrypt.hash).mockResolvedValue("new-hashed-password" as never);
            vi.mocked(prisma.user.update).mockResolvedValue({ id: mockUserId } as never);

            const result = await changeMyPassword(mockUserId, validPayload);

            expect(bcrypt.compare).toHaveBeenCalledWith("senhaAtual123", "hashed-password");
            expect(bcrypt.hash).toHaveBeenCalledWith("novaSenha123", 12);
            expect(prisma.user.update).toHaveBeenCalledWith({
                where: { id: mockUserId },
                data: { password: "new-hashed-password" },
            });
            expect(result).toEqual({ message: "Senha alterada com sucesso" });
        });
    });

    describe("getMyCourseAccess", () => {
        it("deve mapear corretamente enabled e all com liberado true/false", async () => {
            const enabledResources: CourseResource[] = ["LESSONS", "GALLERY"];
            vi.mocked(listEnabledResourcesForUser).mockResolvedValue(enabledResources);

            const result = await getMyCourseAccess(mockUserId);

            expect(listEnabledResourcesForUser).toHaveBeenCalledWith(mockUserId);
            expect(result.enabled).toEqual(enabledResources);
            expect(result.all).toEqual(
                COURSE_RESOURCES.map((resource) => ({
                    recurso: resource,
                    liberado: enabledResources.includes(resource),
                }))
            );
            expect(result.all.find((entry) => entry.recurso === "LESSONS")?.liberado).toBe(true);
            expect(result.all.find((entry) => entry.recurso === "GALLERY")?.liberado).toBe(true);
            expect(result.all.find((entry) => entry.recurso === "BLOG")?.liberado).toBe(false);
        });
    });
});
