import { EditorView } from '@codemirror/view';
import {
  IEditorExtensionRegistry,
  IEditorLanguageRegistry
} from '@jupyterlab/codemirror';
import {
  ITranslator,
  nullTranslator,
  TranslationBundle
} from '@jupyterlab/translation';
import { Message } from '@lumino/messaging';
import { ISignal, Signal } from '@lumino/signaling';
import { PanelLayout, Widget } from '@lumino/widgets';
import { DiffLayout, MAX_SOURCE_DIFF_LENGTH } from '../diff/config';
import { SourceDiff } from '../diff/source';

/**
 * A widget that shows the diff of two texts in read-only editors.
 */
export class FileDiffWidget extends Widget {
  /**
   * Construct a new file diff widget.
   */
  constructor(options: FileDiffWidget.IOptions) {
    super();
    this.addClass('jp-FileDiff');
    this._originalSource = options.originalSource;
    this._newSource = options.newSource;
    this._mimeType = options.mimeType ?? 'text/plain';
    this._editorExtensions = options.editorExtensions;
    this._languages = options.languages;
    this._diffLayout = options.diffLayout ?? 'split';
    this._hideUnchanged = options.hideUnchanged ?? false;
    this._translator = options.translator ?? nullTranslator;
    this._trans = this._translator.load('jupyterlab-diff');

    this._info = new Widget();
    this._info.addClass('jp-FileDiff-info');
    const layout = (this.layout = new PanelLayout());
    layout.addWidget(this._info);
    this._render();
  }

  /**
   * A signal emitted when `diffLayout` or `hideUnchanged` changes.
   */
  get stateChanged(): ISignal<this, void> {
    return this._stateChanged;
  }

  /**
   * The layout of the diff.
   */
  get diffLayout(): DiffLayout {
    return this._diffLayout;
  }
  set diffLayout(value: DiffLayout) {
    if (this.isDisposed || this._diffLayout === value) {
      return;
    }
    this._diffLayout = value;
    this._render();
    this._stateChanged.emit();
  }

  /**
   * Whether the unchanged lines are folded.
   */
  get hideUnchanged(): boolean {
    return this._hideUnchanged;
  }
  set hideUnchanged(value: boolean) {
    if (this.isDisposed || this._hideUnchanged === value) {
      return;
    }
    this._hideUnchanged = value;
    this._render();
    this._stateChanged.emit();
  }

  /**
   * Show the diff of two other texts.
   */
  setSources(originalSource: string, newSource: string): void {
    if (this.isDisposed) {
      return;
    }
    this._originalSource = originalSource;
    this._newSource = newSource;
    this._render();
  }

  /**
   * Give the focus to the widget, so that the keyboard can scroll it.
   */
  protected onActivateRequest(msg: Message): void {
    if (this.node.contains(document.activeElement)) {
      return;
    }
    this.node.tabIndex = -1;
    this.node.focus({ preventScroll: true });
  }

  /**
   * Show the diff again, with the same line at the top of the view.
   */
  private _render(): void {
    const line = this._topLine();
    this._sourceDiff?.dispose();
    this._sourceDiff = null;

    const original = this._originalSource;
    const changed = this._newSource;
    let message = '';
    if (original.length + changed.length > MAX_SOURCE_DIFF_LENGTH) {
      message = this._trans.__('The file is too large to show a diff');
    } else {
      if (original === changed) {
        message = this._trans.__('No changes');
      }
      this._sourceDiff = new SourceDiff({
        originalSource: original,
        newSource: changed,
        mimeType: this._mimeType,
        diffLayout: this._diffLayout,
        collapseUnchanged: this._hideUnchanged,
        inline: false,
        editorConfig: { lineNumbers: true, scrollPastEnd: false },
        editorExtensions: this._editorExtensions,
        languages: this._languages,
        translator: this._translator
      });
      (this.layout as PanelLayout).addWidget(this._sourceDiff);
    }
    this._info.node.textContent = message;
    this._info.setHidden(!message);

    const sourceDiff = this._sourceDiff;
    if (sourceDiff && line > 1) {
      // The merge view aligns its two sides in its first measure.
      requestAnimationFrame(() => {
        const view = sourceDiff.newView;
        if (sourceDiff.isDisposed || !view) {
          return;
        }
        const { doc } = view.state;
        // Without a margin, a switch back and forth keeps the same line.
        view.dispatch({
          effects: EditorView.scrollIntoView(
            doc.line(Math.min(line, doc.lines)).from,
            { y: 'start', yMargin: 0 }
          )
        });
      });
    }
  }

  /**
   * Get the number of the first line in view, or 0 at the top of the diff.
   */
  private _topLine(): number {
    const view = this._sourceDiff?.newView;
    if (!view || !this.isVisible || this.node.scrollTop === 0) {
      return 0;
    }
    const top = this.node.getBoundingClientRect().top - view.documentTop;
    return view.state.doc.lineAt(view.lineBlockAtHeight(Math.max(0, top)).from)
      .number;
  }

  private _diffLayout: DiffLayout;
  private _editorExtensions: IEditorExtensionRegistry;
  private _hideUnchanged: boolean;
  private _info: Widget;
  private _languages: IEditorLanguageRegistry;
  private _mimeType: string;
  private _newSource: string;
  private _originalSource: string;
  private _sourceDiff: SourceDiff | null = null;
  private _stateChanged = new Signal<this, void>(this);
  private _trans: TranslationBundle;
  private _translator: ITranslator;
}

/**
 * A namespace for `FileDiffWidget` statics.
 */
export namespace FileDiffWidget {
  /**
   * The options to create a file diff widget.
   */
  export interface IOptions {
    /**
     * The original text. Use an empty text for a new file.
     */
    originalSource: string;

    /**
     * The new text. Use an empty text for a deleted file.
     */
    newSource: string;

    /**
     * The MIME type of the texts. Defaults to 'text/plain'.
     */
    mimeType?: string;

    /**
     * The registry of the editor extensions.
     */
    editorExtensions: IEditorExtensionRegistry;

    /**
     * The registry of the editor languages.
     */
    languages: IEditorLanguageRegistry;

    /**
     * The layout of the diff. Defaults to 'split'.
     */
    diffLayout?: DiffLayout;

    /**
     * Whether to fold the unchanged lines. Defaults to false.
     */
    hideUnchanged?: boolean;

    /**
     * The application translator.
     */
    translator?: ITranslator;
  }
}
