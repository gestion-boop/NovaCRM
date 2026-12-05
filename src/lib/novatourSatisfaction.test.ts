import { describe, it, expect } from 'vitest';
import { classifySatisfaction } from './novatourSatisfaction';
describe('NovaTour satisfaction', () => {
  it.each([[4,4,100,'Très satisfait'],[4,3,87.5,'Très satisfait'],[3,3,75,'Satisfait'],[2,3,62.5,'Satisfait'],[2,2,50,'Moyennement satisfait'],[1,2,37.5,'Moyennement satisfait'],[1,1,25,'Peu satisfait']])('classe %s / %s', (a,b,score,stage) => {
    expect(classifySatisfaction(Number(a),Number(b))).toEqual({score,stage});
  });
  it('refuse les valeurs invalides', () => { expect(()=>classifySatisfaction(5,1)).toThrow(); expect(()=>classifySatisfaction(1.5,2)).toThrow(); });
});
