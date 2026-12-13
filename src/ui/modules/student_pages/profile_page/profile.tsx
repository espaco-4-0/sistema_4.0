import { useEffect, useState } from "react";
import {
    DEFICIENCY_OPTIONS,
    profileRegisterSchema,
    type ProfileFormValues,
} from "@/src/ui/forms/schemas/course-registration-schema";
import { valibotResolver } from "@hookform/resolvers/valibot";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { ProfileForm } from "./profile-form/profile-form";

type ProfileApiData = {
    id: string;
    nomeCompleto: string;
    email: string;
    role: "ADMIN" | "PROFESSOR" | "MONITOR" | "PESQUISADOR" | "VISITANTE";
    avatarUrl: string | null;
    telefone: string;
    dataNascimento: string;
    raca: "BRANCA" | "PRETA" | "PARDA" | "AMARELA" | "INDIGENA" | "NAO_INFORMADA";
    educacao:
        | "FUNDAMENTAL_INCOMPLETO"
        | "FUNDAMENTAL_COMPLETO"
        | "MEDIO_CURSANDO"
        | "MEDIO_COMPLETO"
        | "SUPERIOR_CURSANDO"
        | "SUPERIOR_COMPLETO";
    ifalAfiliacao: "ALUNO" | "EX_ALUNO" | "NAO_ALUNO" | "SERVIDOR";
    deficiencia: string | null;
    necessidadeEspecial: string | null;
};

const initialProfileData: ProfileFormValues & { matricula: string } = {
    name: "",
    email: "",
    birthDate: new Date("2000-01-01"),
    race: "nao informada",
    phone: "",
    deficiency: "Nenhuma",
    deficiencyDetail: undefined,
    companionNeeded: undefined,
    companionDetail: undefined,
    education: "medio completo",
    affiliation: "nao-aluno",
    matricula: "-",
};

function mapRaceToForm(value: ProfileApiData["raca"]): ProfileFormValues["race"] {
    const map: Record<ProfileApiData["raca"], ProfileFormValues["race"]> = {
        BRANCA: "branca",
        PRETA: "preta",
        PARDA: "parda",
        AMARELA: "amarela",
        INDIGENA: "indigena",
        NAO_INFORMADA: "nao informada",
    };
    return map[value];
}

function mapEducationToForm(value: ProfileApiData["educacao"]): ProfileFormValues["education"] {
    const map: Record<ProfileApiData["educacao"], ProfileFormValues["education"]> = {
        FUNDAMENTAL_INCOMPLETO: "fundamental incompleto",
        FUNDAMENTAL_COMPLETO: "fundamental completo",
        MEDIO_CURSANDO: "medio cursando",
        MEDIO_COMPLETO: "medio completo",
        SUPERIOR_CURSANDO: "superior cursando",
        SUPERIOR_COMPLETO: "superior completo",
    };
    return map[value];
}

function mapAffiliationToForm(value: ProfileApiData["ifalAfiliacao"]): ProfileFormValues["affiliation"] {
    const map: Record<ProfileApiData["ifalAfiliacao"], ProfileFormValues["affiliation"]> = {
        ALUNO: "aluno",
        EX_ALUNO: "ex-aluno",
        NAO_ALUNO: "nao-aluno",
        SERVIDOR: "nao-aluno",
    };
    return map[value];
}

function mapDeficiencyToForm(value: string | null): ProfileFormValues["deficiency"] {
    if (value && (DEFICIENCY_OPTIONS as readonly string[]).includes(value)) {
        return value as ProfileFormValues["deficiency"];
    }

    return "Nenhuma";
}

function mapRoleToMatricula(role: ProfileApiData["role"]) {
    const map: Record<ProfileApiData["role"], string> = {
        ADMIN: "ADM",
        PROFESSOR: "PRO",
        MONITOR: "MON",
        PESQUISADOR: "PES",
        VISITANTE: "VIS",
    };
    return map[role];
}

function mapFormToRace(value: ProfileFormValues["race"]): ProfileApiData["raca"] {
    const map: Record<ProfileFormValues["race"], ProfileApiData["raca"]> = {
        branca: "BRANCA",
        preta: "PRETA",
        parda: "PARDA",
        amarela: "AMARELA",
        indigena: "INDIGENA",
        "nao informada": "NAO_INFORMADA",
    };
    return map[value];
}

function mapFormToEducation(value: ProfileFormValues["education"]): ProfileApiData["educacao"] {
    const map: Record<ProfileFormValues["education"], ProfileApiData["educacao"]> = {
        "fundamental incompleto": "FUNDAMENTAL_INCOMPLETO",
        "fundamental completo": "FUNDAMENTAL_COMPLETO",
        "medio cursando": "MEDIO_CURSANDO",
        "medio completo": "MEDIO_COMPLETO",
        "superior cursando": "SUPERIOR_CURSANDO",
        "superior completo": "SUPERIOR_COMPLETO",
    };
    return map[value];
}

function mapFormToAffiliation(value: ProfileFormValues["affiliation"]): ProfileApiData["ifalAfiliacao"] {
    const map: Record<ProfileFormValues["affiliation"], ProfileApiData["ifalAfiliacao"]> = {
        aluno: "ALUNO",
        "ex-aluno": "EX_ALUNO",
        "nao-aluno": "NAO_ALUNO",
    };
    return map[value];
}

export default function Profile() {
    const [isEditing, setIsEditing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [isBlur, setIsBlur] = useState(true);
    const [savedData, setSavedData] = useState<ProfileFormValues>(initialProfileData);
    const [matricula, setMatricula] = useState(initialProfileData.matricula);
    const [savedMatricula, setSavedMatricula] = useState(initialProfileData.matricula);

    const form = useForm<ProfileFormValues>({
        resolver: valibotResolver(profileRegisterSchema),
        mode: "onBlur",
        shouldFocusError: false,
        defaultValues: initialProfileData,
    });

    const {
        control,
        handleSubmit,
        reset,
        register,
        formState: { errors },
    } = form;

    // O formulário nasce com defaultValues completos, então os valores nunca são parciais.
    const formValues = useWatch({ control }) as ProfileFormValues;
    const deficiencyValue = formValues.deficiency;
    const isOtherDeficiency = deficiencyValue === "Outro";

    useEffect(() => {
        async function loadProfile() {
            try {
                const response = await fetch("/api/profile/me", { cache: "no-store" });
                const body = (await response.json().catch(() => null)) as {
                    data?: ProfileApiData;
                    message?: string;
                } | null;

                if (!response.ok || !body?.data) {
                    toast.error(body?.message ?? "Falha ao carregar perfil");
                    return;
                }

                const data = body.data;
                const mappedData: ProfileFormValues = {
                    ...initialProfileData,
                    name: data.nomeCompleto,
                    email: data.email,
                    birthDate: new Date(data.dataNascimento),
                    race: mapRaceToForm(data.raca),
                    phone: data.telefone.replaceAll(/\D/g, ""),
                    deficiency: mapDeficiencyToForm(data.deficiencia),
                    deficiencyDetail: data.deficiencia ?? undefined,
                    companionNeeded: data.necessidadeEspecial ?? undefined,
                    education: mapEducationToForm(data.educacao),
                    affiliation: mapAffiliationToForm(data.ifalAfiliacao),
                };

                setSavedData(mappedData);
                reset(mappedData);

                const generatedMatricula = `${mapRoleToMatricula(data.role)}-${data.id.slice(0, 6).toUpperCase()}`;
                setMatricula(generatedMatricula);
                setSavedMatricula(generatedMatricula);
            } catch {
                toast.error("Erro de conexão ao carregar perfil");
            }
        }

        loadProfile();
    }, [reset]);

    const handleCancel = () => {
        reset(savedData);
        setMatricula(savedMatricula);
        setIsEditing(false);
    };

    const handleSave = handleSubmit(async (data) => {
        setIsSaving(true);
        try {
            const payload = {
                nomeCompleto: data.name,
                email: data.email,
                telefone: data.phone,
                dataNascimento: data.birthDate.toISOString().slice(0, 10),
                raca: mapFormToRace(data.race),
                educacao: mapFormToEducation(data.education),
                ifalAfiliacao: mapFormToAffiliation(data.affiliation),
                deficiencia: data.deficiency === "Nenhuma" ? null : data.deficiency,
                necessidadeEspecial: data.companionNeeded?.trim() || null,
            };

            const response = await fetch("/api/profile/me", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            const body = (await response.json().catch(() => null)) as { message?: string } | null;

            if (!response.ok) {
                throw new Error(body?.message ?? "Não foi possível salvar");
            }

            setSavedData(data);
            setSavedMatricula(matricula);
            reset(data);
            setIsEditing(false);

            toast.success("Perfil atualizado com sucesso!", {
                description: "Suas informações foram salvas.",
            });
        } catch (err) {
            toast.error("Erro ao salvar", {
                description: err instanceof Error ? err.message : "Não foi possível salvar as alterações.",
            });
        } finally {
            setIsSaving(false);
        }
    });

    return (
        <ProfileForm
            isEditing={isEditing}
            isSaving={isSaving}
            isBlur={isBlur}
            formDataValues={formValues}
            matricula={matricula}
            control={control}
            register={register}
            errors={errors}
            onCancel={handleCancel}
            onSubmit={handleSave}
            onToggleBlur={() => setIsBlur((prev) => !prev)}
            onEdit={() => setIsEditing(true)}
            onMatriculaChange={setMatricula}
            isOtherDeficiency={isOtherDeficiency}
        />
    );
}
