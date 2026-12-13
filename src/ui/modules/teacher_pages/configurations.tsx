"use client";

import { useMemo, useState } from "react";
import { ChangePasswordModal } from "@/src/ui/components/modals/professor/configuracoes/change-password-modal";
import { EditProfileModal } from "@/src/ui/components/modals/professor/configuracoes/edit-profile-modal";
import { EditSystemModal } from "@/src/ui/components/modals/professor/configuracoes/edit-system-modal";
import { Badge } from "@/src/ui/components/ui/badge";
import { Button } from "@/src/ui/components/ui/button";
import { Switch } from "@/src/ui/components/ui/switch";
import { useOverview } from "@/src/ui/modules/teacher_pages/queries/dashboard.queries";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, FolderOpen, GraduationCap, Lock, Settings, Shield, Users } from "lucide-react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";

type ModalType = "editProfile" | "editSystem" | "changePassword" | null;

type ProfileData = {
    id: string;
    nomeCompleto: string;
    email: string;
    role: string;
    avatarUrl: string | null;
};

function roleLabel(role: string): string {
    const map: Record<string, string> = {
        ADMIN: "Administrador do Sistema",
        PROFESSOR: "Professor",
        MONITOR: "Monitor",
        PESQUISADOR: "Pesquisador",
        VISITANTE: "Visitante",
    };
    return map[role] ?? role;
}

export default function Configuracoes() {
    const { data: session, status } = useSession();
    const { data: overview } = useOverview();

    const summaryCards = overview
        ? [
              {
                  title: "Total de alunos",
                  icon: Users,
                  value: overview.metrics.students.total,
                  bgColor: "bg-blue-100",
                  iconColor: "text-blue-700",
              },
              {
                  title: "Projetos Ativos",
                  icon: FolderOpen,
                  value: overview.metrics.activeProjects.total,
                  bgColor: "bg-green-100",
                  iconColor: "text-green-700",
              },
              {
                  title: "Professores",
                  icon: GraduationCap,
                  value: overview.metrics.professors.total,
                  bgColor: "bg-purple-100",
                  iconColor: "text-purple-700",
              },
          ]
        : [];

    const [activeModal, setActiveModal] = useState<ModalType>(null);
    const { data: profile = null, refetch: reloadProfile } = useQuery({
        queryKey: ["profile", "me"],
        queryFn: async () => {
            try {
                const response = await fetch("/api/profile/me", { cache: "no-store" });
                const body = (await response.json().catch(() => null)) as {
                    data?: ProfileData;
                    message?: string;
                } | null;

                if (!response.ok) {
                    toast.error(body?.message ?? "Falha ao carregar perfil");
                    return null;
                }

                return body?.data ?? null;
            } catch {
                toast.error("Erro de conexão ao carregar perfil");
                return null;
            }
        },
    });

    const firstLetter = useMemo(() => {
        const name = profile?.nomeCompleto?.trim();
        return name ? name.charAt(0).toUpperCase() : "U";
    }, [profile]);

    const handleModalChange = (open: boolean) => {
        if (!open) {
            setActiveModal(null);
        }
    };

    if (status === "loading") return null;

    if (!session || session.user.role !== "ADMIN") {
        return (
            <div className="flex flex-col items-center justify-center py-24 bg-white rounded-3xl border-2 border-dashed border-gray-100 text-center mx-6 mt-6">
                <div className="bg-red-50 p-6 rounded-full mb-4">
                    <AlertCircle size={48} className="text-red-400" />
                </div>
                <h3 className="text-xl font-bold text-gray-900">Acesso Restrito</h3>
                <p className="text-gray-500 mt-2 max-w-xs text-sm">
                    Esta página e suas funcionalidades são exclusivas para administradores do sistema.
                </p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-50 p-6">
            <div className="max-w-7xl mx-auto">
                <div className="bg-linear-to-r from-yellow-400 to-yellow-500 rounded-xl p-6 mb-6 shadow-md">
                    <div className="flex items-center justify-between flex-wrap gap-4">
                        <div className="flex items-center gap-4">
                            {profile?.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element -- avatar vem de URL externa arbitrária
                                <img
                                    src={profile.avatarUrl}
                                    alt={profile.nomeCompleto}
                                    className="w-16 h-16 rounded-full object-cover bg-black"
                                />
                            ) : (
                                <div className="w-16 h-16 bg-black rounded-full flex items-center justify-center">
                                    <span className="text-yellow-500 text-2xl font-bold">{firstLetter}</span>
                                </div>
                            )}
                            <div className="text-black">
                                <h2 className="text-xl font-bold">{profile?.nomeCompleto ?? "Usuário"}</h2>
                                <p className="text-sm opacity-90">{profile?.email ?? "-"}</p>
                                <p className="text-xs opacity-80 mt-0.5">{roleLabel(profile?.role ?? "")}</p>
                            </div>
                        </div>
                        <Button
                            className="bg-white text-black hover:cursor-pointer hover:bg-gray-50"
                            onClick={() => setActiveModal("editProfile")}
                        >
                            <Settings className="w-4 h-4" />
                            Editar Perfil
                        </Button>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                    {summaryCards.map((item) => {
                        const Icon = item.icon;
                        const iconColor = item.iconColor;
                        const value = item.value.toLocaleString("pt-BR");

                        return (
                            <div key={item.title} className="bg-white rounded-lg p-5 shadow-sm">
                                <div className="flex items-center gap-3">
                                    <div
                                        className={`w-10 h-10 ${item.bgColor} rounded-lg flex items-center justify-center`}
                                    >
                                        <Icon className={`w-5 h-5 ${iconColor}`} />
                                    </div>
                                    <div>
                                        <p className="text-sm text-gray-500">{item.title}</p>
                                        <p className="text-xl font-bold text-gray-900">{value}</p>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                    <div className="bg-white rounded-xl shadow-sm p-6">
                        <div className="flex items-center gap-3 mb-5">
                            <div className="w-9 h-9 bg-yellow-400 rounded-lg flex items-center justify-center">
                                <Settings className="w-5 h-5 text-black" />
                            </div>
                            <h3 className="font-bold text-gray-900">Sistema</h3>
                        </div>

                        <div className="space-y-3">
                            <div className="flex justify-between items-center py-3 border-b">
                                <div>
                                    <p className="text-xs text-gray-500 uppercase font-medium">Nome do Sistema</p>
                                    <p className="text-gray-900 font-medium mt-1">Sistema do Espaco 4.0</p>
                                </div>
                                <Button variant="ghost" size="sm" onClick={() => setActiveModal("editSystem")}>
                                    Editar
                                </Button>
                            </div>

                            <div className="flex justify-between items-center py-3 border-b">
                                <div>
                                    <p className="text-xs text-gray-500 uppercase font-medium">Instituição</p>
                                    <p className="text-gray-900 font-medium mt-1">
                                        Instituto Federal de Alagoas Campus Arapiraca
                                    </p>
                                </div>
                                <Button variant="ghost" size="sm" onClick={() => setActiveModal("editSystem")}>
                                    Editar
                                </Button>
                            </div>

                            <div className="flex justify-between items-center py-3 border-b">
                                <div>
                                    <p className="text-xs text-gray-500 uppercase font-medium">Versão</p>
                                    <p className="text-gray-900 font-medium mt-1">2.5.1</p>
                                </div>
                                <Badge>Atualizado</Badge>
                            </div>

                            <div className="flex justify-between items-center py-3">
                                <div>
                                    <p className="text-xs text-gray-500 uppercase font-medium">Modo Manutenção</p>
                                    <p className="text-sm text-gray-600 mt-1">Sistema disponível</p>
                                </div>
                                <Switch />
                            </div>
                        </div>
                    </div>

                    <div className="bg-white rounded-xl shadow-sm p-6">
                        <div className="flex items-center gap-3 mb-5">
                            <div className="w-9 h-9 bg-yellow-400 rounded-lg flex items-center justify-center">
                                <Shield className="w-5 h-5 text-black" />
                            </div>
                            <h3 className="font-bold text-gray-900">Segurança</h3>
                        </div>

                        <div className="space-y-3">
                            <div className="flex justify-between items-center py-3 border-b">
                                <div>
                                    <p className="text-xs text-gray-500 uppercase font-medium">Autenticação 2FA</p>
                                    <p className="text-sm text-gray-600 mt-1">Proteção adicional</p>
                                </div>
                                <Badge>
                                    <Lock className="w-3 h-3" />
                                    Ativado
                                </Badge>
                            </div>

                            <div className="flex justify-between items-center py-3 border-b">
                                <div>
                                    <p className="text-xs text-gray-500 uppercase font-medium">Última Alteração</p>
                                    <p className="text-gray-900 font-medium mt-1">15/01/2025</p>
                                </div>
                                <Button
                                    className="hover:cursor-pointer"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setActiveModal("changePassword")}
                                >
                                    Alterar Senha
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="flex gap-3 justify-end">
                    <Button variant="secondary" className="hover:cursor-pointer border">
                        Cancelar
                    </Button>
                    <Button className="bg-yellow-primary text-black hover:bg-yellow-secondary hover:cursor-pointer">
                        Salvar Alterações
                    </Button>
                </div>
            </div>

            <EditProfileModal
                isOpen={activeModal === "editProfile"}
                onOpenChange={handleModalChange}
                profile={profile}
                onSaved={() => void reloadProfile()}
                onClose={() => setActiveModal(null)}
            />

            <EditSystemModal
                isOpen={activeModal === "editSystem"}
                onOpenChange={handleModalChange}
                onClose={() => setActiveModal(null)}
            />

            <ChangePasswordModal
                isOpen={activeModal === "changePassword"}
                onOpenChange={handleModalChange}
                onClose={() => setActiveModal(null)}
            />
        </div>
    );
}
