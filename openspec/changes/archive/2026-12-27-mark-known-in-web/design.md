## Decisions

- **The entries are the setting `known`.** The settings can change it already and keep it in
  `/data/settings.json`, so there is one list and not two. As with every setting, the one of the web
  interface then goes before `config.yaml`: the first mark takes over the list of the file, and
  later changes to it there have no effect until the page is put back to the files.
- **A password is needed**, and the token of the page as for every form. The rule that the web
  interface changes nothing already has the settings as its exception.
- **A form in between, not a single press.** A row may have several fields, such as an address and
  a port, and only a person can tell whether the device or just this combination is harmless. At
  first all fields are chosen, which leaves out the least. For a line of the logs it is the field
  that says who connects, if the query has one.
- **No networks from the logs.** A logged value such as `0.0.0.0/0` would be read as a network and
  hide everything, so such a value cannot be marked. Networks can still be entered in the settings.
- **An entry is removed by its place and its content**, so that an old page cannot remove another.

## Risks / Trade-offs

- [Something harmful is marked] → the form says what will be missing, the report states how many
  lines were left out, and every entry can be removed.
- [After removing an entry, its values count as new in the next report] → intended: they had not
  been reported before.
