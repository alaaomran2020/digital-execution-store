# دليل اختبار المرحلتين ٢ و٣ — 2026-12-14T20:46:47+02:00

- كوميت التشغيل: `dc3b9d1bfd1f8b6481cc70cd97dd8377cdbee519` (فرع `delivery/phase3-admin-20261214`)
- Node: v22.23.5
- إجمالي الفحوصات: 322
- الحالة: كل السويتات ناجحة

كل لوج فيه سطر `ok <رقم> <وصف>` لكل فحص، وفي آخره سطر `PASS`. الملفات مخرجات تشغيل خام.

الكوميتات اللي دخلت فيها السويتات: commerce-* من e708c4a، accounts-* من 09dbcf9، static-mode وadmin-summary من 236c8d0. التشغيل ده اتعمل على الكوميت اللي فوق وفيه الثمانية.

| السويت | المرحلة | الفحوصات | ناجح | فاشل | exit | اللوج | sha256 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| commerce-qa | 2 | 38 | 38 | 0 | 0 | `test-evidence/phase2-20261214/commerce-qa.log` | `67c29b45ab943b6a…` |
| commerce-api-qa | 2 | 74 | 74 | 0 | 0 | `test-evidence/phase2-20261214/commerce-api-qa.log` | `5582b02cdcfbca7c…` |
| commerce-e2e-qa | 2 | 72 | 72 | 0 | 0 | `test-evidence/phase2-20261214/commerce-e2e-qa.log` | `fb05c7e7dbad0004…` |
| commerce-browser-qa | 2 | 35 | 35 | 0 | 0 | `test-evidence/phase2-20261214/commerce-browser-qa.log` | `f1921397022d9c5d…` |
| accounts-api-qa | 2 | 50 | 50 | 0 | 0 | `test-evidence/phase2-20261214/accounts-api-qa.log` | `f32c21f2a079068c…` |
| accounts-browser-qa | 2 | 22 | 22 | 0 | 0 | `test-evidence/phase2-20261214/accounts-browser-qa.log` | `a1e30ae8964bf52e…` |
| static-mode-qa | 3 | 14 | 14 | 0 | 0 | `test-evidence/phase2-20261214/static-mode-qa.log` | `ced0ca184adddd90…` |
| admin-summary-qa | 3 | 17 | 17 | 0 | 0 | `test-evidence/phase2-20261214/admin-summary-qa.log` | `e158b206a96f15ab…` |

## مخرجات التشغيل الخام

### commerce-qa
```
ok     1 empty cart totals
ok     2 two copies
ok     3 mixed quantities
ok     4 float totals stay exact to 2dp
ok     5 reference shape
ok     6 deterministic reference
ok     7 nothing is confirmed on creation
ok     8 six states
ok     9 awaiting_payment can be paid
ok    10 paid can be delivered
ok    11 cannot deliver before payment
ok    12 delivered is terminal
ok    13 cancelled cannot be paid
ok    14 buyer cannot mark paid
ok    15 no delivery before payment
ok    16 no system actor
ok    17 seller marks paid
ok    18 payment records who confirmed
ok    19 history records every step
ok    20 instruction carries the amount
ok    21 instruction carries the reference as the note
ok    22 instruction carries the Vodafone number
ok    23 instruction never asks for a PIN
ok    24 WhatsApp handoff target
ok    25 handoff carries the reference
ok    26 local mobile to international
ok    27 already international, spaces ignored
ok    28 double zero stripped
ok    29 too short is refused
ok    30 the message carries the order reference
ok    31 the message carries the product name
ok    32 the message carries the buyer download link
ok    33 the buyer handoff targets the buyer number
ok    34 the buyer handoff is not the store number
ok    35 no link for an unusable number
ok    36 no browser-side token signer
ok    37 no browser-side token verifier
ok    38 orders are created by the server only
PASS 38 commerce checks: totals, references, state machine, payment instruction, no browser-side signing
```

### commerce-api-qa
```
ok     1 empty cart refused
ok     2 unknown product refused
ok     3 bad phone refused
ok     4 order created
ok     5 reference issued: DE-261214-B8ZA
ok     6 server used the registry price, not the client price
ok     7 buyer token issued
ok     8 wrong buyer token refused
ok     9 buyer reads own order
ok    10 order starts awaiting payment
ok    11 no download before payment is confirmed
ok    12 the buyer read is never cached
ok    13 buyer response masks the phone
ok    14 the seller list shows no token before payment
ok    15 list without passphrase refused
ok    16 wrong passphrase refused
ok    17 confirm without passphrase refused
ok    18 upload without passphrase refused
ok    19 seller confirms payment
ok    20 order is paid after confirmation
ok    21 confirmation returns the buyer page link
ok    22 confirmation returns the direct download link
ok    23 the link reports the file is not uploaded yet
ok    24 double confirmation refused
ok    25 the buyer page sees the paid state with the same link
ok    26 the buyer read carries the download link
ok    27 file status reports the missing package
ok    28 seller uploads the package
ok    29 upload reports the file is ready
ok    30 file status reports the size
ok    31 the buyer link is ready after the upload
ok    32 valid link downloads
ok    33 download returns the uploaded bytes
ok    34 wrong order refused
ok    35 tampered token refused
ok    36 malformed token refused
ok    37 seller revokes the link
ok    38 revoked link refused
ok    39 a revoked link disappears from the buyer page
ok    40 expired link refused
ok    41 missing passphrase binding is reported
ok    42 a missing download secret is reported, never faked
ok    43 the library is gated too
ok    44 the library lists the published products
ok    45 the library lists exactly the published set
ok    46 nothing uploaded yet
ok    47 seller uploads the product file once
ok    48 the library reports one product ready
ok    49 the uploaded product shows as ready
ok    50 the library reports the file size
ok    51 an invalid slug is refused
ok    52 first order resolves to the product file with no per-order upload
ok    53 first order reports the product library as the source
ok    54 first order downloads
ok    55 first order gets the product package
ok    56 second order resolves to the product file with no per-order upload
ok    57 second order reports the product library as the source
ok    58 second order downloads
ok    59 second order gets the product package
ok    60 a per-order copy is reported as the source
ok    61 the per-order copy is what the buyer downloads
ok    62 a multi-product order waits for its own file
ok    63 and says why
ok    64 a fresh counter reads zero
ok    65 an unknown product has no counter
ok    66 a missing slug is refused
ok    67 a link that was only created does not count
ok    68 the first real download happens
ok    69 one real download is counted once
ok    70 the same link downloads again
ok    71 a second real download counts again
ok    72 other products stay at zero
ok    73 a refused link is not counted
ok    74 refused attempts never move the number
PASS 74 commerce API checks: create, unpaid has no link, seller gate, confirm-and-mint, upload, download, wrong order, tampered, revoked, expired, unconfigured bindings, product library reuse, per-order override, multi-product order, real download counter
```

### commerce-e2e-qa
```
ok     1 /cart/ is served from the repo
ok     2 /cart/ carries noindex
ok     3 /order/ is served from the repo
ok     4 /order/ carries noindex
ok     5 /delivery/ is served from the repo
ok     6 /delivery/ carries noindex
ok     7 /admin/ is served from the repo
ok     8 /admin/ carries noindex
ok     9 /account/ is served from the repo
ok    10 /account/ carries noindex
ok    11 /reset/ is served from the repo
ok    12 /reset/ carries noindex
ok    13 / does not link to a parked commerce page
ok    14 /products/ does not link to a parked commerce page
ok    15 /products/restock-desk/ does not link to a parked commerce page
ok    16 /products/social-seller-ecommerce-os/ does not link to a parked commerce page
ok    17 sitemap does not advertise /cart/
ok    18 sitemap does not advertise /order/
ok    19 sitemap does not advertise /delivery/
ok    20 sitemap does not advertise /admin/
ok    21 sitemap does not advertise /account/
ok    22 sitemap does not advertise /reset/
ok    23 the product route still serves
ok    24 empty cart refused over HTTP
ok    25 order created
ok    26 price came from the registry, not the request
ok    27 wrong buyer token refused
ok    28 missing buyer token refused
ok    29 buyer reads own order
ok    30 starts awaiting payment
ok    31 an unconfirmed order exposes no download
ok    32 the buyer read is uncacheable
ok    33 confirm refused without passphrase
ok    34 issue refused without passphrase
ok    35 wrong passphrase refused
ok    36 order list refused without passphrase
ok    37 link refused before payment
ok    38 seller sees the order
ok    39 seller confirms
ok    40 order is paid
ok    41 the link exists but the file is not uploaded yet
ok    42 confirming twice refused
ok    43 the buyer sees the link and that the file is being prepared
ok    44 the buyer link is the delivery page
ok    45 seller uploads the package
ok    46 upload reports ready
ok    47 file status reports the size
ok    48 the same buyer link is now ready with no extra step
ok    49 link downloads
ok    50 download returns the uploaded bytes
ok    51 link refused for another order
ok    52 tampered link refused
ok    53 malformed link refused
ok    54 the delivery page probe works
ok    55 seller revokes
ok    56 revoked link refused
ok    57 a revoked link disappears from the buyer page
ok    58 expired link refused
ok    59 the library answers the seller
ok    60 the library lists the published products
ok    61 the library is refused without the passphrase
ok    62 one product upload
ok    63 the library reports the product as ready
ok    64 first order is ready with no per-order upload
ok    65 first order uses the product library
ok    66 first order downloads the product package
ok    67 second order is ready with no per-order upload
ok    68 second order uses the product library
ok    69 second order downloads the product package
ok    70 unknown order refused
ok    71 a missing file binding is reported on download, not faked
ok    72 a missing file binding is reported on upload
PASS 72 end-to-end HTTP checks: no page depends on the API, order create, buyer read, seller gate, confirm-and-mint, upload, download, wrong order, tampered, revoked, expired, missing binding, product library reuse
```

### commerce-browser-qa
```
ok     1 an empty cart says so
ok     2 the add link puts one product in the cart
ok     3 the quantity from the link is kept
ok     4 the add link is cleaned out of the address bar
ok     5 the cart shows the product name
ok     6 a second product is added
ok     7 the total line is rendered
ok     8 the total shows a number
ok     9 an unknown product is not added
ok    10 a bad phone number is refused in the page
ok    11 a refused form stays on the cart
ok    12 a valid form goes to the order page
ok    13 the order page carries a reference
ok    14 the order page shows the Vodafone Cash number
ok    15 the order page shows its reference
ok    16 an unpaid order offers no download
ok    17 without a signed token the delivery page refuses instead of guessing
ok    18 no download link exists before payment
ok    19 the seller confirms the payment
ok    20 the seller uploads the package for that order
ok    21 after confirmation the order page shows the download link
ok    22 the delivery page accepts the signed link and shows the hand-off
ok    23 the delivery page offers the file
ok    24 the download link works
ok    25 the download is the uploaded file
ok    26 the same link still works inside its window
ok    27 the admin page asks for the passphrase
ok    28 a wrong passphrase does not open the panel
ok    29 the right passphrase opens the panel
ok    30 the panel lists the order it just took
ok    31 /cart/ has no horizontal overflow at 390px (0px)
ok    32 /order/?ref=DE-261214-SZFT has no horizontal overflow at 390px (0px)
ok    33 /delivery/?ref=DE-261214-SZFT&t=btaZ7JsfRUXq71fue6fiAXGL.9hth6FZMHgPwkQUDKlO7dkyfFnu3oxkBmrjvYoiMb10 has no horizontal overflow at 390px (0px)
ok    34 /admin/ has no horizontal overflow at 390px (0px)
ok    35 no console errors on any page: 
PASS 35 browser checks: cart add/qty/unknown product, checkout validation, order reference and payment instruction, no link before payment, confirm and upload, download link and bytes, admin gate and order list, 390px layout, no console errors
```

### accounts-api-qa
```
ok     1 a short password is refused
ok     2 a malformed email is refused
ok     3 a password with no digits is refused
ok     4 a valid registration is accepted
ok     5 registration returns a session cookie
ok     6 the session cookie is HttpOnly
ok     7 the session cookie is SameSite=Lax
ok     8 the session cookie is Secure
ok     9 the response never echoes the password
ok    10 the same email cannot register twice
ok    11 the stored password uses PBKDF2-SHA256
ok    12 the iteration count is not a toy number
ok    13 the plain password appears nowhere in storage
ok    14 salt and hash are both stored
ok    15 a wrong password is refused
ok    16 the refusal does not say which part was wrong
ok    17 an unknown account gets the same answer
ok    18 and the same wording, so accounts cannot be enumerated
ok    19 the right password logs in
ok    20 me without a session is refused
ok    21 me with a session answers
ok    22 me returns the right account
ok    23 me never returns the password record
ok    24 an order is created for the signed-in buyer
ok    25 the order is attached to the account
ok    26 and it is the same order
ok    27 an unpaid order is not shown as paid
ok    28 an unpaid order has no download link in the account either
ok    29 after confirmation the account shows the order as paid
ok    30 and hands back a download link
ok    31 that link downloads
ok    32 and it is the right file
ok    33 an order placed before sign-up is found at login
ok    34 logout answers
ok    35 logout clears the cookie
ok    36 the old session no longer works after logout
ok    37 a reset request for an unknown address looks the same as a real one
ok    38 the reset list is seller-only
ok    39 issuing a reset link is seller-only
ok    40 the seller can issue a reset link
ok    41 the link points at the reset page
ok    42 the plain reset token is not what is stored
ok    43 a weak new password is refused
ok    44 an unknown token is refused
ok    45 the reset link works
ok    46 the same link cannot be used twice
ok    47 a password reset ends the sessions that were open
ok    48 the old password stops working
ok    49 the new password works
ok    50 repeated wrong passwords are rate limited
PASS 50 account checks: hashed passwords, session cookie flags, no account enumeration, orders in the account before and after sign-up, logout revokes, one-time reset that ends sessions, rate limiting
```

### accounts-browser-qa
```
ok     1 the account page offers a login form
ok     2 and a sign-up form
ok     3 after sign-up the page shows my orders
ok     4 the signed-in email is shown
ok     5 a fresh account says it has no orders yet
ok     6 a short password is refused with the reason
ok     7 an order is created for the signed-in buyer
ok     8 the order shows up in طلباتي
ok     9 and it is honestly shown as unpaid
ok    10 an unpaid order offers no download
ok    11 after confirmation the account offers the download
ok    12 the account download works
ok    13 and it is the right file
ok    14 logout returns to the signed-out view
ok    15 the session does not come back after a reload
ok    16 the reset link opens the reset form
ok    17 the new password is accepted
ok    18 the new password signs in
ok    19 and the old order is still there
ok    20 /account/ has no horizontal overflow at 390px (0px)
ok    21 /reset/?t=D-4TFJJmqcOv4zSpe8yd5uk3Gln1djDO has no horizontal overflow at 390px (0px)
ok    22 no console errors: 
PASS 22 account browser checks: sign-up, weak password refused, order in طلباتي before and after payment, account download, logout, one-time reset link, sign in with the new password, 390px layout, no console errors
```

### static-mode-qa
```
ok     1 /cart/?add=restock-desk explains that the service needs a server
ok     2 /cart/?add=restock-desk shows no raw error text
ok     3 /cart/?add=restock-desk has no horizontal overflow at 390px
ok     4 /account/ explains that the service needs a server
ok     5 /account/ shows no raw error text
ok     6 /account/ has no horizontal overflow at 390px
ok     7 /reset/?t=whatever explains that the service needs a server
ok     8 /reset/?t=whatever shows no raw error text
ok     9 /reset/?t=whatever has no horizontal overflow at 390px
ok    10 /admin/ explains that the service needs a server
ok    11 /admin/ shows no raw error text
ok    12 /admin/ has no horizontal overflow at 390px
ok    13 the order page renders something on a static host
ok    14 no console errors on a static host: 
PASS 14 static-host checks: every commerce page explains itself without a backend, no raw errors, no overflow, no console errors
```

### admin-summary-qa
```
ok     1 the summary is seller-only
ok     2 the seller reads the summary
ok     3 a fresh store reports zero orders
ok     4 and zero confirmed revenue
ok     5 and no product rows
ok     6 daily counts are an array
ok     7 three orders are counted
ok     8 one is still waiting for payment
ok     9 two are paid
ok    10 confirmed revenue counts only the paid orders
ok    11 pending revenue is kept separate
ok    12 three different buyers
ok    13 the product row counts every order of it
ok    14 and the copies sold
ok    15 but only the confirmed money
ok    16 the second product counts its own confirmed money
ok    17 a real download shows up in the report
PASS 17 admin summary checks: seller gate, zero on a fresh store, states, confirmed vs pending money, per-product rows, real download counts
```

