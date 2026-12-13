import type * as nbformat from '@jupyterlab/nbformat';
import { alignCells, diffNotebooks } from '../notebook/diff';

function cell(
  source: string | string[],
  id?: string,
  type = 'code'
): nbformat.ICell {
  const base: nbformat.ICell = { cell_type: type, source, metadata: {} };
  if (type === 'code') {
    base.outputs = [];
    base.execution_count = null;
  }
  if (id !== undefined) {
    base.id = id;
  }
  return base;
}

/**
 * Show an alignment as text: `0=1` is a match, `-0` is a removed cell and
 * `+1` is an added cell.
 */
function align(original: nbformat.ICell[], next: nbformat.ICell[]): string {
  return alignCells(original, next)
    .map(([i, j]) =>
      i === null ? `+${j}` : j === null ? `-${i}` : `${i}=${j}`
    )
    .join(' ');
}

const SOURCE_A = 'a = 1\nprint(a)\n';
const SOURCE_B = 'b = 2\nprint(b)\n';
const SOURCE_C = 'c = 3\nprint(c)\n';
const OTHER = "import os\nos.getcwd()\nprint('not the same')\n";

describe('alignCells', () => {
  const a = cell(SOURCE_A, 'a');
  const b = cell(SOURCE_B, 'b');
  const c = cell(SOURCE_C, 'c');
  const a0 = cell(SOURCE_A);
  const b0 = cell(SOURCE_B);
  const c0 = cell(SOURCE_C);

  it('should match identical notebooks', () => {
    expect(align([a, b, c], [a, b, c])).toEqual('0=0 1=1 2=2');
    expect(align([a0, b0, c0], [a0, b0, c0])).toEqual('0=0 1=1 2=2');
    expect(align([], [])).toEqual('');
  });

  it('should handle an empty notebook', () => {
    expect(align([], [a, b])).toEqual('+0 +1');
    expect(align([a, b], [])).toEqual('-0 -1');
  });

  it('should find the added and the removed cells', () => {
    expect(align([a, c], [a, b, c])).toEqual('0=0 +1 1=2');
    expect(align([a0, b0, c0], [a0, c0])).toEqual('0=0 -1 2=1');
  });

  it('should match a rewritten cell with the same id', () => {
    expect(align([a, b, c], [cell(OTHER, 'a'), b, c])).toEqual('0=0 1=1 2=2');
  });

  it('should not match a rewritten cell without an id', () => {
    expect(align([a0, b0, c0], [cell(OTHER), b0, c0])).toEqual('-0 +0 1=1 2=2');
  });

  it('should match the same source with another id', () => {
    expect(align([a, b, c], [cell(SOURCE_A, 'z'), b, c])).toEqual(
      '0=0 1=1 2=2'
    );
    expect(align([a0, b0, c0], [a, b, c])).toEqual('0=0 1=1 2=2');
  });

  it('should prefer the id to the position', () => {
    expect(align([a, b], [cell(SOURCE_B, 'a'), cell(SOURCE_A, 'b')])).toEqual(
      '0=0 1=1'
    );
  });

  it('should show a moved cell as removed and added', () => {
    expect(align([a, b, c], [c, a, b])).toEqual('+0 0=1 1=2 -2');
    expect(align([a0, b0, c0], [c0, a0, b0])).toEqual('+0 0=1 1=2 -2');
    expect(align([a, b, c], [b, cell('a = 10\nprint(a)\n', 'a'), c])).toEqual(
      '-0 1=0 +1 2=2'
    );
  });

  it('should match cells of different types only by id', () => {
    expect(align([a, b], [cell(SOURCE_A, 'a', 'markdown'), b])).toEqual(
      '0=0 1=1'
    );
    expect(
      align([a0, b0], [cell(SOURCE_A, undefined, 'markdown'), b0])
    ).toEqual('-0 +0 1=1');
  });

  it('should ignore the ids that are not unique', () => {
    const one = cell('one = 1\nprint(one)\n', 'same');
    const two = cell('two = 2\nprint(two)\n', 'same');
    expect(align([one, two], [two, one])).toEqual('-0 1=0 +1');
  });

  it('should match similar sources', () => {
    expect(
      align(
        [cell('def f(x):\n    return x + 1\n\nprint(f(2))\n')],
        [cell('def f(x):\n    return x + 2\n\nprint(f(3))\n')]
      )
    ).toEqual('0=0');
    expect(align([cell('df.head()')], [cell('df.head(10)')])).toEqual('0=0');
    expect(
      align(
        [cell('x = 1\ny = 2\nprint(x + y)')],
        [cell('def f():\n    x = 1\n    y = 2\n    print(x + y)')]
      )
    ).toEqual('0=0');
  });

  it('should not match sources that are not similar', () => {
    expect(align([cell('x = 1')], [cell('y = 2')])).toEqual('-0 +0');
    expect(align([cell('')], [cell("print('hello world')")])).toEqual('-0 +0');
  });

  it('should not match a group of identical cells with another cell', () => {
    const original = [
      cell('import os', 'a'),
      cell('', 'e1'),
      cell('', 'e2'),
      cell('', 'e3'),
      cell('print(1)', 'z')
    ];
    const next = [
      cell('import os', 'a'),
      cell('# Title', 'n', 'markdown'),
      cell('print(1)', 'z')
    ];
    expect(align(original, next)).toEqual('0=0 -1 -2 -3 +1 4=2');
  });

  it('should match empty cells in order', () => {
    expect(align([cell(''), a0], [cell(''), cell(''), a0])).toEqual(
      '0=0 +1 1=2'
    );
  });

  it('should read a source that is a list of lines', () => {
    expect(align([cell(['a = 1\n', 'print(a)\n'])], [a0])).toEqual('0=0');
  });

  it('should keep the order and use each cell one time', () => {
    // A small deterministic random number generator.
    let seed = 42;
    const random = (max: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % max;
    };
    const randomCells = (): nbformat.ICell[] =>
      Array.from({ length: random(12) }, () => {
        const source = Array.from(
          { length: random(4) },
          () => `line ${random(6)}`
        ).join('\n');
        const id = random(3) === 0 ? undefined : `id-${random(10)}`;
        return cell(source, id, random(4) === 0 ? 'markdown' : 'code');
      });

    for (let run = 0; run < 500; run++) {
      const original = randomCells();
      const next = randomCells();
      const pairs = alignCells(original, next);
      const originalIndices = pairs.map(([i]) => i).filter(i => i !== null);
      const nextIndices = pairs.map(([, j]) => j).filter(j => j !== null);
      expect(originalIndices).toEqual(original.map((value, index) => index));
      expect(nextIndices).toEqual(next.map((value, index) => index));
      for (const [i, j] of pairs) {
        if (i !== null && j !== null && original[i].id !== next[j].id) {
          expect(original[i].cell_type).toEqual(next[j].cell_type);
        }
      }
    }
  });

  it('should match a cell with an id in the two notebooks only by id', () => {
    const [r, s, t] = ['r', 's', 't'].map(id => cell(id, id));
    expect(
      align(
        [r, cell(SOURCE_A, 'p'), s, t],
        [r, cell(SOURCE_A, 'q'), s, t, cell(OTHER, 'p')]
      )
    ).toEqual('0=0 -1 +1 2=2 3=3 +4');
  });

  it('should align large notebooks', () => {
    const cells = (count: number, prefix: string): nbformat.ICell[] =>
      Array.from({ length: count }, (value, index) =>
        cell(`${prefix}_${index} = ${index}\nprint(${prefix}_${index})`)
      );
    expect(alignCells(cells(600, 'old'), cells(600, 'new'))).toHaveLength(1200);
    const original = cells(6000, 'value');
    const next = original.filter((value, index) => index % 100 !== 0);
    const pairs = alignCells(original, next);
    expect(pairs).toHaveLength(6000);
    expect(pairs.filter(([i, j]) => i !== null && j !== null)).toHaveLength(
      5940
    );
  });
});

describe('alignCells work limits', () => {
  /**
   * Count the matches of two lists of cells.
   */
  const countMatches = (a: nbformat.ICell[], b: nbformat.ICell[]): number =>
    alignCells(a, b).filter(([i, j]) => i !== null && j !== null).length;

  /**
   * Count the matches of two notebooks where each cell has one changed line.
   */
  const matches = (count: number, lines: number): number => {
    const cells = (variant: string): nbformat.ICell[] =>
      Array.from({ length: count }, (value, index) =>
        cell(
          Array.from({ length: lines }, (other, line) =>
            line === 0
              ? `value_${index} = '${variant}'`
              : `x_${index}_${line} = ${line}`
          ).join('\n')
        )
      );
    return countMatches(cells('a'), cells('b'));
  };

  /**
   * Get cells with one line, which only a character diff can match.
   *
   * @param separated Whether an identical cell comes after each cell.
   */
  const oneLineCells = (
    length: number,
    variant: string,
    separated = false
  ): nbformat.ICell[] => {
    const cells: nbformat.ICell[] = [];
    for (let index = 0; index < length; index++) {
      cells.push(cell(`result_${index} = compute(${index}, '${variant}')`));
      if (separated) {
        cells.push(cell(`same_${index} = ${index}`));
      }
    }
    return cells;
  };

  it('should not compare the similar sources of too many cells', () => {
    expect(matches(500, 3)).toEqual(500);
    expect(matches(501, 3)).toEqual(0);
  });

  it('should stop the comparison of large sources', () => {
    expect(matches(50, 1000)).toEqual(50);
    const limited = matches(100, 1000);
    expect(limited).toBeGreaterThan(0);
    expect(limited).toBeLessThan(100);
  });

  it('should share the limit between the groups of cells', () => {
    // The identical cell in the middle makes two groups of 400 x 400 pairs.
    const cells = (variant: string): nbformat.ICell[] =>
      Array.from({ length: 801 }, (value, index) =>
        cell(
          index === 400
            ? SOURCE_A
            : `value_${index} = '${variant}'\nx_${index} = 1\ny_${index} = 2`
        )
      );
    expect(countMatches(cells('a'), cells('b'))).toEqual(401);
  });

  it('should limit the number of character diffs', () => {
    const separated = (length: number): number =>
      countMatches(
        oneLineCells(length, 'a', true),
        oneLineCells(length, 'b', true)
      );
    expect(separated(200)).toEqual(400);
    expect(separated(250)).toEqual(450);
  });

  it('should use character diffs only for a small group of cells', () => {
    expect(countMatches(oneLineCells(5, 'a'), oneLineCells(5, 'b'))).toEqual(5);
    expect(countMatches(oneLineCells(6, 'a'), oneLineCells(6, 'b'))).toEqual(0);
  });

  it('should match the cells with the same lines at the ends without a limit', () => {
    // Only the white space changes, and the cells have no id.
    const spaced = (length: number, end: string): nbformat.ICell[] =>
      Array.from({ length }, (value, index) =>
        cell(`x_${index} = ${index}${end}\nprint(x_${index})`)
      );
    expect(countMatches(spaced(2000, ' '), spaced(2000, ''))).toEqual(2000);
    // The first cell is then not in the group of 5 cells.
    expect(
      countMatches(
        [cell('first = 1  '), ...oneLineCells(5, 'a')],
        [cell('first = 1'), ...oneLineCells(5, 'b')]
      )
    ).toEqual(6);
  });

  it('should not use a character diff for long sources', () => {
    const long = (length: number, end: string): nbformat.ICell[] => [
      cell('x'.repeat(length - 1) + end)
    ];
    expect(countMatches(long(2000, 'a'), long(2000, 'b'))).toEqual(1);
    expect(countMatches(long(2001, 'a'), long(2001, 'b'))).toEqual(0);
  });
});

describe('diffNotebooks', () => {
  const notebook = (
    cells: nbformat.ICell[],
    metadata = {}
  ): nbformat.INotebookContent => ({
    cells,
    metadata,
    nbformat: 4,
    nbformat_minor: 5
  });

  it('should give the status of each cell', () => {
    const diff = diffNotebooks(
      notebook([cell('a', 'a'), cell('b', 'b'), cell('c', 'c')]),
      notebook([cell('a', 'a'), cell('B', 'b'), cell('d', 'd')])
    );
    expect(diff.cells.map(({ status }) => status)).toEqual([
      'unchanged',
      'modified',
      'removed',
      'added'
    ]);
    expect(diff.cells[1].changes.source).toBe(true);
    expect(diff.cells[2].newCell).toBeUndefined();
    expect(diff.cells[3].originalCell).toBeUndefined();
    expect(diff.changedMetadata).toEqual([]);
  });

  it('should handle a notebook that does not exist', () => {
    const cells = [cell('a'), cell('b')];
    expect(
      diffNotebooks(null, notebook(cells)).cells.map(({ status }) => status)
    ).toEqual(['added', 'added']);
    expect(
      diffNotebooks(notebook(cells), null).cells.map(({ status }) => status)
    ).toEqual(['removed', 'removed']);
    expect(diffNotebooks(null, null).cells).toEqual([]);
  });

  it('should not report the metadata of a notebook that does not exist', () => {
    const next = notebook([cell('a')], { kernelspec: { name: 'python3' } });
    expect(diffNotebooks(null, next).changedMetadata).toEqual([]);
    expect(diffNotebooks(next, null).changedMetadata).toEqual([]);
  });

  it('should find what changed in a cell', () => {
    const original = {
      ...cell('a', 'a'),
      execution_count: 1,
      outputs: [{ output_type: 'stream', name: 'stdout', text: '1\n' }]
    };
    const changes = (next: Partial<nbformat.ICell>) =>
      diffNotebooks(
        notebook([original]),
        notebook([{ ...original, ...next } as nbformat.ICell])
      ).cells[0];

    expect(changes({}).status).toEqual('unchanged');
    expect(changes({ execution_count: 2 }).changes).toEqual({
      cellType: false,
      source: false,
      outputs: false,
      metadata: false,
      attachments: false,
      executionCount: true
    });
    expect(changes({ outputs: [] }).changes.outputs).toBe(true);
    const withTags = changes({ metadata: { tags: ['x'] } });
    expect(withTags.changes.metadata).toBe(true);
    expect(withTags.changedMetadata).toEqual(['tags']);
    const withoutTags = diffNotebooks(
      notebook([{ ...original, metadata: { tags: ['x'] } }]),
      notebook([original])
    ).cells[0];
    expect(withoutTags.changedMetadata).toEqual(['tags']);
    // The server adds this key to a cell: it is not in the notebook file.
    expect(changes({ metadata: { trusted: true } }).status).toEqual(
      'unchanged'
    );
  });

  it('should ignore the execution count of an output', () => {
    const result = (count: number, value: string) => ({
      ...cell('a', 'a'),
      execution_count: count,
      outputs: [
        {
          output_type: 'execute_result',
          execution_count: count,
          data: { 'text/plain': value },
          metadata: {}
        }
      ]
    });
    const changes = (value: string) =>
      diffNotebooks(notebook([result(1, '1')]), notebook([result(7, value)]))
        .cells[0].changes;

    expect(changes('1').outputs).toBe(false);
    expect(changes('1').executionCount).toBe(true);
    expect(changes('2').outputs).toBe(true);
  });

  it('should find a change of the attachments', () => {
    const image = (data: string | string[]) => ({
      ...cell('![a](attachment:a.png)', 'a', 'markdown'),
      attachments: { 'a.png': { 'image/png': data } }
    });
    const changes = (data: string | string[]) =>
      diffNotebooks(
        notebook([image('iVBOR\nw0KGgo=')]),
        notebook([image(data)])
      ).cells[0];

    expect(changes(['iVBOR\n', 'w0KGgo=']).status).toEqual('unchanged');
    expect(changes('AAAA').changes.attachments).toBe(true);
    expect(changes('AAAA').newCell!.attachments).toEqual({
      'a.png': { 'image/png': 'AAAA' }
    });
  });

  it('should compare the outputs as text, not as lists of lines', () => {
    const output = (text: string | string[], html: string | string[]) => ({
      ...cell('a', 'a'),
      outputs: [
        { output_type: 'stream', name: 'stdout', text },
        {
          output_type: 'display_data',
          data: { 'text/html': html, 'application/json': { lines: ['a'] } },
          metadata: {}
        }
      ]
    });
    const diff = diffNotebooks(
      notebook([output('1\n2\n', '<b>\nbold</b>')]),
      notebook([output(['1\n', '2\n'], ['<b>\n', 'bold</b>'])])
    );
    expect(diff.cells[0].status).toEqual('unchanged');
  });

  it('should give the cells with each multi-line string as one string', () => {
    const lines = {
      ...cell('a', 'a'),
      source: ['x = 1\n', 'x'],
      outputs: [
        {
          output_type: 'execute_result',
          execution_count: 1,
          data: {
            'text/html': ['<b>\n', '1</b>'],
            'application/json': ['a', 'b']
          },
          metadata: {}
        }
      ]
    } as any;
    const { newCell } = diffNotebooks(null, notebook([lines])).cells[0];
    expect(newCell!.source).toEqual('x = 1\nx');
    expect((newCell!.outputs as any)[0].data).toEqual({
      'text/html': '<b>\n1</b>',
      'application/json': ['a', 'b']
    });
    expect(lines.source).toEqual(['x = 1\n', 'x']);
  });

  it('should ignore a change of the line ends of a source', () => {
    const diff = diffNotebooks(
      notebook([cell('a = 1\r\nb = 2\r\n', 'a'), cell('c = 3\rd = 4')]),
      notebook([cell('a = 1\nb = 2\n', 'a'), cell('c = 3\nd = 4')])
    );
    expect(diff.cells.map(({ status }) => status)).toEqual([
      'unchanged',
      'unchanged'
    ]);
    expect(diff.cells[0].originalCell!.source).toEqual('a = 1\nb = 2\n');
  });

  it('should find a change of the cell type', () => {
    const diff = diffNotebooks(
      notebook([cell('# Title', 'a')]),
      notebook([cell('# Title', 'a', 'markdown')])
    );
    expect(diff.cells[0].status).toEqual('modified');
    expect(diff.cells[0].changes.cellType).toBe(true);
    expect(diff.cells[0].changes.source).toBe(false);
  });

  it('should refuse a notebook without a list of cells', () => {
    const worksheets = { worksheets: [], metadata: {}, nbformat: 3 } as any;
    expect(() => diffNotebooks(worksheets, notebook([]))).toThrow();
    expect(() => diffNotebooks(null, { cells: [null] } as any)).toThrow();
  });

  it('should accept a cell with malformed content', () => {
    const malformed = {
      cell_type: 'code',
      source: 3,
      metadata: null,
      outputs: [null, 'text', { output_type: 'stream', text: ['a\n', 'b'] }]
    } as any;
    const { newCell } = diffNotebooks(null, notebook([malformed])).cells[0];
    expect(newCell).toEqual({
      cell_type: 'code',
      source: '',
      metadata: {},
      outputs: [{ output_type: 'stream', name: 'stdout', text: 'a\nb' }]
    });
  });

  it('should give the outputs the fields that their type requires', () => {
    const malformed = {
      cell_type: 'code',
      source: '',
      metadata: {},
      outputs: [
        { output_type: 'stream', name: 'stderr' },
        { output_type: 'stream', name: '', text: 'a' },
        { output_type: 'error', ename: 'Error' },
        { output_type: 'error', evalue: 'x', traceback: ['line', 3, null] },
        { output_type: 'display_data', data: null }
      ]
    } as any;
    const { newCell } = diffNotebooks(null, notebook([malformed])).cells[0];
    expect(newCell!.outputs).toEqual([
      { output_type: 'stream', name: 'stderr', text: '' },
      { output_type: 'stream', name: 'stdout', text: 'a' },
      { output_type: 'error', ename: 'Error', evalue: '', traceback: [] },
      { output_type: 'error', ename: '', evalue: 'x', traceback: ['line'] },
      { output_type: 'display_data', data: {}, metadata: {} }
    ]);
  });

  it('should not copy the `__proto__` keys of a notebook', () => {
    const next = JSON.parse(
      '{"cells": [{"cell_type": "code", "source": "", "outputs": [],' +
        ' "metadata": {"__proto__": {"tags": ["a"]},' +
        ' "b": {"__proto__": {"x": 1}}}}]}'
    );
    const { newCell } = diffNotebooks(null, next).cells[0];
    const metadata = newCell!.metadata as any;
    expect(Object.keys(metadata)).toEqual(['b']);
    expect(Object.keys(metadata.b)).toEqual([]);
    expect(metadata.tags).toBeUndefined();
    expect(metadata.b.x).toBeUndefined();
  });

  it('should find a change of the notebook metadata', () => {
    const cells = [cell('a', 'a')];
    expect(
      diffNotebooks(
        notebook(cells, { kernelspec: { name: 'python3' }, a: 1 }),
        notebook(cells, { kernelspec: { name: 'ir' }, a: 1, b: 2 })
      ).changedMetadata
    ).toEqual(['kernelspec', 'b']);
  });
});
