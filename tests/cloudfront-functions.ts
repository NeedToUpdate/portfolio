import fs from "fs";
import path from "path";

// The CloudFront functions live as strings inside the CloudFormation
// template, so nothing else exercises them before a deploy. These
// helpers pull one out, fill in the values CloudFormation would, and
// return it ready to call.

export const cloudfrontYml = fs
  .readFileSync(path.join(process.cwd(), "serverless-resources/cloudfront.yml"), "utf8")
  .replace(/\r\n/g, "\n");

export type Value = { value: string; multiValue?: { value: string }[] };
export type EdgeRequest = {
  method: string;
  uri: string;
  querystring: Record<string, Value>;
  headers: Record<string, Value>;
};
export type EdgeResponse = { statusCode: number; statusDescription: string };
export type EdgeEvent = { viewer: { ip: string }; request: EdgeRequest };
export type Handler = (event: EdgeEvent) => EdgeRequest | EdgeResponse;

/** Every function attached to a behavior. Each one carries the origin lock. */
export const EDGE_FUNCTIONS = [
  "ViewerRequestFunction",
  "PostHogProxyFunction",
  "OriginLockFunction",
  "ImageRequestFunction",
];

export function functionCode(name: string): string {
  const block = cloudfrontYml.match(
    new RegExp(`\\n  ${name}:\\n    Type: AWS::CloudFront::Function\\n[\\s\\S]*?FunctionCode: !Sub\\n        - \\|\\n([\\s\\S]*?)\\n        - `),
  );
  const code = block?.[1];
  if (!code) throw new Error(`${name} not found in cloudfront.yml`);
  return code;
}

export function build(name: string, vars: Record<string, string> = {}): Handler {
  const code = functionCode(name).replace(/\$\{(\w+)\}/g, (_, key: string) => vars[key] ?? "");
  return new Function(`${code}; return handler;`)() as Handler;
}

const values = (entries: Record<string, string>): Record<string, Value> =>
  Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, { value: v }]));

export function edgeEvent(
  uri: string,
  headers: Record<string, string> = {},
  querystring: Record<string, string> = {},
): EdgeEvent {
  return {
    viewer: { ip: "203.0.113.7" },
    request: {
      method: "GET",
      uri,
      querystring: values(querystring),
      headers: values({ host: "example.cloudfront.net", ...headers }),
    },
  };
}
