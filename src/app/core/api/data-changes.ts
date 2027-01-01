import { HttpResponse, type HttpInterceptorFn } from "@angular/common/http";
import { signal } from "@angular/core";
import { tap } from "rxjs";

// No cambian ningún dato con tope ni gastan cupo.
const IGNORED = /\/auth\/|\/simular$|\/notificaciones\/|\/novedades\/vista$/;

const changes = signal(0);

// Avanza cada vez que termina una escritura, haya salido bien o no: un fallo también puede haber guardado.
export const dataChanges = changes.asReadonly();

export const dataChangesInterceptor: HttpInterceptorFn = (request, next) => {
    if (request.method === "GET" || IGNORED.test(request.url)) {
        return next(request);
    }
    const bump = () => {
        changes.update((value) => value + 1);
    };
    return next(request).pipe(
        tap({
            next: (event) => {
                if (event instanceof HttpResponse) {
                    bump();
                }
            },
            error: bump,
        }),
    );
};
