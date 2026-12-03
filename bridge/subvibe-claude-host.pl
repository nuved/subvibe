#!/usr/bin/perl
# SubVibe -> Claude Code bridge (native messaging host), in the Perl every Mac and Linux
# box already has, so nobody installs Node for it (Claude Code's own installer doesn't
# bring Node). Same protocol and behaviour as the older subvibe-claude-host.mjs:
#   { type: "ping" }                                   -> { ok: true, version, claude, bin }
#   { type: "chat", system, prompt, model?, schema?, effort?, maxSeconds?, images? }
#     images (v3): [{ media_type: "image/jpeg"|"image/png"|"image/webp", data: base64 }], up to 24,
#     sent to claude as one stream-json user message (pictures first, then the prompt)
#                                                      -> { ok: true, envelope }  (claude's --output-format json, verbatim)
#                                                      -> { ok: false, error }
# Chrome's framing on stdio: 4-byte little-endian length + UTF-8 JSON, both ways.
# No tools are allowed: the CLI only answers. Installed by bridge/install.sh, which
# fills in __CLAUDE_BIN__. Tests: tools/tests/bridge-host.test.mjs.
use strict;
use warnings;
use IPC::Open3 qw(open3);
use IO::Select;
use POSIX qw(WNOHANG);
use Symbol qw(gensym);
use JSON::PP;
use File::Path qw(make_path);
use Time::HiRes qw(time);

my $VERSION    = "3";
my $CLAUDE_BIN = $ENV{SUBVIBE_CLAUDE_BIN} || '__CLAUDE_BIN__'; # single quotes: a path with @ or $ stays a path
my $HOME       = $ENV{HOME} || (getpwuid($<))[7];
my $DIR        = "$HOME/.subvibe";
my $LOG        = "$DIR/bridge.log";
my $JSON       = JSON::PP->new->utf8->canonical;    # bytes in, bytes out: lengths are byte counts

binmode STDIN;
binmode STDOUT;

# One line per call in ~/.subvibe/bridge.log, the user's own proof that a translation went
# through claude -p here (`tail -f` it). Rotated once at 1 MB; never fails a call.
sub logline {
  my ($line) = @_;
  eval {
    make_path($DIR) unless -d $DIR;
    rename($LOG, "$LOG.1") if -s $LOG && -s $LOG > 1_000_000;
    my @t = gmtime();
    my $ts = sprintf("%04d-%02d-%02dT%02d:%02d:%02dZ", $t[5] + 1900, $t[4] + 1, @t[3, 2, 1, 0]);
    open(my $fh, ">>", $LOG) or return;
    binmode $fh, ":utf8";
    print $fh "$ts $line\n";
    close $fh;
  };
}

sub read_exact {
  my ($n) = @_;
  my $buf = "";
  while (length($buf) < $n) {
    my $got = sysread(STDIN, $buf, $n - length($buf), length($buf));
    return undef unless $got;    # 0 = Chrome closed the pipe
  }
  return $buf;
}

sub write_message {
  my ($obj) = @_;
  my $payload = $JSON->encode($obj);
  my $out = pack("V", length($payload)) . $payload;
  my $off = 0;
  while ($off < length($out)) {
    my $w = syswrite(STDOUT, $out, length($out) - $off, $off);
    last unless defined $w;
    $off += $w;
  }
}

# Run claude with args, stdin = $input (bytes). Reads stdout and stderr while writing stdin,
# so a long prompt or a long answer can't fill a pipe and stall both sides.
sub run {
  my ($args, $input, $timeout) = @_;
  make_path($DIR) unless -d $DIR;
  local $ENV{CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC} = "1";
  # claude may exit before it has read all of a long prompt (an unknown model, with megabytes of
  # frames queued): the write then fails with EPIPE, handled below, instead of killing this host.
  local $SIG{PIPE} = "IGNORE";
  my ($in, $out, $err) = (undef, undef, gensym);
  my $pid = eval {
    chdir $DIR;    # no project settings, no MCP config: run from ~/.subvibe
    open3($in, $out, $err, $CLAUDE_BIN, @$args);
  };
  return { code => -1, out => "", err => "could not start $CLAUDE_BIN: " . ($@ || $!) } unless $pid;
  binmode $_ for ($in, $out, $err);
  my ($o, $e) = ("", "");
  my $pending = defined $input ? $input : "";
  my $rsel = IO::Select->new($out, $err);
  my $wsel = IO::Select->new();
  if (length $pending) { $wsel->add($in) } else { close $in }
  my $deadline = time + $timeout;
  my $timed_out = 0;
  while ($rsel->count || $wsel->count) {
    my $left = $deadline - time;
    if ($left <= 0) { $timed_out = 1; last }
    my ($r, $w) = IO::Select->select($rsel, $wsel, undef, $left > 1 ? 1 : $left);
    for my $fh (@{ $w || [] }) {
      my $n = syswrite($fh, $pending, 65536);
      if (!defined $n) { $wsel->remove($fh); close $fh; $pending = ""; next }
      substr($pending, 0, $n, "");
      if (!length $pending) { $wsel->remove($fh); close $fh }
    }
    for my $fh (@{ $r || [] }) {
      my $n = sysread($fh, my $chunk, 65536);
      if (!$n) { $rsel->remove($fh); close $fh; next }
      if ($fh == $out) { $o .= $chunk } else { $e .= $chunk }
    }
  }
  if ($timed_out) {
    kill 9, $pid;
    waitpid($pid, 0);
    return { code => -1, out => $o, err => "timed out after " . int($timeout) . "s" };
  }
  waitpid($pid, 0);
  return { code => $? >> 8, out => $o, err => $e };
}

sub first_line { my ($s) = @_; $s =~ s/^\s+|\s+$//g; return (split /\n/, $s)[0] // "" }
sub oneline    { my ($s, $n) = @_; $s //= ""; $s =~ s/\s+/ /g; return substr($s, 0, $n) }

sub ping {
  my $r = run(["--version"], undef, 15);
  logline("ping " . ($r->{code} == 0 ? "ok " . first_line($r->{out}) : "FAIL " . oneline($r->{err} || $r->{out}, 120)));
  return { ok => JSON::PP::false, error => "claude --version failed: " . substr($r->{err} || $r->{out}, 0, 200) } if $r->{code} != 0;
  return { ok => JSON::PP::true, version => $VERSION, claude => first_line($r->{out}), bin => $CLAUDE_BIN };
}

sub str { my ($v) = @_; return defined $v && !ref $v ? "$v" : "" }

sub chat {
  my ($msg) = @_;
  my $prompt = str($msg->{prompt});
  return { ok => JSON::PP::false, error => "empty prompt" } unless $prompt =~ /\S/;
  # Lean on purpose (measured 2026-11-13): a plain `claude -p` loaded every MCP server's
  # tools and the user's settings: 98,445 input tokens for one subtitle line; this: 634.
  # Login still comes from the keychain (no --bare).
  my @args = ("-p", "--output-format", "json", "--no-session-persistence", "--tools", "",
    "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--setting-sources", "project");
  my $system = str($msg->{system});
  push @args, "--system-prompt=$system" if $system =~ /\S/;
  my $model = str($msg->{model}); $model =~ s/^\s+|\s+$//g;
  push @args, "--model=$model" if $model =~ /^[a-z0-9][a-z0-9.-]*$/i;
  push @args, "--json-schema=" . JSON::PP->new->canonical->encode($msg->{schema}) if ref $msg->{schema} eq "HASH";
  my $effort = str($msg->{effort});
  push @args, "--effort=$effort" if $effort =~ /^(low|medium|high|max)$/;
  my $secs = ($msg->{maxSeconds} // 0) =~ /^\d+(\.\d+)?$/ ? $msg->{maxSeconds} : 0;
  my $timeout = $secs ? $secs : 180;
  $timeout = 20 if $timeout < 20;
  $timeout = 600 if $timeout > 600;
  my $bytes = $prompt; utf8::encode($bytes);
  # Pictures (board frames for a skill): the same call, but the prompt goes in as one
  # stream-json user message whose content is the images and then the text.
  my $imgs = images($msg->{images});
  return { ok => JSON::PP::false, error => $imgs } unless ref $imgs;
  if (@$imgs) {
    @args = map { $_ eq "json" ? "stream-json" : $_ } @args;
    splice @args, 1, 0, "--input-format", "stream-json", "--verbose";
    $bytes = JSON::PP->new->utf8->canonical->encode({ type => "user", message => { role => "user",
      content => [ (map { { type => "image", source => { type => "base64", media_type => $_->{media_type}, data => $_->{data} } } } @$imgs),
                   { type => "text", text => $prompt } ] } }) . "\n";
  }
  # Arguments go to exec as bytes too.
  utf8::encode($_) for @args;
  my $t0 = time;
  my $r = run(\@args, $bytes, $timeout);
  # Unknown --model on this plan/version -> exit != 0 and a message about the model;
  # retry on the plan's default once. Only for that message, not any failure that says "model".
  if ($r->{code} != 0 && length $model
      && ($r->{err} . " " . $r->{out}) =~ /(invalid|unknown|unsupported|not (found|available|supported)|no access)[^.\n]{0,40}\bmodel|\bmodel\b[^.\n]{0,60}(invalid|unknown|unsupported|not (found|available|supported|exist)|no access)|issue with the selected model|unrecognized_model/i) {
    my @plain = grep { !/^--model=/ } @args;
    $r = run(\@plain, $bytes, $timeout);
  }
  # A call that ran out of time is a timeout whatever it had printed by then (with images the
  # stream already holds events); the extension falls back to a faster model on these words.
  if ($r->{code} == -1 && ($r->{err} || "") =~ /^timed out/) {
    logline("chat FAIL timeout model=" . ($model || "default") . " " . $r->{err});
    return { ok => JSON::PP::false, error => "claude " . $r->{err} };
  }
  if ($r->{code} != 0 && $r->{out} !~ /\S/) {
    logline("chat FAIL exit=$r->{code} model=" . ($model || "default") . " " . oneline($r->{err}, 160));
    return { ok => JSON::PP::false, error => "claude exited $r->{code}: " . substr($r->{err} || "no output", 0, 400) };
  }
  my $env;
  if (@$imgs) { # stream-json: one event per line; the last "result" event is the envelope
    for my $line (split /\n/, $r->{out}) { my $e = eval { JSON::PP->new->utf8->decode($line) }; $env = $e if ref $e eq "HASH" && str($e->{type}) eq "result" }
  } else { $env = eval { JSON::PP->new->utf8->decode($r->{out}) } }
  if (ref $env ne "HASH") { logline("chat FAIL non-JSON output"); return { ok => JSON::PP::false, error => "claude returned non-JSON output: " . substr($r->{out}, 0, 200) } }
  my $u = ref $env->{usage} eq "HASH" ? $env->{usage} : {};
  my $ran = ref $env->{modelUsage} eq "HASH" ? ((sort keys %{ $env->{modelUsage} })[0] // "") : "";
  my $iserr = $env->{is_error} ? 1 : 0;
  logline("chat " . ($iserr ? "ERROR " : "ok ") . "claude -p model=" . ($ran || $model || "default")
    . " in=" . ($u->{input_tokens} || 0) . " out=" . ($u->{output_tokens} || 0)
    . " cache_r=" . ($u->{cache_read_input_tokens} || 0) . " cache_w=" . ($u->{cache_creation_input_tokens} || 0)
    . " ms=" . int((time - $t0) * 1000) . " prompt_chars=" . length($prompt) . (@$imgs ? " images=" . scalar(@$imgs) : "")
    . ($iserr ? " " . substr(str($env->{result}), 0, 120) : ""));
  return { ok => JSON::PP::true, envelope => $env };
}

# Checked images, or an error string.
sub images {
  my ($list) = @_;
  return [] unless defined $list;
  return "images must be a list" unless ref $list eq "ARRAY";
  return "too many images (24 at most)" if @$list > 24;
  my ($out, $total) = ([], 0);
  for my $i (@$list) {
    return "bad image" unless ref $i eq "HASH";
    my $mt = str($i->{media_type}); my $d = str($i->{data});
    return "bad image type" unless $mt =~ m{^image/(jpeg|png|webp)$};
    return "bad image data" unless length $d && $d =~ m{^[A-Za-z0-9+/]+={0,2}$};
    $total += length $d;
    return "images too large (20 MB at most)" if $total > 20 * 1024 * 1024;
    push @$out, { media_type => $mt, data => $d };
  }
  return $out;
}

sub handle {
  my ($msg) = @_;
  my $res = eval {
    return { ok => JSON::PP::false, error => "bad request" } unless ref $msg eq "HASH";
    my $type = str($msg->{type});
    return ping() if $type eq "ping";
    return chat($msg) if $type eq "chat";
    return { ok => JSON::PP::false, error => "unknown request type" };
  };
  return $res || { ok => JSON::PP::false, error => "bridge error: " . oneline($@, 200) };
}

while (1) {
  my $hdr = read_exact(4);
  last unless defined $hdr;
  my $len = unpack("V", $hdr);
  if ($len > 64 * 1024 * 1024) { write_message({ ok => JSON::PP::false, error => "request too large" }); last }
  my $payload = read_exact($len);
  last unless defined $payload;
  my $msg = eval { $JSON->decode($payload) };
  if (!defined $msg) { write_message({ ok => JSON::PP::false, error => "bad request payload" }); next }
  write_message(handle($msg));
}
exit 0;
