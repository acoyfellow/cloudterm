export const piNodeShimPlugin = {
  name: 'pi-tui-browser-shims',
  setup(build: {
    onResolve: (
      o: { filter: RegExp },
      cb: (args: { path: string }) => { path: string; namespace: string },
    ) => void;
    onLoad: (
      o: { filter: RegExp; namespace: string },
      cb: (args: { path: string }) => { contents: string; loader: 'js' },
    ) => void;
  }) {
    const filter = new RegExp('^(node:)?(fs|os|path|child_process|module|url|perf_hooks|readline|tty|events)$');
    build.onResolve({ filter }, (args) => ({
      path: args.path.replace(new RegExp('^node:'), ''),
      namespace: 'pi-browser-shim',
    }));
    build.onLoad({ filter: new RegExp('.*'), namespace: 'pi-browser-shim' }, (args) => {
      if (args.path === 'perf_hooks') {
        return { contents: 'export const performance = globalThis.performance; export default { performance };', loader: 'js' };
      }
      if (args.path === 'path') {
        return {
          contents: [
            'export const sep = "/";',
            'export const join = (...p) => p.filter(Boolean).join("/").replace(/\\/+/g, "/");',
            'export const dirname = (p) => { const i = String(p).lastIndexOf("/"); return i <= 0 ? "/" : p.slice(0, i); };',
            'export const basename = (p) => String(p).split("/").pop() || "";',
            'export const resolve = (...p) => join(...p);',
            'export const isAbsolute = (p) => String(p).startsWith("/");',
            'export default { sep, join, dirname, basename, resolve, isAbsolute };',
          ].join('\n'),
          loader: 'js',
        };
      }
      if (args.path === 'os') {
        return {
          contents: 'export const homedir = () => "/"; export const tmpdir = () => "/tmp"; export const platform = () => "browser"; export default { homedir, tmpdir, platform };',
          loader: 'js',
        };
      }
      if (args.path === 'fs') {
        return {
          contents: 'export const existsSync = () => false; export const readFileSync = () => ""; export const writeFileSync = () => {}; export const writeSync = () => {}; export const mkdirSync = () => {}; export const appendFileSync = () => {}; export const readdirSync = () => []; export const statSync = () => ({ isDirectory: () => false }); export default { existsSync, readFileSync, writeFileSync, writeSync, mkdirSync, appendFileSync, readdirSync, statSync };',
          loader: 'js',
        };
      }
      if (args.path === 'child_process') {
        return {
          contents: 'export const spawn = () => ({ stdout: { on(){} }, stderr: { on(){} }, on(){}, kill(){} }); export const execSync = () => ""; export const spawnSync = () => ({ status: 1, stdout: "", stderr: "" }); export default { spawn, execSync, spawnSync };',
          loader: 'js',
        };
      }
      if (args.path === 'module') {
        return {
          contents: 'export const createRequire = () => () => { throw new Error("native module unavailable in browser"); }; export default { createRequire };',
          loader: 'js',
        };
      }
      if (args.path === 'url') {
        return {
          contents: 'export const fileURLToPath = (u) => String(u); export const pathToFileURL = (p) => new URL("file:" + p); export default { fileURLToPath, pathToFileURL };',
          loader: 'js',
        };
      }
      if (args.path === 'events') {
        return {
          contents: 'export class EventEmitter { constructor() { this._l = new Map(); } on(e, f) { const a = this._l.get(e) || []; a.push(f); this._l.set(e, a); return this; } off(e, f) { const a = this._l.get(e); if (a) this._l.set(e, a.filter((x) => x !== f)); return this; } emit(e, ...args) { for (const f of this._l.get(e) || []) f(...args); return true; } removeAllListeners() { this._l.clear(); return this; } } export default EventEmitter;',
          loader: 'js',
        };
      }
      return { contents: 'export default {};', loader: 'js' };
    });
  },
};
