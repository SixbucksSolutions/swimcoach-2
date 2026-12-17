import { DurableObject } from "cloudflare:workers";
export class Board extends DurableObject {
  async write(v) { this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS milestones (v TEXT)"); this.ctx.storage.sql.exec("INSERT INTO milestones VALUES (?)", v); }
  async read() { this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS milestones (v TEXT)"); return this.ctx.storage.sql.exec("SELECT v FROM milestones").toArray(); }
}
export default { async fetch(req, env) {
  const u = new URL(req.url); const name = u.searchParams.get("obj") ?? "board";
  const stub = env.BOARD.get(env.BOARD.idFromName(name));
  if (u.searchParams.get("w")) await stub.write(u.searchParams.get("w"));
  return Response.json({ fake10: true, obj: name, rows: await stub.read() });
} };
