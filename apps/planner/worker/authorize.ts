// OAuth consent page for the MCP server (EPIC.md Milestone 5, DECISIONS.md D-010). Cloudflare Access
// protects this path; the handler re-verifies the Access token (auth.ts) before showing the page. The
// OAuth library stores the pending request server-side and binds the form to this browser with a
// cookie. All client-supplied strings are HTML-escaped. Written here, so it meets the house's bar from
// birth.

import {
  AuthorizationError,
  CimdFetchError,
  type ConsentDescription,
  type OAuthHelpers,
} from '@cloudflare/workers-oauth-provider';
import { tenantOf } from './auth';
import type { Env } from './env';
import type { TokenProps } from './mcp';

const escapeHtml = (value: string) =>
  value.replaceAll(/[&<>"']/g, (char) => `&#${String(char.codePointAt(0))};`);

const textResponse = (status: number, text: string) =>
  new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

const STYLE = `body{max-width:34rem;margin:12vh auto;padding:0 1.5rem;font:18px/1.6 Georgia,serif;
color:#3b2f25;background:#f6f1e7}h1{font-weight:normal;font-size:1.5rem}button{font:inherit;
padding:.4rem 1.1rem;margin-right:.6rem;border:1px solid #8a6a4f;border-radius:4px;background:none;
color:inherit;cursor:pointer}button[value=approve]{background:#8a6a4f;color:#f6f1e7}.note{color:#7a6a5c}`;

const consentPage = (details: ConsentDescription, handle: string): string => {
  const name = escapeHtml(details.clientName);
  const publisher =
    details.clientDomain === undefined
      ? 'The app’s name is self-reported and not verified.'
      : `Published by <strong>${escapeHtml(details.clientDomain)}</strong>.`;
  const loopbackWarning = details.redirectIsLoopback
    ? '<p><strong>Access will be sent to an app on this computer.</strong> Allow only if you just started connecting from it.</p>'
    : '';
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Allow ${name} to access the planner?</title><style>${STYLE}</style>
<h1>Allow ${name} to read and edit your planner?</h1>
<p>${publisher} Access will be sent to <strong>${escapeHtml(details.redirectHost)}</strong>.</p>${loopbackWarning}
<p class="note">Its edits are recorded under its name, with the reason it gives.</p>
<form method="post"><input type="hidden" name="handle" value="${escapeHtml(handle)}">
<button name="decision" value="approve">Allow</button><button name="decision" value="deny">Deny</button>
</form></html>`;
};

const showConsent = async (request: Request, oauth: OAuthHelpers) => {
  const authRequest = await oauth.parseAuthRequest(request);
  const details = await oauth.describeConsent(authRequest);
  const consent = await oauth.beginConsent(authRequest);
  consent.headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(consentPage(details, consent.handle), { headers: consent.headers });
};

const submitConsent = async (request: Request, oauth: OAuthHelpers, tenant: string) => {
  const form = await request.formData();
  const posted = form.get('handle');
  const handle = typeof posted === 'string' ? posted : '';
  if (form.get('decision') !== 'approve') {
    const denied = await oauth.denyConsent(request, handle);
    return new Response(null, { status: 302, headers: denied.headers });
  }
  const approved = await oauth.approveConsent(request, handle);
  const props: TokenProps = { tenant };
  const { redirectTo } = await oauth.completeAuthorization({
    request: approved.request,
    userId: tenant,
    metadata: {},
    scope: approved.request.scope,
    props,
  });
  approved.headers.set('Location', redirectTo);
  return new Response(null, { status: 302, headers: approved.headers });
};

/** Redirects to the client only when the library marks it safe; otherwise shows the error. */
const errorResponse = (error: unknown): Response => {
  if (error instanceof AuthorizationError && error.redirectTo !== undefined)
    return Response.redirect(error.redirectTo, 302);
  if (error instanceof AuthorizationError) return textResponse(400, error.description);
  if (error instanceof CimdFetchError) return textResponse(400, 'The app could not be verified.');
  throw error;
};

/** Handles GET and POST /authorize. The OAuth provider passes its helpers in `env.OAUTH_PROVIDER`. */
export const handleAuthorize = async (
  request: Request,
  env: Env & { readonly OAUTH_PROVIDER?: OAuthHelpers },
): Promise<Response> => {
  const tenant = await tenantOf(request, env);
  const oauth = env.OAUTH_PROVIDER;
  if (tenant === undefined) return textResponse(401, 'Sign in through Cloudflare Access.');
  if (oauth === undefined) return textResponse(500, 'OAuth is not configured.');
  try {
    if (request.method === 'GET') return await showConsent(request, oauth);
    if (request.method === 'POST') return await submitConsent(request, oauth, tenant);
    return textResponse(405, 'Use GET or POST.');
  } catch (error) {
    return errorResponse(error);
  }
};
