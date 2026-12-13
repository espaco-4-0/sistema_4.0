import { z } from "zod";

export const attendanceDaySchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Use AAAA-MM-DD"),
});

export const markAttendanceSchema = z.object({
    userId: z.string().min(1, "Aluno é obrigatório"),
    situation: z.enum(["pending", "confirmed", "absent"]),
});

export type MarkAttendanceInput = z.infer<typeof markAttendanceSchema>;
