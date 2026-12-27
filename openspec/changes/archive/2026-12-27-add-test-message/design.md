## Decisions

- **Save, then test**, with one button. Credentials are never sent back to the page, so a test
  without saving would mean typing them again, after a success as well as after a mistake.
- **For every way of delivery**, not only Pushover: the code is the same.
- **Through the normal sending code**, so that a test that arrives says something about the reports.
  It is sent once without repeating, because somebody is waiting.
- **The result is in the answer to the form**, not in an address, so that nobody can make the page
  show a text of their own. Loading the address again only shows the settings.
- **The return key saves only.** Browsers press the first button of a form, so a hidden one that
  only saves comes before those that send.

## Risks / Trade-offs

- [Wrong credentials replace working ones] → the page says that they were saved and what is wrong.
- [The service takes the message, but the phone shows nothing] → the page says "sent", not "arrived".
