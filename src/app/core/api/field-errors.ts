import { ApiError } from "./api-error";

export function fieldErrors(error: unknown): Record<string, string> {
    const result: Record<string, string> = {};
    if (error instanceof ApiError) {
        for (const { field, message } of error.details) {
            if (!Object.hasOwn(result, field)) {
                result[field] = message;
            }
        }
    }
    return result;
}

export function groupFieldErrors(error: unknown): Map<string, string[]> {
    const result = new Map<string, string[]>();
    if (error instanceof ApiError) {
        for (const { field, message } of error.details) {
            const messages = result.get(field);
            if (!messages) {
                result.set(field, [message]);
            } else if (!messages.includes(message)) {
                messages.push(message);
            }
        }
    }
    return result;
}
