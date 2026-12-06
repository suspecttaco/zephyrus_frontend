import { Injectable, type ErrorHandler } from "@angular/core";
import { ApiError } from "./api-error";

@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
    handleError(error: unknown): void {
        if (error instanceof ApiError) {
            console.error(
                `${error.name}: code=${error.code} status=${String(error.status)} requestId=${error.requestId ?? "-"}`,
            );
            return;
        }
        console.error(error);
    }
}
