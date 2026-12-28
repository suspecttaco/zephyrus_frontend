import { HttpContextToken, type HttpInterceptorFn } from "@angular/common/http";
import { inject } from "@angular/core";
import { API_BASE_URL, ApiError } from "@app/core/api";
import { catchError, from, switchMap, throwError } from "rxjs";
import { AuthService } from "./auth.service";

const RETRIED = new HttpContextToken<boolean>(() => false);
const SESSION_PATHS = ["/auth/login", "/auth/register", "/auth/refresh-token", "/auth/refresh-token/revoke"];
const PUBLIC_PATHS = new Set([
    ...SESSION_PATHS,
    "/auth/email-verification/confirm",
    "/auth/password-recovery",
    "/auth/password-recovery/confirm",
    "/auth/email-change/confirm",
    "/auth/email-change/cancel",
]);
const CREDENTIALED_PATHS = new Set([...SESSION_PATHS, "/auth/logout", "/auth/password"]);

export const authInterceptor: HttpInterceptorFn = (req, next) => {
    const auth = inject(AuthService);
    const base = inject(API_BASE_URL);
    const token = auth.accessToken();
    const path = req.url.split(/[?#]/)[0] ?? req.url;
    const inApi = req.url.startsWith(`${base}/`);
    const relative = inApi ? path.slice(base.length) : "";
    const isPost = req.method === "POST";
    const eligible =
        token !== null &&
        inApi &&
        !(isPost && PUBLIC_PATHS.has(relative)) &&
        !req.headers.has("Authorization") &&
        !req.context.get(RETRIED);
    const credentialed = inApi && isPost && CREDENTIALED_PATHS.has(relative);
    const outgoing =
        eligible || credentialed
            ? req.clone({
                  ...(eligible ? { setHeaders: { Authorization: `Bearer ${token}` } } : {}),
                  ...(credentialed ? { withCredentials: true } : {}),
              })
            : req;
    return next(outgoing).pipe(
        catchError((error: unknown) => {
            if (!(eligible && error instanceof ApiError && error.status === 401)) {
                return throwError(() => error);
            }
            return from(auth.handleUnauthorized(token)).pipe(
                switchMap((resolution) => {
                    if (resolution.kind !== "token") {
                        return throwError(() => (resolution.kind === "failed" ? resolution.error : error));
                    }
                    const retry = req.clone({
                        setHeaders: { Authorization: `Bearer ${resolution.token}` },
                        context: req.context.set(RETRIED, true),
                    });
                    return next(retry).pipe(
                        catchError((second: unknown) => {
                            if (second instanceof ApiError && second.status === 401) {
                                auth.expire();
                            }
                            return throwError(() => second);
                        }),
                    );
                }),
            );
        }),
    );
};
