/* The post-purchase page's one line, moved out of the HTML so the page can run
   under script-src 'self' without 'unsafe-inline'. Same push as before. */
window.dataLayer=window.dataLayer||[];
window.dataLayer.push({event:"repeat_offer_view",source:"post_purchase",path:location.pathname});
