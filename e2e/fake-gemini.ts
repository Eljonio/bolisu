import { createServer } from "node:http";

/** Stands in for Gemini in browser tests: every photo is the same receipt, every message one taxi ride. */
const receipt = { is_receipt: true, merchant: "Magnum", total: "12450.50", currency: "KZT" };
const message = {
  total: "2000",
  currency: "",
  title: "Такси",
  payer: 1,
  sharers: [],
  unknown: [],
  question: "",
};
const answer = (data: object) => [{ type: "text", text: JSON.stringify(data) }];

createServer(async (request, response) => {
  const body = Buffer.concat(await request.toArray()).toString();
  // The assistant asks for "sharers", the receipt reader does not.
  const content = answer(body.includes('"sharers"') ? message : receipt);
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify({ steps: [{ type: "model_output", content }] }));
}).listen(Number(process.env.PORT), "127.0.0.1");
