# Security

## Supported version

The newest version on the branch `main` gets fixes. Older versions do not.

## Report a problem

Please report it in private first: open the [Security tab](https://github.com/creativedictatr/kinetik/security) of this repository and choose **Report a vulnerability**. If that button is not there, open an [issue](https://github.com/creativedictatr/kinetik/issues) that only says you found a security problem and asks for a private contact, without details.

Say which version you use, what somebody could do with the problem, and the smallest page that shows it. You can expect an answer within two weeks.

## What the library does and does not do

- It loads nothing, sends nothing and stores nothing.
- It never turns text into HTML. It works with text nodes and copies of elements that are already on the page.
- It works under a content security policy without `unsafe-inline`, and with Trusted Types. The scenes and the gallery have their styles inside the page, so they need `style-src 'unsafe-inline'` or a hash.
- It has no runtime dependencies. Playwright is used for the tests only.
