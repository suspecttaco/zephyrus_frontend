import type { UnsavedChangesTexts } from "@app/shared/guards/unsaved-changes.guard";

export const FEEDBACK_TEXTS = {
    title: "Enviar comentario",
    type: "Tipo",
    message: "Tu comentario",
    placeholder: "¿Qué pasó o qué te gustaría?",
    counter: (length: number) => `${String(length)} / 2000`,
    notice: "Lo leerá quien administra Zaldeo con tu nombre y correo. Junto a tu mensaje se envían la pantalla en la que estás, la versión de la app, tu navegador y el tamaño de la ventana. No incluyas contraseñas ni datos bancarios.",
    cancel: "Cancelar",
    send: "Enviar",
    sending: "Enviando…",
    limited: "Llegaste al límite de envíos. Tu texto se conserva; podrás enviarlo en",
    unknownResult:
        "No sabemos si tu comentario llegó. Tu texto se conserva; si lo envías otra vez puede quedar repetido.",
    sent: "Comentario enviado. Gracias.",
} as const;

export const FEEDBACK_DISCARD: UnsavedChangesTexts = {
    discardTitle: "¿Descartar el comentario?",
    discardMessage: "Lo que escribiste no se ha enviado.",
    discardConfirm: "Descartar",
    discardCancel: "Seguir escribiendo",
};
