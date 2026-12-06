import { provideHttpClient, withInterceptors } from "@angular/common/http";
import {
    ErrorHandler,
    provideBrowserGlobalErrorListeners,
    provideZonelessChangeDetection,
    type ApplicationConfig,
} from "@angular/core";
import { provideRouter } from "@angular/router";
import { routes } from "@app/app.routes";
import { errorInterceptor, GlobalErrorHandler } from "@app/core/api";

export const appConfig: ApplicationConfig = {
    providers: [
        provideBrowserGlobalErrorListeners(),
        provideZonelessChangeDetection(),
        { provide: ErrorHandler, useClass: GlobalErrorHandler },
        provideRouter(routes),
        provideHttpClient(withInterceptors([errorInterceptor])),
    ],
};
