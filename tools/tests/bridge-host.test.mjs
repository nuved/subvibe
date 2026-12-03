// The Perl bridge (bridge/subvibe-claude-host.pl) against a fake `claude`: Chrome's framing
// with non-ASCII text (byte lengths, not characters), a prompt bigger than a pipe buffer,
// the unknown-model retry, the timeout, and the log line. HOME is a temp folder: the
// real ~/.subvibe is never touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOST = new URL("../../bridge/subvibe-claude-host.pl", import.meta.url).pathname;
const home = fs.mkdtempSync(path.join(os.tmpdir(), "svbridge-"));
const fake = path.join(home, "fake-claude");
fs.writeFileSync(fake, `#!/usr/bin/perl
binmode STDIN; binmode STDOUT;
if ($ARGV[0] eq "--version") { print "9.9.9 (Claude Code)\\n"; exit 0 }
my %a; for (my $i = 0; $i < @ARGV; $i++) { if ($ARGV[$i] =~ /^(--[a-z-]+)=(.*)$/s) { $a{$1} = $2 } elsif ($ARGV[$i] =~ /^--/) { $a{$ARGV[$i]} = $ARGV[$i + 1] } }
if (($a{"--model"} // "") eq "no-such-model") { print STDERR "There's an issue with the selected model (no-such-model).\\n"; exit 1 }
local $/; my $in = <STDIN>;
if (($a{"--input-format"} // "") eq "stream-json") { # images: report what arrived, as stream events
  if ($in =~ /SLEEPIMG/) { $| = 1; print '{"type":"system","subtype":"init"}' . "\n"; sleep 60 }
  my @t = ($in =~ /"type":"(image|text)"/g); my $mt = join ",", ($in =~ m{"media_type":"(image/[a-z]+)"}g);
  print '{"type":"system","subtype":"init"}' . "\n";
  print '{"type":"result","is_error":false,"result":"' . join("+", @t) . " " . $mt . ' out=' . ($a{"--output-format"} // "") . ' verbose=' . (exists $a{"--verbose"} ? 1 : 0) . '","usage":{"input_tokens":1,"output_tokens":1},"modelUsage":{"m":{}}}' . "\n";
  exit 0;
}
if ($in =~ /SLEEP/) { sleep 60 }
my $big = "x" x (($in =~ /BIGOUT/) ? 300000 : 0);
my $bytes = length($in); utf8::decode($in); binmode STDOUT, ":utf8";
my $echo = substr($in, 0, 40); $echo =~ s/(["\\\\])/\\\\$1/g;
print '{"type":"result","is_error":false,"result":"' . $echo . $big . '","usage":{"input_tokens":' . $bytes . ',"output_tokens":3},"modelUsage":{"' . ($a{"--model"} // "default") . '":{}}}';
`, { mode: 0o755 });

function talk(msg) {
  return new Promise((resolve, reject) => {
    const p = spawn("/usr/bin/perl", [HOST], { env: { PATH: process.env.PATH, HOME: home, SUBVIBE_CLAUDE_BIN: fake } });
    const chunks = [];
    p.stdout.on("data", (d) => chunks.push(d));
    p.on("error", reject);
    p.on("close", () => {
      const buf = Buffer.concat(chunks);
      if (buf.length < 4) return resolve(null);
      const len = buf.readUInt32LE(0);
      assert.equal(buf.length, 4 + len, "the length header counts bytes");
      resolve(JSON.parse(buf.subarray(4).toString("utf8")));
    });
    const body = Buffer.from(JSON.stringify(msg), "utf8"), hdr = Buffer.alloc(4);
    hdr.writeUInt32LE(body.length);
    p.stdin.end(Buffer.concat([hdr, body]));
  });
}

test("ping names the bridge version and the CLI", async () => {
  const r = await talk({ type: "ping" });
  assert.equal(r.ok, true); assert.equal(r.version, "3"); assert.match(r.claude, /9\.9\.9/); assert.equal(r.bin, fake);
});

test("a Persian prompt goes through byte-exact both ways", async () => {
  const prompt = "سلام، این یک زیرنویس است — ok";
  const r = await talk({ type: "chat", prompt, system: "translate", model: "claude-sonnet-5-5" });
  assert.equal(r.ok, true);
  assert.ok(r.envelope.result.startsWith("سلام"), "UTF-8 survives: " + r.envelope.result);
  assert.equal(r.envelope.usage.input_tokens, Buffer.byteLength(prompt, "utf8"));
  assert.ok(r.envelope.modelUsage["claude-sonnet-5-5"]);
});

test("a 200 KB prompt and a 300 KB answer don't stall the pipes", async () => {
  const prompt = "BIGOUT " + "ä".repeat(100000);
  const r = await talk({ type: "chat", prompt });
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  assert.equal(r.envelope.usage.input_tokens, Buffer.byteLength(prompt, "utf8"));
  assert.ok(r.envelope.result.length > 300000);
});

test("an unknown model is retried once on the plan's default", async () => {
  const r = await talk({ type: "chat", prompt: "hi", model: "no-such-model" });
  assert.equal(r.ok, true);
  assert.ok(r.envelope.modelUsage.default, "ran without --model");
});

test("empty prompt, unknown type and a bad model name are refused or dropped", async () => {
  assert.equal((await talk({ type: "chat", prompt: "  " })).error, "empty prompt");
  assert.equal((await talk({ type: "rm -rf" })).error, "unknown request type");
  const r = await talk({ type: "chat", prompt: "hi", model: "--dangerous; rm" });
  assert.ok(r.envelope.modelUsage.default, "a model that isn't an id never reaches the command line");
});

test("claude quitting before it has read a long prompt doesn't kill the bridge: the retry still runs", async () => {
  // The fake exits on the unknown model without reading stdin; 3 MB is far more than a pipe holds.
  const r = await talk({ type: "chat", prompt: "x".repeat(3_000_000), model: "no-such-model" });
  assert.ok(r, "the bridge answered (it used to die of SIGPIPE)");
  assert.equal(r.ok, true, r && r.error);
  assert.ok(r.envelope.modelUsage.default, "ran again without --model");
});

test("a call with pictures that runs out of time says timed out, not non-JSON", { timeout: 40000 }, async () => {
  const px = Buffer.from("fake-jpeg").toString("base64");
  const r = await talk({ type: "chat", prompt: "SLEEPIMG", maxSeconds: 20, images: [{ media_type: "image/jpeg", data: px }] });
  assert.equal(r.ok, false); assert.match(r.error, /timed out after 20s/);
});

test("a call past maxSeconds is killed and reported", { timeout: 40000 }, async () => {
  const t0 = Date.now();
  const r = await talk({ type: "chat", prompt: "SLEEP", maxSeconds: 20 });
  assert.equal(r.ok, false); assert.match(r.error, /timed out after 20s/);
  assert.ok(Date.now() - t0 < 30000);
});

test("each call leaves one line in ~/.subvibe/bridge.log", () => {
  const log = fs.readFileSync(path.join(home, ".subvibe", "bridge.log"), "utf8");
  assert.match(log, /ping ok 9\.9\.9/);
  assert.match(log, /chat ok claude -p model=claude-sonnet-5-5 in=\d+ out=3/);
});

test("images go to claude as one stream-json message, pictures first; bad ones are refused", async () => {
  const px = Buffer.from("fake-jpeg").toString("base64");
  const r = await talk({ type: "chat", prompt: "what is on the board?", images: [{ media_type: "image/jpeg", data: px }, { media_type: "image/png", data: px }] });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.envelope.result, "image+image+text image/jpeg,image/png out=stream-json verbose=1");
  for (const bad of [[{ media_type: "image/svg+xml", data: px }], [{ media_type: "image/png", data: "not base64!" }], "x", new Array(25).fill({ media_type: "image/png", data: px })]) {
    const b = await talk({ type: "chat", prompt: "p", images: bad });
    assert.equal(b.ok, false); assert.match(b.error, /image/);
  }
});
