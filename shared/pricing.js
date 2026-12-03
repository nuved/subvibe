// SubVibe — per-provider pricing constants + cost estimator (pure logic, node-testable).
// Attached to globalThis so plain <script src> includes, the worker's
// importScripts, AND node:test all share it. NOT loaded as a content script.
(function (g) {
  const PRICE_IN = 0.15 / 1e6, PRICE_OUT = 0.60 / 1e6; // gpt-4o-mini, USD per token (and rows that name no model)
  // gpt-6-luna: $0.10 / $0.50 per 1M (developers.openai.com/api/docs/pricing, read 2026-12-03).
  const LUNA_IN = 0.10 / 1e6, LUNA_OUT = 0.50 / 1e6;
  // Claude Sonnet 4.6 — verified via WebFetch against
  // https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-07-23):
  // $3 / MTok input, $15 / MTok output.
  const CLAUDE_PRICE_IN = 3 / 1e6, CLAUDE_PRICE_OUT = 15 / 1e6;
  // Claude Haiku 4.5 — $1 / MTok input, $5 / MTok output (list price).
  const HAIKU_PRICE_IN = 1 / 1e6, HAIKU_PRICE_OUT = 5 / 1e6;
  // gemini-2.5-flash-preview-tts — verified via WebFetch/curl against
  // https://ai.google.dev/gemini-api/docs/pricing (checked 2026-07-24, Standard
  // tier): $10.00 / 1M output (audio) tokens, 25 audio tokens/sec →
  // (25*60/1e6)*10.00 = $0.015/min, same shape as SV_VOICES.dubEstimateUSDGemini
  // in shared/voices.js (kept in sync there; duplicated here since library.js
  // doesn't load shared/voices.js).
  // 2026-10-03: gemini-3.8-flash-tts, $9.00 / 1M audio tokens × 25 tokens/s → $0.0135/min (doubles 2027-01-01).
  const GEMINI_TTS_USD_PER_MIN = 0.0135;
  // gemini-3.5-flash-lite (Live's briefing): $0.30 / $2.50 per 1M tokens, output counted with
  // thinking tokens. ai.google.dev/gemini-api/docs/pricing, Standard tier, read 2026-12-03.
  const GEMINI_LITE_IN = 0.30 / 1e6, GEMINI_LITE_OUT = 2.50 / 1e6;
  const estCost = (c) => {
    if (c && c.kind === "tts") {
      const perMin = c.provider === "gemini" ? GEMINI_TTS_USD_PER_MIN : 0.015; // gpt-4o-mini-tts ≈ $0.015/min too
      return ((c.durMs || 0) / 60000) * perMin;
    }
    if (c && c.provider === "gemini") return (c.inTok || 0) * GEMINI_LITE_IN + (c.outTok || 0) * GEMINI_LITE_OUT;
    if (c && c.provider === "claude-cli") return 0; // Claude Code bridge: covered by the user's subscription, not metered
    const isClaude = c && c.provider === "claude";
    // Two Claude tiers since the model became selectable; rows without a model
    // field predate the picker and were all Sonnet — keep Sonnet rates for them.
    const isHaiku = isClaude && /haiku/.test((c && c.model) || "");
    const isLuna = !isClaude && /^gpt-6-luna/.test((c && c.model) || "");
    const pin = isHaiku ? HAIKU_PRICE_IN : isClaude ? CLAUDE_PRICE_IN : isLuna ? LUNA_IN : PRICE_IN;
    const pout = isHaiku ? HAIKU_PRICE_OUT : isClaude ? CLAUDE_PRICE_OUT : isLuna ? LUNA_OUT : PRICE_OUT;
    let usd = ((c && c.inTok) || 0) * pin + ((c && c.outTok) || 0) * pout;
    // Anthropic bills cached prompt reads at 10% and cache writes at 125% of the
    // model's own input price; those token counts arrive SEPARATE from
    // input_tokens. (OpenAI folds cached tokens into prompt_tokens — its
    // automatic 50% discount isn't modeled here, so OpenAI estimates read
    // slightly high, never low.)
    if (isClaude) usd += ((c && c.cacheR) || 0) * pin * 0.1 + ((c && c.cacheW) || 0) * pin * 1.25;
    return usd;
  };

  // Mean estimated cost of the last `last` successful calls whose Activity title starts with `prefix`; null when none.
  const avgCost = (recs, prefix, last) => {
    const hits = (recs || []).filter((r) => r && String(r.title || "").startsWith(prefix) && r.ok !== false).slice(-last);
    return hits.length ? hits.reduce((sum, r) => sum + estCost(r), 0) / hits.length : null;
  };

  g.SV_PRICING = {
    PRICE_IN, PRICE_OUT, CLAUDE_PRICE_IN, CLAUDE_PRICE_OUT, HAIKU_PRICE_IN, HAIKU_PRICE_OUT, GEMINI_TTS_USD_PER_MIN, estCost, avgCost,
  };
})(globalThis);
