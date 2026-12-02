# Spec Delta

## ADDED Requirements

### Requirement: Return only to a page of the same site after sign-in

After sign-in the app MUST open `callbackUrl` only when the browser would resolve it to a page of the same site. A `callbackUrl` that resolves to another site, such as `/\evil.com`, a URL containing a tab, `//evil.com` or an absolute URL of another site, MUST be replaced by the default page. A same-site path with a query, such as `/account?x=1`, MUST be kept unchanged.

#### Scenario: Return to a page of the same site

- **GIVEN** a signed-out user opens `/login?callbackUrl=%2Faccount`
- **WHEN** the user signs in
- **THEN** the app opens /account

#### Scenario: Reject a callback that leads to another site

- **GIVEN** a signed-out user opens /login with `callbackUrl` set to `/\evil.com`
- **WHEN** the user signs in
- **THEN** the app opens the dashboard on the same site

### Requirement: Sign-in and account forms recover from a failed request

When a request from the sign-in, registration, password-reset request, password-reset or account form fails without a response, the form MUST show a network-error message and MUST enable its submit button again. The entered values MUST stay in the form.

#### Scenario: Submit the sign-in form without network

- **GIVEN** the user filled in the sign-in form
- **WHEN** the user submits it and the request fails without a response
- **THEN** the form shows a network-error message
- **AND** the submit button is enabled again with the entered email kept
