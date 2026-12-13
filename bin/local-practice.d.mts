/** Import from `@program-the-flag/node-sdk/local-practice`. Listen on loopback for one trusted browser and accept a browser-issued team invitation or create a tutorial pairing code. */
export function listenLocalPractice(
  client: { acceptLocalSocket(socket: WebSocket, teamId?: string): Promise<void> },
  options?: {
    /** Exact trusted page origin. Defaults to https://programtheflag.dev. */
    origin?: string;
    /** Browser-issued loopback invitation for a configured match. */
    invite?: string;
    /** Configured external team for this listener. */
    teamId?: string;
  },
): Promise<{
  /** Single-use code to paste into the page. */
  code: string;
  /** Resolves when the browser welcomes this bot. */
  connected: Promise<void>;
  close(): void;
}>;
