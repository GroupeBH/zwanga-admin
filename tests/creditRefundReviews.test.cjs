const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
function load(file, imports = require) {
  const exports = {};
  new Function(
    "exports",
    "require",
    ts.transpileModule(
      fs.readFileSync(path.join(__dirname, "..", file), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
        },
      },
    ).outputText,
  )(exports, imports);
  return exports;
}
const policy = load("lib/features/creditRefunds/policy.ts");
const id = "00000000-0000-4000-8000-000000000001",
  creditId = "00000000-0000-4000-8000-000000000002",
  proposalId = "00000000-0000-4000-8000-000000000003";
const row = {
  id,
  creditId,
  openedBy: "supplier",
  status: "proposed",
  revision: 1,
  proposalId,
  reason: "Retour en agence confirmé",
  createdAt: "2026-12-15T10:00:00Z",
};
const detail = {
  review: row,
  snapshot: { borrowerPaidMinor: "100000", remainingMinor: "900000" },
  proposalStale: false,
  proposal: {
    id: proposalId,
    refundMinor: "10000",
    debtReliefMinor: "20000",
    proposedBy: "manager",
  },
  permissions: { canPropose: true, canReject: true, canApprove: true },
};
const intent = {
  kind: "decide",
  id,
  expectedRevision: 1,
  proposalId,
  decision: "approve",
  reason: "Vérification indépendante terminée",
};
const confirmed = {
  ...row,
  revision: 2,
  status: "approved_pending_execution",
  financialExecution: false,
};

test("FC conversion is exact, canonical and explicit, including zero and decimal commas", () => {
  for (const [fc, minor] of [
    ["0", "0"],
    ["7500", "750000"],
    [" 1,20 ", "120"],
    ["0.1", "10"],
    ["10000000000", "1000000000000"],
  ])
    assert.equal(policy.parseRefundFc(fc), minor);
  for (const input of [
    "",
    " ",
    "-1",
    "+1",
    "01",
    "1e3",
    "1 000",
    "1,000",
    "1.01",
    "Infinity",
    "NaN",
    "10000000000.1",
    "1.",
  ])
    assert.equal(policy.parseRefundFc(input), null, input);
  assert.equal(policy.refundFc("120"), "1,20 FC");
  assert.equal(policy.refundFc("0"), "0 FC");
  assert.equal(policy.refundFc("unexpected"), "Indisponible");
});
test("proposal caps exclude subsidies and explicit empty values never become zero", () => {
  assert.deepEqual(policy.proposalAmounts("1000", "9000", detail), {
    refundMinor: "100000",
    debtReliefMinor: "900000",
  });
  for (const pair of [
    ["1000.1", "0"],
    ["0", "9000.1"],
    ["", "0"],
    ["0", ""],
  ])
    assert.equal(policy.proposalAmounts(...pair, detail), null);
  assert.equal(policy.validReason(" ".repeat(20)), false);
  assert.equal(policy.validReason("x".repeat(1001)), false);
  assert.equal(policy.validReason(intent.reason), true);
});
test("notification targets are same-origin UUID routes, never untrusted URLs or titles", () => {
  assert.equal(
    policy.refundNotificationHref({
      type: "zwanga_pro_refund_review",
      reviewId: id,
    }),
    `/zwanga-pro/refund-reviews?review=${id}`,
  );
  for (const reviewId of [
    "javascript:alert(1)",
    "//other.invalid",
    "x".repeat(36),
    null,
  ])
    assert.equal(
      policy.refundNotificationHref({
        type: "zwanga_pro_refund_review",
        reviewId,
      }),
      "/zwanga-pro/refund-reviews",
    );
  assert.equal(policy.refundNotificationHref(null), null);
  assert.equal(policy.refundNotificationHref({ type: "other" }), null);
});
test("success requires the expected revision, proposal, record and phase, not HTTP 200 alone", () => {
  assert.equal(policy.confirmedResult(intent, confirmed), true);
  for (const result of [
    {},
    { ...confirmed, revision: 4 },
    { ...confirmed, id: creditId },
    { ...confirmed, proposalId: creditId },
    { ...confirmed, status: "refunded" },
  ])
    assert.equal(policy.confirmedResult(intent, result), false);
  assert.match(policy.REVIEW_LABELS.approved_pending_execution, /non exécuté/);
});
test("error text never exposes upstream payloads; conflicts require manual reload", () => {
  for (const status of [
    400,
    401,
    403,
    404,
    409,
    422,
    429,
    500,
    "TIMEOUT_ERROR",
    "PARSING_ERROR",
  ])
    assert.doesNotMatch(
      policy.refundError({ status, data: { message: "private raw response" } }),
      /private raw/,
    );
  assert.equal(policy.definitiveFailure({ status: "TIMEOUT_ERROR" }), false);
  assert.equal(policy.definitiveFailure({ status: 409 }), true);
});

let endpoints;
load("lib/features/creditRefunds/api.ts", (name) => {
  if (name === "./policy") return policy;
  assert.equal(name, "../api/baseApi");
  return {
    baseApi: {
      enhanceEndpoints: () => ({
        injectEndpoints: ({ endpoints: build }) => {
          endpoints = build({ query: (x) => x, mutation: (x) => x });
          return {};
        },
      }),
    },
  };
});
test("reads are bounded, no-store and do not retain unused finance cache", () => {
  for (const name of [
    "getCreditRefundReviews",
    "getCreditRefundBacklog",
    "getCreditRefundHistory",
  ]) {
    const query = endpoints[name].query(
      name.endsWith("History") ? { id, after: creditId } : creditId,
    );
    assert.deepEqual(query.params, { limit: 25, after: creditId });
    assert.equal(query.cache, "no-store");
    assert.equal(endpoints[name].keepUnusedDataFor, 0);
  }
  assert.equal(
    endpoints.getCreditRefundDetail.query("a/b").url,
    "/zwanga-pro/admin/refund-reviews/a%2Fb",
  );
});
test("command API uses explicit field allowlists and no caller identity, forced phase or snapshot", () => {
  const malicious = {
    mutationId: id,
    actorId: "other",
    status: "executed",
    snapshot: { paidMinor: "100000" },
  };
  const decide = endpoints.sendCreditRefundCommand.query({
    ...intent,
    ...malicious,
  });
  assert.equal(decide.method, "POST");
  assert.deepEqual(decide.body, {
    mutationId: id,
    reason: intent.reason,
    expectedRevision: 1,
    proposalId,
    decision: "approve",
  });
  const open = endpoints.sendCreditRefundCommand.query({
    ...malicious,
    kind: "open",
    id: creditId,
    reason: intent.reason,
  });
  assert.equal(
    open.url,
    `/zwanga-pro/admin/contracts/${creditId}/refund-review`,
  );
  assert.deepEqual(open.body, { mutationId: id, reason: intent.reason });
  const propose = endpoints.sendCreditRefundCommand.query({
    ...malicious,
    kind: "propose",
    id,
    expectedRevision: 2,
    reason: intent.reason,
    refundMinor: "0",
    debtReliefMinor: "10",
  });
  assert.deepEqual(propose.body, {
    mutationId: id,
    reason: intent.reason,
    expectedRevision: 2,
    refundMinor: "0",
    debtReliefMinor: "10",
  });
  assert.deepEqual(
    endpoints.sendCreditRefundCommand.invalidatesTags(null, { status: 500 }),
    [],
  );
  assert.deepEqual(
    endpoints.sendCreditRefundCommand.invalidatesTags(confirmed, undefined),
    ["CreditRefundReviews", "ZwangaPro"],
  );
});

const flatten = (n) =>
  !n || typeof n !== "object"
    ? []
    : Array.isArray(n)
      ? n.flatMap(flatten)
      : [n, ...flatten(n.props?.children)];
const text = (n) =>
  n == null || typeof n === "boolean"
    ? ""
    : typeof n !== "object"
      ? String(n)
      : Array.isArray(n)
        ? n.map(text).join("")
        : text(n.props?.children);
function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function harness(t, options = {}) {
  const slots = [],
    effects = [],
    calls = [],
    completed = [],
    busy = [],
    confirmations = [];
  let cursor = 0;
  const props = {
    scope: "revision-1",
    allows: () => true,
    onComplete: (value) => completed.push(value),
    onBusy: (value) => busy.push(value),
  };
  const uiProps = {
    detail: structuredClone(detail),
    disabled: false,
    onComplete: props.onComplete,
    onBusy: props.onBusy,
  };
  const access = {
    currentData: { refundRead: true, refundWrite: true },
    refetch: () => {},
  };
  const query = {
    currentData: options.detailQuery
      ? structuredClone(detail)
      : { items: [row], nextCursor: creditId },
    refetch: () => {},
    isFetching: false,
  };
  const queries = [];
  const hooks = {
    useRef: (initial) => {
      const i = cursor++;
      return (slots[i] ??= { current: initial });
    },
    useState: (initial) => {
      const i = cursor++;
      if (!(i in slots)) slots[i] = initial;
      return [
        slots[i],
        (value) => {
          slots[i] = typeof value === "function" ? value(slots[i]) : value;
        },
      ];
    },
    useEffect: (effect, deps) => {
      const i = cursor++,
        old = slots[i];
      if (!old || deps.some((v, n) => !Object.is(v, old.deps[n])))
        effects.push(() => {
          old?.cleanup?.();
          slots[i] = { deps, cleanup: effect() };
        });
    },
  };
  const api = {
    useSendCreditRefundCommandMutation: () => [
      (payload) => ({
        unwrap: async () => {
          calls.push(payload);
          if (options.failure) throw options.failure;
          return options.result ?? confirmed;
        },
      }),
    ],
    useGetCreditRefundReviewsQuery: (after) => {
      queries.push(after);
      return query;
    },
    useGetCreditRefundBacklogQuery: (after) => {
      queries.push(after);
      return query;
    },
    useGetCreditRefundHistoryQuery: (args) => {
      queries.push(args);
      return query;
    },
    useGetCreditRefundDetailQuery: (args) => {
      queries.push(args);
      return query;
    },
  };
  const commandModule = load(
    "lib/features/creditRefunds/useRefundCommand.ts",
    (name) => {
      if (name === "react") return hooks;
      if (name === "./api") return api;
      if (name === "./policy") return policy;
      if (name.endsWith("/ui/Feedback"))
        return {
          confirmAction: async (message) => {
            confirmations.push(message);
            return options.confirmation ?? true;
          },
        };
      assert.fail(name);
    },
  );
  const component = options.component
    ? load(
        "app/(admin)/zwanga-pro/refund-reviews/" + options.file + ".tsx",
        (name) => {
          if (name === "react") return hooks;
          if (name === "react/jsx-runtime") return require(name);
          if (name === "next/link") return { default: "a" };
          if (name.endsWith(".css"))
            return { default: new Proxy({}, { get: (_, key) => key }) };
          if (name.endsWith("/api")) return api;
          if (name.endsWith("/proCreditApi"))
            return { useGetProAccessQuery: () => access };
          if (name.endsWith("/useUrlState"))
            return { useUrlState: () => hooks.useState("") };
          if (name.endsWith("/policy")) return policy;
          if (name.endsWith("/useRefundCommand")) return commandModule;
          if (name === "./RefundActions")
            return {
              OpenRefundReview: "OpenRefundReview",
              RefundActions: "RefundActions",
            };
          if (name === "./RefundDetail")
            return { RefundDetail: "RefundDetail" };
          if (name === "./RefundHistory")
            return {
              RefundPager: "RefundPager",
              RefundHistory: "RefundHistory",
            };
          assert.fail(name);
        },
      )[options.component]
    : null;
  const render = () => {
    cursor = 0;
    const result = component
      ? component({
          ...uiProps,
          onSelect: props.onComplete,
          canWrite: options.canWrite ?? true,
          id,
        })
      : commandModule.useRefundCommand(props);
    for (const effect of effects.splice(0)) effect();
    return result;
  };
  const unmount = () => {
    for (const slot of slots) slot?.cleanup?.();
  };
  t.after(unmount);
  const button = (label) =>
    flatten(render()).find(
      (n) => n.type === "button" && text(n).includes(label),
    );
  const field = (name, value) =>
    flatten(render())
      .find((n) => n.props?.name === name)
      .props.onChange({ target: { value } });
  return {
    render,
    props,
    uiProps,
    options,
    calls,
    completed,
    busy,
    confirmations,
    unmount,
    button,
    field,
    query,
    queries,
    access,
  };
}
test("same-frame double click sends once, and success blocks stale handler reuse", async (t) => {
  const wait = deferred(),
    h = harness(t, { confirmation: wait.promise });
  const execute = h.render().execute;
  const running = execute(intent, "Approve");
  await execute(intent, "Approve");
  assert.equal(h.calls.length, 0);
  wait.resolve(true);
  await running;
  await execute(intent, "Again");
  assert.equal(h.calls.length, 1);
  assert.equal(h.completed.length, 1);
  assert.equal(h.busy.at(-1), false);
});
test("cancel, unmount, changed snapshot scope or withdrawn rights prevent a stale confirmation from posting", async (t) => {
  for (const mode of ["cancel", "unmount", "scope", "rights"]) {
    const wait = deferred(),
      h = harness(t, { confirmation: wait.promise });
    const running = h.render().execute(intent, "Approve");
    if (mode === "scope") h.props.scope = "revision-2";
    if (mode === "rights") h.props.allows = () => false;
    if (mode === "unmount") h.unmount();
    else h.render();
    wait.resolve(mode !== "cancel");
    await running;
    assert.equal(h.calls.length, 0, mode);
  }
});
test("lost reply retries exact immutable body and idempotency key, never an edited intent", async (t) => {
  const h = harness(t, { failure: { status: "TIMEOUT_ERROR" } });
  await h.render().execute(intent, "Approve");
  assert.equal(h.render().uncertain, true);
  await h.render().execute({ ...intent, decision: "reject" }, "Reject");
  assert.equal(h.calls.length, 1);
  h.options.failure = null;
  await h.render().retry();
  assert.deepEqual(h.calls[1], h.calls[0]);
  assert.equal(h.confirmations.length, 1);
  assert.equal(h.completed.length, 1);
});
test("an ambiguous retry is blocked after revocation or a changed record", async (t) => {
  for (const mode of ["scope", "rights"]) {
    const h = harness(t, { failure: { status: 500 } });
    await h.render().execute(intent, "Approve");
    if (mode === "scope") h.props.scope = "changed";
    else h.props.allows = () => false;
    await h.render().retry();
    assert.equal(h.calls.length, 1);
  }
});
test("definitive errors stop both retries and stale handler reuse until a manual refresh", async (t) => {
  for (const status of [400, 401, 403, 404, 409, 422, 429]) {
    const h = harness(t, { failure: { status } }),
      execute = h.render().execute;
    await execute(intent, "Approve");
    await execute(intent, "Again");
    await h.render().retry();
    assert.equal(h.calls.length, 1);
    assert.equal(h.render().blocked, true);
    assert.equal(h.completed.length, 0);
  }
});
test("malformed HTTP success is uncertain, never announced as approved", async (t) => {
  const h = harness(t, { result: { success: true } });
  await h.render().execute(intent, "Approve");
  assert.equal(h.render().uncertain, true);
  assert.equal(h.completed.length, 0);
});
test("proposal form starts empty, enforces bounds, preserves explicit zero and displays confirmation in FC", async (t) => {
  const h = harness(t, {
    component: "RefundActions",
    file: "RefundActions",
    result: { ...row, revision: 2 },
  });
  assert.equal(h.button("Soumettre").props.disabled, true);
  h.field("refundFc", "1000.1");
  h.field("debtFc", "0");
  h.field("proposalReason", intent.reason);
  assert.equal(h.button("Soumettre").props.disabled, true);
  h.field("refundFc", "0");
  const form = flatten(h.render()).find((n) => n.type === "form");
  form.props.onSubmit({ preventDefault() {} });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    { ...h.calls[0], mutationId: "KEY" },
    {
      kind: "propose",
      id,
      expectedRevision: 1,
      reason: intent.reason,
      refundMinor: "0",
      debtReliefMinor: "0",
      mutationId: "KEY",
    },
  );
  assert.match(h.confirmations[0], /0 FC/);
  assert.match(h.confirmations[0], /Aucun solde/);
});
test("buttons and handlers fail closed for missing permission, stale proposal, revoked access and independent review", async (t) => {
  for (const mode of ["missing", "self", "stale", "disabled"]) {
    const h = harness(t, { component: "RefundActions", file: "RefundActions" });
    if (mode === "missing") delete h.uiProps.detail.permissions;
    if (mode === "self") h.uiProps.detail.permissions.canApprove = false;
    if (mode === "stale") h.uiProps.detail.proposalStale = true;
    if (mode === "disabled") h.uiProps.disabled = true;
    h.field("decisionReason", intent.reason);
    await h.button("Approuver").props.onClick();
    assert.equal(h.calls.length, 0, mode);
  }
});
test("decision pins both displayed revision and proposal; approval never says refund completed", async (t) => {
  const h = harness(t, { component: "RefundActions", file: "RefundActions" });
  h.field("decisionReason", intent.reason);
  h.button("Approuver").props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    { ...h.calls[0], mutationId: "KEY" },
    { ...intent, mutationId: "KEY" },
  );
  assert.match(h.confirmations[0], /Aucun remboursement/);
});
test("queue never renders stale rows during fetch or errors and keeps cursor pagination", (t) => {
  const h = harness(t, { component: "ReviewQueue", file: "RefundReviews" });
  const pager = () => flatten(h.render()).find((n) => n.type === "RefundPager");
  pager().props.onPage(creditId);
  h.render();
  assert.equal(h.queries.at(-1), creditId);
  for (const mode of ["fetch", "error", "wrong-page"]) {
    h.query.isFetching = mode === "fetch";
    h.query.error = mode === "error" ? { status: 403 } : undefined;
    h.query.currentData =
      mode === "wrong-page"
        ? undefined
        : { items: [row], nextCursor: creditId };
    h.query.data = { items: [row], nextCursor: creditId };
    assert.equal(h.button("Examiner"), undefined);
    assert.equal(pager().props.busy, true);
  }
});
test("page denies stale or missing access flags without mounting financial data components", (t) => {
  const h = harness(t, { component: "default", file: "RefundReviews" });
  for (const change of [
    { currentData: {} },
    { currentData: { refundRead: true }, error: { status: 403 } },
    { currentData: { refundRead: true }, isFetching: true },
  ]) {
    Object.assign(h.access, { error: undefined, isFetching: false }, change);
    assert.doesNotMatch(text(h.render()), /Dossiers de revueAnciens/);
    assert.ok(
      !flatten(h.render()).some(
        (n) => typeof n.type === "function" && n.type.name === "ReviewQueue",
      ),
    );
  }
});
test("new review components reuse existing CSS and never persist or inject raw financial data", () => {
  for (const file of [
    "RefundReviews",
    "RefundDetail",
    "RefundHistory",
    "RefundActions",
  ]) {
    const source = fs.readFileSync(
      path.join(
        __dirname,
        `../app/(admin)/zwanga-pro/refund-reviews/${file}.tsx`,
      ),
      "utf8",
    );
    assert.match(source, /styles\/page\.module\.css/);
    assert.doesNotMatch(
      source,
      /dangerouslySetInnerHTML|localStorage|sessionStorage|console\./,
    );
  }
  assert.match(
    fs.readFileSync(
      path.join(__dirname, "../app/components/admin/Topbar.tsx"),
      "utf8",
    ),
    /refundNotificationHref\(notification.data\)/,
  );
});
test("backlog is read-only without write access; selection is bounded to the current page", (t) => {
  const h = harness(t, {
    component: "BacklogQueue",
    file: "RefundReviews",
    canWrite: false,
  });
  h.query.currentData = {
    items: [{ id: creditId, deliveryState: "returned" }],
    nextCursor: id,
  };
  assert.equal(h.button("Préparer"), undefined);
  h.options.canWrite = true;
  h.button("Préparer").props.onClick();
  const opening = () =>
    flatten(h.render()).find((n) => n.type === "OpenRefundReview");
  assert.equal(opening().props.id, creditId);
  h.query.isFetching = true;
  assert.equal(opening().props.disabled, true);
  h.query.isFetching = false;
  h.query.currentData = { items: [], nextCursor: null };
  assert.equal(opening(), undefined);
});
test("opening an old return requires a useful reason and records only a review, not a payment", async (t) => {
  const h = harness(t, {
    component: "OpenRefundReview",
    file: "RefundActions",
    result: { ...row, id: creditId, creditId: id, status: "open", revision: 0 },
  });
  const submit = () => h.render().props.onSubmit({ preventDefault() {} });
  submit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(h.calls.length, 0);
  h.field("openReason", intent.reason);
  submit();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    { ...h.calls[0], mutationId: "KEY" },
    { kind: "open", id, reason: intent.reason, mutationId: "KEY" },
  );
  assert.match(h.confirmations[0], /Aucun mouvement financier/);
});
test("history pages never act on old proposals and do not render old data after denial", (t) => {
  const h = harness(t, { component: "RefundHistory", file: "RefundHistory" });
  h.query.currentData = {
    items: [
      {
        ...detail.proposal,
        reason: "<script>alert(1)</script>",
        createdAt: row.createdAt,
        decision: "approve",
        decidedBy: "reviewer",
      },
    ],
    nextCursor: creditId,
  };
  const buttons = () =>
    flatten(h.render())
      .filter((n) => n.type === "button")
      .map(text);
  assert.ok(buttons().every((label) => /Actualiser|page/.test(label)));
  assert.match(text(h.render()), /Approuvée, sans exécution/);
  const html = require("react-dom/server").renderToStaticMarkup(h.render());
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<script>"));
  h.query.error = { status: 403 };
  assert.doesNotMatch(text(h.render()), /alert\(1\)/);
});
test("detail disables actions on refresh, hides stale data on denial and labels approval as non-executed", (t) => {
  const h = harness(t, {
    component: "RefundDetail",
    file: "RefundDetail",
    detailQuery: true,
  });
  h.query.currentData.review = { ...row, status: "approved_pending_execution" };
  const actions = () =>
    flatten(h.render()).find((n) => n.type === "RefundActions");
  assert.match(text(h.render()), /Approuvé — non exécuté/);
  assert.equal(actions().props.disabled, false);
  h.query.isFetching = true;
  assert.equal(actions().props.disabled, true);
  h.query.error = { status: 403 };
  h.query.isFetching = false;
  assert.equal(actions(), undefined);
  h.query.error = undefined;
  h.query.currentData = undefined;
  h.query.data = detail;
  assert.equal(actions(), undefined);
});
