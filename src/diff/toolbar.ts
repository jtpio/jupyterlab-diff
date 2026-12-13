import { ReactWidget, Toolbar } from '@jupyterlab/apputils';
import { ITranslator, nullTranslator } from '@jupyterlab/translation';
import { HTMLSelect } from '@jupyterlab/ui-components';
import { Widget } from '@lumino/widgets';
import * as React from 'react';
import { DiffLayout } from './config';

/**
 * Add the layout menu ('layout') and the checkbox of the unchanged lines or
 * cells ('hideUnchanged') to the toolbar of a diff.
 */
export function addDiffToolbarItems(
  toolbar: Toolbar,
  view: Widget & { diffLayout: DiffLayout; hideUnchanged: boolean },
  options: {
    unit: 'lines' | 'cells';
    translator?: ITranslator;
    onLayoutChange?: (layout: DiffLayout) => void;
  }
): void {
  const trans = (options.translator ?? nullTranslator).load('jupyterlab-diff');

  // After a change with the pointer, the keyboard must scroll the diff.
  let pointer = false;
  const layout = ReactWidget.create(
    React.createElement(HTMLSelect, {
      className: 'jp-DiffToolbar-layout',
      defaultValue: view.diffLayout,
      title: trans.__('Diff layout'),
      'aria-label': trans.__('Diff layout'),
      options: [
        { label: trans.__('Split'), value: 'split' },
        { label: trans.__('Unified'), value: 'unified' }
      ],
      onPointerDown: () => {
        pointer = true;
      },
      onKeyDown: () => {
        pointer = false;
      },
      onChange: event => {
        const value = event.currentTarget.value as DiffLayout;
        view.diffLayout = value;
        options.onLayoutChange?.(value);
        if (pointer) {
          view.activate();
        }
      }
    })
  );
  toolbar.addItem('layout', layout);

  const label = document.createElement('label');
  label.className = 'jp-DiffToolbar-hideUnchanged';
  const checkbox = label.appendChild(document.createElement('input'));
  checkbox.type = 'checkbox';
  checkbox.checked = view.hideUnchanged;
  label.appendChild(document.createElement('span')).textContent =
    options.unit === 'cells'
      ? trans.__('Hide unchanged cells')
      : trans.__('Hide unchanged lines');
  checkbox.onchange = () => {
    view.hideUnchanged = checkbox.checked;
  };
  label.onclick = event => {
    // A click from the keyboard has no detail.
    if (event.detail > 0) {
      view.activate();
    }
  };
  toolbar.addItem('hideUnchanged', new Widget({ node: label }));
}
