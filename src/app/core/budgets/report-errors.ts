import { ApiError } from "@app/core/api";

export const REPORT_ERROR_TEXTS = {
    tooLarge: "Hay demasiados datos para este periodo. Elige un periodo más corto.",
    invalidPeriod: "Ese periodo no es válido.",
    busy: "El servidor está ocupado. Inténtalo de nuevo en unos segundos.",
    busyAfter: (seconds: number) =>
        `El servidor está ocupado. Inténtalo de nuevo en ${String(seconds)} ${seconds === 1 ? "segundo" : "segundos"}.`,
    timeout: "El informe tardó demasiado. Inténtalo con un periodo más corto.",
    access: "No tienes acceso a este hogar.",
    generic: "No pudimos cargar esta información.",
} as const;

export interface ErrorText {
    title?: string;
    message: string;
    retryable?: boolean;
}

// Se decide por estado y código, nunca por el texto que escribe el servidor.
export function reportErrorText(error: unknown): ErrorText | null {
    if (!(error instanceof ApiError)) {
        return null;
    }
    switch (error.status) {
        case 422:
            return { message: REPORT_ERROR_TEXTS.tooLarge, retryable: false };
        case 400:
            return { message: REPORT_ERROR_TEXTS.invalidPeriod, retryable: false };
        case 403:
            return { message: REPORT_ERROR_TEXTS.access, retryable: false };
        case 503:
            return {
                message:
                    error.retryAfterSeconds === null
                        ? REPORT_ERROR_TEXTS.busy
                        : REPORT_ERROR_TEXTS.busyAfter(error.retryAfterSeconds),
            };
        case 504:
            return { message: REPORT_ERROR_TEXTS.timeout };
        default:
            return null;
    }
}
