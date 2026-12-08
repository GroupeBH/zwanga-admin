const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.join(__dirname, "..");
function load(file, mocks) {
  const code = ts.transpileModule(
    fs.readFileSync(path.join(root, file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    },
  ).outputText;
  const module = { exports: {} };
  new Function("require", "exports", "module", code)(
    (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name.endsWith(".css"))
        return {
          __esModule: true,
          default: new Proxy({}, { get: (_, key) => key }),
        };
      if (name === "react/jsx-runtime") return require(name);
      throw new Error("Unexpected dependency: " + name);
    },
    module.exports,
    module,
  );
  return module.exports;
}
function endpoints() {
  let result;
  load("lib/features/kyc/kycReviewApi.ts", {
    "../api/baseApi": {
      baseApi: {
        injectEndpoints: ({ endpoints }) => {
          result = endpoints({ query: (x) => x, mutation: (x) => x });
          return {};
        },
      },
    },
  });
  return result;
}
test("review uses authenticated backend endpoints, never Didit credentials in the browser", () => {
  const e = endpoints();
  assert.deepEqual(e.getDiditReview.query("k"), {
    url: "/admin/kyc/k/review",
    cache: "no-store",
    timeout: 60000,
  });
  assert.equal(e.getDiditReview.keepUnusedDataFor, 0);
  const input = {
    kycId: "k",
    operationId: "op",
    reviewVersion: "revision",
    approved: false,
    reason: "Test refusal",
  };
  assert.deepEqual(e.decideDiditReview.query(input).body, {
    operationId: "op",
    reviewVersion: "revision",
    approved: false,
    reason: "Test refusal",
  });
  assert.equal(
    e.retryDiditReview.query(input).url,
    "/admin/kyc/k/review/decisions/op/retry",
  );
  assert.equal(
    e.readDiditReviewFile.query({ kycId: "k", index: 1 }).url,
    "/admin/kyc/k/review/files/1",
  );
  assert.equal(
    e.readDiditReviewFile.query({ kycId: "k", archiveId: "a", pdf: true }).url,
    "/admin/kyc/k/evidence/a/attachments/report",
  );
});
const fixture = () => ({
  kycId: "k",
  account: { firstName: "Test", lastName: "Person" },
  fresh: true,
  canDecide: true,
  reviewVersion: "revision",
  files: [{ kind: "selfie", index: 0 }],
  archive: null,
  history: [],
  summary: {
    status: "In Review",
    documents: [
      {
        first_name: "Test",
        last_name: "Person",
        document_number: "TEST-DOC",
        warnings: [],
        duplicateCount: 1,
      },
    ],
    warnings: [
      { code: "NAME_MISMATCH", severity: "WARNING", message: "Compare names" },
    ],
    checks: [
      {
        feature: "liveness_checks",
        status: "Approved",
        score: 99,
        warnings: [],
      },
    ],
    reviews: [],
  },
});
function render(dossier, note = "Document et selfie vérifiés") {
  const mutation = () => [
    () => {
      throw new Error("Unexpected write during render");
    },
    { isLoading: false, reset: () => {} },
  ];
  const Component = load("app/(admin)/kyc/DiditKycReview.tsx", {
    react: {
      ...React,
      useState: (initial) => React.useState(initial === "" ? note : initial),
    },
    "@/lib/features/kyc/kycReviewApi": {
      useGetDiditReviewQuery: () => ({
        currentData: dossier,
        isFetching: false,
        refetch: () => {},
      }),
      useDecideDiditReviewMutation: mutation,
      useRetryDiditReviewMutation: mutation,
      useReadDiditReviewFileMutation: mutation,
    },
    "@/lib/utils/apiErrors": { getApiErrorMessage: (_, message) => message },
    "@/lib/utils/downloadBlob": { downloadBlob: () => {} },
    "@/app/components/ui/Feedback": { confirmAction: async () => false },
  }).default;
  return renderToStaticMarkup(React.createElement(Component, { kycId: "k" }));
}
test("shows identity, anomaly, score, duplication warning and safe image action", () => {
  const html = render(fixture());
  for (const text of [
    "TEST-DOC",
    "NAME_MISMATCH",
    "Présence réelle",
    "Score : 99",
    "correspondance(s) détectée(s)",
    "Décision motivée",
  ])
    assert.ok(html.includes(text), text);
  assert.ok(!html.includes("s3.amazonaws.com"));
  assert.ok(!html.includes("verification.didit.me"));
});
test("disables approval and refusal on unavailable current provider status", () => {
  const html = render({
    ...fixture(),
    fresh: false,
    canDecide: false,
    summary: null,
    reviewVersion: null,
  });
  assert.match(html, /Didit est indisponible/);
  assert.match(html, /disabled=""[^>]*>Valider dans les deux systèmes/);
  assert.match(html, /disabled=""[^>]*>Refuser dans les deux systèmes/);
});
test("shows unconfirmed synchronization as pending and prevents an opposite decision", () => {
  const html = render({
    ...fixture(),
    history: [
      {
        id: "op",
        approved: true,
        state: "blocked",
        errorCode: "DIDIT_WRITE_PERMISSION_REQUIRED",
      },
    ],
  });
  assert.match(html, /Synchronisation à reprendre/);
  assert.match(html, /DIDIT_WRITE_PERMISSION_REQUIRED/);
  assert.match(html, /Reprendre la synchronisation/);
  assert.match(html, /disabled=""[^>]*>Refuser dans les deux systèmes/);
});
test("disables unmotivated decisions and reuses the component at both admin entry points", () => {
  const html = render(fixture(), "");
  assert.match(html, /disabled=""[^>]*>Valider dans les deux systèmes/);
  for (const file of [
    "app/(admin)/kyc/page.tsx",
    "app/(admin)/users/UserKycDecision.tsx",
  ]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(source, /<DiditKycReview key=/);
    assert.match(source, /provider !== ['"]didit['"]/);
  }
});
