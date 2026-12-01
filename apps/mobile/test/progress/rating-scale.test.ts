import { ratingCaption } from '../../src/features/progress/ui/rating/rating-caption';
import {
  stepStarScore,
  toggleStarScore,
} from '../../src/features/progress/ui/rating/StarRatingInput';

describe('ratingCaption (UX-01E §8)', () => {
  it('has no caption before a score is picked (the save hint already covers it)', () => {
    expect(ratingCaption(null)).toBeNull();
  });

  it.each([
    [0, 'Não rolou dessa vez'],
    [0.5, 'Dá para melhorar'],
    [1, 'Dá para melhorar'],
    [2, 'Dá para melhorar'],
    [2.5, 'Ficou bom'],
    [3.5, 'Ficou bom'],
    [4, 'Muito bom!'],
    [4.5, 'Muito bom!'],
    [5, 'Perfeito!'],
  ])('%s stars → "%s"', (stars, caption) => {
    expect(ratingCaption(stars)).toBe(caption);
  });
});

describe('toggleStarScore (UX-02E: tap again for half, 48 dp targets)', () => {
  it('tapping the 4th star toggles 4 → 3,5 → 4', () => {
    expect(toggleStarScore(null, 4)).toBe(4);
    expect(toggleStarScore(4, 4)).toBe(3.5);
    expect(toggleStarScore(3.5, 4)).toBe(4);
  });

  it('tapping another star always picks its whole score', () => {
    expect(toggleStarScore(3.5, 5)).toBe(5);
    expect(toggleStarScore(5, 2)).toBe(2);
  });

  it('tapping the 1st star cycles 1 → 0,5 → 0 → 1 so 0 stays reachable by touch (RN05)', () => {
    expect(toggleStarScore(null, 1)).toBe(1);
    expect(toggleStarScore(1, 1)).toBe(0.5);
    expect(toggleStarScore(0.5, 1)).toBe(0);
    expect(toggleStarScore(0, 1)).toBe(1);
  });
});

describe('stepStarScore (TalkBack adjustable ±0.5)', () => {
  it('starts from null at 0,5 on increment and 0 on decrement', () => {
    expect(stepStarScore(null, 'increment')).toBe(0.5);
    expect(stepStarScore(null, 'decrement')).toBe(0);
  });

  it('steps by 0,5 and clamps to [0, 5]', () => {
    expect(stepStarScore(3, 'increment')).toBe(3.5);
    expect(stepStarScore(3.5, 'decrement')).toBe(3);
    expect(stepStarScore(5, 'increment')).toBe(5);
    expect(stepStarScore(0, 'decrement')).toBe(0);
  });
});
