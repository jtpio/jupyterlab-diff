import { Chunk } from '@codemirror/merge';
import { Text } from '@codemirror/state';
import { DIFF_CONFIG } from '../diff/config';

describe('DIFF_CONFIG', () => {
  const original = Array.from(
    { length: 2000 },
    (value, index) => `value_${index} = compute(${index}, ${index * 7})`
  );
  const changed = original.map((line, index) =>
    index % 67 === 33 ? `${line} + 1` : line
  );

  it('should give one chunk for each scattered edit of a long text', () => {
    expect(
      changed.filter((line, index) => line !== original[index])
    ).toHaveLength(30);
    const chunks = Chunk.build(
      Text.of(original),
      Text.of(changed),
      DIFF_CONFIG
    );
    expect(chunks.length).toBeGreaterThanOrEqual(25);
  });

  it('should be needed: the default scan limit of the merge views gives one chunk', () => {
    // MergeView and unifiedMergeView use a scan limit of 500 by default.
    const chunks = Chunk.build(Text.of(original), Text.of(changed), {
      scanLimit: 500
    });
    expect(chunks).toHaveLength(1);
  });
});
