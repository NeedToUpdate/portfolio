import fs from "fs";
import path from "path";
import { imageConfigDefault } from "next/dist/shared/lib/image-config";
import nextConfig from "@/next.config.js";
import { build, cloudfrontYml, edgeEvent, functionCode, type EdgeRequest, type Value } from "./cloudfront-functions";

// ImageRequestFunction refuses any /_next/image request the site would
// not generate. Its lists are literal copies of what next/image is
// configured to produce, so these tests fail when the two drift apart:
// a width or quality missing from the function would break real images.

const images = { ...imageConfigDefault, ...nextConfig.images };
const code = functionCode("ImageRequestFunction");
const handler = build("ImageRequestFunction");

const literal = (name: string): string[] => {
  const list = code.match(new RegExp(`var ${name} = (\\[.*\\]);`))?.[1];
  if (!list) throw new Error(`${name} not found in ImageRequestFunction`);
  return JSON.parse(list) as string[];
};

const sorted = (list: (string | number)[]) => list.map(String).sort();
const ok = (out: unknown) => out as EdgeRequest;
const run = (querystring: Record<string, string>, headers: Record<string, string> = {}) =>
  handler(edgeEvent("/_next/image", headers, querystring));
const VALID = { url: "%2Fimages%2Fportrait.webp", w: "640", q: "75" };
const CANONICAL = { url: { value: "%2Fimages%2Fportrait.webp" }, w: { value: "640" }, q: { value: "75" } };
const BAD = { statusCode: 400, statusDescription: "Bad Request" };

describe("image request function: in step with the site", () => {
  it("allows exactly the widths next/image generates", () => {
    expect(sorted(literal("widths"))).toEqual(sorted([...images.deviceSizes, ...images.imageSizes]));
  });

  it("allows exactly the configured qualities", () => {
    expect(sorted(literal("qualities"))).toEqual(sorted(images.qualities ?? []));
  });

  it("matches the one output format the optimizer negotiates", () => {
    // The function reduces Accept to "image/webp" or nothing. A second
    // format (AVIF, say) needs a third case there before it is added here.
    expect(images.formats).toEqual(["image/webp"]);
  });

  it("serves only local images, as the function assumes", () => {
    expect(images.remotePatterns ?? []).toEqual([]);
    expect(images.domains ?? []).toEqual([]);
  });

  it("accepts every file in public/images", () => {
    const source = new RegExp(code.match(/var source = \/(.+)\/;/)?.[1] ?? "$^");
    const root = path.join(process.cwd(), "public");
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [`/${path.relative(root, full).split(path.sep).join("/")}`];
      });
    const files = walk(path.join(root, "images"));
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((file) => !source.test(file) || file.includes(".."))).toEqual([]);
  });

  it("is the function the image behavior runs", () => {
    const behavior = cloudfrontYml.split('- PathPattern: "/_next/image*"')[1]?.split("- PathPattern:")[0];
    expect(behavior).toContain("!GetAtt ImageRequestFunction.FunctionMetadata.FunctionARN");
  });
});

describe("image request function: requests", () => {
  it("passes a request next/image would make, unchanged", () => {
    expect(ok(run(VALID)).querystring).toEqual(CANONICAL);
  });

  it("gives one image one query string, however the URL was spelled", () => {
    for (const url of ["/images/portrait.webp", "%2fimages%2fportrait.webp", "%2Fimages%2Fp%6Frtrait.webp"]) {
      expect(ok(run({ ...VALID, url })).querystring).toEqual(CANONICAL);
    }
  });

  it("drops parameters the optimizer does not read", () => {
    expect(ok(run({ ...VALID, junk: "1", v: "2" })).querystring).toEqual(CANONICAL);
  });

  it.each([
    ["no url", { w: "640", q: "75" }],
    ["no width", { url: VALID.url, q: "75" }],
    ["no quality", { url: VALID.url, w: "640" }],
    ["another host", { ...VALID, url: "https%3A%2F%2Fexample.com%2Fx.png" }],
    ["a protocol-relative URL", { ...VALID, url: "%2F%2Fexample.com%2Fx.png" }],
    ["a path outside /images", { ...VALID, url: "%2Fabout" }],
    ["a path that climbs out of /images", { ...VALID, url: "%2Fimages%2F..%2F.env" }],
    ["a URL with its own query", { ...VALID, url: "%2Fimages%2Fportrait.webp%3Fx%3D1" }],
    ["a broken escape", { ...VALID, url: "%E0%A4%A" }],
    ["a width the site does not use", { ...VALID, w: "641" }],
    ["a width spelled another way", { ...VALID, w: "0640" }],
    ["a quality the site does not use", { ...VALID, q: "76" }],
  ])("refuses %s", (_, querystring) => {
    expect(run(querystring as Record<string, string>)).toEqual(BAD);
  });

  it("refuses a repeated parameter", () => {
    for (const name of ["url", "w", "q"] as const) {
      const event = edgeEvent("/_next/image", {}, VALID);
      const repeated: Value = { value: VALID[name], multiValue: [{ value: VALID[name] }, { value: VALID[name] }] };
      event.request.querystring[name] = repeated;
      expect(handler(event)).toEqual(BAD);
    }
  });

  it("reduces Accept to image/webp or nothing", () => {
    const chrome = "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";
    expect(ok(run(VALID, { accept: chrome })).headers.accept).toEqual({ value: "image/webp" });
    expect(ok(run(VALID, { accept: "image/webp;q=0.1, made/up-" + "x".repeat(40) })).headers.accept).toEqual({ value: "image/webp" });
    expect(ok(run(VALID, { accept: "*/*" })).headers.accept).toBeUndefined();
    expect(ok(run(VALID, { accept: "image/png, made/up" })).headers.accept).toBeUndefined();
    expect(ok(run(VALID)).headers.accept).toBeUndefined();
  });
});
