import type { IncomingMessage, ServerResponse, Server } from 'http';
import type { Duplex } from 'stream';

export interface HubTarget {
  /** Base URL of your Server Lens hub, e.g. https://lens.example.com */
  url: string;
  /** Ingest key (SERVER_LENS_KEY on the hub) */
  key: string;
  /** Stable id for this server. Default: `<hostname>-<port>` */
  id?: string;
  /** Display name in the hub. Default: `name` option or hostname */
  name?: string;
  /** Push interval in ms. Default 2000 */
  interval?: number;
}

export interface ServerLensOptions {
  /** Dashboard mount path. Default '/server-lens' */
  path?: string;
  title?: string;
  name?: string;
  /** Protect the dashboard with basic auth or a custom check */
  auth?: { username: string; password: string } | ((req: IncomingMessage) => boolean);
  /** In-app dashboard at `path`. Default: on only when no hub is configured */
  dashboard?: boolean;
  /** Report to a hub. Default: from SERVER_LENS_HUB_URL + SERVER_LENS_KEY; false to disable */
  hub?: HubTarget | false;
  /** Capture console.log/info/warn/error/debug into live logs. Default true */
  captureConsole?: boolean;
  /** Paths (prefix string or RegExp) not to record */
  ignore?: Array<string | RegExp>;
  /** Live update interval in ms. Default 2000 */
  interval?: number;
  maxLogs?: number;
  maxRoutes?: number;
  maxRecent?: number;
}

export interface ServerLens {
  (req: IncomingMessage, res: ServerResponse, next?: (err?: unknown) => void): void;
  attach(server: Server): ServerLens;
  bind(server: Server): void;
  isWs(req: IncomingMessage): boolean;
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
  snapshot(): unknown;
  log(level: 'debug' | 'info' | 'warn' | 'error', ...args: unknown[]): void;
  close(): void;
}

export interface HubOptions {
  key: string;
  path?: string;
  title?: string;
  name?: string;
  auth?: { username: string; password: string } | ((req: IncomingMessage) => boolean);
  /** JSON file for history. false = in-memory only */
  dataFile?: string | false;
  /** URL monitor interval, seconds. Default 30 */
  checkInterval?: number;
  interval?: number;
  captureConsole?: boolean;
  handleSignals?: boolean;
}

export interface Hub {
  server: Server;
  handler(req: IncomingMessage, res: ServerResponse): void;
  listen: Server['listen'];
  save(): void;
  close(): void;
}

declare function serverLens(opts?: ServerLensOptions): ServerLens;
declare namespace serverLens {
  function instrument(opts?: ServerLensOptions): ServerLens;
  function createHub(opts: HubOptions): Hub;
  export { serverLens, instrument, createHub };
}
export default serverLens;
export = serverLens;
