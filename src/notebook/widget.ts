import { EditorState } from '@codemirror/state';
import { Cell, CodeCell, MarkdownCell } from '@jupyterlab/cells';
import { IEditorServices } from '@jupyterlab/codeeditor';
import {
  CodeMirrorEditor,
  IEditorExtensionRegistry,
  IEditorLanguageRegistry
} from '@jupyterlab/codemirror';
import type * as nbformat from '@jupyterlab/nbformat';
import { Notebook, NotebookModel, StaticNotebook } from '@jupyterlab/notebook';
import { OutputArea, OutputAreaModel } from '@jupyterlab/outputarea';
import { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import {
  ITranslator,
  nullTranslator,
  TranslationBundle
} from '@jupyterlab/translation';
import { JSONExt, PartialJSONValue, UUID } from '@lumino/coreutils';
import { Message } from '@lumino/messaging';
import { ISignal, Signal } from '@lumino/signaling';
import { Panel, PanelLayout, Widget } from '@lumino/widgets';
import { DiffLayout, MAX_SOURCE_DIFF_LENGTH } from '../diff/config';
import { SourceDiff } from '../diff/source';
import { cellSource, diffNotebooks, ICellDiff, INotebookDiff } from './diff';
import { copyJSON } from './json';

const NOTEBOOK_DIFF_CLASS = 'jp-NotebookDiff';
const SPLIT_CLASS = 'jp-mod-split';
const INFO_CLASS = 'jp-NotebookDiff-info';
const CELL_CLASS = 'jp-NotebookDiff-cell';
const BADGES_CLASS = 'jp-NotebookDiff-badges';
const BADGE_CLASS = 'jp-NotebookDiff-badge';
const ORIGINAL_OUTPUTS_CLASS = 'jp-NotebookDiff-originalOutputs';
const OUTPUTS_CHANGED_CLASS = 'jp-mod-outputsChanged';
const HIDDEN_CELLS_CLASS = 'jp-NotebookDiff-hiddenCells';

/**
 * A widget that shows the diff of two notebooks in a read-only notebook.
 */
export class NotebookDiffWidget extends Widget {
  /**
   * Construct a new notebook diff widget.
   */
  constructor(options: NotebookDiffWidget.IOptions) {
    super();
    this.addClass(NOTEBOOK_DIFF_CLASS);
    // The cell menu of a notebook does not apply to a diff.
    this.node.dataset.jpSuppressContextMenu = 'true';
    this._translator = options.translator ?? nullTranslator;
    this._trans = this._translator.load('jupyterlab-diff');
    this._rendermime = options.rendermime;
    this._editorExtensions = options.editorExtensions;
    this._languages = options.languages;
    this._allowInlineDiffs = options.allowInlineDiffs ?? false;
    this._hideUnchanged = options.hideUnchanged ?? false;
    this._diffLayout = options.diffLayout ?? 'split';
    this.toggleClass(SPLIT_CLASS, this._diffLayout === 'split');

    this._info = new Widget();
    this._info.addClass(INFO_CLASS);

    const { factoryService, mimeTypeService } = options.editorServices;
    this._notebook = new Private.ReadOnlyNotebook({
      rendermime: options.rendermime,
      // The editor factory of the application, which an extension can replace.
      contentFactory: new Notebook.ContentFactory({
        editorFactory: factoryService.newInlineEditor
      }),
      mimeTypeService,
      translator: options.translator,
      notebookConfig: {
        ...StaticNotebook.defaultNotebookConfig,
        // Each cell must stay in the document to show its changes.
        windowingMode: 'defer',
        scrollPastEnd: false,
        showEditorForReadOnlyMarkdown: true
      },
      editorConfig: options.editorConfig
    });

    // The shortcuts for the kernel, undo and run select on these attributes.
    delete this._notebook.node.dataset.jpKernelUser;
    delete this._notebook.node.dataset.jpUndoer;
    delete this._notebook.node.dataset.jpCodeRunner;

    const layout = (this.layout = new PanelLayout());
    layout.addWidget(this._info);
    layout.addWidget(this._notebook);

    try {
      this.setNotebooks(options.originalNotebook, options.newNotebook);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  /**
   * The notebook that shows the diff.
   */
  get notebook(): Notebook {
    return this._notebook;
  }

  /**
   * The diff on display.
   */
  get diff(): INotebookDiff {
    return this._diff;
  }

  /**
   * A signal emitted when `diffLayout` or `hideUnchanged` changes.
   */
  get stateChanged(): ISignal<this, void> {
    return this._stateChanged;
  }

  /**
   * Whether the unchanged cells are hidden.
   */
  get hideUnchanged(): boolean {
    return this._hideUnchanged;
  }
  set hideUnchanged(value: boolean) {
    if (this.isDisposed || this._hideUnchanged === value) {
      return;
    }
    // An active correction already has the cell to keep in place.
    const anchor = this._anchor ?? this._findAnchor();

    this._showDiff(this._diff, this._metadata, value);

    this._keepAnchor(anchor, ({ position, bottom }, rect) => {
      // When the cells hide, an anchor above the view gets its bottom at the
      // top of the view: the row of the hidden cells below it then shows.
      const end = value ? Math.max(0, bottom) : bottom;
      // A cell that starts above the view and gets shorter keeps its bottom
      // in place, but its top does not go below the top of the view.
      return Math.max(position, Math.min(0, end - rect.height));
    });
    this._stateChanged.emit();
  }

  /**
   * The layout of the changed sources and outputs. A change keeps the
   * notebook and switches the source diffs in place.
   */
  get diffLayout(): DiffLayout {
    return this._diffLayout;
  }
  set diffLayout(value: DiffLayout) {
    if (this.isDisposed || this._diffLayout === value) {
      return;
    }
    const anchor = this._anchor ?? this._findAnchor();
    this._diffLayout = value;
    this.toggleClass(SPLIT_CLASS, value === 'split');
    for (const sourceDiff of this._sourceDiffs) {
      sourceDiff.diffLayout = value;
    }
    // A cell with its top above the view keeps its bottom in place when it
    // gets shorter, as in hideUnchanged.
    this._keepAnchor(anchor, ({ position, bottom }, rect) =>
      Math.max(position, Math.min(0, bottom - rect.height))
    );
    this._stateChanged.emit();
  }

  /**
   * Show the diff of two notebooks.
   *
   * @param originalNotebook The original notebook, or null if there is none.
   * @param newNotebook The new notebook, or null if there is none.
   * @param keepScroll Whether to keep the scroll position. Defaults to false.
   */
  setNotebooks(
    originalNotebook: nbformat.INotebookContent | null,
    newNotebook: nbformat.INotebookContent | null,
    keepScroll = false
  ): void {
    if (this.isDisposed) {
      return;
    }
    const scroller = this._notebook.outerNode;
    const scrollTop = scroller.scrollTop;
    const diff = diffNotebooks(originalNotebook, newNotebook);
    const base = newNotebook ?? originalNotebook;
    const metadata: { [key: string]: unknown } =
      base?.metadata !== null && typeof base?.metadata === 'object'
        ? copyJSON(base.metadata)
        : {};
    // The notebook model shows a dialog for a converted notebook.
    delete metadata.orig_nbformat;
    this._showDiff(diff, metadata, this._hideUnchanged);
    if (keepScroll && scrollTop > 0) {
      this._keepPosition(() => scrollTop - scroller.scrollTop);
    }
  }

  /**
   * Dispose of the resources held by the widget.
   */
  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this._stopKeepPosition?.();
    const model = this._notebook.model;
    super.dispose();
    model?.dispose();
  }

  /**
   * Give the focus to the notebook, so that the keyboard can scroll it.
   */
  protected onActivateRequest(msg: Message): void {
    const target = this._notebook.isHidden
      ? this.node
      : this._notebook.outerNode;
    const focused = document.activeElement;
    // Keep the focus of a cell that the user clicked.
    if (focused !== target && target.contains(focused)) {
      return;
    }
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }

  /**
   * Show a diff in the notebook.
   *
   * @throws If the notebook cannot show a cell. The widget keeps its content
   * if the error occurs before the change of the model.
   */
  private _showDiff(
    diff: INotebookDiff,
    metadata: { [key: string]: unknown },
    hideUnchanged: boolean
  ): void {
    const rows = Private.rows(diff, hideUnchanged);
    // A notebook model without cells adds a cell that is not in the diff.
    let model: NotebookModel | null = null;
    if (rows.length > 0) {
      model = new NotebookModel({ disableDocumentWideUndoRedo: true });
      try {
        model.fromJSON(Private.displayNotebook(rows, metadata));
        for (let index = 0; index < rows.length; index++) {
          const cell = model.cells.get(index);
          if (!cell) {
            throw new Error('The notebook has a cell that cannot be shown.');
          }
          // The outputs of a diff are never trusted.
          cell.trusted = false;
        }
      } catch (error) {
        model.dispose();
        throw error;
      }
    }

    this._stopKeepPosition?.();
    // The change of model disposes the cell that has the focus.
    const hasFocus = this.node.contains(document.activeElement);
    const previousModel = this._notebook.model;
    try {
      this._notebook.model = model;
    } catch (error) {
      // A cell that the notebook cannot show stops the change of the model.
      this._diff = { cells: [], changedMetadata: [] };
      this._rows = [];
      this._notebook.model = null;
      this._notebook.hide();
      this._info.node.textContent = '';
      this._info.hide();
      model?.dispose();
      throw error;
    } finally {
      previousModel?.dispose();
    }
    this._diff = diff;
    this._metadata = metadata;
    this._rows = rows;
    this._hideUnchanged = hideUnchanged;
    this._notebook.setHidden(model === null);
    this._updateInfo();
    if (hasFocus) {
      this.activate();
    }

    // View-only notebooks are available from JupyterLab 4.7.
    const viewOnly = 'viewOnly' in this._notebook;
    if (viewOnly) {
      (this._notebook as any).viewOnly = true;
    }
    this._notebook.widgets.forEach((cell, index) => {
      const row = rows[index];
      if (!viewOnly) {
        // Do not write the `editable` metadata to the model.
        cell.syncEditable = false;
        cell.readOnly = true;
      }
      if (typeof row === 'number') {
        const label = this._trans._n(
          '%1 unchanged cell',
          '%1 unchanged cells',
          row
        );
        cell.addClass(HIDDEN_CELLS_CLASS);
        cell.node.dataset.diffHidden = label;
        cell.node.setAttribute('aria-label', label);
        return;
      }
      cell.addClass(CELL_CLASS);
      cell.addClass(`jp-mod-${row.status}`);
      void cell.ready.then(() => {
        if (cell.isDisposed) {
          return;
        }
        try {
          this._showCellDiff(cell, row);
        } catch (error) {
          console.error('Failed to show the changes of a cell.', error);
        }
      });
    });
  }

  /**
   * Find the changed cell to keep in place: the first one in view, else the
   * last one above the view, else the first one below the view.
   */
  private _findAnchor(): Private.IAnchor | null {
    const view = this._notebook.outerNode.getBoundingClientRect();
    // A hidden widget can have no geometry.
    if (view.height === 0) {
      return null;
    }
    const changed = this._notebook.widgets.filter((cell, index) => {
      const row = this._rows[index];
      return (
        cell.isAttached && typeof row !== 'number' && row.status !== 'unchanged'
      );
    });
    if (changed.length === 0) {
      return null;
    }
    const rects = changed.map(cell => cell.node.getBoundingClientRect());
    const above = rects.filter(rect => rect.bottom <= view.top).length;
    const index =
      above < rects.length && rects[above].top < view.bottom
        ? above
        : Math.max(0, above - 1);
    return {
      row: this._rows[this._notebook.widgets.indexOf(changed[index])],
      position: rects[index].top - view.top,
      bottom: rects[index].bottom - view.top
    };
  }

  /**
   * Keep a changed cell in place while the notebook changes.
   *
   * @param position Get the distance of the top of the cell from the top of
   * the view, from the anchor and the current geometry of the cell.
   */
  private _keepAnchor(
    anchor: Private.IAnchor | null,
    position: (anchor: Private.IAnchor, rect: DOMRect) => number
  ): void {
    const cell =
      anchor && this._notebook.widgets[this._rows.indexOf(anchor.row)];
    if (!anchor || !cell) {
      return;
    }
    const scroller = this._notebook.outerNode;
    this._keepPosition(() => {
      if (cell.isDisposed) {
        return null;
      }
      const view = scroller.getBoundingClientRect();
      if (!cell.isAttached || view.height === 0) {
        return 0;
      }
      const rect = cell.node.getBoundingClientRect();
      return rect.top - view.top - position(anchor, rect);
    });
    this._anchor = anchor;
  }

  /**
   * Correct the scroll position until the user scrolls, because the notebook
   * adds its cells in steps.
   *
   * @param offset Get the distance to scroll, or null to stop.
   */
  private _keepPosition(offset: () => number | null): void {
    this._stopKeepPosition?.();
    const scroller = this._notebook.outerNode;
    const events = ['wheel', 'keydown', 'pointerdown'];
    let expected = scroller.scrollTop;
    // Whether the content was too short for the position.
    let atEnd = false;
    const observer = new ResizeObserver(() => {
      const distance = offset();
      if (distance === null) {
        stop();
        return;
      }
      const target = scroller.scrollTop + distance;
      scroller.scrollTop = target;
      expected = scroller.scrollTop;
      atEnd = expected < target - 1;
    });
    const onScroll = (): void => {
      const top = scroller.scrollTop;
      // A cell that the notebook renders can get shorter: the view moves up.
      if (atEnd && top < expected) {
        expected = top;
      } else if (Math.abs(top - expected) > 1) {
        // The scrollbar or a program moved the view.
        stop();
      }
    };
    const stop = (): void => {
      observer.disconnect();
      events.forEach(type => scroller.removeEventListener(type, stop, true));
      scroller.removeEventListener('scroll', onScroll);
      scroller.style.overflowAnchor = '';
      this._stopKeepPosition = null;
      this._anchor = null;
    };
    events.forEach(type => scroller.addEventListener(type, stop, true));
    scroller.addEventListener('scroll', onScroll);
    // The scroll anchoring of the browser would also move the view.
    scroller.style.overflowAnchor = 'none';
    this._stopKeepPosition = stop;
    // The content of the scroller grows with each cell.
    observer.observe(scroller.firstElementChild ?? scroller);
  }

  /**
   * Show a summary of the diff above the notebook.
   */
  private _updateInfo(): void {
    const { cells, changedMetadata } = this._diff;
    const messages: string[] = [];
    if (cells.length === 0) {
      messages.push(this._trans.__('The notebooks have no cells'));
    } else if (cells.every(cell => cell.status === 'unchanged')) {
      messages.push(this._trans.__('No changes in the cells'));
    }
    if (changedMetadata.length > 0) {
      messages.push(
        this._trans.__(
          'Notebook metadata changed: %1',
          changedMetadata.join(', ')
        )
      );
    }
    this._info.node.textContent = '';
    for (const message of messages) {
      const item = this._info.node.appendChild(document.createElement('span'));
      item.textContent = message;
    }
    this._info.setHidden(messages.length === 0);
  }

  /**
   * Show the changes of a cell.
   */
  private _showCellDiff(cell: Cell, cellDiff: ICellDiff): void {
    const { status, changes, originalCell } = cellDiff;
    const editor = cell.editor as CodeMirrorEditor | null;
    // A read-only editor still accepts some commands, for example a tab.
    editor?.injectExtension(EditorState.changeFilter.of(() => false));

    const showSourceDiff =
      changes.source &&
      !!originalCell &&
      cellSource(originalCell).length + cell.model.sharedModel.source.length <=
        MAX_SOURCE_DIFF_LENGTH;
    const showOutputsDiff =
      changes.outputs && this._hasVisibleOutputChange(cellDiff);
    const labels = this._cellLabels(cellDiff, showOutputsDiff);
    if (changes.source && !showSourceDiff) {
      labels.unshift(this._trans.__('Source changed'));
    }
    const header = (cell.layout as PanelLayout).widgets.find(widget =>
      widget.hasClass('jp-CellHeader')
    );
    if (labels.length > 0 && header) {
      header.addClass(BADGES_CLASS);
      for (const label of labels) {
        const badge = header.node.appendChild(document.createElement('span'));
        badge.className = BADGE_CLASS;
        badge.textContent = label;
      }
    }

    if (status !== 'modified' || !originalCell) {
      return;
    }

    if (showSourceDiff && cell.inputArea) {
      if (cell instanceof MarkdownCell) {
        cell.rendered = false;
      }
      const sourceDiff = new SourceDiff({
        originalSource: cellSource(originalCell),
        newSource: cell.model.sharedModel.source,
        originalMimeType: this._originalMimeType(originalCell, cell),
        mimeType: cell.model.mimeType,
        diffLayout: this._diffLayout,
        collapseUnchanged: this._hideUnchanged,
        allowInlineDiffs: this._allowInlineDiffs,
        inline: true,
        editorConfig:
          this._notebook.editorConfig[
            cell.model.type as keyof StaticNotebook.IEditorConfig
          ],
        editorExtensions: this._editorExtensions,
        languages: this._languages,
        translator: this._translator
      });
      // The class gives the box of a cell editor.
      sourceDiff.addClass('jp-InputArea-editor');
      cell.inputArea.editorWidget.hide();
      (cell.inputArea.layout as PanelLayout).addWidget(sourceDiff);
      this._sourceDiffs.add(sourceDiff);
      sourceDiff.disposed.connect(() => this._sourceDiffs.delete(sourceDiff));
    }

    if (showOutputsDiff && cell instanceof CodeCell) {
      cell.addClass(OUTPUTS_CHANGED_CLASS);
      const outputs = (originalCell.outputs ?? []) as nbformat.IOutput[];
      if (outputs.length > 0) {
        this._addOriginalOutputs(cell, outputs);
      }
    }
  }

  /**
   * Get the MIME type of the original source of a modified cell.
   */
  private _originalMimeType(originalCell: nbformat.ICell, cell: Cell): string {
    if (originalCell.cell_type === cell.model.type) {
      return cell.model.mimeType;
    }
    const mimeTypes: { [type: string]: string } = {
      code: this._notebook.codeMimetype,
      markdown: 'text/x-ipythongfm',
      raw: 'text/plain'
    };
    return mimeTypes[originalCell.cell_type] ?? 'text/plain';
  }

  /**
   * Whether the outputs of the two cells look different. An output that is
   * not trusted does not show all its data. The diff gives each output the
   * fields that its type requires.
   */
  private _hasVisibleOutputChange(cellDiff: ICellDiff): boolean {
    const shown = (cell?: nbformat.ICell): PartialJSONValue[] => {
      const items: PartialJSONValue[][] = [];
      for (const output of (cell?.outputs ?? []) as nbformat.IOutput[]) {
        const last = items[items.length - 1];
        switch (output.output_type) {
          case 'stream':
            // The output area joins the adjacent streams with the same name.
            if (last?.[0] === 'stream' && last[1] === output.name) {
              last[2] = `${last[2]}${output.text}`;
            } else {
              items.push(['stream', output.name as string, `${output.text}`]);
            }
            break;
          case 'display_data':
          case 'execute_result':
          case 'update_display_data':
            items.push(this._shownData(output));
            break;
          case 'error':
            items.push([output]);
            break;
          default:
            // An unknown output type shows nothing, but it separates streams.
            items.push([]);
            break;
        }
      }
      return items;
    };
    return !JSONExt.deepEqual(
      shown(cellDiff.originalCell),
      shown(cellDiff.newCell)
    );
  }

  /**
   * Get the parts of a MIME output that the page shows.
   */
  private _shownData(output: nbformat.IOutput): PartialJSONValue[] {
    const data = output.data as nbformat.IMimeBundle;
    const type = this._rendermime.preferredMimeType(data, 'ensure');
    if (type === undefined) {
      return [];
    }
    // An update of a display shows without its metadata.
    const metadata = (
      output.output_type === 'update_display_data' ? {} : output.metadata
    ) as nbformat.OutputMetadata;
    return [
      output.output_type === 'execute_result',
      type,
      data[type] ?? null,
      metadata[type] ?? null,
      // The renderers read only these entries for all the MIME types.
      metadata.isolated ?? null,
      (type.startsWith('image/') && metadata.needs_background) || null
    ];
  }

  /**
   * Get the labels that describe the changes of a cell.
   *
   * @param showOutputsDiff Whether the outputs of the two cells look different.
   */
  private _cellLabels(cellDiff: ICellDiff, showOutputsDiff: boolean): string[] {
    const { status, changes, changedMetadata } = cellDiff;
    if (status === 'added') {
      return [this._trans.__('Added')];
    }
    if (status === 'removed') {
      return [this._trans.__('Removed')];
    }
    const labels: string[] = [];
    if (changes.cellType) {
      labels.push(this._trans.__('Cell type changed'));
    }
    // With a new cell type, one of the two cells has no outputs.
    if (changes.outputs && !changes.cellType) {
      labels.push(
        showOutputsDiff
          ? this._trans.__('Outputs changed')
          : this._trans.__('Outputs changed (hidden data)')
      );
    }
    if (changes.attachments) {
      labels.push(this._trans.__('Attachments changed'));
    }
    if (changes.metadata) {
      labels.push(
        this._trans.__('Metadata changed: %1', changedMetadata.join(', '))
      );
    }
    if (changes.executionCount && !changes.outputs) {
      labels.push(this._trans.__('Execution count changed'));
    }
    return labels;
  }

  /**
   * Show the original outputs of a code cell above its new outputs.
   */
  private _addOriginalOutputs(
    cell: CodeCell,
    outputs: nbformat.IOutput[]
  ): void {
    const layout = cell.layout as PanelLayout;
    const index = layout.widgets.findIndex(
      widget => widget.node === cell.outputArea.node.parentElement
    );
    if (index === -1) {
      return;
    }
    const wrapper = new Panel();
    wrapper.addClass(ORIGINAL_OUTPUTS_CLASS);
    // The outputs of a diff are never trusted.
    const model = new OutputAreaModel({ values: outputs, trusted: false });
    const outputArea = new OutputArea({
      model,
      rendermime: this._rendermime,
      maxNumberOutputs: this._notebook.notebookConfig.maxNumberOutputs,
      translator: this._translator
    });
    outputArea.disposed.connect(() => model.dispose());
    wrapper.addWidget(outputArea);
    layout.insertWidget(index, wrapper);
  }

  private _allowInlineDiffs: boolean;
  private _anchor: Private.IAnchor | null = null;
  private _diff: INotebookDiff = { cells: [], changedMetadata: [] };
  private _diffLayout: DiffLayout;
  private _editorExtensions: IEditorExtensionRegistry;
  private _hideUnchanged: boolean;
  private _info: Widget;
  private _languages: IEditorLanguageRegistry;
  private _metadata: { [key: string]: unknown } = {};
  private _notebook: Notebook;
  private _rendermime: IRenderMimeRegistry;
  private _rows: Private.Row[] = [];
  private _sourceDiffs = new Set<SourceDiff>();
  private _stateChanged = new Signal<this, void>(this);
  private _stopKeepPosition: (() => void) | null = null;
  private _trans: TranslationBundle;
  private _translator: ITranslator;
}

/**
 * A namespace for `NotebookDiffWidget` statics.
 */
export namespace NotebookDiffWidget {
  /**
   * The options to create a notebook diff widget.
   */
  export interface IOptions {
    /**
     * The original notebook, or null if there is none.
     */
    originalNotebook: nbformat.INotebookContent | null;

    /**
     * The new notebook, or null if there is none.
     */
    newNotebook: nbformat.INotebookContent | null;

    /**
     * The rendermime registry for the outputs and the Markdown cells.
     */
    rendermime: IRenderMimeRegistry;

    /**
     * The services to create the cell editors.
     */
    editorServices: IEditorServices;

    /**
     * The registry of the editor extensions, for the source diffs.
     */
    editorExtensions: IEditorExtensionRegistry;

    /**
     * The registry of the editor languages, for the source diffs.
     */
    languages: IEditorLanguageRegistry;

    /**
     * The configuration of the cell editors.
     */
    editorConfig?: StaticNotebook.IEditorConfig;

    /**
     * Whether to hide the unchanged cells and lines. Defaults to false.
     */
    hideUnchanged?: boolean;

    /**
     * The layout of the changed sources and outputs. Defaults to 'split'.
     */
    diffLayout?: DiffLayout;

    /**
     * Whether a small change shows inside its line. Defaults to false.
     */
    allowInlineDiffs?: boolean;

    /**
     * The application translator.
     */
    translator?: ITranslator;
  }
}

/**
 * A namespace for private data.
 */
namespace Private {
  /**
   * The events that change a notebook. A mouse move starts the drag of a
   * cell.
   */
  const IGNORED_EVENTS = [
    'dblclick',
    'mousemove',
    'lm-dragenter',
    'lm-dragleave',
    'lm-dragover',
    'lm-drop'
  ];

  /**
   * The cell metadata keys that collapse a cell or a section.
   */
  const HIDDEN_KEYS = [
    'collapsed',
    'heading_collapsed',
    'jp-MarkdownHeadingCollapsed'
  ];

  /**
   * A notebook that ignores the events that change it.
   *
   * View-only mode does not stop a double click on a Markdown cell, and it
   * does not exist before JupyterLab 4.7.
   */
  export class ReadOnlyNotebook extends Notebook {
    /**
     * Handle the DOM events for the widget.
     */
    handleEvent(event: Event): void {
      if (!IGNORED_EVENTS.includes(event.type)) {
        super.handleEvent(event);
      }
    }

    /**
     * Remove the mode classes: the keyboard shortcuts of a notebook select
     * on them, and their commands do not apply to a diff.
     */
    protected onUpdateRequest(msg: Message): void {
      super.onUpdateRequest(msg);
      this.removeClass('jp-mod-commandMode');
      this.removeClass('jp-mod-editMode');
    }
  }

  /**
   * A row of the notebook on display: a cell of the diff, or the number of
   * unchanged cells that one row replaces.
   */
  export type Row = ICellDiff | number;

  /**
   * A changed cell to keep in place, with the distances of its top and of
   * its bottom from the top of the view.
   */
  export interface IAnchor {
    row: Row;
    position: number;
    bottom: number;
  }

  /**
   * Get the rows to show for a diff.
   *
   * The hidden cells are not in the notebook, because each cell on display
   * has an editor and outputs.
   */
  export function rows(diff: INotebookDiff, hideUnchanged: boolean): Row[] {
    if (!hideUnchanged) {
      return [...diff.cells];
    }
    const rows: Row[] = [];
    for (const cell of diff.cells) {
      const last = rows[rows.length - 1];
      if (cell.status !== 'unchanged') {
        rows.push(cell);
      } else if (typeof last === 'number') {
        rows[rows.length - 1] = last + 1;
      } else {
        rows.push(1);
      }
    }
    // A notebook without changes shows a message, not a row.
    return rows.some(row => typeof row !== 'number') ? rows : [];
  }

  /**
   * Build the notebook on display: the new cells, plus the removed cells.
   */
  export function displayNotebook(
    rows: Row[],
    metadata: { [key: string]: unknown }
  ): nbformat.INotebookContent {
    const ids = new Set<string>();
    const cells = rows.map(row => {
      const cell: nbformat.ICell =
        typeof row === 'number'
          ? { cell_type: 'raw', source: '', metadata: {} }
          : copyJSON((row.newCell ?? row.originalCell) as nbformat.ICell);
      // A removed cell can have the id of a cell of the new notebook.
      if (typeof cell.id !== 'string' || ids.has(cell.id)) {
        cell.id = UUID.uuid4();
      }
      ids.add(cell.id as string);
      const cellMetadata = cell.metadata as { [key: string]: any };
      // A collapsed cell or section hides its changes.
      for (const key of HIDDEN_KEYS) {
        delete cellMetadata[key];
      }
      const jupyter = cellMetadata.jupyter;
      if (jupyter !== null && typeof jupyter === 'object') {
        delete jupyter.source_hidden;
        delete jupyter.outputs_hidden;
      }
      return cell;
    });
    return {
      metadata: copyJSON(metadata) as nbformat.INotebookMetadata,
      nbformat: 4,
      // The cells have an id from the format 4.5.
      nbformat_minor: 5,
      cells
    };
  }
}
