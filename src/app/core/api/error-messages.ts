import { ApiError, type ApiErrorCode } from "./api-error";
import { limitRejection } from "./limit-messages";

export const ERROR_MESSAGES: Record<ApiErrorCode, string> = {
    invalid_request: "Revisa los datos e inténtalo de nuevo.",
    unauthorized: "Tu sesión no es válida o expiró. Inicia sesión de nuevo.",
    forbidden: "No tienes permiso para hacer esto.",
    not_found: "No encontramos lo que buscas.",
    method_not_allowed: "Esta acción no está disponible.",
    conflict: "La acción choca con el estado actual. Actualiza e inténtalo de nuevo.",
    payload_too_large: "La información enviada es demasiado grande.",
    unsupported_media_type: "El formato enviado no es compatible.",
    unprocessable_entity: "No pudimos procesar la solicitud. Revisa los datos.",
    internal_server_error: "Algo salió mal de nuestro lado. Inténtalo más tarde.",
    service_unavailable: "El servicio no está disponible por ahora. Inténtalo en un momento.",
    gateway_timeout: "La operación tardó demasiado. Inténtalo de nuevo.",
    too_many_requests: "Demasiados intentos. Espera un momento e inténtalo de nuevo.",
    insufficient_funds: "El saldo de la cuenta no alcanza para esta operación.",
    credit_limit_exceeded: "La operación supera el crédito disponible de la tarjeta.",
    invitation_not_available: "Esta invitación no está disponible. Pide una nueva.",
    limit_reached: "Llegaste a un límite de la aplicación.",
    write_quota_exceeded: "Llegaste al máximo de cambios de hoy y no se guardó nada. Vuelve a intentarlo más tarde.",
    network_error: "No hay conexión con el servidor. Revisa tu red.",
    unexpected_error: "Ocurrió un error inesperado.",
};

export function describeApiError(error: unknown): string {
    if (!(error instanceof ApiError)) {
        return ERROR_MESSAGES.unexpected_error;
    }
    const limited = limitRejection(error);
    if (limited !== null) {
        return limited;
    }
    if (error.code === "too_many_requests" && error.retryAfterSeconds !== null) {
        const unit = error.retryAfterSeconds === 1 ? "segundo" : "segundos";
        return `Demasiados intentos. Espera ${String(error.retryAfterSeconds)} ${unit} e inténtalo de nuevo.`;
    }
    return ERROR_MESSAGES[error.code];
}
