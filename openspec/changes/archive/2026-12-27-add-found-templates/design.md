# Design

- **The examples are the templates.** Their `config.example.yaml` is read as it is, so there is one
  place for each query, and a new example is a template without further work. The generic example is
  left out, because its labels have to be adapted.
- **Found by the labels at the start of the query**, not by the whole query. Otherwise a failed
  login would switch on its query only when it happens, and would then be the baseline instead of an
  alert. It also asks Loki less.
- **Once found, always used.** A service that is quiet or down must not disappear from the report.
  What was found is kept in `templates.json` in the data directory.
- **Copies are recognised by a fingerprint** of the query as written. The fingerprints of all
  templates that an installation has brought along are kept, so a copy of an older version is still
  recognised after an update. The queries of all versions before this one are the same as now.
- **What somebody changed goes first**, by name or by `logql`. Nothing is deleted from the settings.
- **Field names belong to the template**, since `host` is a service in one and a machine in another.
- **Hints for Claude** are added when the report is made, not to the setting of the person.
- **English titles** are in a table in the code, because the examples are in German.
- **On by default**, since setting it up by hand is what this is about. Claude gets no more than with
  the example set up by hand: addresses stay hidden, and `claude: false` in an example holds.
