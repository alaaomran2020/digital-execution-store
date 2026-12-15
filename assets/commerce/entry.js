/* The purchase entry on a product page, revealed only where a checkout can run.
 *
 * The page ships the entry hidden (`data-commerce-entry hidden`). This asks the host
 * whether the order function is really there — /api/auth/me answers 401 on a host
 * with Functions and 404 on a host that only serves files — and shows the entry only
 * if it is. The live domain is served from the static host, so there the entry stays
 * hidden and the buyer sees what the site already offers: the WhatsApp action. No
 * payment method is invented here and nothing is written until the buyer is inside
 * the real cart.
 */
import {backendAvailable} from './commerce.js';

const reveal = (ok) => {
  document.documentElement.dataset.commerce = ok ? 'on' : 'off';
  if (!ok) return;
  document.querySelectorAll('[data-commerce-entry]').forEach((element) => { element.hidden = false; });
};

backendAvailable().then(reveal).catch(() => { document.documentElement.dataset.commerce = 'off'; });
