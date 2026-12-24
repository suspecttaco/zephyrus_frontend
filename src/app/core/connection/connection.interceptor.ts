import { HttpContextToken, HttpResponse, type HttpInterceptorFn } from "@angular/common/http";
import { inject } from "@angular/core";
import { API_BASE_URL, ApiError } from "@app/core/api";
import { finalize, tap } from "rxjs";
import { classifyFailure } from "./connection-model";
import { ConnectionMonitor } from "./connection-monitor.service";

export const CONNECTION_PROBE = new HttpContextToken<boolean>(() => false);

export const connectionInterceptor: HttpInterceptorFn = (req, next) => {
    if (!req.url.startsWith(`${inject(API_BASE_URL)}/`) || req.context.get(CONNECTION_PROBE)) {
        return next(req);
    }
    const monitor = inject(ConnectionMonitor);
    const settled = monitor.watchSlow();
    return next(req).pipe(
        tap({
            next: (event) => {
                if (event instanceof HttpResponse) {
                    monitor.report({ kind: "alive" });
                }
            },
            error: (error: unknown) => {
                if (!(error instanceof ApiError)) {
                    return;
                }
                const failure = classifyFailure(error);
                if (failure !== "ignore") {
                    monitor.report({ kind: failure });
                } else if (error.status > 0) {
                    monitor.report({ kind: "alive" });
                }
            },
        }),
        finalize(settled),
    );
};
