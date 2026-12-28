## Decisions

- **Fixed texts instead of texts by Claude.** Claude would have to know the menus of IPFire by heart,
  and a made-up menu is worse than none. So it chooses among instructions that are there, and its
  prompt tells it not to name menus.
- **Only fitting ones are shown.** The report drops instructions that no query of it has, and those
  that are shown already with something new.
- **They belong to the query,** like its title, so that they come along with the template and work in
  queries of one's own. The values to look for are only filled in by LogBrief, for what is new; Claude
  sees nothing more than before.
- **Below the rating in messages.** Pushover cuts long texts, and what happened is more important than
  what to do about it.
- **Not with what the first run found.** That is a list of everything, not something that stands out.

## Risks / Trade-offs

- [IPFire renames a menu] → the texts are in one file. The names are from its documentation and its
  German translation; where these do not have a name, the text describes the place.
- [The port in the log is that of the destination] → the text says that the one outside may differ.
