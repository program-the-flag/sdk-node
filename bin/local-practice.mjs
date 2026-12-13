import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { WebSocketServer } from "ws";

/** Accept one browser connection for the lifetime of this pairing code. */
export async function listenLocalPractice(client, { origin = "https://programtheflag.dev", invite, teamId } = {}) {
  const parts = invite === undefined ? undefined : /^(\d{1,5})\.([a-f0-9]{48})$/.exec(invite);
  if (invite !== undefined && (!parts || +parts[1] < 1024 || +parts[1] > 65535)) throw new Error("Invalid local invitation");
  const secret = parts?.[2] ?? randomBytes(24).toString("hex");
  let resolveJoin, rejectJoin;
  const connected = new Promise((resolve, reject) => { resolveJoin = resolve; rejectJoin = reject; });
  // Callers of the original listener API may observe closure through the client instead.
  connected.catch(() => {});
  let claimed = false;
  const server = new WebSocketServer({
    host: "127.0.0.1", port: parts ? Number(parts[1]) : 0, maxPayload: 512 * 1024, perMessageDeflate: false,
    verifyClient({ req, origin: caller }) {
      if (claimed || caller !== origin || req.url !== "/practice/" + secret) return false;
      claimed = true;
      return true;
    },
  });
  server.on("connection", async (socket) => {
    server.close();
    try {
      await client.acceptLocalSocket(socket, teamId);
      resolveJoin();
    } catch (error) {
      rejectJoin(error);
      socket.close(1011, "Local Practice client could not accept this connection");
    }
  });
  await once(server, "listening");
  return { code: server.address().port + "." + secret, connected, close: () => { rejectJoin(new Error("Local listener closed")); server.close(); } };
}
