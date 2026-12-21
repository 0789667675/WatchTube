/**
 * The AI assistant is a Creator Studio feature only. This legacy public URL
 * forwards into the authenticated Studio destination and never renders the
 * assistant in the public viewer shell.
 *
 * A route handler is used instead of a server-component redirect so the
 * response is a real HTTP 307; the root loading boundary would otherwise
 * stream a page shell before a page-level redirect could be applied. The
 * relative Location keeps the redirect on the caller's origin.
 */
export function GET() {
  return new Response(null, { status: 307, headers: { Location: '/studio/assistant' } });
}
