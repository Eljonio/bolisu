/** Prints the interview log as Markdown: node apps/api/src/interviews.ts > docs/product/cusdev-log.md */
import { connect } from "./db.ts";

const TITLES: Record<string, string> = {
  situation: "Who they are",
  lastPurchase: "Last shared purchase",
  settled: "How the money came back",
  tracking: "How they track it now",
  conflict: "Last conflict or forgotten debt",
  loss: "Cost in money or time",
  tried: "Tried before",
  paidApps: "Pays for similar apps",
  missed: "What we did not ask",
};
/** People forget the request not to write contacts, and the log is public. */
const CONTACTS =
  /[\w.+-]+@[\w-]+\.[\w.]+|@\w{4,}|(?:\+7|\b[78])[\s(-]*\d{3}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}\b/g;

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const db = connect(url, 1);
const { rows } = await db.query(
  `select mode, qualifies, seconds, commitment, answers,
          to_char(created_at at time zone 'Asia/Almaty', 'YYYY-MM-DD HH24:MI') as at
   from interviews order by created_at`,
);
await db.end();

const outside = rows.filter((row) => !row.qualifies).length;
console.log(`# Interview log

Only answers from real people, exported from the database and unedited except for removed contacts. "Written" means the person answered alone on the interview page, "call" means an interviewer typed during a conversation.

Recorded so far: ${rows.length}. Outside the target group: ${outside}. Target: at least 15.`);
rows.forEach((row, index) => {
  const id = `P${String(index + 1).padStart(2, "0")}`;
  const minutes = Math.max(1, Math.round(row.seconds / 60));
  console.log(`
## ${id}

- Date and length: ${row.at}, ${minutes} min, ${row.mode === "call" ? "call" : "written"}
- In the target group: ${row.qualifies ? "yes" : "no"}`);
  for (const [key, title] of Object.entries(TITLES)) {
    const text = String(row.answers[key] ?? "")
      .replace(/\s+/g, " ")
      .replace(CONTACTS, "[removed]");
    if (text) console.log(`- ${title}: «${text}»`);
  }
  console.log(`- Commitment given: ${row.commitment}`);
});
