import test from "node:test";
import assert from "node:assert/strict";
import {
  getInviteSessionSecret,
  INVITE_SESSION_SECRET_MIN_LENGTH,
  isInviteSessionConfigured,
} from "../src/lib/auth-config";
import { isSameOrigin } from "../src/lib/auth-failure";
import {
  createInviteSessionToken,
  INVITE_SESSION_MAX_AGE_SECONDS,
  verifyInviteSessionToken,
} from "../src/lib/invite-session";
import {
  AttemptLimiter,
  clientIp,
  combineLimitStatus,
  INVITE_FAILURE_WINDOW_MS,
  INVITE_FAILURES_KEY,
  INVITE_USER_FAILURE_LIMIT,
  limitStatus,
  NOT_LIMITED,
  persistedFailureStatus,
  persistedFailureUpdate,
  pruneFailures,
  readPersistedFailures,
} from "../src/lib/rate-limit";

const env = process.env as Record<string, string | undefined>;

function withEnv(vars: Record<string, string | undefined>, run: () => void) {
  const saved = Object.fromEntries(
    Object.keys(vars).map((key) => [key, env[key]]),
  );
  try {
    for (const [key, value] of Object.entries(vars)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
    run();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
  }
}

// Mirrors Clerk updateUserMetadata: nested objects are merged, null deletes.
function deepMerge(
  target: Record<string, unknown>,
  patch: Record<string, unknown>,
) {
  const result: Record<string, unknown> = { ...target };
  for (const [key, value] of Object.entries(patch)) {
    const existing = result[key];
    if (value === null) delete result[key];
    else if (
      typeof value === "object" &&
      !Array.isArray(value) &&
      existing &&
      typeof existing === "object" &&
      !Array.isArray(existing)
    )
      result[key] = deepMerge(
        existing as Record<string, unknown>,
        value as Record<string, unknown>,
      );
    else result[key] = value;
  }
  return result;
}

const WINDOW = INVITE_FAILURE_WINDOW_MS;
const NOW = 1_800_000_000_000;

test("failure pruning drops expired and invalid timestamps and clamps future ones", () => {
  assert.deepEqual(
    pruneFailures(
      [NOW - 10, NOW - WINDOW, Number.NaN, NOW + 5_000, NOW - WINDOW + 1],
      NOW,
    ),
    [NOW - WINDOW + 1, NOW - 10, NOW],
  );
  assert.deepEqual(pruneFailures([], NOW), []);
});

test("limit status allows four failures, blocks the fifth, and computes Retry-After", () => {
  const four = [NOW - 4000, NOW - 3000, NOW - 2000, NOW - 1000];
  assert.deepEqual(limitStatus(four, NOW, 5), NOT_LIMITED);
  const five = [NOW - 60_000, ...four];
  assert.deepEqual(limitStatus(five, NOW, 5), {
    limited: true,
    retryAfterSeconds: Math.ceil((WINDOW - 60_000) / 1000),
  });
  // With more failures than the maximum, the limit lifts once enough leave.
  const six = [NOW - 120_000, ...five];
  assert.equal(
    limitStatus(six, NOW, 5).retryAfterSeconds,
    Math.ceil((WINDOW - 60_000) / 1000),
  );
  assert.equal(limitStatus([NOW - WINDOW + 1], NOW, 1).retryAfterSeconds, 1);
  assert.deepEqual(
    combineLimitStatus(
      NOT_LIMITED,
      { limited: true, retryAfterSeconds: 30 },
      { limited: true, retryAfterSeconds: 90 },
    ),
    { limited: true, retryAfterSeconds: 90 },
  );
  assert.deepEqual(combineLimitStatus(NOT_LIMITED, NOT_LIMITED), NOT_LIMITED);
});

test("in-memory limiter limits per key, expires, forgets one reservation, and stays bounded", () => {
  const limiter = new AttemptLimiter(5, WINDOW, 3);
  for (let i = 0; i < 4; i += 1)
    assert.equal(limiter.recordFailure("user_a", NOW + i).limited, false);
  assert.equal(limiter.recordFailure("user_a", NOW + 4).limited, true);
  assert.equal(limiter.status("user_b", NOW).limited, false);
  assert.equal(limiter.status("user_a", NOW + WINDOW).limited, false);

  limiter.clear("user_a");
  for (let i = 0; i < 5; i += 1) limiter.recordFailure("user_a", NOW + i);
  limiter.forgetFailure("user_a", NOW + 2);
  assert.equal(limiter.status("user_a", NOW + 10).limited, false);

  for (const key of ["k1", "k2", "k3", "k4", "k5"])
    limiter.recordFailure(key, NOW);
  assert.ok(limiter.size <= 3);
});

test("persisted failures parse defensively and mark stale keys", () => {
  for (const metadata of [
    undefined,
    null,
    {},
    { [INVITE_FAILURES_KEY]: [NOW] },
    { [INVITE_FAILURES_KEY]: "x" },
    { [INVITE_FAILURES_KEY]: null },
  ])
    assert.deepEqual(readPersistedFailures(metadata, NOW), {
      entries: [],
      stale: [],
    });

  const failures = readPersistedFailures(
    {
      [INVITE_FAILURES_KEY]: {
        b: NOW - 1000,
        a: NOW - 2000,
        old: NOW - WINDOW,
        bad: "1",
        none: null,
      },
    },
    NOW,
  );
  assert.deepEqual(failures.entries, [
    ["a", NOW - 2000],
    ["b", NOW - 1000],
  ]);
  assert.deepEqual(failures.stale.sort(), ["bad", "none", "old"]);
});

test("persisted update caps entries, removes stale keys, and adds the attempt", () => {
  const failures = readPersistedFailures(
    {
      [INVITE_FAILURES_KEY]: Object.fromEntries([
        ...Array.from({ length: 7 }, (_, i) => [
          `f${i}`,
          NOW - 7000 + i * 1000,
        ]),
        ["old", NOW - WINDOW - 1],
      ]),
    },
    NOW,
  );
  const update = persistedFailureUpdate(failures, "new", NOW);
  const kept = Object.entries(update).filter(([, value]) => value !== null);
  assert.equal(kept.length, INVITE_USER_FAILURE_LIMIT);
  assert.equal(update.new, NOW);
  assert.equal(update.f6, NOW - 1000);
  for (const key of ["old", "f0", "f1", "f2"]) assert.equal(update[key], null);
});

test("persisted limit blocks the sixth attempt and counts concurrent attempts", () => {
  let metadata: Record<string, unknown> = { inviteVerifiedAt: "x" };
  for (let i = 0; i < INVITE_USER_FAILURE_LIMIT; i += 1) {
    const now = NOW + i * 1000;
    const failures = readPersistedFailures(metadata, now);
    assert.equal(persistedFailureStatus(failures, now).limited, false);
    metadata = deepMerge(metadata, {
      [INVITE_FAILURES_KEY]: persistedFailureUpdate(failures, `a${i}`, now),
    });
  }
  assert.equal(metadata.inviteVerifiedAt, "x");
  const blocked = persistedFailureStatus(
    readPersistedFailures(metadata, NOW + 5000),
    NOW + 5000,
  );
  assert.equal(blocked.limited, true);
  assert.equal(blocked.retryAfterSeconds, Math.ceil((WINDOW - 5000) / 1000));
  assert.equal(
    persistedFailureStatus(
      readPersistedFailures(metadata, NOW + WINDOW),
      NOW + WINDOW,
    ).limited,
    false,
  );

  // Six requests that all read the same empty state are merged by Clerk, and
  // the one that sees five other attempts is refused.
  const stale = readPersistedFailures({}, NOW);
  let merged: Record<string, unknown> = {};
  const seen: boolean[] = [];
  for (let i = 0; i < 6; i += 1) {
    merged = deepMerge(merged, {
      [INVITE_FAILURES_KEY]: persistedFailureUpdate(stale, `p${i}`, NOW),
    });
    seen.push(
      persistedFailureStatus(readPersistedFailures(merged, NOW), NOW, {
        excludeId: `p${i}`,
      }).limited,
    );
  }
  assert.deepEqual(seen, [false, false, false, false, false, true]);

  // Success clears the record.
  merged = deepMerge(merged, { [INVITE_FAILURES_KEY]: null });
  assert.equal(merged[INVITE_FAILURES_KEY], undefined);
});

test("client IP comes from the first forwarded entry or x-real-ip", () => {
  const ip = (headers: Record<string, string>) =>
    clientIp(new Request("https://example.org/api", { headers }));
  assert.equal(ip({}), null);
  assert.equal(
    ip({ "x-forwarded-for": " 203.0.113.7 , 10.0.0.1" }),
    "203.0.113.7",
  );
  assert.equal(
    ip({ "x-forwarded-for": "203.0.113.7", "x-real-ip": "198.51.100.2" }),
    "203.0.113.7",
  );
  assert.equal(ip({ "x-real-ip": "198.51.100.2" }), "198.51.100.2");
  assert.equal(
    ip({ "x-forwarded-for": "not-an-ip", "x-real-ip": "198.51.100.2" }),
    "198.51.100.2",
  );
  assert.equal(ip({ "x-forwarded-for": "unknown" }), null);
  assert.equal(ip({ "x-forwarded-for": "203.0.113.7:4711" }), "203.0.113.7");
  assert.equal(ip({ "x-forwarded-for": "::ffff:203.0.113.7" }), "203.0.113.7");
  assert.equal(
    ip({ "x-forwarded-for": "2001:db8:aa:bb:1:2:3:4" }),
    "2001:db8:aa:bb::/64",
  );
  assert.equal(
    ip({ "x-forwarded-for": "[2001:0db8:00aa:00bb::9]:443" }),
    "2001:db8:aa:bb::/64",
  );
  assert.equal(ip({ "x-forwarded-for": "2001:db8::1" }), "2001:db8:0:0::/64");
  assert.equal(ip({ "x-forwarded-for": "x".repeat(100) }), null);
});

test("invite-session tokens use the dedicated secret and expire", () => {
  const secret = "s".repeat(INVITE_SESSION_SECRET_MIN_LENGTH);
  const token = createInviteSessionToken("sess_1", secret, NOW);
  assert.equal(verifyInviteSessionToken(token, "sess_1", secret, NOW), true);
  assert.equal(
    verifyInviteSessionToken(token, "sess_1", "sk_test_clerk_secret", NOW),
    false,
  );
  assert.equal(verifyInviteSessionToken(token, "sess_2", secret, NOW), false);
  assert.equal(verifyInviteSessionToken(token, "sess_1", "", NOW), false);
  assert.equal(verifyInviteSessionToken(undefined, "sess_1", secret), false);
  assert.equal(
    verifyInviteSessionToken(`${token}x`, "sess_1", secret, NOW),
    false,
  );
  const [expires, signature] = token.split(".");
  assert.equal(
    verifyInviteSessionToken(
      `${Number(expires) + 60}.${signature}`,
      "sess_1",
      secret,
      NOW,
    ),
    false,
  );
  assert.equal(
    verifyInviteSessionToken(
      token,
      "sess_1",
      secret,
      NOW + INVITE_SESSION_MAX_AGE_SECONDS * 1000,
    ),
    false,
  );
  assert.throws(() => createInviteSessionToken("sess_1", "", NOW));
});

test("invite-session secret requires 32 characters and never reuses the Clerk key", () => {
  const valid = "v".repeat(INVITE_SESSION_SECRET_MIN_LENGTH);
  const cases: Array<[string | undefined, string]> = [
    [undefined, ""],
    ["", ""],
    ["v".repeat(INVITE_SESSION_SECRET_MIN_LENGTH - 1), ""],
    [valid, valid],
    [`  ${valid}\n`, valid],
    [`replace_me_${valid}`, ""],
    ["sk_test_" + "c".repeat(40), ""],
  ];
  for (const [value, expected] of cases)
    withEnv(
      {
        INVITE_SESSION_SECRET: value,
        CLERK_SECRET_KEY: "sk_test_" + "c".repeat(40),
      },
      () => {
        assert.equal(getInviteSessionSecret(), expected, String(value));
        assert.equal(isInviteSessionConfigured(), expected !== "");
      },
    );
});

test("isSameOrigin compares Origin with SITE_ORIGIN, not the Host header", () => {
  const request = (origin?: string, url = "https://evil.example/api/x") =>
    new Request(url, {
      method: "POST",
      headers: origin ? { origin } : {},
    });

  withEnv(
    { SITE_ORIGIN: "https://portal.example.org/", NODE_ENV: "production" },
    () => {
      assert.equal(isSameOrigin(request("https://portal.example.org")), true);
      assert.equal(isSameOrigin(request("https://evil.example")), false);
      assert.equal(isSameOrigin(request()), false);
      assert.equal(isSameOrigin(request("null")), false);
    },
  );
  withEnv({ SITE_ORIGIN: undefined, NODE_ENV: "production" }, () => {
    assert.equal(isSameOrigin(request("https://evil.example")), false);
  });
  withEnv({ SITE_ORIGIN: "not a url", NODE_ENV: "production" }, () => {
    assert.equal(isSameOrigin(request("https://evil.example")), false);
  });
  withEnv({ SITE_ORIGIN: undefined, NODE_ENV: "development" }, () => {
    const local = "http://localhost:3001";
    assert.equal(isSameOrigin(request(local, `${local}/api/x`)), true);
    assert.equal(isSameOrigin(request(local)), false);
  });
});
