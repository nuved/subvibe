// SubVibe — turns a provider's HTTP error into one plain sentence the user can act on
// (pure logic, node-testable). The popup's key Check and the overlay's "Translation
// failed" line both use it, so a key that ran out of credit says so in both places
// instead of "rate limited" or "HTTP 400". Attached to globalThis like shared/pricing.js.
(function (g) {
  const NAME = { openai: "OpenAI", claude: "Anthropic", gemini: "Google" };
  const BILLING = {
    openai: "platform.openai.com/settings/organization/billing",
    claude: "console.anthropic.com/settings/billing",
    gemini: "aistudio.google.com",
  };
  const KEYS = {
    openai: "platform.openai.com/api-keys",
    claude: "console.anthropic.com/settings/keys",
    gemini: "aistudio.google.com/apikey",
  };

  // The provider's own error code/type/message, whatever shape the body has.
  function parts(body) {
    let j = null;
    try { j = typeof body === "string" ? JSON.parse(body) : body; } catch (e) { j = null; }
    const e = (j && (j.error || j)) || {};
    const text = typeof body === "string" ? body : JSON.stringify(body || "");
    return {
      code: String(e.code || "").toLowerCase(),
      type: String(e.type || e.status || "").toLowerCase(),
      msg: String(e.message || "").toLowerCase(),
      raw: String(e.message || "").replace(/\s+/g, " ").trim(),
      html: /^\s*<(?:!doctype|html|\?xml)/i.test(text || ""),
    };
  }

  // → { kind, message }. kind: bad-key | no-credit | no-model | region | rate | down | other.
  // `model` (optional) names the model the user picked, for the no-model sentence.
  function explain(provider, status, body, model) {
    const who = NAME[provider] || "The provider";
    const p = parts(body);
    const all = p.code + " " + p.type + " " + p.msg;
    const m = model ? " " + model : " this model";
    if (status === 401 || /invalid_api_key|authentication_error|api_key_invalid|api key not valid|incorrect api key/.test(all))
      return { kind: "bad-key", message: `${who} doesn't accept this key: it's mistyped, revoked or expired. Make a new one at ${KEYS[provider] || "the provider's site"}.` };
    // The provider's own code decides before any word in the message: OpenAI's rate-limit text for
    // an account without a payment method ends with advice about billing, and is still a rate limit.
    if (/rate_limit/.test(p.code + " " + p.type) && !/insufficient_quota/.test(all))
      return { kind: "rate", message: `${who} is limiting how fast this key can go. SubVibe slows down and keeps trying.` };
    if (/insufficient_quota|credit balance|billing|exceeded your current quota|payment/.test(all))
      return { kind: "no-credit", message: `The key works, but the ${who} account has no credit left. Add credit at ${BILLING[provider] || "the provider's billing page"}.` };
    if (/unsupported_country|region|location is not supported|user location/.test(all))
      return { kind: "region", message: `${who} doesn't serve this key from your country or region.` };
    if (status === 404 || /model_not_found|not_found_error|does not have access to model|model.*(not exist|not found)/.test(all))
      return { kind: "no-model", message: `The key works, but it can't use${m}. Pick another model, or check the key's project or plan.` };
    if (status === 403 || /permission_error|permission_denied/.test(all))
      return { kind: "no-model", message: `The key works, but it isn't allowed to do this. A restricted key needs access to${m}.` };
    if (status === 429 || /rate_limit|resource_exhausted/.test(all))
      return { kind: "rate", message: `${who} is limiting how fast this key can go. SubVibe slows down and keeps trying.` };
    if (status >= 500 || /overloaded/.test(all) || p.html)
      return { kind: "down", message: `${who} is having trouble right now. SubVibe keeps trying.` };
    return { kind: "other", message: `${who} said no (HTTP ${status || "?"})${p.raw && !p.html ? ": " + p.raw.slice(0, 120) : ""}.` };
  }

  // A rate limit or an outage clears by itself; everything else needs the user.
  const transient = (kind) => kind === "rate" || kind === "down";

  // A line the overlay shows that only the popup's Keys section can fix: no key yet, or a
  // bad-key / no-credit / no-model / region sentence from explain() above.
  const KEY_FIX = /API key yet|doesn't accept this key|has no credit left|The key works, but|doesn't serve this key/;
  const needsKeys = (text) => KEY_FIX.test(String(text || ""));

  g.SV_KEYCHECK = { explain, transient, needsKeys, NAME };
})(globalThis);
