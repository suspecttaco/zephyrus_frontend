import type { components } from "@app/core/api/generated/schema";
import { withoutModal } from "@app/shared/modal/without-modal";

export type Feedback = components["schemas"]["Feedback"];
export type FeedbackType = Feedback["type"];
export type FeedbackStatus = Feedback["status"];
export type FeedbackPage = components["schemas"]["FeedbackPage"];
export type SendFeedbackBody = components["schemas"]["SendFeedbackRequest"];

export const FEEDBACK_TYPE_LABELS = { BUG: "Problema", IDEA: "Idea", OTHER: "Otro" } as const satisfies Record<
    FeedbackType,
    string
>;
export const FEEDBACK_STATUS_LABELS = { NEW: "Nuevo", READ: "Leído", RESOLVED: "Resuelto" } as const satisfies Record<
    FeedbackStatus,
    string
>;

export const MESSAGE_MIN_LENGTH = 10;
export const MESSAGE_MAX_LENGTH = 2000;

export const MESSAGE_PROBLEMS = {
    required: "Escribe tu comentario.",
    short: "Escribe al menos 10 caracteres.",
    long: "Usa como máximo 2000 caracteres.",
    control: "Quita los caracteres que no se pueden imprimir.",
} as const;

const PAGE_PATTERN = /^\/[A-Za-z0-9/_.-]*$/;
const PAGE_MAX_LENGTH = 200;
const SCREEN_MAX = 10_000;

export function normalizeMessage(message: string): string {
    return message.replace(/\r\n/g, "\n").trim();
}

function hasControlCharacter(value: string): boolean {
    for (let index = 0; index < value.length; index += 1) {
        const code = value.charCodeAt(index);
        if (code !== 0x09 && code !== 0x0a && (code <= 0x1f || (code >= 0x7f && code <= 0x9f))) {
            return true;
        }
    }
    return false;
}

export function messageProblem(message: string): string | null {
    const text = normalizeMessage(message);
    if (text === "") {
        return MESSAGE_PROBLEMS.required;
    }
    if (text.length < MESSAGE_MIN_LENGTH) {
        return MESSAGE_PROBLEMS.short;
    }
    if (text.length > MESSAGE_MAX_LENGTH) {
        return MESSAGE_PROBLEMS.long;
    }
    return hasControlCharacter(text) ? MESSAGE_PROBLEMS.control : null;
}

// Sin query ni fragmento: pueden llevar tokens y el backend los rechaza.
export function pagePath(url: string): string | undefined {
    const path = withoutModal(url.split(/[?#]/, 1)[0] ?? "").replace(/;[^/]*/g, "");
    return path.length <= PAGE_MAX_LENGTH && PAGE_PATTERN.test(path) ? path : undefined;
}

export function screenSize(view: { innerWidth: number; innerHeight: number } | null): {
    screenWidth?: number;
    screenHeight?: number;
} {
    const pixels = (value: number | undefined) => {
        const rounded = Math.round(value ?? 0);
        return rounded >= 1 && rounded <= SCREEN_MAX ? rounded : undefined;
    };
    const width = pixels(view?.innerWidth);
    const height = pixels(view?.innerHeight);
    return {
        ...(width === undefined ? {} : { screenWidth: width }),
        ...(height === undefined ? {} : { screenHeight: height }),
    };
}
