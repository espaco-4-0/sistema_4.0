"use client";

import { useState } from "react";
import { AttendanceTable } from "@/src/ui/modules/teacher_pages/attendance_control";
import { useLessonsForDay } from "@/src/ui/modules/teacher_pages/queries/attendance.queries";
import { format } from "date-fns";
import { Search } from "lucide-react";

const fieldClass =
    "block w-full px-3 py-2 border border-gray-300 rounded-lg bg-white focus:ring-yellow-400 focus:border-yellow-400 sm:text-sm";

export default function ControlePresencaPage() {
    const [date, setDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
    const [selectedLessonId, setSelectedLessonId] = useState("");
    const [search, setSearch] = useState("");

    const { data: lessons = [], isLoading } = useLessonsForDay(date);

    // Se a aula escolhida sumiu da lista (outra data), cai para a primeira disponível.
    const lessonId = lessons.some((lesson) => lesson.id === selectedLessonId)
        ? selectedLessonId
        : (lessons[0]?.id ?? "");

    return (
        <div className="space-y-6">
            <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4 bg-white rounded-xl shadow-sm border border-gray-100">
                <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
                    Data da aula
                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={fieldClass} />
                </label>

                <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
                    Aula
                    <select
                        value={lessonId}
                        onChange={(e) => setSelectedLessonId(e.target.value)}
                        disabled={lessons.length === 0}
                        className={fieldClass}
                    >
                        {lessons.length === 0 && <option value="">Nenhuma aula nesta data</option>}
                        {lessons.map((lesson) => (
                            <option key={lesson.id} value={lesson.id}>
                                {format(new Date(lesson.startDate), "HH:mm")} · {lesson.courseTitle}
                                {lesson.title ? ` · ${lesson.title}` : ""}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
                    Buscar estudante
                    <div className="relative">
                        <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Nome do estudante"
                            className={`${fieldClass} pl-9`}
                        />
                    </div>
                </label>
            </div>

            {lessonId ? (
                <AttendanceTable key={lessonId} lessonId={lessonId} searchTerm={search} />
            ) : (
                <div className="bg-white rounded-xl border border-dashed border-gray-200 py-16 text-center text-sm text-gray-500">
                    {isLoading ? "Carregando aulas..." : "Não há aulas cadastradas para esta data."}
                </div>
            )}
        </div>
    );
}
