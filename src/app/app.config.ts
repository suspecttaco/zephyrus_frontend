import { provideHttpClient, withInterceptors } from "@angular/common/http";
import {
    ErrorHandler,
    inject,
    provideAppInitializer,
    provideBrowserGlobalErrorListeners,
    provideZonelessChangeDetection,
    type ApplicationConfig,
} from "@angular/core";
import { provideRouter } from "@angular/router";
import { routes } from "@app/app.routes";
import { errorInterceptor, GlobalErrorHandler } from "@app/core/api";
import { AuthService, authInterceptor } from "@app/core/auth";

export const appConfig: ApplicationConfig = {
    providers: [
        provideBrowserGlobalErrorListeners(),
        provideZonelessChangeDetection(),
        { provide: ErrorHandler, useClass: GlobalErrorHandler },
        provideRouter(routes),
        provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
        provideAppInitializer(() => inject(AuthService).restore()),
    ],
};
