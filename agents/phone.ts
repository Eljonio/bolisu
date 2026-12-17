/** Turns a text or voice message from the team's chat into an orchestrator run. Usage: node agents/phone.ts */
import { gemini, teamPhone } from "./connections.ts";
import { start } from "./orchestrator/run.ts";

type Message = {
  chat: { id: number };
  text?: string;
  voice?: { file_id: string };
  reply_to_message?: Message;
};

const { api, token, chat, say } = teamPhone();
const model = gemini();

async function listen(fileId: string): Promise<string> {
  if (!model) throw new Error("голос без ключа Gemini не распознать, напишите текстом");
  const { file_path } = await api<{ file_path: string }>("getFile", { file_id: fileId });
  const file = await fetch(`https://api.telegram.org/file/bot${token}/${file_path}`, {
    signal: AbortSignal.timeout(20_000),
  });
  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  const answer = await model(
    [
      { type: "text", text: "Write down this voice message word for word, in its own language." },
      { type: "audio", data, mime_type: "audio/ogg" },
    ],
    { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  );
  return String(JSON.parse(answer).text);
}

async function handle(message: Message): Promise<void> {
  const said = message.voice ? await listen(message.voice.file_id) : (message.text ?? "");
  if (said.trim().length < 5) return say("Напишите или наговорите, что сделать.");
  // An answer to a question carries the question with it, so the next run has both.
  const asked = message.reply_to_message?.text;
  const request = asked ? `${asked}\n\nОтвет: ${said}` : said;
  if (message.voice) await say(`Услышал: ${said}`);
  const run = await start(request, "phone", async (state, summary) => {
    if (state.status === "running") await say(`${state.node}: ${summary.slice(0, 500)}`);
  });
  await say(run.reply);
}

let offset = 0;
for (;;) {
  const updates = await api<{ update_id: number; message?: Message }[]>("getUpdates", {
    offset,
    timeout: 5,
    allowed_updates: ["message"],
  }).catch(() => []);
  for (const { update_id, message } of updates) {
    offset = update_id + 1;
    // Anyone can find a bot. Only the team's chat may spend money.
    if (message?.chat.id !== chat) continue;
    await handle(message).catch((error: Error) => say(`Не получилось: ${error.message}`));
  }
}
