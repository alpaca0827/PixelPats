// 실행 중인 PixelPot 관리 창을 조사한다. 개발용이며 앱에는 포함되지 않는다.
// 앱을 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223 으로 실행해 둔다.
//
//   node scripts/inspect.mjs shot 결과.png      관리 창 화면을 저장
//   node scripts/inspect.mjs eval "document.title"   페이지에서 식을 실행 (await 가능)
//   node scripts/inspect.mjs eval @파일.js      파일 내용을 실행
import { readFileSync, writeFileSync } from "node:fs";

const [command, arg] = process.argv.slice(2);
if (!["shot", "eval"].includes(command) || !arg) {
  console.error("사용법: node scripts/inspect.mjs shot <파일.png> | eval <식 또는 @파일.js>");
  process.exit(2);
}
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
setTimeout(() => fail("30초 안에 끝나지 않았습니다."), 30_000).unref();

const port = process.env.PIXELPOT_DEBUG_PORT ?? 9223;
// 앱이 막 시작했을 수 있으므로 관리 창이 열릴 때까지 잠시 기다린다.
let page;
for (let i = 0; i < 40 && !page; i++) {
  const targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => []);
  page = targets.find((t) => t.type === "page" && !t.url.startsWith("about:"));
  if (!page) await new Promise((r) => setTimeout(r, 250));
}
if (!page) fail(`디버그 포트 ${port}에서 관리 창을 찾지 못했습니다. 창이 열려 있는지 확인하세요.`);

const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.onopen = resolve;
  socket.onerror = () => reject(new Error("연결 실패"));
});
const call = (method, params) =>
  new Promise((resolve) => {
    socket.onmessage = (e) => {
      const message = JSON.parse(e.data);
      if (message.id !== 1) return;
      if (message.error) fail(message.error.message);
      resolve(message.result);
    };
    socket.send(JSON.stringify({ id: 1, method, params }));
  });

if (command === "shot") {
  const { data } = await call("Page.captureScreenshot", { format: "png" });
  writeFileSync(arg, Buffer.from(data, "base64"));
  console.log(arg);
} else {
  const expression = arg.startsWith("@") ? readFileSync(arg.slice(1), "utf8") : arg;
  const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, replMode: true });
  if (r.exceptionDetails) fail(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  console.log(JSON.stringify(r.result.value, null, 2));
}
socket.close();
