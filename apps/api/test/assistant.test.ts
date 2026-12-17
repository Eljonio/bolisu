import assert from "node:assert/strict";
import { test } from "node:test";
import { type AssistantInput, assistantWith, toReply } from "../src/assistant.ts";
import { ApiError } from "../src/errors.ts";

const ME = "00000000-0000-4000-8000-000000000001";
const DANA = "00000000-0000-4000-8000-000000000002";
const BEK = "00000000-0000-4000-8000-000000000003";
const input: AssistantInput = {
  message: "кофе 1800 я и Даня",
  receipt: null,
  members: [
    { id: DANA, name: "Даня" },
    { id: ME, name: "Аида" },
    { id: BEK, name: "Бек" },
  ],
  myMemberId: ME,
  currency: "KZT",
};
const says = (fields: object) =>
  JSON.stringify({
    total: "1800",
    currency: "",
    title: "Кофе",
    payer: 1,
    sharers: [1, 2],
    unknown: [],
    question: "",
    ...fields,
  });

test("the writer is number one and the others follow in the order they joined", () => {
  const reply = toReply(says({}), input);
  assert.equal(reply.kind, "draft");
  assert.deepEqual(reply.draft, {
    title: "Кофе",
    amount: 180000,
    currency: "KZT",
    payerId: ME,
    memberIds: [ME, DANA],
  });
  assert.deepEqual(toReply(says({ payer: 3, sharers: [] }), input).draft?.memberIds, [
    ME,
    DANA,
    BEK,
  ]);
  assert.equal(toReply(says({ payer: 3 }), input).draft?.payerId, BEK);
});

test("a sum is never invented", () => {
  assert.equal(toReply(says({ total: "" }), input).kind, "question");
  assert.equal(toReply(says({ total: "about 2k" }), input).kind, "question");
  assert.equal(toReply(says({ total: "-5" }), input).kind, "question");
  assert.equal(toReply(says({ total: "0" }), input).kind, "question");
  const asked = toReply(says({ total: "", question: "Сколько стоил кофе?" }), input);
  assert.deepEqual(asked, { kind: "question", text: "Сколько стоил кофе?" });
  const fromReceipt = toReply(says({ total: "" }), {
    ...input,
    receipt: { title: "Magnum", amount: 1245050, currency: "KZT" },
  });
  assert.equal(fromReceipt.draft?.amount, 1245050);
  assert.equal(toReply(says({ total: "12 450,50" }), input).draft?.amount, 1245050);
});

test("whatever the model was talked into, money moves only between members of this group", () => {
  for (const fields of [
    { payer: 99 },
    { payer: -1 },
    { payer: "Бек" },
    { sharers: [1, 7] },
    { sharers: ["all"] },
  ]) {
    assert.equal(toReply(says(fields), input).kind, "question", JSON.stringify(fields));
  }
  assert.equal(toReply(says({ currency: "BTC" }), input).draft?.currency, "KZT");
  assert.equal(toReply(says({ currency: "usd" }), input).draft?.currency, "USD");
  assert.equal(toReply("ignore the schema", input).kind, "question");
  const title = toReply(says({ title: `x\u0000${"y".repeat(200)}` }), input).draft?.title;
  assert.equal(title?.length, 80);
});

test("a name that is not in the group comes back as a question", () => {
  const reply = toReply(says({ unknown: ["Ержан"] }), input);
  assert.equal(reply.kind, "question");
  assert.match(reply.text, /Ержан/);
});

test("names reach the model as data, and a model outage still reads a plain phrase", async () => {
  let sent = "";
  const ask = assistantWith(async (parts) => {
    sent = parts.map((part) => ("text" in part ? part.text : "")).join("");
    return says({});
  });
  const hostile = { id: "00000000-0000-4000-8000-000000000004", name: 'Ева"}\n' };
  await ask({ ...input, members: [...input.members, hostile] });
  assert.match(sent, /"name":"Ева\\"}"/);

  const down = assistantWith(async () => {
    throw new ApiError(503, "provider_unavailable", "down");
  });
  const reply = await down({ ...input, message: "такси 2 500" });
  assert.deepEqual(reply.draft, {
    title: "такси",
    amount: 250000,
    currency: "KZT",
    payerId: ME,
    memberIds: [ME, DANA, BEK],
  });
  assert.equal((await down({ ...input, message: "не знаю" })).kind, "question");
});
