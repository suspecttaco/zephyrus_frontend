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
