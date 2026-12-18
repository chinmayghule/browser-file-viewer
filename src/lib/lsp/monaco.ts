import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TypeScriptWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';
import { isTypeScriptWorkerLabel } from './languages';
import type { MonacoBundle } from './types';

/*
 * Import Monaco only through the package root. Vite pre-bundles each entry
 * separately, so mixing entries (editor.main, register.js, ...) loads two
 * copies of the core: services then fail as "UNKNOWN service", and marker
 * decorations built with ranges from the other copy are silently dropped.
 */

/** JSX needs the flag even though the file extension picks the TSX/JSX script kind. */
const TS_COMPILER_OPTIONS = { jsx: monaco.typescript.JsxEmit.ReactJSX };
/**
 * The viewer syncs one file, so the worker cannot resolve imports or ambient
 * type packages. Ignore those diagnostics and keep the useful type errors.
 */
const IGNORED_DIAGNOSTIC_CODES = [
  2307, // Cannot find module.
  2688, // Cannot find type definition file.
  2792, // Cannot find module; did you mean to set moduleResolution?
  7016, // Could not find a declaration file for module.
];
const TS_DIAGNOSTICS_OPTIONS = {
  onlyVisible: true,
  diagnosticCodesToIgnore: IGNORED_DIAGNOSTIC_CODES,
};

/**
 * Vite bundles both workers, so nothing is fetched from a CDN. Monaco asks for
 * a worker by label: the TypeScript service for TS/JS, the editor worker for
 * everything else (links, word-based completion, diffing).
 */
function getWorker(_workerId: string, label: string): Worker {
  return isTypeScriptWorkerLabel(label) ? new TypeScriptWorker() : new EditorWorker();
}

// Monaco reads this global when it creates its first worker.
self.MonacoEnvironment = { getWorker };

const { javascriptDefaults, typescriptDefaults } = monaco.typescript;
typescriptDefaults.setCompilerOptions({
  ...typescriptDefaults.getCompilerOptions(),
  ...TS_COMPILER_OPTIONS,
});
javascriptDefaults.setCompilerOptions({
  ...javascriptDefaults.getCompilerOptions(),
  ...TS_COMPILER_OPTIONS,
});
typescriptDefaults.setDiagnosticsOptions({
  ...typescriptDefaults.getDiagnosticsOptions(),
  ...TS_DIAGNOSTICS_OPTIONS,
});
javascriptDefaults.setDiagnosticsOptions({
  ...javascriptDefaults.getDiagnosticsOptions(),
  ...TS_DIAGNOSTICS_OPTIONS,
});

export function createMonacoBundle(): MonacoBundle {
  return { monaco };
}
