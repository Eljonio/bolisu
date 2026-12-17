import { createServer } from "node:http";

/** Stands in for Gemini in browser tests: every photo is the same receipt. */
const receipt = { is_receipt: true, merchant: "Magnum", total: "12450.50", currency: "KZT" };
const content = [{ type: "text", text: JSON.stringify(receipt) }];

createServer(async (request, response) => {
  await request.toArray();
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify({ steps: [{ type: "model_output", content }] }));
}).listen(Number(process.env.PORT), "127.0.0.1");
