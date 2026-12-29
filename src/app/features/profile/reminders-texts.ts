import type { ReminderSwitchKey } from "@app/core/preferences";

export const REMINDER_TEXTS = {
    title: "Recordatorios",
    note: "Los avisos llegan a tus notificaciones dentro de la app; no enviamos correos ni avisos al teléfono. Pueden tardar hasta una hora.",
    loading: "Cargando tus recordatorios",
    leadLabel: "Avisarme con anticipación",
    leadHint: "Se avisa cuando la fecha cae entre hoy y los días que elijas.",
    leadOption: (days: number) =>
        days === 0 ? "El mismo día" : days === 1 ? "1 día antes" : `${String(days)} días antes`,
    unknownLead: "—",
    loadError: "No pudimos cargar tus recordatorios.",
    retry: "Reintentar",
    saveError: "No pudimos guardar tus recordatorios.",
    switches: {
        cardCutOffReminders: { label: "Corte de tarjeta", hint: "Antes del día de corte de tus tarjetas." },
        cardPaymentReminders: {
            label: "Fecha límite de pago",
            hint: "Cuando todavía falta pagar el estado de tu tarjeta.",
        },
        installmentChargeReminders: {
            label: "Mensualidades",
            hint: "Solo tarjetas sin día de corte; las demás van en los avisos de corte y de fecha límite.",
        },
        recurringPaymentReminders: { label: "Pagos recurrentes", hint: "Antes de la próxima fecha sin confirmar." },
        debtReminders: { label: "Deudas", hint: "Deudas con fecha de vencimiento, por cobrar y por pagar." },
    } satisfies Record<ReminderSwitchKey, { label: string; hint: string }>,
} as const;
