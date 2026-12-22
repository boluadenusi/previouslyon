// Ask the agent a question and watch the tools it uses:
//   npm run agent -w web -- "when did Arsenal last lose at home?"
import { closeDb } from "@previouslyon/engine";
import { answerQuestion } from "../lib/agent.ts";

const question = process.argv.slice(2).join(" ") || "when did Arsenal last lose at home?";
console.log(`Q: ${question}\n`);
const t0 = Date.now();
const secs = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
try {
  const { answer, href } = await answerQuestion(question, (name, input, result) => {
    console.log(`[${secs()}] tool: ${name} ${JSON.stringify(input)}`);
    console.log(`result: ${result.length > 400 ? `${result.slice(0, 400)}...` : result}\n`);
  });
  console.log(`A (${secs()}): ${answer}\n${href ?? "(no page)"}`);
} finally {
  await closeDb();
}
