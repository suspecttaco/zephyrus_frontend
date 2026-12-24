import { toApiError, type ApiError } from "@app/core/api";
import { RESEND_SECONDS, type EmailCooldown } from "./email-cooldown.service";

// Devuelve el error que la pantalla deba mostrar; el 202 y el 429 quedan resueltos en la espera.
export async function requestEmail(cooldown: EmailCooldown, send: () => Promise<unknown>): Promise<ApiError | null> {
    try {
        await send();
        cooldown.start(RESEND_SECONDS, "sent");
        return null;
    } catch (caught) {
        const error = toApiError(caught);
        if (error.status === 429) {
            cooldown.start(error.retryAfterSeconds ?? RESEND_SECONDS, "limited");
            return null;
        }
        return error;
    }
}
