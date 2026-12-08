import { withPoolLimit } from './prisma.service';

describe('withPoolLimit', () => {
  const env = process.env.DB_CONNECTION_LIMIT;
  afterEach(() => {
    if (env === undefined) delete process.env.DB_CONNECTION_LIMIT;
    else process.env.DB_CONNECTION_LIMIT = env;
  });

  it('adds a default connection_limit of 5', () => {
    delete process.env.DB_CONNECTION_LIMIT;
    const url = new URL(withPoolLimit('postgresql://u:p@h:5432/db?schema=public')!);
    expect(url.searchParams.get('connection_limit')).toBe('5');
    expect(url.searchParams.get('schema')).toBe('public');
  });

  it('keeps an explicit connection_limit', () => {
    const url = new URL(withPoolLimit('postgresql://u:p@h/db?connection_limit=12')!);
    expect(url.searchParams.get('connection_limit')).toBe('12');
  });

  it('reads DB_CONNECTION_LIMIT', () => {
    process.env.DB_CONNECTION_LIMIT = '3';
    const url = new URL(withPoolLimit('postgresql://u:p@h/db')!);
    expect(url.searchParams.get('connection_limit')).toBe('3');
  });

  it('leaves an empty or unparseable url alone', () => {
    expect(withPoolLimit(undefined)).toBeUndefined();
    expect(withPoolLimit('not a url')).toBe('not a url');
  });
});
