import { inColour, lineColours, lineLooks } from './line-looks';

// Task 109, AC-4
describe('line looks', () => {
  it('gives a look another colour, and leaves its marker and the look itself as they are', () => {
    const { diamond } = lineLooks;
    const before = { ...diamond };

    expect(inColour(diamond, lineColours.orange)).toEqual({
      token: '--chart-orange',
      colourClass: 'text-chart-orange',
      marker: before.marker,
    });
    expect(diamond).toEqual(before);
  });

  it.each(['orange', 'red', 'blue'] as const)('has a token and a class of its own for %s', (colour) => {
    expect(lineColours[colour]).toEqual({
      token: `--chart-${colour}`,
      colourClass: `text-chart-${colour}`,
    });
  });

  it('lends a look the colour of another', () => {
    const { diamond, triangle } = lineLooks;

    expect(inColour(diamond, triangle)).toEqual({ ...triangle, marker: diamond.marker });
  });

  // The volume charts take their looks from this list by place.
  it('keeps the six shared looks, each in the colour named after its marker', () => {
    const names = ['circle', 'square', 'triangle', 'diamond', 'pin', 'star'];

    expect(Object.keys(lineLooks)).toEqual(names);
    expect(Object.values(lineLooks).map(({ token, colourClass }) => [token, colourClass])).toEqual(
      names.map((name) => [`--chart-${name}`, `text-chart-${name}`]),
    );
  });
});
