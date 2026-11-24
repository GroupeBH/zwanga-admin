const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(__dirname, "../../..");
function load(file, stubs = {}) {
  const exports = {};
  const req = (name) => {
    if (name in stubs) return stubs[name];
    if (name.endsWith(".css"))
      return { default: new Proxy({}, { get: (_, key) => key }) };
    if (name === "next/link")
      return {
        default: ({ children, ...props }) =>
          React.createElement("a", props, children),
      };
    if (name.startsWith("@/"))
      return load(path.join(root, name.slice(2)) + ".ts", stubs);
    if (name.startsWith("."))
      return load(path.resolve(path.dirname(file), name) + ".ts", stubs);
    return require(name);
  };
  new Function(
    "exports",
    "require",
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
  )(exports, req);
  return exports;
}
const { parseZoneGeoJson, zonePreview } = load(
  path.join(__dirname, "geometry.ts"),
);
const polygon = {
  type: "Polygon",
  coordinates: [
    [
      [15, -4],
      [16, -4],
      [16, -3],
      [15, -4],
    ],
  ],
};
test("imports a geometry or single Feature and preserves holes", () => {
  const holes = {
    ...polygon,
    coordinates: [
      ...polygon.coordinates,
      [
        [15.1, -3.9],
        [15.2, -3.9],
        [15.2, -3.8],
        [15.1, -3.9],
      ],
    ],
  };
  const result = parseZoneGeoJson(
    JSON.stringify({ type: "Feature", geometry: holes }),
  );
  assert.equal(result.type, "MultiPolygon");
  assert.equal(result.coordinates[0].length, 2);
  const preview = zonePreview([result]);
  assert.equal(preview.paths[0].split("M").length, 3);
  assert.deepEqual(preview.bounds, {
    west: 15,
    east: 16,
    south: -4,
    north: -3,
  });
});
test("rejects malformed, oversized or unclosed boundaries", () => {
  for (const input of [
    "{",
    "x".repeat(250001),
    JSON.stringify({ type: "FeatureCollection", features: [] }),
    JSON.stringify({ type: "Point", coordinates: [15, -4] }),
    JSON.stringify({
      type: "Polygon",
      coordinates: [
        [
          [15, -4],
          [16, -4],
          [16, -3],
          [15, -3],
        ],
      ],
    }),
  ])
    assert.throws(() => parseZoneGeoJson(input));
});
function render(status, role = "admin", failure = false) {
  const calls = [];
  const page = { items: [], total: 0, page: 1, limit: 20 };
  const stubs = {
    "@/lib/features/zones/zonesApi": {
      useGetZonesStatusQuery: () => ({ data: status, refetch() {} }),
      useUpdateZoneSettingsMutation: () => [() => { throw Error("Unexpected settings mutation"); }, {}],
      ...Object.fromEntries(
        [
          "useGetZonesQuery",
          "useGetZoneEventsQuery",
          "useGetZoneAssignmentsQuery",
        ].map((name) => [
          name,
          (args, options) => {
            if (!options?.skip) calls.push(name);
            return {
              currentData: page,
              error:
                failure && !options?.skip
                  ? { data: { message: "Erreur serveur" } }
                  : undefined,
              refetch() {},
            };
          },
        ]),
      ),
      useSaveZoneMutation: () => [
        () => {
          throw Error("Unexpected mutation while rendering");
        },
        {},
      ],
    },
    "@/lib/features/profile/profileApi": {
      useGetCurrentUserProfileQuery: () => ({ data: { user: { role } } }),
    },
    "@/app/components/ui/Feedback": { confirmAction: async () => false },
  };
  const Page = load(
    path.join(root, "app/(admin)/zones/page.tsx"),
    stubs,
  ).default;
  return { html: renderToStaticMarkup(React.createElement(Page)), calls };
}
test("unmigrated module does not query zone data", () => {
  for (const status of [
    { enabled: false, ready: false },
    { enabled: true, ready: false },
  ]) {
    const { html, calls } = render(status);
    assert.match(html, /Géofencing non activé/);
    assert.deepEqual(calls, []);
  }
});
test("admin reads actual API data without configuration actions", () => {
  const { html, calls } = render({ enabled: true, ready: true });
  assert.match(html, /Aucune zone configurée/);
  assert.doesNotMatch(html, /Nouvelle zone|Kinshasa \(commune\)/);
  assert.deepEqual(calls, ["useGetZonesQuery"]);
});
test("super admin can configure zones and API errors are not empty states", () => {
  assert.match(
    render({ enabled: true, ready: true }, "super_admin").html,
    /Nouvelle zone/,
  );
  const { html } = render({ enabled: true, ready: true }, "super_admin", true);
  assert.match(html, /role="alert"/);
  assert.match(html, /Erreur serveur/);
  assert.doesNotMatch(html, /Aucune zone configurée/);
});
test("mutations retain the concurrency version and correct HTTP contract", () => {
  let endpoints;
  load(path.join(__dirname,"zonesApi.ts"),{
    "../api/baseApi":{baseApi:{enhanceEndpoints:()=>({injectEndpoints:options=>{
      endpoints=options.endpoints({query:value=>value,mutation:value=>value});return {};
    }})}},
  });
  const body={name:"Gombe",description:"",active:false,priority:0,geometry:polygon};
  assert.deepEqual(endpoints.saveZone.query({id:"zone-id",version:3,body}),{
    url:"/admin/zones/zone-id",method:"PUT",body:{...body,version:3},
  });
  assert.deepEqual(endpoints.saveZone.query({body}),{url:"/admin/zones",method:"POST",body});
  assert.equal(endpoints.getZoneEvents.query(2),"/admin/zones/events?page=2&limit=20");
  assert.deepEqual(endpoints.updateZoneSettings.query({enabled:false,version:2}),{
    url:"/admin/zones/settings",method:"PUT",body:{enabled:false,version:2},
  });
  assert.deepEqual(endpoints.updateZoneSettings.invalidatesTags,["Zones"]);
  assert.deepEqual(endpoints.getZonesStatus.providesTags,["Zones"]);
  const page=fs.readFileSync(path.join(root,"app/(admin)/zones/page.tsx"),"utf8");
  assert.match(page,/version:\s*editing\?\.version/);
  assert.doesNotMatch(page,/useGetAllTripsQuery|KINSHASA_ZONES|detectTripsForZone/);
});
test("paused module remains configurable and activation is super admin only", () => {
  const status={enabled:false,ready:true,version:1};
  const admin=render(status);
  assert.match(admin.html,/Surveillance désactivée/);
  assert.doesNotMatch(admin.html,/Activer la surveillance/);
  assert.deepEqual(admin.calls,["useGetZonesQuery"]);
  const superAdmin=render(status,"super_admin");
  assert.match(superAdmin.html,/Activer la surveillance/);
  assert.match(superAdmin.html,/Nouvelle zone/);
  assert.match(render({...status,enabled:true},"super_admin").html,/Désactiver la surveillance/);
});
