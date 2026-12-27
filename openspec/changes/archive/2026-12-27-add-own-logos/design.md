## Decisions

- **Downloaded once by LogBrief** instead of loaded by the browser. Otherwise the server of the
  logo would learn of every visit, and the pages would have to allow pictures from anywhere.
- **Before saving**, so that a wrong address shows at once in the form. Saving again renews the
  logos; if that fails, the old ones stay and do not get in the way of other changes.
- **From `config.yaml` at the start.** A failure is only logged, and the service looks as without it.
- **Addresses at home are allowed**, as many services have their logo there. Only somebody with the
  password can set one, and only pictures are kept, so nothing else can be read that way.
- **The type comes from the content**, not from the server or the name of the file.
- **SVG is served in a sandbox.** In a page it is a picture and cannot run scripts; opened on its
  own, the policy forbids them as well.
- **Kept under a hash of the address**, so no part of it becomes a path.

## Risks / Trade-offs

- [A server at home has an own certificate] → `NODE_EXTRA_CA_CERTS`, as for Loki.
- [A renewed logo may take five minutes to show] → the browser keeps the old one so long.
