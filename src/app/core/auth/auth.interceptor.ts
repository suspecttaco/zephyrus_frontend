import type { HttpInterceptorFn } from "@angular/common/http";
import { inject } from "@angular/core";
import { API_BASE_URL, ApiError } from "@app/core/api";
import { catchError, throwError } from "rxjs";
import { AuthService } from "./auth.service";

export const authInterceptor: HttpInterceptorFn = (req, next) => {
    const auth = inject(AuthService);
    const base = inject(API_BASE_URL);
    const token = auth.accessToken();
    const path = req.url.split(/[?#]/)[0] ?? req.url;
    const isCredentialsCall =
        req.method === "POST" && (path === `${base}/auth/login` || path === `${base}/auth/register`);
    const eligible =
        token !== null && req.url.startsWith(`${base}/`) && !isCredentialsCall && !req.headers.has("Authorization");
    const outgoing = eligible ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
    return next(outgoing).pipe(
        catchError((error: unknown) => {
            if (eligible && error instanceof ApiError && error.status === 401) {
                auth.handleUnauthorized(token);
            }
            return throwError(() => error);
        }),
    );
};
