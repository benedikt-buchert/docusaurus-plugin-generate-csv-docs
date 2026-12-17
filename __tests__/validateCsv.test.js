import path from 'path';
import { frictionlessArgs, validateCsv } from '../validateCsv';

describe('frictionlessArgs', () => {
  it('passes the Table Schema and enforces the contract delimiter', () => {
    expect(
      frictionlessArgs('data.csv', '/s/feed.tableschema.json', ';'),
    ).toEqual([
      'validate',
      'data.csv',
      '--schema',
      '/s/feed.tableschema.json',
      '--trusted',
      '--dialect',
      '{"delimiter":";"}',
    ]);
  });
});

describe('validateCsv', () => {
  const siteDir = path.join(__dirname, '__fixtures__', 'site');
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('runs Frictionless against the generated schema of the version', () => {
    const run = jest.fn(() => ({ status: 0 }));
    expect(validateCsv({ siteDir, contract: 'feed', file: 'x.csv', run })).toBe(
      true,
    );
    expect(run).toHaveBeenCalledWith('frictionless', [
      'validate',
      'x.csv',
      '--schema',
      path.join(siteDir, 'static/table-schemas/feed.tableschema.json'),
      '--trusted',
      '--dialect',
      '{"delimiter":";"}',
    ]);
  });

  it('checks every sample file when no contract is given', () => {
    const run = jest.fn(() => ({ status: 0 }));
    expect(validateCsv({ siteDir, run })).toBe(true);
    expect(run.mock.calls.map((c) => path.basename(c[1][1]))).toEqual([
      'feed.sample.csv',
      'feed2.sample.csv',
    ]);
  });

  it('checks every sample even after one fails', () => {
    const run = jest.fn(() => ({ status: 1 }));
    expect(validateCsv({ siteDir, run })).toBe(false);
    expect(run.mock.calls.map((c) => path.basename(c[1][1]))).toEqual([
      'feed.sample.csv',
      'feed2.sample.csv',
    ]);
  });

  it('stops after the first sample when the CLI is missing', () => {
    const run = jest.fn(() => ({ error: new Error('ENOENT') }));
    expect(validateCsv({ siteDir, run })).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('reports a failed check, an unknown contract and a missing CLI', () => {
    expect(
      validateCsv({
        siteDir,
        contract: 'feed',
        file: 'x.csv',
        run: () => ({ status: 1 }),
      }),
    ).toBe(false);
    expect(
      validateCsv({ siteDir, contract: 'nope', file: 'x.csv', run: jest.fn() }),
    ).toBe(false);
    expect(
      validateCsv({
        siteDir,
        contract: 'feed',
        file: 'x.csv',
        run: () => ({ error: new Error('ENOENT') }),
      }),
    ).toBe(false);
  });

  it('asks for a file when only a contract is given', () => {
    const run = jest.fn();
    expect(validateCsv({ siteDir, contract: 'feed', run })).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it('passes when the site has no CSV contracts yet', () => {
    const run = jest.fn();
    expect(
      validateCsv({
        siteDir: path.join(__dirname, '__fixtures__', 'no-site'),
        run,
      }),
    ).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });
});
