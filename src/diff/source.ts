import { MergeView, unifiedMergeView } from '@codemirror/merge';
import { EditorState, Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { CodeEditor } from '@jupyterlab/codeeditor';
import {
  IEditorExtensionRegistry,
  IEditorLanguage,
  IEditorLanguageRegistry,
  IExtensionsHandler
} from '@jupyterlab/codemirror';
import {
  ITranslator,
  nullTranslator,
  TranslationBundle
} from '@jupyterlab/translation';
import { Widget } from '@lumino/widgets';
import { DIFF_CONFIG, DiffLayout } from './config';

/**
 * The diff of two sources in read-only JupyterLab editors: a merge view in
 * the split layout, one editor with the deleted lines in the unified layout.
 */
export class SourceDiff extends Widget {
  /**
   * Construct a new source diff.
   */
  constructor(options: SourceDiff.IOptions) {
    super();
    this.addClass('jp-SourceDiff');
    this._options = options;
    this._diffLayout = options.diffLayout;
    this._trans = (options.translator ?? nullTranslator).load(
      'jupyterlab-diff'
    );
    // A merge view built in a detached node aligns its sides on attach.
    this._build();
    this._loadLanguages();
  }

  /**
   * The layout of the diff. A change builds the view again.
   */
  get diffLayout(): DiffLayout {
    return this._diffLayout;
  }
  set diffLayout(value: DiffLayout) {
    if (this.isDisposed || this._diffLayout === value) {
      return;
    }
    this._diffLayout = value;
    this._build();
  }

  /**
   * The editor of the new source.
   */
  get newView(): EditorView | null {
    return this._view instanceof MergeView ? this._view.b : this._view;
  }

  /**
   * Dispose of the resources held by the widget.
   */
  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this._destroy();
    super.dispose();
  }

  /**
   * Build the view again when the languages of the two sides are loaded.
   * The unified layout highlights the deleted lines only with the language
   * that the editor has when it is built.
   */
  private _loadLanguages(): void {
    const { languages, mimeType, originalMimeType } = this._options;
    const pending = [mimeType, originalMimeType ?? mimeType]
      .map(mime => languages.findByMIME(mime))
      .filter((spec): spec is IEditorLanguage => !!spec && !spec.support);
    if (pending.length === 0) {
      return;
    }
    Promise.all(pending.map(spec => languages.getLanguage(spec)))
      .then(() => {
        if (!this.isDisposed) {
          this._build();
        }
      })
      .catch(reason => {
        console.error('Failed to load the language of a diff.', reason);
      });
  }

  /**
   * Build the view of the current layout.
   */
  private _build(): void {
    this._destroy();
    const options = this._options;
    const split = this._diffLayout === 'split';
    const collapseUnchanged = options.collapseUnchanged ? {} : undefined;
    this.toggleClass('jp-mod-split', split);
    if (split) {
      this._view = new MergeView({
        a: {
          doc: options.originalSource,
          extensions: this._extensions(
            options.originalSource,
            options.originalMimeType ?? options.mimeType,
            this._trans.__('Original version')
          )
        },
        b: {
          doc: options.newSource,
          extensions: this._extensions(
            options.newSource,
            options.mimeType,
            this._trans.__('New version')
          )
        },
        parent: this.node,
        gutter: true,
        highlightChanges: true,
        collapseUnchanged,
        diffConfig: DIFF_CONFIG
      });
    } else {
      this._view = new EditorView({
        parent: this.node,
        state: EditorState.create({
          doc: options.newSource,
          extensions: [
            this._extensions(options.newSource, options.mimeType),
            unifiedMergeView({
              original: options.originalSource,
              gutter: true,
              highlightChanges: true,
              mergeControls: false,
              allowInlineDiffs: options.allowInlineDiffs ?? false,
              collapseUnchanged,
              diffConfig: DIFF_CONFIG
            })
          ]
        })
      });
    }
  }

  /**
   * Get the extensions of a read-only JupyterLab editor for one side.
   */
  private _extensions(
    source: string,
    mimeType: string,
    label?: string
  ): Extension {
    const { editorConfig, editorExtensions, inline, languages } = this._options;
    // The binding to the shared model reads the model of the editor.
    const model = new CodeEditor.Model({ mimeType });
    model.sharedModel.setSource(source);
    const handler = editorExtensions.createNew({
      model,
      inline,
      config: {
        ...editorConfig,
        readOnly: true,
        // The two sides of the split layout scroll horizontally on their own.
        ...(this._diffLayout === 'split' ? { lineWrap: true } : {})
      }
    });
    this._models.push(model);
    this._handlers.push(handler);
    return [
      handler.getInitialExtensions(),
      languages.findByMIME(mimeType)?.support ?? [],
      // A read-only editor still accepts some commands, for example a tab.
      EditorState.changeFilter.of(() => false),
      EditorState.phrases.of({
        '$ unchanged lines': this._trans.__('$ unchanged lines')
      }),
      label ? EditorView.contentAttributes.of({ 'aria-label': label }) : []
    ];
  }

  /**
   * Destroy the view, its extension handlers and its models.
   */
  private _destroy(): void {
    this._view?.destroy();
    this._view = null;
    this._handlers.forEach(handler => handler.dispose());
    this._models.forEach(model => model.dispose());
    this._handlers = [];
    this._models = [];
  }

  private _diffLayout: DiffLayout;
  private _handlers: IExtensionsHandler[] = [];
  private _models: CodeEditor.IModel[] = [];
  private _options: SourceDiff.IOptions;
  private _trans: TranslationBundle;
  private _view: MergeView | EditorView | null = null;
}

/**
 * A namespace for `SourceDiff` statics.
 */
export namespace SourceDiff {
  /**
   * The options to create a source diff.
   */
  export interface IOptions {
    /**
     * The original source.
     */
    originalSource: string;

    /**
     * The new source.
     */
    newSource: string;

    /**
     * The MIME type of the new source.
     */
    mimeType: string;

    /**
     * The MIME type of the original source, in the split layout. Defaults to
     * `mimeType`.
     */
    originalMimeType?: string;

    /**
     * The layout of the diff.
     */
    diffLayout: DiffLayout;

    /**
     * Whether to fold the unchanged lines.
     */
    collapseUnchanged: boolean;

    /**
     * Whether the editors are inline, as in a cell.
     */
    inline: boolean;

    /**
     * The configuration of the editors.
     */
    editorConfig?: Record<string, any>;

    /**
     * Whether a small change shows inside its line, in the unified layout.
     * Defaults to false.
     */
    allowInlineDiffs?: boolean;

    /**
     * The registry of the editor extensions.
     */
    editorExtensions: IEditorExtensionRegistry;

    /**
     * The registry of the editor languages.
     */
    languages: IEditorLanguageRegistry;

    /**
     * The application translator.
     */
    translator?: ITranslator;
  }
}
