# @domicile-desktop/scanner

## 0.0.1

### Patch Changes

- 023e87d: Find edges keeps the whole glass when a cut would leave out more than dust, such as a title on paper as white as the lid, and finds a page among dust or beside the glass's rim.
- 8c1f8b5: Searchable PDFs hold Hebrew, Arabic and other right-to-left words the right way round, and text on pages with several ink colors stays in place. A PDF page too large to draw is refused instead of added as a single dot, and a full disk while scanning is reported as one.
- 634a8e8: Adding several files to Scanner adds those it can read and names those it can't, saying which kinds it takes.
