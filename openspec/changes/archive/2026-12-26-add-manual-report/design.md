## Decisions

- **The loop that makes the daily runs also makes these.** The button only leaves a request
  and wakes the loop, so two runs of the service can never happen at the same time.
- **It is a full run**, as with `logbrief run`: saved, sent, and remembered for the comparison.
  A run that did not do this would show something as new again the next morning.
- **The daily time stays.** Only a pending repetition is dropped, if the report arrived.
  A requested run that could not be sent is not repeated; somebody is there to press again.
- **At most one run a minute.** Reports are named by the minute, and a double click should not
  replace a report by one that has nothing new.
- **A random token in the form** keeps other web pages from pressing the button. It needs
  neither cookies nor headers that browsers leave out on plain HTTP, and works behind a proxy.
- **Still no scripts.** While a report is made, the page reloads itself with a meta element.

## Risks / Trade-offs

- [Without a password, everybody who reaches the page can start reports] → the README says so.
- [`logbrief run` in a shell is another process and may overlap] → as before.
