import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { agentPagePatternSource, mdTwin } from "@/lib/collections.mjs";

/**
 * Origin proxy: the agent-facing content negotiation and discovery
 * headers. The dev stage's basic auth is not here. CloudFront signs its
 * requests to the Lambda, which takes the Authorization header, so
 * ViewerRequestFunction in serverless-resources/cloudfront.yml checks
 * the password at the edge.
 */

/**
 * Pages that have a markdown twin under /md, from the registry in
 * lib/collections.mjs. ViewerRequestFunction applies the same rewrite
 * at the CloudFront edge, so each variant caches under its own URL and
 * the Accept header never joins the cache key; tests/collections.test.ts
 * holds its literal copy of this pattern to the registry.
 */
const AGENT_PAGE_PATTERN = new RegExp(agentPagePatternSource());

/**
 * Discovery headers for AI agents (RFC 8288). Every page response
 * advertises the API catalog, the llms.txt guide, and its own
 * markdown twin, so an agent landing anywhere finds the machine
 * surface without guessing well-known paths.
 */
function discoveryLinkHeader(pathname: string): string {
  const mdPath = mdTwin(pathname);
  return [
    '</.well-known/api-catalog>; rel="api-catalog"',
    '</llms.txt>; rel="describedby"; type="text/plain"',
    `<${mdPath}>; rel="alternate"; type="text/markdown"`,
  ].join(", ");
}

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAgentPage = AGENT_PAGE_PATTERN.test(pathname);

  // Markdown for Agents: a page request that accepts text/markdown is
  // served the page's markdown twin instead of HTML. Behind CloudFront
  // the edge function has already rewritten the URI before it gets
  // here; this covers next dev and next start.
  const wantsMarkdown = (request.headers.get("accept") ?? "").includes(
    "text/markdown",
  );

  let response: NextResponse;
  if (isAgentPage && wantsMarkdown) {
    const url = request.nextUrl.clone();
    url.pathname = mdTwin(pathname);
    response = NextResponse.rewrite(url);
  } else {
    response = NextResponse.next();
    if (isAgentPage) {
      // HTML responses only: the markdown twin sets its own Link
      // (rel="canonical"), which a set() here would clobber.
      response.headers.set("Link", discoveryLinkHeader(pathname));
    }
  }

  return response;
}

export const config = {
  // Static assets and optimizer variants have no markdown twin and need
  // no discovery headers.
  matcher: "/((?!_next/static|_next/image|images/|favicon.ico).*)",
};
