import {
  EDGE_FUNCTIONS,
  build,
  cloudfrontYml,
  edgeEvent,
  functionCode,
  type EdgeRequest,
} from "./cloudfront-functions";

const SECRET = "ab".repeat(32);

// A request every function lets through once the lock is satisfied: the
// image function wants a valid image query, and the others ignore it.
const QUERY = { url: "%2Fimages%2Fportrait.webp", w: "640", q: "75" };
const request = (headers: Record<string, string> = {}) => edgeEvent("/_next/image", headers, QUERY);

describe("origin lock", () => {
  let log: jest.SpyInstance;
  beforeEach(() => {
    log = jest.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => log.mockRestore());

  it.each(EDGE_FUNCTIONS)("%s refuses a request without the header when enforced", (name) => {
    const handler = build(name, { LockSecret: SECRET, LockMode: "enforce" });
    expect(handler(request())).toEqual({ statusCode: 403, statusDescription: "Forbidden" });
    expect(handler(request({ "x-origin-lock": "ab".repeat(31) + "ac" }))).toMatchObject({ statusCode: 403 });
    expect(log).not.toHaveBeenCalled();
  });

  it.each(EDGE_FUNCTIONS)("%s passes the right header and removes it", (name) => {
    const handler = build(name, { LockSecret: SECRET, LockMode: "enforce" });
    const out = handler(request({ "x-origin-lock": SECRET })) as EdgeRequest;
    expect(out.uri).toBeDefined();
    expect(out.headers["x-origin-lock"]).toBeUndefined();
  });

  it.each(EDGE_FUNCTIONS)("%s logs a miss and lets it through when observing", (name) => {
    const handler = build(name, { LockSecret: SECRET, LockMode: "observe" });
    const out = handler(request()) as EdgeRequest;
    expect(out.uri).toBeDefined();
    expect(log).toHaveBeenCalledWith("origin-lock miss 203.0.113.7 example.cloudfront.net /_next/image");
    log.mockClear();
    handler(request({ "x-origin-lock": SECRET }));
    expect(log).not.toHaveBeenCalled();
  });

  it.each(EDGE_FUNCTIONS)("%s skips the check on a stage with no secret", (name) => {
    const handler = build(name, { LockSecret: "", LockMode: "enforce" });
    expect((handler(request()) as EdgeRequest).uri).toBeDefined();
    expect(log).not.toHaveBeenCalled();
  });

  it("checks the lock before basic auth", () => {
    const handler = build("ViewerRequestFunction", { BasicAuth: "dXNlcjpwYXNz", LockSecret: SECRET, LockMode: "enforce" });
    expect(handler(edgeEvent("/"))).toMatchObject({ statusCode: 403 });
    expect(handler(edgeEvent("/", { "x-origin-lock": SECRET }))).toMatchObject({ statusCode: 401 });
  });

  it("leaves no behavior without a viewer-request function", () => {
    const dist = cloudfrontYml.slice(cloudfrontYml.indexOf("DefaultCacheBehavior:"), cloudfrontYml.indexOf("ViewerCertificate:"));
    const behaviors = dist.split(/\n {10}- PathPattern: /);
    expect(behaviors.length).toBeGreaterThan(1);
    for (const behavior of behaviors) {
      const fn = behavior.match(/EventType: viewer-request\n\s+FunctionARN: !GetAtt (\w+)\./)?.[1];
      expect({ behavior: behavior.split("\n")[0], fn: EDGE_FUNCTIONS.includes(fn ?? "") }).toEqual({
        behavior: behavior.split("\n")[0],
        fn: true,
      });
    }
  });

  it("fills in only the values CloudFormation is given", () => {
    for (const name of EDGE_FUNCTIONS) {
      const names = [...functionCode(name).matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]);
      const allowed = name === "ViewerRequestFunction" ? ["BasicAuth", "LockSecret", "LockMode"] : ["LockSecret", "LockMode"];
      expect(names.sort()).toEqual(allowed.sort());
    }
  });
});
