/** @jest-environment node */
import { Readable } from "stream";

// The handler reads the Lambda flag when it loads, so each test loads a
// fresh copy with the flag set and S3 replaced by a counter.

type Handler = {
  get(key: string, ctx?: unknown): Promise<{ value: { kind: string; html: string } } | null>;
  set(key: string, data: unknown, ctx?: unknown): Promise<void>;
};

const send = jest.fn();

jest.mock("@aws-sdk/client-s3", () => ({
  S3Client: jest.fn(() => ({ send })),
  GetObjectCommand: jest.fn((input: unknown) => ({ get: input })),
  PutObjectCommand: jest.fn((input: unknown) => ({ put: input })),
}));

const entry = (html: string) =>
  JSON.stringify({ value: { kind: "APP_PAGE", html, headers: {} }, lastModified: 1 });

function load(): Handler {
  let Loaded: (new (options?: unknown) => Handler) | undefined;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Loaded = require("@/lib/isr-cache-handler.js");
  });
  if (!Loaded) throw new Error("handler did not load");
  return new Loaded({});
}

const NOT_FOUND = "route-cache/APP_PAGE/abc123/$/_not-found";
const PAGE = "route-cache/APP_PAGE/abc123/$/about";

describe("ISR cache handler", () => {
  const env = { ...process.env };

  beforeEach(() => {
    process.env.AWS_LAMBDA_FUNCTION_NAME = "portfolio-test-web";
    process.env.S3_CACHE_BUCKET_NAME = "test-bucket";
    send.mockReset();
    send.mockImplementation(async (command: { get?: unknown }) =>
      command.get ? { Body: Readable.from([Buffer.from(entry("<h1>404</h1>"))]), LastModified: new Date(1) } : {},
    );
  });

  afterEach(() => {
    process.env = { ...env };
    jest.useRealTimers();
  });

  it("reads the 404 page from S3 once per warm instance", async () => {
    const handler = load();
    const first = await handler.get(NOT_FOUND);
    const second = await handler.get(NOT_FOUND);
    expect(first?.value.html).toBe("<h1>404</h1>");
    expect(second).toBe(first);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("reads every other page from S3 each time", async () => {
    const handler = load();
    await handler.get(PAGE);
    await handler.get(PAGE);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("reads the 404 page again after it is rewritten", async () => {
    const handler = load();
    await handler.get(NOT_FOUND);
    await handler.set(NOT_FOUND, { kind: "APP_PAGE", html: "<h1>new</h1>" });
    await handler.get(NOT_FOUND);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("reads the 404 page again once the kept copy is five minutes old", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    const handler = load();
    await handler.get(NOT_FOUND);
    jest.advanceTimersByTime(5 * 60 * 1000 + 1);
    await handler.get(NOT_FOUND);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("does nothing outside Lambda", async () => {
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    const handler = load();
    expect(await handler.get(NOT_FOUND)).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
});
