import {
    AttendanceSituation,
    getLessonRoster,
    getLessonsForDay,
    markStudentAttendance,
} from "@/src/infra/modules/professor/attendance.service";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { apiErrorMessage } from "./courses.queries";

export const attendanceKeys = {
    all: ["attendance"] as const,
    lessons: (date: string) => [...attendanceKeys.all, "lessons", date] as const,
    roster: (lessonId: string) => [...attendanceKeys.all, "roster", lessonId] as const,
};

export function useLessonsForDay(date: string) {
    return useQuery({
        queryKey: attendanceKeys.lessons(date),
        queryFn: () => getLessonsForDay(date),
        enabled: Boolean(date),
        staleTime: 60 * 1000,
    });
}

export function useLessonRoster(lessonId: string) {
    return useQuery({
        queryKey: attendanceKeys.roster(lessonId),
        queryFn: () => getLessonRoster(lessonId),
        enabled: Boolean(lessonId),
    });
}

export function useMarkAttendance(lessonId: string) {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ userId, situation }: { userId: string; situation: AttendanceSituation }) =>
            markStudentAttendance(lessonId, userId, situation),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: attendanceKeys.roster(lessonId) }),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível registrar a presença")),
    });
}
