## Decisions

- **Bash alone, for version 3.2 as well.** The script runs before anything is installed, so
  neither Node.js nor a program for dialogs can be expected.
- **All questions first, then the files.** Whoever stops in the middle has not changed anything.
- **Existing files are changed line by line**, not written anew, so own queries and comments
  stay. A setting that cannot be found is named instead of guessed.
- **`logbrief check` decides whether the settings are right**, before anything is started. The
  script does not repeat its rules.
- **Docker comes from get.docker.com**, the official way for all common distributions, and only
  after a question.

## Risks / Trade-offs

- [Grafana takes its password only at the first start] → it is asked for only once.
- [The address of the machine may change] → the script says which one it uses; the router should
  always give the machine the same one.
