# jupyterlab-diff

[![Github Actions Status](https://github.com/jupyter-ai-contrib/jupyterlab-diff/workflows/Build/badge.svg)](https://github.com/jupyter-ai-contrib/jupyterlab-diff/actions/workflows/build.yml)
[![version on npm](https://img.shields.io/npm/v/jupyterlab-diff.svg)](https://www.npmjs.com/package/jupyterlab-diff)
[![version on PyPI](https://img.shields.io/pypi/v/jupyterlab-diff.svg)](https://pypi.org/project/jupyterlab-diff/)
[![version on conda-forge](https://img.shields.io/conda/vn/conda-forge/jupyterlab-diff.svg)](https://anaconda.org/conda-forge/jupyterlab-diff)
[![lite-badge](https://jupyterlite.rtfd.io/en/latest/_static/badge.svg)](https://jupyter-ai-contrib.github.io/jupyterlab-diff/lab/index.html?path=diff-demo.ipynb)

A JupyterLab extension for showing cell diffs with multiple diffing strategies.

## Requirements

- JupyterLab >= 4.0.0

## Try it in your browser

You can try the extension directly in your browser using JupyterLite:

[![lite-badge](https://jupyterlite.rtfd.io/en/latest/_static/badge.svg)](https://jupyter-ai-contrib.github.io/jupyterlab-diff/lab/index.html?path=diff-demo.ipynb)

The demo site is deployed to GitHub Pages from the [demo](./demo) folder and includes a
notebook demonstrating the different diff commands.

## Installation

### PyPI Installation

```bash
pip install jupyterlab_diff
```

### Development Installation

```bash
# Clone the repository
git clone https://github.com/jupyter-ai-contrib/jupyterlab-diff.git
cd jupyterlab-diff

# Install the extension in development mode
pip install -e .
jupyter-builder develop . --overwrite
```

## Usage

### Commands

The extension provides commands to show diffs in multiple formats:

- `jupyterlab-diff:split-cell-diff` - Show cell diff using split view (side-by-side comparison)
- `jupyterlab-diff:unified-cell-diff` - Show cell diff using unified view
- `jupyterlab-diff:unified-file-diff` - Show file diff using unified view for regular Python files and other text files
- `jupyterlab-diff:notebook-diff` - Show the diff of two notebooks in one read-only notebook, in a new tab
- `jupyterlab-diff:file-diff` - Show the diff of two text files in read-only editors, in a new tab

<https://github.com/user-attachments/assets/0dacd7f0-5963-4ebe-81da-2958f0117071>

### Programmatic Usage

#### Split Cell Diff (Side-by-side View)

```typescript
app.commands.execute('jupyterlab-diff:split-cell-diff', {
  cellId: 'cell-id',
  originalSource: 'print("Hello")',
  newSource: 'print("Hello, World!")',
  showActionButtons: true,
  openDiff: true
});
```

#### Unified Cell Diff

```typescript
app.commands.execute('jupyterlab-diff:unified-cell-diff', {
  cellId: 'cell-id',
  originalSource: 'print("Hello")',
  newSource: 'print("Hello, World!")',
  showActionButtons: true
});
```

#### Unified File Diff

```typescript
app.commands.execute('jupyterlab-diff:unified-file-diff', {
  filePath: '/path/to/file.py',
  originalSource: 'print("Hello")',
  newSource: 'print("Hello, World!")',
  showActionButtons: true
});
```

#### Notebook Diff

```typescript
app.commands.execute('jupyterlab-diff:notebook-diff', {
  originalPath: 'analysis-v1.ipynb',
  newPath: 'analysis-v2.ipynb',
  hideUnchanged: true
});
```

#### File Diff

```typescript
app.commands.execute('jupyterlab-diff:file-diff', {
  originalPath: 'sales-v1.py',
  newPath: 'sales-v2.py',
  diffLayout: 'unified'
});
```

### Browser console via `window.jupyterapp`

The commands can also be run from the browser console (for example during development) via the `app` object exposed as `window.jupyterapp`. The commands can be executed exactly the same way using `window.jupyterapp.commands.execute(...)`.

First JupyterLab needs to be started with the `--expose-app-in-browser` flag to expose `window.jupyterapp`:

```bash
jupyter lab --expose-app-in-browser
```

Then, in the browser dev tools console:

```javascript
window.jupyterapp.commands.execute('jupyterlab-diff:split-cell-diff', {
  originalSource: `def add():\n  return\n`,
  newSource: `def add(a, b):\n  return a + b\n`,
  showActionButtons: true
});
```

### Command Arguments

#### `jupyterlab-diff:split-cell-diff` (Split View)

| Argument            | Type      | Required | Description                                                                          |
| ------------------- | --------- | -------- | ------------------------------------------------------------------------------------ |
| `cellId`            | `string`  | No       | ID of the cell to show diff for. If not provided, uses the active cell               |
| `originalSource`    | `string`  | Yes      | Original source code to compare against                                              |
| `newSource`         | `string`  | Yes      | New source code to compare with                                                      |
| `showActionButtons` | `boolean` | No       | Whether to show action buttons in the diff widget (default: `true`)                  |
| `notebookPath`      | `string`  | No       | Path to the notebook containing the cell. If not provided, uses the current notebook |
| `openDiff`          | `boolean` | No       | Whether to open the diff widget automatically (default: `true`)                      |

#### `jupyterlab-diff:unified-cell-diff` (Unified View)

| Argument            | Type      | Required | Description                                                                          |
| ------------------- | --------- | -------- | ------------------------------------------------------------------------------------ |
| `cellId`            | `string`  | No       | ID of the cell to show diff for. If not provided, uses the active cell               |
| `originalSource`    | `string`  | Yes      | Original source code to compare against                                              |
| `newSource`         | `string`  | Yes      | New source code to compare with                                                      |
| `showActionButtons` | `boolean` | No       | Whether to show action buttons for chunk acceptance (default: `true`)                |
| `allowInlineDiffs`  | `boolean` | No       | Whether to show inline diffs in the diff widget (default: `false`)                   |
| `notebookPath`      | `string`  | No       | Path to the notebook containing the cell. If not provided, uses the current notebook |

#### `jupyterlab-diff:unified-file-diff` (File Diff)

| Argument            | Type      | Required | Description                                                           |
| ------------------- | --------- | -------- | --------------------------------------------------------------------- |
| `filePath`          | `string`  | No       | Path to the file to diff. Defaults to current file in editor.         |
| `originalSource`    | `string`  | Yes      | Original source code to compare against                               |
| `newSource`         | `string`  | Yes      | New source code to compare with                                       |
| `showActionButtons` | `boolean` | No       | Whether to show action buttons for chunk acceptance (default: `true`) |
| `allowInlineDiffs`  | `boolean` | No       | Whether to show inline diffs in the diff widget (default: `false`)    |

#### `jupyterlab-diff:notebook-diff` (Notebook Diff)

| Argument           | Type      | Required | Description                                                            |
| ------------------ | --------- | -------- | ---------------------------------------------------------------------- |
| `originalPath`     | `string`  | No       | Path to the original notebook                                          |
| `newPath`          | `string`  | No       | Path to the new notebook                                               |
| `originalNotebook` | `object`  | No       | Content of the original notebook. Takes precedence over `originalPath` |
| `newNotebook`      | `object`  | No       | Content of the new notebook. Takes precedence over `newPath`           |
| `hideUnchanged`    | `boolean` | No       | Whether to hide the unchanged cells and lines (default: `false`)       |
| `allowInlineDiffs` | `boolean` | No       | Whether to show inline diffs in the unified layout (default: `false`)  |
| `diffLayout`       | `string`  | No       | `split` or `unified` (default: `split`)                                |

If a side has no path and no content, the notebook does not exist on that side: all its cells show as added or removed.

#### `jupyterlab-diff:file-diff` (File Diff)

| Argument         | Type      | Required | Description                                                        |
| ---------------- | --------- | -------- | ------------------------------------------------------------------ |
| `originalPath`   | `string`  | No       | Path to the original file                                          |
| `newPath`        | `string`  | No       | Path to the new file                                               |
| `originalSource` | `string`  | No       | Content of the original file. Takes precedence over `originalPath` |
| `newSource`      | `string`  | No       | Content of the new file. Takes precedence over `newPath`           |
| `diffLayout`     | `string`  | No       | `split` or `unified` (default: `split`)                            |
| `hideUnchanged`  | `boolean` | No       | Whether to hide the unchanged lines (default: `false`)             |

A side without a path and without content is empty, as for a new or a deleted file. The language of the editors comes from `newPath`, else from `originalPath`.

### Layouts

The notebook diff and the file diff have two layouts. `split` shows the original version on the left and the new version on the right, with the lines aligned. `unified` shows the deleted lines above the added lines, in one column. The toolbar of a diff tab has a menu to change the layout and a checkbox to hide the unchanged lines or cells. The lines wrap in the split layout, because the two sides scroll horizontally on their own.

### Notebook Diff View

The notebook diff shows one read-only notebook:

- Removed cells are red and added cells are green. A changed source shows in a read-only view in place of the cell editor, in the layout of the diff. A change of the line ends only (CRLF to LF) is not a change.
- When the outputs changed, the original outputs show above the new outputs, or on the left of the new outputs in the split layout. A bar on the left side marks each block, red for the old outputs and green for the new outputs, because a renderer such as stderr can have its own background. Each block scrolls when it is taller than 40em. When the outputs differ only in something that the page does not show (for example data that an untrusted output does not render, such as an SVG image, or a text that is split into two stream outputs), the two versions look the same: only the new outputs show, with the badge "Outputs changed (hidden data)".
- Badges above a cell tell what else changed, for example "Outputs changed" or "Metadata changed: tags". The execution counts of the outputs are not compared: a cell that ran again with the same result shows "Execution count changed" only. A cell with a new type shows "Cell type changed", without "Outputs changed".
- A bar above the notebook shows the changed keys of the notebook metadata, or tells that no cell changed.
- Collapsed cells, collapsed outputs and collapsed Markdown headings show expanded, so that their changes are visible.
- With `hideUnchanged`, one row such as "3 unchanged cells" replaces each group of unchanged cells. These cells are not rendered, so a large notebook with few changes opens fast. In a changed source, a row such as "17 unchanged lines" replaces each group of 4 or more unchanged lines, with 3 lines of context around each change. A click on the row shows the lines again. A change of the option builds the view again. While the notebook adds its cells, a changed cell in view stays at the same position until you scroll. If its top is above the view and its unchanged lines fold, its bottom stays in place, but its top does not go below the top of the view. When the unchanged cells get hidden and no changed cell is in view, the row of the hidden cells shows at the top of the view, and the view goes back if the cells show again without a scroll. A second change of the option during this correction keeps the same cell. The keyboard focus stays in the diff.

Typing, Tab, paste, drag and a double click on a Markdown cell do nothing. The keyboard shortcuts and the cell context menu of a notebook do not apply. The arrow keys, Page Up and Page Down scroll the view, and the context menu of the browser is available, for example to copy. On JupyterLab 4.7 and later, the notebook uses the view-only mode of JupyterLab.

The outputs are never trusted, also when the notebook is trusted: HTML is sanitized and JavaScript does not run. For the two sides, the command resolves the relative links and images of Markdown cells and HTML outputs against `newPath`, or against `originalPath` if there is no `newPath`. When the command gets no path, they are not resolved. The code of the notebook diff loads the first time the command runs.

Limits:

- There is no text diff inside an output. A metadata change shows the names of the changed keys, not the values.
- A moved cell shows as one removed cell and one added cell. The matching of similar cells without ids has a work limit, so a very large notebook with many changes can show changed cells as removed and added.
- When the two sources of a cell have more than 500000 characters together, a "Source changed" badge replaces the line diff. The file diff shows a message for two files with more than 500000 characters together.
- The unified layout shows only the line numbers of the new version. In the unified layout, the deleted lines of a cell with a new type have the highlight of the new language.
- The split layout hides the output prompts of the changed outputs.
- A changed attachment shows a badge and only the new image.
- A mouse selection of deleted lines does not always work.
- When all the cells show, a large notebook renders its cells in steps. The correction of a kept position completes only when the cells are rendered.
- A notebook in nbformat 3 gives an error: the content must have a list of cells.
- There is no merge or conflict resolution.

#### Reuse in Another Extension

Another extension can show the notebook diff in its own widget. Import it from `jupyterlab-diff/lib/notebook`, not from the package root, which also has the plugins of this extension. `jupyterlab-diff/lib/notebook`, `jupyterlab-diff/lib/file`, `jupyterlab-diff/style/notebook.css` and `jupyterlab-diff/style/file.css` are public entry points.

```typescript
import { NotebookDiffWidget } from 'jupyterlab-diff/lib/notebook';
import 'jupyterlab-diff/style/notebook.css';

const widget = new NotebookDiffWidget({
  originalNotebook, // nbformat.INotebookContent | null
  newNotebook, // nbformat.INotebookContent | null
  rendermime, // IRenderMimeRegistry
  editorServices, // IEditorServices
  editorExtensions, // IEditorExtensionRegistry
  languages, // IEditorLanguageRegistry
  hideUnchanged: true
});
```

Use `null` for a notebook that does not exist on that side, for example a new or a deleted file. The other options are `diffLayout` (`split` or `unified`, default `split`), `editorConfig`, `allowInlineDiffs` and `translator`. To resolve the relative links and images, pass a registry with a resolver for the notebook path, for example `rendermime.clone({ resolver: new RenderMimeRegistry.UrlResolver({ path, contents }) })`.

`widget.setNotebooks(original, new)` shows another pair of notebooks. For a new version of the same notebooks, `widget.setNotebooks(original, new, true)` keeps the scroll position. `widget.hideUnchanged` hides or shows the unchanged cells and lines. `widget.diffLayout` changes the layout without a new notebook, and keeps a changed cell in place. `widget.notebook` is the notebook on display, and `widget.diff` is the diff on display.

The module also exports `diffNotebooks(original, new)`, which returns the diff without a widget: `{ cells, changedMetadata }`. Each cell diff has a `status` (`added`, `removed`, `modified` or `unchanged`), the `originalCell` and the `newCell`, the changed parts in `changes` (`cellType`, `source`, `outputs`, `metadata`, `attachments` and `executionCount`) and the changed metadata keys in `changedMetadata`. The types `CellDiffStatus`, `ICellChanges`, `ICellDiff` and `INotebookDiff` are also exported.

The file diff works the same way:

```typescript
import { addDiffToolbarItems, FileDiffWidget } from 'jupyterlab-diff/lib/file';
import 'jupyterlab-diff/style/file.css';

const widget = new FileDiffWidget({
  originalSource, // string, empty for a new file
  newSource, // string, empty for a deleted file
  mimeType, // for example editorServices.mimeTypeService.getMimeTypeByFilePath(path)
  editorExtensions, // IEditorExtensionRegistry
  languages // IEditorLanguageRegistry
});
```

`mimeType` defaults to `text/plain`. The other options are `diffLayout` (default `split`), `hideUnchanged` (default `false`) and `translator`. `widget.setSources(original, new)` shows other texts and keeps the line at the top of the view. `widget.diffLayout` and `widget.hideUnchanged` change the view.

`addDiffToolbarItems(toolbar, widget, { unit, translator, onLayoutChange })` adds the layout menu (item `layout`) and the checkbox (item `hideUnchanged`) to a toolbar, for example the toolbar of a `MainAreaWidget`. `unit` is `cells` for a notebook diff and `lines` for a file diff. `onLayoutChange` gets the layout that the user selects, for example to save it in a setting. Both modules export this function and the type `DiffLayout`.

## Architecture

### Diff Strategies

The extension provides four diff viewing strategies:

- **Split diff** (`split-cell-diff`): Uses CodeMirror's two-pane view. Displays original and modified code side-by-side in separate panels with diff highlighting.

- **Unified diff** (`unified-cell-diff`/`unified-file-diff`): Uses CodeMirror's `unifiedMergeView`. Displays changes in a single unified view with added/removed lines clearly marked. Can be used for both cell diffs and regular file diffs.

- **Notebook diff** (`notebook-diff`): Aligns the cells of two notebooks in the browser (`diffNotebooks`) and shows the result in one read-only notebook (`NotebookDiffWidget`). A changed source shows in read-only JupyterLab editors in place of the cell editor: CodeMirror's `MergeView` in the split layout and `unifiedMergeView` in the unified layout.

- **File diff** (`file-diff`): Shows the diff of two texts in the same two layouts, in read-only JupyterLab editors (`FileDiffWidget`).

## Contributing

We welcome contributions from the community! To contribute:

- Fork the repository
- Make a development install of jupyterlab-diff
- Create a new branch
- Make your changes
- Submit a pull request
  For more details, check out our [CONTRIBUTING.md](https://github.com/jupyter-ai-contrib/jupyterlab-diff?tab=contributing-ov-file#contributing).

## Uninstall

To remove the extension, execute:

```bash
pip uninstall jupyterlab_diff
```

## Troubleshoot

To check the frontend extension is installed:

```bash
jupyter labextension list
```
