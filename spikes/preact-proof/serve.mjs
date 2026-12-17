// Serves the spike on http://127.0.0.1:8118/ for a look by hand, with a stub that changes the cards every few polls.
// Run `npm run build` first. Throwaway, for localswim #0118.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const files = { "/": ["index.html", "text/html"], "/style.css": ["style.css", "text/css"], "/main.js": ["dist/main.js", "text/javascript"] };
const card = (id, blurb = `Blurb of ${id}`) => ({ id, title: `Project ${id}`, blurb });
const kbd = { id: "kbd", title: "GO TO KEYBOARD", blurb: "Project K", kbd: true };
// Each answer is given for three polls in a row, so two of every three polls change nothing.
const script = [
  [kbd, card("A"), card("B"), card("C"), card("D")],
  [kbd, card("C"), card("A"), card("B"), card("D")],
  [kbd, card("C"), card("B"), card("D")],
  [kbd, card("C"), card("B"), card("D"), card("E")],
  [card("C"), card("B"), card("D"), card("E")],
];
let polls = 0;
createServer((req, res) => {
  const path = new URL(req.url ?? "/", "http://x").pathname;
  if (path === "/api/2026-12-15/state") {
    const cards = script[Math.floor(polls++ / 3) % script.length];
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ cards }));
    return;
  }
  const file = files[path];
  if (!file) return void res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": file[1] }).end(readFileSync(new URL(file[0], import.meta.url)));
}).listen(8118, "127.0.0.1", () => console.log("Serving the spike on http://127.0.0.1:8118/"));
