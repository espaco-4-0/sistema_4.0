import { useMemo, useState } from "react";
import type { AttendanceStatus } from "@/src/infra/modules/professor/attendance.service";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/src/ui/components/ui/dropdown-menu";
import {
    AlertCircle,
    Check,
    ChevronLeft,
    ChevronRight,
    CircleCheckBig,
    CircleX,
    Clock,
    Filter,
    Users,
    X,
} from "lucide-react";
import { useSession } from "next-auth/react";

import { useLessonRoster, useMarkAttendance } from "./queries/attendance.queries";

const STAFF_ROLES = ["ADMIN", "PROFESSOR", "MONITOR"];
const ITEMS_PER_PAGE = 10;

const SUMMARY_STYLE = {
    blue: { background: "bg-blue-100", icon: "text-blue-700" },
    green: { background: "bg-green-100", icon: "text-green-700" },
    red: { background: "bg-red-100", icon: "text-red-700" },
    yellow: { background: "bg-yellow-100", icon: "text-yellow-700" },
} as const;

const STATUS_LABEL: Record<AttendanceStatus, string> = {
    present: "Presente",
    absent: "Ausente",
    pending: "Pendente",
};

const STATUS_STYLE: Record<AttendanceStatus, string> = {
    present: "bg-green-50 text-green-700 border-green-100",
    absent: "bg-red-50 text-red-700 border-red-100",
    pending: "bg-gray-50 text-gray-600 border-gray-100",
};

interface AttendanceTableProps {
    lessonId: string;
    searchTerm: string;
}

export function AttendanceTable({ lessonId, searchTerm }: Readonly<AttendanceTableProps>) {
    const { data: session, status } = useSession();
    const { data: students = [], isLoading } = useLessonRoster(lessonId);
    const markAttendance = useMarkAttendance(lessonId);
    const [currentPage, setCurrentPage] = useState(1);
    const [statusFilter, setStatusFilter] = useState("all");

    const summary = useMemo(
        () => [
            { title: "Total de Estudantes", value: students.length, icon: Users, color: "blue" as const },
            {
                title: "Presentes",
                value: students.filter((s) => s.status === "present").length,
                icon: CircleCheckBig,
                color: "green" as const,
            },
            {
                title: "Ausentes",
                value: students.filter((s) => s.status === "absent").length,
                icon: CircleX,
                color: "red" as const,
            },
            {
                title: "Pendentes",
                value: students.filter((s) => s.status === "pending").length,
                icon: Clock,
                color: "yellow" as const,
            },
        ],
        [students]
    );

    const filteredStudents = useMemo(() => {
        const safeSearch = searchTerm.toLowerCase();
        return students.filter(
            (student) =>
                student.name.toLowerCase().includes(safeSearch) &&
                (statusFilter === "all" || student.status === statusFilter)
        );
    }, [students, searchTerm, statusFilter]);

    const totalPages = Math.max(1, Math.ceil(filteredStudents.length / ITEMS_PER_PAGE));
    const page = Math.min(currentPage, totalPages);
    const startIndex = (page - 1) * ITEMS_PER_PAGE;
    const currentStudents = filteredStudents.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    if (status === "loading") return null;

    if (!session || !STAFF_ROLES.includes(session.user.role)) {
        return (
            <div className="flex flex-col items-center justify-center py-24 bg-white rounded-3xl border-2 border-dashed border-gray-100 text-center mx-6 mt-6">
                <div className="bg-red-50 p-6 rounded-full mb-4">
                    <AlertCircle size={48} className="text-red-400" />
                </div>
                <h3 className="text-xl font-bold text-gray-900">Acesso Restrito</h3>
                <p className="text-gray-500 mt-2 max-w-xs text-sm">
                    Esta página e suas funcionalidades são exclusivas da equipe do espaço.
                </p>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-8 py-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {summary.map((item) => {
                    const Icon = item.icon;

                    return (
                        <div
                            key={item.title}
                            className="bg-white rounded-xl p-6 border border-gray-100 border-b-4 border-b-transparent transition-all duration-300 hover:border-gray-200 hover:border-b-yellow-primary"
                        >
                            <div className="flex items-start justify-between">
                                <div>
                                    <p className="text-sm text-gray-600 mb-1">{item.title}</p>
                                    <h3 className="text-3xl font-bold text-gray-900">{item.value}</h3>
                                </div>
                                <div className={`${SUMMARY_STYLE[item.color].background} p-3 rounded-lg`}>
                                    <Icon className={`w-7 h-7 ${SUMMARY_STYLE[item.color].icon}`} />
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="p-4 flex justify-end bg-white rounded-xl shadow-sm border border-gray-100">
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition text-sm font-medium">
                            <Filter size={18} /> Filtros
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuLabel>Status de presença</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuRadioGroup
                            value={statusFilter}
                            onValueChange={(value) => {
                                setStatusFilter(value);
                                setCurrentPage(1);
                            }}
                        >
                            <DropdownMenuRadioItem value="all">Todos</DropdownMenuRadioItem>
                            <DropdownMenuRadioItem value="present">Presente</DropdownMenuRadioItem>
                            <DropdownMenuRadioItem value="absent">Ausente</DropdownMenuRadioItem>
                            <DropdownMenuRadioItem value="pending">Pendente</DropdownMenuRadioItem>
                        </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-gray-50 border-b border-gray-100">
                            <tr>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                    Estudante
                                </th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                    Status
                                </th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                    Horário
                                </th>
                                <th className="px-6 py-4 text-xs font-semibold text-gray-600 uppercase tracking-wider text-right">
                                    Ações
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {isLoading && (
                                <tr>
                                    <td colSpan={4} className="px-6 py-10 text-center text-sm text-gray-500">
                                        Carregando alunos...
                                    </td>
                                </tr>
                            )}
                            {!isLoading && currentStudents.length === 0 && (
                                <tr>
                                    <td colSpan={4} className="px-6 py-10 text-center text-sm text-gray-500">
                                        Nenhum aluno encontrado para esta aula.
                                    </td>
                                </tr>
                            )}
                            {currentStudents.map((student) => (
                                <tr key={student.userId} className="hover:bg-gray-50/50 transition-colors">
                                    <td className="px-6 py-4 text-sm font-medium text-gray-900">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-full bg-yellow-400 text-black text-xs font-semibold flex items-center justify-center">
                                                {student.name.charAt(0).toUpperCase()}
                                            </div>
                                            {student.name}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-sm">
                                        <span
                                            className={`px-3 py-1 rounded-full text-xs font-medium border ${STATUS_STYLE[student.status]}`}
                                        >
                                            {STATUS_LABEL[student.status]}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-600 font-mono">
                                        {student.checkInTime || "--:--"}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-right">
                                        <div className="flex justify-end gap-2">
                                            <button
                                                aria-label="Marcar presente"
                                                disabled={markAttendance.isPending}
                                                onClick={() =>
                                                    markAttendance.mutate({
                                                        userId: student.userId,
                                                        situation: "confirmed",
                                                    })
                                                }
                                                className="p-1.5 text-green-600 hover:bg-green-50 rounded-md transition-colors disabled:opacity-50"
                                            >
                                                <Check size={18} />
                                            </button>
                                            <button
                                                aria-label="Marcar ausente"
                                                disabled={markAttendance.isPending}
                                                onClick={() =>
                                                    markAttendance.mutate({
                                                        userId: student.userId,
                                                        situation: "absent",
                                                    })
                                                }
                                                className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors disabled:opacity-50"
                                            >
                                                <X size={18} />
                                            </button>
                                            <button
                                                aria-label="Voltar para pendente"
                                                disabled={markAttendance.isPending}
                                                onClick={() =>
                                                    markAttendance.mutate({
                                                        userId: student.userId,
                                                        situation: "pending",
                                                    })
                                                }
                                                className="p-1.5 text-gray-500 hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50"
                                            >
                                                <Clock size={18} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <div className="px-6 py-4 flex items-center justify-between border-t border-gray-100 bg-gray-50/50">
                    <p className="text-sm text-gray-600">
                        Mostrando{" "}
                        <span className="font-medium">{filteredStudents.length > 0 ? startIndex + 1 : 0}</span> a{" "}
                        <span className="font-medium">
                            {Math.min(startIndex + ITEMS_PER_PAGE, filteredStudents.length)}
                        </span>{" "}
                        de <span className="font-medium">{filteredStudents.length}</span> alunos
                    </p>
                    <div className="flex gap-2">
                        <button
                            onClick={() => setCurrentPage(Math.max(1, page - 1))}
                            disabled={page === 1}
                            className="p-2 border border-gray-300 rounded-lg bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition"
                        >
                            <ChevronLeft size={18} />
                        </button>
                        <div className="flex items-center px-4 text-sm font-medium text-gray-700">
                            Página {page} de {totalPages}
                        </div>
                        <button
                            onClick={() => setCurrentPage(Math.min(totalPages, page + 1))}
                            disabled={page === totalPages}
                            className="p-2 border border-gray-300 rounded-lg bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition"
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
