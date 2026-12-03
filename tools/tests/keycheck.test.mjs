import { test } from "node:test";
import assert from "node:assert/strict";
import "../../shared/keycheck.js";

const K = globalThis.SV_KEYCHECK;
const kind = (...a) => K.explain(...a).kind;

test("OpenAI out of credit is no-credit, not a rate limit, even though it is a 429", () => {
  const body = JSON.stringify({ error: { message: "You exceeded your current quota, please check your plan and billing details.", type: "insufficient_quota", code: "insufficient_quota" } });
  assert.equal(kind("openai", 429, body), "no-credit");
  assert.match(K.explain("openai", 429, body).message, /no credit/);
});

test("a rate limit whose message advises adding a payment method is still a rate limit", () => {
  const body = JSON.stringify({ error: { message: "Rate limit reached for gpt-4o-mini on tokens per min (TPM): Limit 200000. You can increase your rate limit by adding a payment method to your account at https://platform.openai.com/account/billing.", type: "tokens", code: "rate_limit_exceeded" } });
  assert.equal(kind("openai", 429, body), "rate");
  assert.ok(K.transient("rate"));
  assert.equal(kind("claude", 429, JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "This request would exceed your organization's rate limit. Check your billing plan." } })), "rate");
});

test("Anthropic low credit balance (a 400) is no-credit", () => {
  const body = JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits." } });
  assert.equal(kind("claude", 400, body), "no-credit");
});

test("bad keys, all three providers", () => {
  assert.equal(kind("openai", 401, JSON.stringify({ error: { code: "invalid_api_key", message: "Incorrect API key provided" } })), "bad-key");
  assert.equal(kind("claude", 401, JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } })), "bad-key");
  assert.equal(kind("gemini", 400, JSON.stringify({ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } })), "bad-key");
});

test("model access", () => {
  assert.equal(kind("openai", 404, JSON.stringify({ error: { code: "model_not_found", message: "The model `gpt-x` does not exist or you do not have access to it." } })), "no-model");
  assert.equal(kind("claude", 404, JSON.stringify({ type: "error", error: { type: "not_found_error", message: "model: claude-opus-5-5" } }), "claude-opus-5-5"), "no-model");
  assert.match(K.explain("claude", 404, "{}", "Opus 5.5").message, /Opus 5\.5/);
  assert.equal(kind("claude", 403, JSON.stringify({ type: "error", error: { type: "permission_error", message: "no" } })), "no-model");
});

test("region, rate, outage, html page", () => {
  assert.equal(kind("openai", 403, JSON.stringify({ error: { code: "unsupported_country_region_territory", message: "Country, region, or territory not supported" } })), "region");
  assert.equal(kind("claude", 429, JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "slow down" } })), "rate");
  assert.equal(kind("gemini", 429, JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded for requests per minute" } })), "rate");
  assert.equal(kind("claude", 529, JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } })), "down");
  assert.equal(kind("openai", 502, "<!DOCTYPE html><html>bad gateway</html>"), "down");
  assert.ok(K.transient("rate") && K.transient("down") && !K.transient("no-credit"));
});

test("an unknown error keeps the provider's words, never raw HTML", () => {
  const r = K.explain("openai", 400, JSON.stringify({ error: { message: "Something odd" } }));
  assert.equal(r.kind, "other");
  assert.match(r.message, /\(HTTP 400\): Something odd/);
});

test("needsKeys: the overlay offers Open Keys for every sentence only the Keys section fixes, and for nothing else", () => {
  const msg = (p, st, b, m) => "Translation failed (German): " + K.explain(p, st, b, m).message;
  assert.ok(K.needsKeys(msg("openai", 401, "{}")));
  assert.ok(K.needsKeys(msg("openai", 429, JSON.stringify({ error: { type: "insufficient_quota" } }))));
  assert.ok(K.needsKeys(msg("claude", 404, JSON.stringify({ error: { type: "not_found_error" } }), "claude-opus-5-5")));
  assert.ok(K.needsKeys(msg("gemini", 403, "{}")));
  assert.ok(K.needsKeys(msg("openai", 400, JSON.stringify({ error: { code: "unsupported_country_region_territory" } }))));
  assert.ok(K.needsKeys("No Anthropic API key yet — open the SubVibe popup and paste your key."));
  assert.ok(!K.needsKeys(msg("openai", 429, "{}")), "a rate limit clears by itself");
  assert.ok(!K.needsKeys(msg("claude", 529, "{}")), "an outage clears by itself");
  assert.ok(!K.needsKeys("No subtitles found for this clip."));
  assert.ok(!K.needsKeys(""));
});
