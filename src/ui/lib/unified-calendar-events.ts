import type { CalendarEvent, VisitRequest } from "@/src/ui/lib/visit-types";

export function requestToCalendarEvent(request: VisitRequest): CalendarEvent | null {
    if (request.status === "negado") return null;

    const [startHour, startMinute] = request.horaInicio.split(":").map(Number);
    const [endHour, endMinute] = request.horaFim.split(":").map(Number);

    const baseDate = new Date(`${request.data}T00:00:00`);
    const start = new Date(baseDate);
    start.setHours(startHour ?? 0, startMinute ?? 0, 0, 0);

    const end = new Date(baseDate);
    end.setHours(endHour ?? 0, endMinute ?? 0, 0, 0);

    if (end <= start) {
        end.setHours((endHour ?? 0) + 1, endMinute ?? 0, 0, 0);
    }

    return {
        id: request.id,
        title: `Visita: ${request.instituicao}`,
        start,
        end,
        type: request.status === "aprovado" ? "aprovado" : "agendado",
        description: request.mensagem || "Solicitação de visita.",
        time: `${request.horaInicio} - ${request.horaFim}`,
        local: "Espaço 4.0",
        professor: request.responsavel,
        whatsapp: request.whatsapp,
        quantidade: String(request.quantidade),
    };
}

export function mapRequestsToEvents(requests: VisitRequest[]): CalendarEvent[] {
    return requests.map(requestToCalendarEvent).filter((event): event is CalendarEvent => event !== null);
}

export function buildUnifiedCalendarEvents(requests: VisitRequest[]): CalendarEvent[] {
    return mapRequestsToEvents(requests);
}
