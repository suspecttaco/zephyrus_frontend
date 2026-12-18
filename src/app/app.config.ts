import { provideHttpClient, withInterceptors } from "@angular/common/http";
import {
    ErrorHandler,
    inject,
    provideAppInitializer,
    provideBrowserGlobalErrorListeners,
    provideZonelessChangeDetection,
    type ApplicationConfig,
} from "@angular/core";
import { provideRouter, withInMemoryScrolling } from "@angular/router";
import { routes } from "@app/app.routes";
import { errorInterceptor, GlobalErrorHandler } from "@app/core/api";
import { AuthService, authInterceptor, SESSION_LIFECYCLE } from "@app/core/auth";
import { PreferencesLifecycle } from "@app/core/preferences";
import { ThemeService } from "@app/core/theme";

export const appConfig: ApplicationConfig = {
    providers: [
        provideBrowserGlobalErrorListeners(),
        provideZonelessChangeDetection(),
        { provide: ErrorHandler, useClass: GlobalErrorHandler },
        provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: "enabled" })),
        provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
        { provide: SESSION_LIFECYCLE, multi: true, useExisting: PreferencesLifecycle },
        provideAppInitializer(() => {
            inject(ThemeService);
        }),
        provideAppInitializer(() => inject(AuthService).restore()),
    ],
};
