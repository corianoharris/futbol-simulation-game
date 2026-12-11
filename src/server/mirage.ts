import { createServer } from 'miragejs';
import { DOM_SQUAD, FLBK_SQUAD } from '../utils/squads';
import { SQUAD_SIZE } from '../utils/gameUtils';

type MirageServer = ReturnType<typeof createServer>;
const holder = globalThis as typeof globalThis & { __mirageServer?: MirageServer };

/**
 * Starts the mock API in the browser. Hot reloads in dev re-run this module, so any server left over
 * from the previous version is shut down first (otherwise Pretender warns about a second instance).
 */
export const initializeMirageServer = () => {
    if (typeof window === 'undefined') return;
    holder.__mirageServer?.shutdown();
    holder.__mirageServer = createServer({
        routes() {
            this.get("/api/players", () => [FLBK_SQUAD, DOM_SQUAD].flatMap(squad => squad.slice(0, SQUAD_SIZE).map(p => p.name)));
        },
    });
};
