// Codex CLI 흉내. 그림은 scripts/mock-ai.mjs 서버에서 받아 진짜 Codex처럼 CODEX_HOME에 저장한다.
// 사용법: mock-ai.mjs를 켜고 PIXELPOT_DATA_DIR, CODEX_HOME, PIXELPOT_CODEX=<이 폴더>\mock-codex.cmd 로 앱을 켠다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const home = process.env.CODEX_HOME;
const auth = join(home, "mock-auth");
const args = process.argv.slice(2);
const say = (v) => console.log(JSON.stringify(v));

if (args[0] === "login") {
  if (args[1] !== "status") writeFileSync(auth, "");
  else if (!existsSync(auth)) process.exit(1);
  else console.log("Logged in using ChatGPT");
} else {
  const images = args.filter((a) => a.startsWith("--image=")).map((a) => readFileSync(a.slice(8)));
  const prompt = readFileSync(0, "utf8");
  writeFileSync(join(home, "mock-last.json"), JSON.stringify({ args, prompt, images: images.length }));
  if (!images.length || !prompt.startsWith("$imagegen") || process.env.OPENAI_API_KEY) process.exit(2);
  const thread = `mock-${process.pid}`;
  say({ type: "thread.started", thread_id: thread });
  if (existsSync(join(home, "mock-limit"))) {
    say({ type: "turn.failed", error: { message: "You've hit your usage limit." } });
    process.exit(1);
  }
  const form = new FormData();
  form.set("prompt", prompt);
  images.forEach((b) => form.append("image", new Blob([b]), "reference.png"));
  const r = await fetch("http://127.0.0.1:8799/v1/images/edits", { method: "POST", body: form, headers: { authorization: "Bearer mock" } });
  const dir = join(home, "generated_images", thread);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "ig_1.png"), Buffer.from((await r.json()).data[0].b64_json, "base64"));
  say({ type: "turn.completed" });
}
