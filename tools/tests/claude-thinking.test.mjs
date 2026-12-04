// Each Claude model gets the "do not think first" setting it accepts, and a refusal is retried once without it (background.js, claudeQuiet / claudePost).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../../background.js", import.meta.url), "utf8");
const block = src.slice(src.indexOf("// CLAUDE-THINK-BEGIN"), src.indexOf("// CLAUDE-THINK-END"));
function load(answers) {
  const sent = [];
  const ctx = { ANTHROPIC_MESSAGES: "https://api.anthropic.com/v1/messages", fetch: async (url, init) => {
    sent.push(JSON.parse(init.body));
    const a = answers.shift() || { status: 200, text: "{}" };
    return { status: a.status, ok: a.status === 200, clone: () => ({ text: async () => a.text }), text: async () => a.text };
  } };
  vm.createContext(ctx); vm.runInContext(block + "\nthis.claudeQuiet = claudeQuiet; this.claudePost = claudePost;", ctx);
  return { ...ctx, sent };
}
const plain = (v) => JSON.parse(JSON.stringify(v));
const quiet = (model, extra) => plain(load([]).claudeQuiet({ model, max_tokens: 8, ...extra }));

test("Sonnet 5.5 gets between_tools, never disabled (the API answers 400 to disabled)", () => {
  assert.deepEqual(quiet("claude-sonnet-5-5").thinking, { type: "between_tools" });
});

test("Opus 5.5 and Fable cannot turn thinking off: no thinking field, effort low, the schema is kept", () => {
  for (const m of ["claude-opus-5-5", "claude-fable-5-2", "claude-fable-5-1"]) {
    const b = quiet(m, { output_config: { format: { type: "json_schema", schema: {} } } });
    assert.equal(b.thinking, undefined, m);
    assert.deepEqual(b.output_config, { format: { type: "json_schema", schema: {} }, effort: "low" }, m);
  }
});

test("Haiku 5.5, Sonnet 5 and Opus 5 keep disabled; Haiku 4.5 gets no thinking field; no other model gets effort", () => {
  for (const m of ["claude-haiku-5-5", "claude-sonnet-5", "claude-opus-5"]) { const b = quiet(m); assert.deepEqual(b.thinking, { type: "disabled" }, m); assert.equal(b.output_config, undefined, m); }
  assert.equal(quiet("claude-haiku-4-5").thinking, undefined);
  assert.equal(quiet("claude-sonnet-5-5").output_config, undefined);
});

test("every model in the picker has a rule that is not the refused one", () => {
  const models = src.match(/const CLAUDE_MODELS = \[([^\]]+)\]/)[1].match(/claude-[a-z0-9-]+/g);
  assert.ok(models.length >= 4);
  for (const m of models) if (/sonnet-5-5|opus-5-5|fable|mythos/.test(m)) assert.notDeepEqual(quiet(m).thinking, { type: "disabled" }, m);
});

test("a 400 that names thinking is sent once more without the field, and that model is remembered", async () => {
  const c = load([{ status: 400, text: '{"error":{"message":"thinking.type: not supported for this model"}}' }, { status: 200, text: "{}" }, { status: 200, text: "{}" }]);
  const res = await c.claudePost({}, { model: "claude-sonnet-5-5", max_tokens: 1 });
  assert.equal(res.status, 200);
  assert.deepEqual(c.sent.map((b) => b.thinking), [{ type: "between_tools" }, undefined]);
  await c.claudePost({}, { model: "claude-sonnet-5-5", max_tokens: 1 });
  assert.equal(c.sent[2].thinking, undefined);
});

test("another 400 (no credit) is not retried, and neither is a refusal on a model that sent no thinking field", async () => {
  const c = load([{ status: 400, text: '{"error":{"message":"Your credit balance is too low"}}' }]);
  assert.equal((await c.claudePost({}, { model: "claude-sonnet-5-5", max_tokens: 1 })).status, 400);
  assert.equal(c.sent.length, 1);
  const d = load([{ status: 400, text: '{"error":{"message":"thinking is required"}}' }]);
  assert.equal((await d.claudePost({}, { model: "claude-opus-5-5", max_tokens: 1 })).status, 400);
  assert.equal(d.sent.length, 1);
});
