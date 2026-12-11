import fs from "fs";
import path from "path";

// The CloudFront functions live as strings inside the CloudFormation
// template, so nothing else exercises them before a deploy. These tests
// pull each one out, fill in the values CloudFormation would, and run it.

const yml = fs
  .readFileSync(path.join(process.cwd(), "serverless-resources/cloudfront.yml"), "utf8")
  .replace(/\r\n/g, "\n");

const SECRET = "ab".repeat(32);

type Header = { value: string };
type Request = {
  method: string;
  uri: string;
  querystring: Record<string, Header>;
  headers: Record<string, Header>;
};
type Denied = { statusCode: number; statusDescription: string };
type Handler = (event: { viewer: { ip: string }; request: Request }) => Request | Denied;

function functionCode(name: string): string {
  const block = yml.match(
    new RegExp(`\\n  ${name}:\\n    Type: AWS::CloudFront::Function\\n[\\s\\S]*?FunctionCode: !Sub\\n        - \\|\\n([\\s\\S]*?)\\n        - `),
  );
  const code = block?.[1];
  if (!code) throw new Error(`${name} not found in cloudfront.yml`);
  return code;
}

function build(name: string, vars: Record<string, string>): Handler {
  const code = functionCode(name).replace(/\$\{(\w+)\}/g, (_, key: string) => vars[key] ?? "");
  return new Function(`${code}; return handler;`)() as Handler;
}

function event(uri: string, headers: Record<string, string> = {}) {
  return {
    viewer: { ip: "203.0.113.7" },
    request: {
      method: "GET",
      uri,
      querystring: {},
      headers: Object.fromEntries(
        Object.entries({ host: "example.cloudfront.net", ...headers }).map(([k, v]) => [k, { value: v }]),
      ),
    },
  };
}

const FUNCTIONS = ["ViewerRequestFunction", "PostHogProxyFunction", "OriginLockFunction"];

describe("origin lock", () => {
  let log: jest.SpyInstance;
  beforeEach(() => {
    log = jest.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => log.mockRestore());

  it.each(FUNCTIONS)("%s refuses a request without the header when enforced", (name) => {
    const handler = build(name, { LockSecret: SECRET, LockMode: "enforce" });
    expect(handler(event("/relay/e"))).toEqual({ statusCode: 403, statusDescription: "Forbidden" });
    expect(handler(event("/relay/e", { "x-origin-lock": "ab".repeat(31) + "ac" }))).toMatchObject({ statusCode: 403 });
    expect(log).not.toHaveBeenCalled();
  });

  it.each(FUNCTIONS)("%s passes the right header and removes it", (name) => {
    const handler = build(name, { LockSecret: SECRET, LockMode: "enforce" });
    const out = handler(event("/relay/e", { "x-origin-lock": SECRET })) as Request;
    expect(out.uri).toBeDefined();
    expect(out.headers["x-origin-lock"]).toBeUndefined();
  });

  it.each(FUNCTIONS)("%s logs a miss and lets it through when observing", (name) => {
    const handler = build(name, { LockSecret: SECRET, LockMode: "observe" });
    const out = handler(event("/relay/e")) as Request;
    expect(out.uri).toBeDefined();
    expect(log).toHaveBeenCalledWith("origin-lock miss 203.0.113.7 example.cloudfront.net /relay/e");
    log.mockClear();
    handler(event("/relay/e", { "x-origin-lock": SECRET }));
    expect(log).not.toHaveBeenCalled();
  });

  it.each(FUNCTIONS)("%s skips the check on a stage with no secret", (name) => {
    const handler = build(name, { LockSecret: "", LockMode: "enforce" });
    expect((handler(event("/relay/e")) as Request).uri).toBeDefined();
    expect(log).not.toHaveBeenCalled();
  });

  it("checks the lock before basic auth", () => {
    const handler = build("ViewerRequestFunction", { BasicAuth: "dXNlcjpwYXNz", LockSecret: SECRET, LockMode: "enforce" });
    expect(handler(event("/"))).toMatchObject({ statusCode: 403 });
    expect(handler(event("/", { "x-origin-lock": SECRET }))).toMatchObject({ statusCode: 401 });
  });

  it("leaves no behavior without a viewer-request function", () => {
    const dist = yml.slice(yml.indexOf("DefaultCacheBehavior:"), yml.indexOf("ViewerCertificate:"));
    const behaviors = dist.split(/\n {10}- PathPattern: /);
    expect(behaviors.length).toBeGreaterThan(1);
    for (const behavior of behaviors) {
      const fn = behavior.match(/EventType: viewer-request\n\s+FunctionARN: !GetAtt (\w+)\./)?.[1];
      expect({ behavior: behavior.split("\n")[0], fn: FUNCTIONS.includes(fn ?? "") }).toEqual({
        behavior: behavior.split("\n")[0],
        fn: true,
      });
    }
  });

  it("fills in only the values CloudFormation is given", () => {
    for (const name of FUNCTIONS) {
      const names = [...functionCode(name).matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]);
      const allowed = name === "ViewerRequestFunction" ? ["BasicAuth", "LockSecret", "LockMode"] : ["LockSecret", "LockMode"];
      expect(names.sort()).toEqual(allowed.sort());
    }
  });
});
