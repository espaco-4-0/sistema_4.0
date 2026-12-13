import { invalidateCacheNamespace, rememberCache } from "@/lib/cache";
import { Prisma } from "@/src/generated/prisma/client";
import { prisma } from "@/src/infra/data/prisma";
import { listEnabledResourcesForUser } from "@/src/infra/modules/courses/course-admin.service";
import { COURSE_RESOURCES } from "@/src/infra/modules/courses/courses.schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/src/lib/errors/AppError";
import bcrypt from "bcryptjs";

import { ChangePasswordPayload, UpdateProfilePayload } from "./profile-me.schema";

const PROFILE_SELECT = {
    id: true,
    fullName: true,
    email: true,
    role: true,
    avatarUrl: true,
    phone: true,
    birthDate: true,
    race: true,
    education: true,
    ifalAffiliation: true,
    disability: true,
    specialNeed: true,
    createdAt: true,
} satisfies Prisma.UserSelect;

const UPDATED_PROFILE_SELECT = {
    id: true,
    fullName: true,
    email: true,
    role: true,
    avatarUrl: true,
    phone: true,
    updatedAt: true,
} satisfies Prisma.UserSelect;

export type ProfileData = Prisma.UserGetPayload<{ select: typeof PROFILE_SELECT }>;
export type UpdatedProfileData = Prisma.UserGetPayload<{ select: typeof UPDATED_PROFILE_SELECT }>;

export async function getProfileById(userId: string): Promise<ProfileData | null> {
    return rememberCache(
        "profile:me",
        userId,
        async () =>
            prisma.user.findUnique({
                where: { id: userId },
                select: PROFILE_SELECT,
            }),
        120
    );
}

export async function emailExistsForAnotherProfile(userId: string, email: string): Promise<boolean> {
    const existing = await prisma.user.findFirst({
        where: {
            email,
            id: { not: userId },
        },
        select: { id: true },
    });

    return !!existing;
}

export async function updateProfileById(userId: string, payload: UpdateProfilePayload): Promise<UpdatedProfileData> {
    const updated = await prisma.user.update({
        where: { id: userId },
        data: {
            ...(payload.nomeCompleto !== undefined ? { fullName: payload.nomeCompleto } : {}),
            ...(payload.email !== undefined ? { email: payload.email } : {}),
            ...(payload.avatarUrl !== undefined ? { avatarUrl: payload.avatarUrl } : {}),
            ...(payload.telefone !== undefined ? { phone: payload.telefone } : {}),
            ...(payload.dataNascimento !== undefined ? { birthDate: new Date(payload.dataNascimento) } : {}),
            ...(payload.raca !== undefined ? { race: payload.raca } : {}),
            ...(payload.educacao !== undefined ? { education: payload.educacao } : {}),
            ...(payload.ifalAfiliacao !== undefined ? { ifalAffiliation: payload.ifalAfiliacao } : {}),
            ...(payload.deficiencia !== undefined ? { disability: payload.deficiencia } : {}),
            ...(payload.necessidadeEspecial !== undefined ? { specialNeed: payload.necessidadeEspecial } : {}),
        },
        select: UPDATED_PROFILE_SELECT,
    });

    await invalidateCacheNamespace("profile:me");
    await invalidateCacheNamespace("users:list");

    return updated;
}

export async function getMyProfile(userId: string): Promise<ProfileData> {
    const profile = await getProfileById(userId);
    if (!profile) {
        throw new NotFoundError("Usuário", userId);
    }

    return profile;
}

export async function updateMyProfile(userId: string, payload: UpdateProfilePayload): Promise<UpdatedProfileData> {
    if (Object.keys(payload).length === 0) {
        throw new ValidationError("Nenhum campo para atualizar");
    }

    if (payload.email) {
        const existing = await emailExistsForAnotherProfile(userId, payload.email);
        if (existing) {
            throw new ConflictError("Email já cadastrado");
        }
    }

    return await updateProfileById(userId, payload);
}

export async function changeMyPassword(userId: string, payload: ChangePasswordPayload): Promise<{ message: string }> {
    const SALT_ROUNDS = 12;

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, password: true },
    });

    if (!user) {
        throw new NotFoundError("Usuário", userId);
    }

    const senhaConfere = await bcrypt.compare(payload.senhaAtual, user.password);
    if (!senhaConfere) {
        throw new ForbiddenError("Senha atual incorreta");
    }

    await prisma.user.update({
        where: { id: user.id },
        data: { password: await bcrypt.hash(payload.novaSenha, SALT_ROUNDS) },
    });

    return { message: "Senha alterada com sucesso" };
}

export async function getMyCourseAccess(userId: string) {
    const enabled = await listEnabledResourcesForUser(userId);
    const enabledSet = new Set<string>(enabled);

    return {
        enabled,
        all: COURSE_RESOURCES.map((resource) => ({
            recurso: resource,
            liberado: enabledSet.has(resource),
        })),
    };
}
