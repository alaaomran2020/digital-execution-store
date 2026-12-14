import {json, fail} from '../_lib.js';
import {endSession, clearedSessionCookie, sameOrigin} from '../_auth.js';

export async function onRequestPost({request, env}) {
  if (!sameOrigin(request)) return fail('origin not allowed', 403);
  await endSession(env, request);
  return json({ok: true}, 200, {'set-cookie': clearedSessionCookie()});
}
