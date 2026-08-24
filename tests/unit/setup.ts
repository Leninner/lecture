// Dexie necesita un IndexedDB de verdad; en Node no hay ninguno. `auto` deja
// los globales (`indexedDB`, `IDBKeyRange`, …) en su sitio antes de que
// `src/lib/db.ts` construya la base.
import 'fake-indexeddb/auto'
