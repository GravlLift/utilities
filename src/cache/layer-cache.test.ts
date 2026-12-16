import { LayerCache } from './layer-cache';

test('LayerCache enforces its entry limit for single and batch fetches', async () => {
  const fetchOneFn = jest.fn(async (key: string) => key);
  const cache = new LayerCache<string, string>({
    maxEntries: 2,
    fetchers: [{ fetchOneFn }],
  });

  await cache.get('first');
  await cache.get('second');
  await cache.get('third');
  expect(cache.has('first')).toBe(false);
  const results = cache.get(['fourth', 'fifth']);
  await Promise.all(results.values());
  expect(cache.has('third')).toBe(false);
  expect(cache.has('fourth')).toBe(true);
  expect(cache.has('fifth')).toBe(true);
});

describe('LayerCache map fetchers', () => {
  test('fetches a single key from a map', async () => {
    const cache = new LayerCache<string, string>({
      fetchers: [
        {
          fetchMapFn: (keys) => new Map([[keys[0], Promise.resolve('value')]]),
        },
      ],
    });

    await expect(cache.get('key')).resolves.toBe('value');
  });

  test('falls back for missing, null, and rejected batch results', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const cache = new LayerCache<string, string>({
        fetchers: [
          {
            fetchMapFn: () =>
              new Map([
                ['found', Promise.resolve('first')],
                ['null', Promise.resolve(null)],
                ['rejected', Promise.reject(new Error('failed'))],
              ]),
          },
          { fetchOneFn: async (key) => `fallback:${key}` },
        ],
      });

      const results = cache.get(['found', 'missing', 'null', 'rejected']);
      await expect(results.get('found')).resolves.toBe('first');
      await expect(results.get('missing')).resolves.toBe('fallback:missing');
      await expect(results.get('null')).resolves.toBe('fallback:null');
      await expect(results.get('rejected')).resolves.toBe('fallback:rejected');
    } finally {
      log.mockRestore();
    }
  });

  test('rejects individual missing and failed results from the final fetcher', async () => {
    const cache = new LayerCache<string, string>({
      fetchers: [
        {
          fetchMapFn: () =>
            new Map([
              ['found', Promise.resolve('value')],
              ['rejected', Promise.reject(new Error('failed'))],
            ]),
        },
      ],
    });

    const results = cache.get(['found', 'missing', 'rejected']);
    await Promise.all([
      expect(results.get('found')).resolves.toBe('value'),
      expect(results.get('missing')).rejects.toThrow(
        'No fetcher returned a valid item.',
      ),
      expect(results.get('rejected')).rejects.toThrow('failed'),
    ]);
  });

  test('rejects all requested keys if the final map fetcher throws', async () => {
    const cache = new LayerCache<string, string>({
      fetchers: [
        {
          fetchMapFn: () => {
            throw new Error('failed');
          },
        },
      ],
    });

    const results = cache.get(['first', 'second']);
    await Promise.all([
      expect(results.get('first')).rejects.toThrow('failed'),
      expect(results.get('second')).rejects.toThrow('failed'),
    ]);
  });
});

describe('LayerCache batch failures', () => {
  test('rejects a key when the final single-key fetcher fails', async () => {
    const cache = new LayerCache<string, string>({
      fetchers: [
        {
          fetchOneFn: async () => {
            throw new Error('failed');
          },
        },
      ],
    });

    await expect(cache.get(['key']).get('key')).rejects.toThrow('failed');
  });

  test('rejects all keys when the final batch fetcher fails', async () => {
    const cache = new LayerCache<string, string>({
      fetchers: [
        {
          fetchManyFn: async () => {
            throw new Error('failed');
          },
          resultSelector: (items) => items[0],
        },
      ],
    });

    const results = cache.get(['first', 'second']);
    await Promise.all([
      expect(results.get('first')).rejects.toThrow('failed'),
      expect(results.get('second')).rejects.toThrow('failed'),
    ]);
  });

  test('rejects keys that no fetcher resolves', async () => {
    const cache = new LayerCache<string, string>({
      fetchers: [
        {
          fetchManyFn: async () => [],
          resultSelector: (items) => items[0],
        },
      ],
    });

    await expect(cache.get(['key']).get('key')).rejects.toThrow(
      'No fetcher returned a valid item.',
    );
  });
});
