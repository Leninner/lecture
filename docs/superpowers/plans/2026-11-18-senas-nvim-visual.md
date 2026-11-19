# Señas LSEC × nvim — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 8 letras LSEC fieles a nvim (J K D U W B V M), motor de reconocimiento robusto (rasgos 3D + kNN con margen + votación + trazo de la J), modo visual y diagnóstico.

**Architecture:** Rasgos puros en `src/lib/gestures/features.ts`; clasificador y motor de disparo en `signs.ts`; autómata del modo visual puro en `src/lib/gestures/visual.ts` y su lado DOM en `src/features/reader/visualSelect.ts`; la UI (bienvenida, chuleta, indicador) consume `SIGNS`.

**Tech Stack:** React 19, Zustand, MediaPipe Tasks Vision (HandLandmarker), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-18-senas-nvim-visual-design.md`

## Global Constraints

- Todo local; sin dependencias nuevas.
- Ante la duda, no disparar nada.
- Letras: `j k d u w b v m` + `rest`. F desaparece.
- Ilustraciones solo del Glosario Básico de LSEC (pág. 22), con crédito.
- Sin commits (preferencia del usuario).

## Review Focus

- Mano girada o lejos de la cámara: la misma letra debe reconocerse (test de invariancia en Task 1).
- Mano moviéndose rápido con forma de letra quieta: no dispara (test en Task 2).
- U frente a V (dos dedos juntos/abiertos): el margen evita disparos dudosos (test en Task 2).
- Ejemplos viejos de 40 números guardados: se descartan y se pide regrabar (test en Task 3).
- V sobre zona sin texto (PDF escaneado): no entra en visual y avisa (test en Task 4).

---

### Task 1: Rasgos de la mano

**Files:** Create `src/lib/gestures/features.ts`; Modify `src/lib/gestures/tracker.ts` (pasar `world`); Test `tests/unit/features.test.ts`

**Interfaces:**
- Produces: `interface HandSample { points: Point[]; world: Point[] }`; `featuresOf(s: HandSample): number[]` (longitud fija `FEATURE_LENGTH`); `GROUPS: ReadonlyArray<{ from: number; to: number; weight: number }>`; `class Trail { push(t: number, s: HandSample): void; motion(): number[]; speed(): number; reset(): void }`.
- Tracker: `onFrame(t, points: Point[] | null, world: Point[] | null)`.

- [ ] Tests: invariancia a traslación/escala/giro de ±8° (distancia de rasgos < 0.15); U vs V separan en el grupo de separaciones; `Trail.motion()` de un trazo en J ≠ de quieto; `speed()` alta en movimiento.
- [ ] Implementar: marco propio de la mano (eje muñeca→corazón, normal de la palma con base índice/meñique) sobre `world`; 15 ángulos de flexión; 4 separaciones entre puntas + 4 pulgar→punta en tamaños de mano; normal de la palma (3 valores). Movimiento: punta del meñique en los últimos 600 ms remuestreada a 8 puntos relativa al inicio, en tamaños de mano.

### Task 2: Clasificador y disparo

**Files:** Modify `src/lib/gestures/signs.ts`; Test `tests/unit/gestures.test.ts`

**Interfaces:**
- Consumes: `featuresOf`, `GROUPS`, `Trail`.
- Produces: `SignLabel = 'j'|'k'|'d'|'u'|'w'|'b'|'v'|'m'`; `SIGNS[l] = { vim, action, visualAction?, trigger, moving? }`; `SignClassifier(samples, opts?)` con `classify(f, motion?, speed?): { label: Label | null; margin: number; distance: number }`; `augment(v): number[][]`; `Vote` (ventana 5, mayoría ≥3); `SignEngine` igual que hoy pero alimentado por `Vote`.

- [ ] Tests: reconoce cada letra sintética; rechaza margen < 1.25; letra quieta con `speed` > umbral → null; J solo con trazo; `Vote` ignora un fotograma suelto; disparos: W/B/J/K repiten, D/U/V una vez, M mantener.
- [ ] Implementar k=7 ponderado por grupo; radio = p90 de vecinos intra-clase × 3; aumentación ×4 (escala ±10 %, giro ±8°, ruido).

### Task 3: Store y bienvenida para 8 letras + dos tomas

**Files:** Modify `src/store/gestures.ts`, `src/features/signs/SignOnboarding.tsx`, `src/features/signs/SignHelp.tsx`, `src/features/settings/GestureSettings.tsx`, `public/signs/*.webp`, `vite.config.ts`

- [ ] `sanitizeSigns` acepta solo vectores de `FEATURE_LENGTH` (+ movimiento para `j`); el formato viejo se descarta (test).
- [ ] Grabación: dos tomas por letra («cerca», «lejos»), `MIN_SAMPLES` = 30 en total.
- [ ] Diagnóstico: la práctica registra `pedida → vista`; al final, lista de confusiones con «Regrabar» por letra.
- [ ] Ilustraciones D U W V recortadas del glosario; quitar F.

### Task 4: Modo visual

**Files:** Create `src/lib/gestures/visual.ts` (autómata puro), `src/features/reader/visualSelect.ts` (DOM); Modify `useHandGestures.ts`, `GestureHud.tsx`, `SignHelp.tsx`; Test `tests/unit/visual.test.ts`

**Interfaces:**
- `visual.ts`: `type Mode = 'normal' | 'visual'`; `route(mode, key): { mode: Mode; action: 'scroll'|'page'|'enter'|'cancel'|'word'|'line'|'mark'|'none'; dir?: 1|-1 }`.
- `visualSelect.ts`: `startVisual(x, y): boolean`, `moveWord(dir)`, `moveLine(dir)`, `markVisual(): Promise<boolean>`, `cancelVisual()`.

- [ ] Tests del autómata con la tabla del spec.
- [ ] DOM: ancla/cabeza como `Grip`, `spanOf` → selección nativa; W/B con `wordAt` cruzando trozos y páginas; J/K por `rowsOf`; seguir la cabeza con scroll; M → `readRange` → `openDraft` → `apply`.
- [ ] Indicador `-- VISUAL --`; chuleta con `visualAction`.

### Task 5: Verificación

- [ ] `pnpm typecheck`, `npx vitest run`, `npx oxlint src`, `npx playwright test tests/gestos.spec.ts --project=chromium` en verde; capturas de la bienvenida y la chuleta.
