// custom: technician sign-in for the MCP (crossdesk-server operator_access.h).
// The technician signs in once in the local browser panel. The server returns a
// permission that only starts connections to the chosen devices; it is kept in
// the system credential store and never reaches the Agent chat.
import { hostname } from "node:os";
import { z } from "zod";
import { Failure, host, parse, type Data } from "./common.js";
import type { DeviceStore } from "./store.js";

const server = { server: host, port: z.int().min(1).max(65535) };
export const operatorSchemas = {
  operator_status: z.strictObject(server),
  operator_sign_in: z.strictObject({
    ...server,
    username: z.string().min(1).max(128),
    password: z.string().min(1).max(256),
    device_ids: z.array(z.string().regex(/^\d{9}$/)).min(1).max(256),
  }),
  operator_verify: z.strictObject({ code: z.string().min(1).max(64) }),
  operator_sign_out: z.strictObject(server),
};
export type OperatorAction = keyof typeof operatorSchemas;

interface Permission { token: string; username: string; expires_at: number }

// One signaling connection used only to sign in or out.
export class OperatorChannel {
  private waiting?: { type: string; resolve: (value: Data) => void; reject: (error: Failure) => void };
  private timer?: ReturnType<typeof setTimeout>;
  private constructor(private socket: WebSocket, readonly server: string, readonly port: number) {
    socket.onmessage = (event) => {
      try {
        const reply = JSON.parse(String(event.data));
        if (reply?.type === this.waiting?.type) this.settle(reply);
      } catch { /* Malformed server input is ignored. */ }
    };
    socket.onclose = socket.onerror = () => this.settle(undefined);
  }
  private settle(reply: Data | undefined) {
    const waiting = this.waiting;
    this.waiting = undefined;
    clearTimeout(this.timer);
    if (reply) waiting?.resolve(reply);
    else waiting?.reject(new Failure("OPERATOR_SERVER_UNAVAILABLE"));
  }
  static async open(name: string, port: number): Promise<OperatorChannel> {
    let socket: WebSocket;
    try { socket = new WebSocket(`wss://${name}:${port}/`); }
    catch { throw new Failure("OPERATOR_SERVER_UNAVAILABLE"); }
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(reject, 10000);
        socket.onopen = () => { clearTimeout(timer); resolve(); };
        socket.onclose = socket.onerror = () => { clearTimeout(timer); reject(); };
      });
      const channel = new OperatorChannel(socket, name, port);
      const login = await channel.request({ type: "login", user_id: "cli" }, "login");
      if (login.status !== "success") throw new Error();
      return channel;
    } catch {
      socket.close();
      throw new Failure("OPERATOR_SERVER_UNAVAILABLE");
    }
  }
  request(message: Data, type: string): Promise<Data> {
    if (this.waiting) return Promise.reject(new Failure("BUSY"));
    if (this.socket.readyState !== WebSocket.OPEN)
      return Promise.reject(new Failure("OPERATOR_SERVER_UNAVAILABLE"));
    return new Promise((resolve, reject) => {
      this.waiting = { type, resolve, reject };
      this.timer = setTimeout(() => this.settle(undefined), 15000);
      this.socket.send(JSON.stringify(message));
    });
  }
  close() { this.socket.close(); }
}

export class Operator {
  private pending = new Map<string, { channel: OperatorChannel; timer: ReturnType<typeof setTimeout> }>();
  constructor(private store: DeviceStore) {}

  async permission(name: string, port: number): Promise<Permission | undefined> {
    const saved = await this.store.operatorSecret(name, port);
    if (!saved) return undefined;
    try {
      const value = JSON.parse(saved);
      if (typeof value.token === "string" && /^[A-Z2-7]{32,128}$/.test(value.token) &&
          typeof value.username === "string" && Number.isSafeInteger(value.expires_at) &&
          value.expires_at * 1000 > Date.now()) return value;
    } catch { /* Treated as signed out. */ }
    return undefined;
  }
  private drop(view: string) {
    const pending = this.pending.get(view);
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.channel.close();
    this.pending.delete(view);
  }
  close() { for (const view of [...this.pending.keys()]) this.drop(view); }

  // Runs only for the authenticated local browser panel.
  async action(view: string, name: OperatorAction, args: unknown): Promise<Data> {
    const p = parse(operatorSchemas[name], args) as Data;
    const refused = (reply: Data) => {
      const minutes = Math.ceil(Math.max(Number(reply.retry_after) || 60, 1) / 60);
      return { signed_in: false, step: "password", status: String(reply.status), minutes };
    };
    if (name === "operator_status") {
      const saved = await this.permission(p.server, p.port);
      return saved
        ? { signed_in: true, username: saved.username, expires_at: saved.expires_at }
        : { signed_in: false, step: "password" };
    }
    if (name === "operator_sign_in") {
      this.drop(view);
      const channel = await OperatorChannel.open(p.server, p.port);
      let keep = false;
      try {
        const reply = await channel.request({
          type: "operator_login", kind: "mcp", username: p.username, password: p.password,
          label: hostname().slice(0, 100), device_ids: p.device_ids,
        }, "operator_login");
        if (reply.status !== "code_required") return refused(reply);
        keep = true;
        const timer = setTimeout(() => this.drop(view), 5 * 60 * 1000);
        timer.unref();
        this.pending.set(view, { channel, timer });
        return { signed_in: false, step: "code" };
      } finally {
        p.password = undefined;
        if (!keep) channel.close();
      }
    }
    if (name === "operator_verify") {
      const pending = this.pending.get(view);
      if (!pending) return { signed_in: false, step: "password", status: "expired" };
      let reply: Data;
      try { reply = await pending.channel.request({ type: "operator_verify", code: p.code }, "operator_verify"); }
      catch (error) { this.drop(view); throw error; }
      if (reply.status === "invalid_code") return { signed_in: false, step: "code", status: "invalid_code" };
      if (reply.status !== "signed_in" || typeof reply.token !== "string") {
        this.drop(view);
        return refused(reply);
      }
      const permission: Permission = {
        token: reply.token, username: String(reply.username), expires_at: Number(reply.expires_at),
      };
      try {
        await this.store.saveOperatorSecret(pending.channel.server, pending.channel.port, JSON.stringify(permission));
      } catch (error) {
        // Do not leave a permission on the server that nobody holds.
        await pending.channel.request({ type: "operator_logout" }, "operator_status").catch(() => {});
        throw error;
      } finally { this.drop(view); }
      return { signed_in: true, username: permission.username, expires_at: permission.expires_at };
    }
    // Sign out: forget it here even when the server cannot be reached.
    const saved = await this.permission(p.server, p.port);
    await this.store.saveOperatorSecret(p.server, p.port, undefined);
    let revoked = !saved;
    if (saved) {
      try {
        const channel = await OperatorChannel.open(p.server, p.port);
        try {
          await channel.request({ type: "operator_token", token: saved.token }, "operator_status");
          const reply = await channel.request({ type: "operator_logout" }, "operator_status");
          revoked = reply.signed_in === false;
        } finally { channel.close(); }
      } catch { /* Reported below. */ }
    }
    return { signed_in: false, step: "password", status: revoked ? "signed_out" : "signed_out_locally" };
  }
}
