import { invalidateCacheNamespace } from "@/lib/cache";
import { Prisma, User } from "@/src/generated/prisma/client";
import { prisma } from "@/src/infra/data/prisma";
import { ConflictError, NotFoundError, ValidationError } from "@/src/lib/errors/AppError";
import bcrypt from "bcryptjs";

import { PatchUserPayload } from "./user-id.schema";

const SALT_ROUNDS = 12;

const USER_UPDATE_SELECT = {
    id: true,
    fullName: true,
    email: true,
    role: true,
    isActive: true,
    updatedAt: true,
} satisfies Prisma.UserSelect;

export async function getUserById(id: string): Promise<User | null> {
    return prisma.user.findUnique({
        where: { id },
    });
}

export type UpdatedUser = Prisma.UserGetPayload<{ select: typeof USER_UPDATE_SELECT }>;

export function isPrismaNotFoundError(err: unknown): boolean {
    return typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "P2025";
}

export async function emailExistsForAnotherUser(id: string, email: string): Promise<boolean> {
    const existingByEmail = await prisma.user.findFirst({
        where: {
            email,
            id: { not: id },
        },
        select: { id: true },
    });

    return !!existingByEmail;
}

export async function updateUserById(id: string, data: PatchUserPayload): Promise<UpdatedUser> {
    if (!id || typeof id !== "string") {
        throw new ValidationError("ID inválido");
    }

    if (data.email) {
        const emailEmUso = await emailExistsForAnotherUser(id, data.email);
        if (emailEmUso) {
            throw new ConflictError("Email já cadastrado");
        }
    }

    const hashedPassword = data.senha ? await bcrypt.hash(data.senha, SALT_ROUNDS) : undefined;

    try {
        const updated = await prisma.user.update({
            where: { id },
            data: {
                fullName: data.nomeCompleto,
                email: data.email,
                password: hashedPassword,
                phone: data.telefone,
                role: data.role,
                isActive: data.ativo,
                avatarUrl: data.avatarUrl,
                disability: data.deficiencia,
                specialNeed: data.necessidadeEspecial,
            },
            select: USER_UPDATE_SELECT,
        });

        await invalidateCacheNamespace("users:list");
        await invalidateCacheNamespace("profile:me");

        return updated;
    } catch (err) {
        if (isPrismaNotFoundError(err)) {
            throw new NotFoundError("Usuário", id);
        }

        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            throw new ConflictError("Email já cadastrado");
        }

        throw err;
    }
}
