import type { Feedback, FeedbackPage } from "@app/core/feedback";

export function feedback(patch: Partial<Feedback> = {}): Feedback {
    return {
        id: "33333333-3333-4333-8333-333333333301",
        type: "BUG",
        message: "El total del mes no coincide.",
        page: "/reportes",
        appVersion: "1.3.0",
        userAgent: "Mozilla/5.0 (Android 15) Chrome/140",
        screenWidth: 412,
        screenHeight: 915,
        status: "NEW",
        createdAt: "2026-12-16T15:30:00.000Z",
        statusChangedAt: null,
        author: { id: "11111111-1111-4111-8111-111111111103", name: "Luis Prueba", email: "luis@example.com" },
        ...patch,
    };
}

export function feedbackPage(data: Feedback[], patch: Partial<FeedbackPage> = {}): FeedbackPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: data.length === 0 ? 0 : 1, ...patch };
}
