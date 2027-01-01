import { provideHttpClient, withInterceptors } from "@angular/common/http";
import {
    ErrorHandler,
    inject,
    provideAppInitializer,
    provideBrowserGlobalErrorListeners,
    provideZonelessChangeDetection,
    type ApplicationConfig,
} from "@angular/core";
import { provideRouter, withInMemoryScrolling, withNavigationErrorHandler, withRouterConfig } from "@angular/router";
import { routes } from "@app/app.routes";
import { dataChangesInterceptor, errorInterceptor, GlobalErrorHandler } from "@app/core/api";
import { AuthService, authInterceptor, SESSION_LIFECYCLE } from "@app/core/auth";
import { IdlePing, connectionInterceptor } from "@app/core/connection";
import { clearChunkReloadMark, reloadOnMissingChunk } from "@app/core/install/chunk-reload";
import { InstallService } from "@app/core/install/install.service";
import { registerServiceWorker } from "@app/core/install/register-service-worker";
import { ScrollRestoration } from "@app/core/scroll/scroll-restoration";
import { PreferencesLifecycle } from "@app/core/preferences";
import { NEWS_NOTICE_LOADER } from "@app/core/release-notes/news-notice-loader";
import { ThemeService } from "@app/core/theme";

export const API_INTERCEPTORS = [authInterceptor, connectionInterceptor, dataChangesInterceptor, errorInterceptor];

const loadNewsNotice = () =>
    Promise.all([
        import("@app/features/news/news-modal.routes"),
        import("@app/shared/modal/modal-route-host.component"),
        import("@app/features/news/news-notice-dialog.component"),
    ]);

export const appConfig: ApplicationConfig = {
    providers: [
        provideBrowserGlobalErrorListeners(),
        provideZonelessChangeDetection(),
        { provide: ErrorHandler, useClass: GlobalErrorHandler },
        provideRouter(
            routes,
            // El reinicio de scroll lo hace ScrollRestoration: el integrado también sube al inicio al abrir un modal.
            withInMemoryScrolling({ scrollPositionRestoration: "disabled" }),
            // Con Atrás sobre un modal con cambios la guarda cancela: «computed» devuelve el historial a su sitio en lugar de dejar una entrada de menos.
            withRouterConfig({ canceledNavigationResolution: "computed" }),
            withNavigationErrorHandler(reloadOnMissingChunk),
        ),
        provideHttpClient(withInterceptors(API_INTERCEPTORS)),
        { provide: SESSION_LIFECYCLE, multi: true, useExisting: PreferencesLifecycle },
        { provide: NEWS_NOTICE_LOADER, useValue: loadNewsNotice },
        provideAppInitializer(() => {
            inject(ThemeService);
        }),
        provideAppInitializer(() => {
            inject(ScrollRestoration).start();
        }),
        provideAppInitializer(() => {
            inject(IdlePing);
        }),
        // Desde el arranque: el navegador emite beforeinstallprompt una sola vez, antes de que exista el menú.
        provideAppInitializer(() => {
            inject(InstallService);
        }),
        provideAppInitializer(registerServiceWorker),
        provideAppInitializer(clearChunkReloadMark),
        // Sin devolver la promesa: con el servidor dormido la restauración tarda y la pantalla de espera debe pintarse.
        provideAppInitializer(() => {
            void inject(AuthService).restore();
        }),
    ],
};
