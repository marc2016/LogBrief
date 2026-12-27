## Decisions

- **The components of shadcn/ui as plain HTML, not React.** shadcn/ui is code to copy, and
  what is needed here (card, badge, button, table, field) is markup with classes. React would
  need a build step and scripts in the browser, while the pages promise to allow none, which
  is the best protection against log lines that somebody else wrote.
- **Tailwind CSS only while developing.** The stylesheet is committed, so LogBrief still runs
  without a build. CI writes it again and fails if it differs.
- **The theme follows the device.** A switch would need a script or a stored setting.
- **The font of the device**, as the pages load nothing from elsewhere.
- **The change of a total has no colour**, because more lines are neither good nor bad.

## Risks / Trade-offs

- [Components of shadcn/ui that need scripts, such as dialogs, cannot be used] -> HTML has its
  own for most of them.
- [Updates of shadcn/ui do not arrive by themselves] -> the same is true for every copy of it.
