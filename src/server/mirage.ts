import { createServer } from 'miragejs';

const flbkRoster = [
    // Starting XI in formation order (4-1-2-1-2 diamond); shirt number = position + 1
    'Casillas',          // #1 GK
    'Robben',            // #2 RB
    'Zidane',            // #3 RCB
    'Mike Foisy',        // #4 LCB
    'Ronaldinho',        // #5 LB
    'Coriano Harris',    // #6 DM (defensive centre mid)
    'Pelé',              // #7 RCM
    'Beckham',           // #8 LCM
    'Figo',              // #9 ST
    'Messi',             // #10 CAM (attacking centre mid)
    'Ribéry',            // #11 ST
    'Özil',              // Bench
    'Sneijder',
    'Xavi',
    'Iniesta',
    'Villa',
    'Torres',
    'Drogba',
    'Lampard',
    'Gerrard',
    'Scholes',
    'Giggs',
    'Henry',
    'Cantona',
    'Bale',
    'Ibrahimović',
];

const domRoster = [
    'Buffon',          // GK — index 26
    'Cristiano Ronaldo',
    'Neymar',
    'Mbappé',
    'De Bruyne',
    'Modrić',
    'Benzema',
    'Lewandowski',
    'Salah',
    'Ramos',
    'Pirlo',
    'Totti',
    'Del Piero',
    'Shevchenko',
    'Kaká',
    'Rivaldo',
    'Ronaldo',
    'Maradona',
    'Cruyff',
    'Eusébio',
    'Di Stéfano',
    'Platini',
    'Suárez',
    'Higuaín',
    'Agüero',
    'Raúl',
];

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
            this.get("/api/players", () => [...flbkRoster, ...domRoster]);
        },
    });
};
