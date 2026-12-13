import {
    DEFICIENCY_OPTIONS,
    affiliationIfalOptions,
    educationOptions,
    raceOptions,
    type ProfileFormValues,
} from "@/src/ui/forms/schemas/course-registration-schema";

export type FieldConfig = {
    label: string;
    name: keyof ProfileFormValues;
    placeholder: string;
    type?: "masked" | "select" | "date" | "email" | "number";
    mask?: string;
    unmask?: boolean;
    lazy?: boolean;
    options?: readonly string[];
    formatLabel?: (val: string) => string;
    onBlurTrigger?: boolean;
    valueAsNumber?: boolean;
    colSpan?: number;
};

export const fieldConfigs: Record<string, FieldConfig[]> = {
    personal: [
        { label: "Nome Completo", name: "name", placeholder: "Ex: João Silva Santos" },
        { label: "E-mail", name: "email", type: "email", placeholder: "Ex: joao@exemplo.com" },
        {
            label: "Data de Nascimento",
            name: "birthDate",
            type: "date",
            placeholder: "Selecione sua data de nascimento",
        },
        {
            label: "WhatsApp",
            name: "phone",
            type: "masked",
            mask: "(00) 00000-0000",
            unmask: true,
            placeholder: "(00) 00000-0000",
        },
        {
            label: "Raça",
            name: "race",
            type: "select",
            options: raceOptions,
            placeholder: "Selecione sua raça",
            formatLabel: formatOption,
        },
        {
            label: "Deficiência",
            name: "deficiency",
            type: "select",
            options: DEFICIENCY_OPTIONS,
            placeholder: "Selecione a deficiência",
            onBlurTrigger: true,
        },
    ],
    education: [
        {
            label: "Escolaridade",
            name: "education",
            type: "select",
            options: educationOptions,
            placeholder: "Selecione",
            formatLabel: formatOption,
        },
        {
            label: "Vínculo com o IFAL",
            name: "affiliation",
            type: "select",
            options: affiliationIfalOptions,
            placeholder: "Selecione",
            formatLabel: formatOption,
        },
    ],
};

function formatOption(val: string) {
    return val.charAt(0).toUpperCase() + val.slice(1).replace("Nao", "Não");
}
