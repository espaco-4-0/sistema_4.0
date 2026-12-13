import api from "@/lib/axios";

export type AttendanceStatus = "present" | "absent" | "pending";
export type AttendanceSituation = "pending" | "confirmed" | "absent";

export interface AttendanceLesson {
    id: string;
    title: string | null;
    startDate: string;
    durationMin: number;
    courseId: string;
    courseTitle: string;
    locationName: string | null;
}

export interface AttendanceStudent {
    userId: string;
    name: string;
    status: AttendanceStatus;
    checkInTime: string | null;
}

export async function getLessonsForDay(date: string): Promise<AttendanceLesson[]> {
    const { data } = await api.get("/api/attendance/lessons", { params: { date } });
    return data.data;
}

export async function getLessonRoster(lessonId: string): Promise<AttendanceStudent[]> {
    const { data } = await api.get(`/api/attendance/lessons/${lessonId}`);
    return data.data;
}

export async function markStudentAttendance(lessonId: string, userId: string, situation: AttendanceSituation) {
    const { data } = await api.patch(`/api/attendance/lessons/${lessonId}`, { userId, situation });
    return data.data;
}
