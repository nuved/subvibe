// The OpenAI translation model and its step down to the older id (background.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../../background.js", import.meta.url), "utf8");
const a = src.indexOf("const OPENAI_MODELS"), b = src.indexOf("\n}", src.indexOf("function openaiModelBadAnswer")) + 2;
const load = () => {
  const ctx = vm.createContext({ console: { info() {} } });
  vm.runInContext(src.slice(a, b) + "\nglobalThis.api = { openaiBody, openaiModelRefused, openaiModelBadAnswer, openaiModel };", ctx);
  return ctx.api;
};

test("the new id goes first, without temperature, with reasoning off", () => {
  const o = load();
  const body = o.openaiBody({ temperature: 0, max_tokens: 1, messages: [] });
  assert.equal(body.model, "gpt-6-luna");
  assert.equal(body.reasoning_effort, "none");
  assert.ok(!("temperature" in body) && !("max_tokens" in body));
  assert.equal(body.max_completion_tokens, 16);
});

test("a refused model or request shape steps down once to gpt-4o-mini, which gets the old body", () => {
  const o = load();
  assert.equal(o.openaiModelRefused(401, '{"error":{"code":"invalid_api_key"}}'), false);
  assert.equal(o.openaiModelRefused(429, '{"error":{"code":"insufficient_quota"}}'), false);
  assert.equal(o.openaiModel(), "gpt-6-luna");
  assert.equal(o.openaiModelRefused(400, '{"error":{"code":"unsupported_parameter","param":"reasoning_effort"}}'), true);
  const body = o.openaiBody({ temperature: 0, max_tokens: 1, messages: [] });
  assert.deepEqual({ m: body.model, t: body.temperature, x: body.max_tokens, r: body.reasoning_effort }, { m: "gpt-4o-mini", t: 0, x: 1, r: undefined });
  assert.equal(o.openaiModelRefused(404, "model_not_found"), false, "nothing older left to try");
  assert.equal(o.openaiModelBadAnswer(), false);
});

test("404 and a project without access both count as refused", () => {
  assert.equal(load().openaiModelRefused(404, ""), true);
  assert.equal(load().openaiModelRefused(403, "Project `proj_x` does not have access to model `gpt-6-luna`"), true);
  assert.equal(load().openaiModelBadAnswer(), true);
});
