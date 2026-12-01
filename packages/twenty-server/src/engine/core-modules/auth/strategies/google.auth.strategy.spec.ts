import { type Profile } from 'passport-google-oauth20';

import { type TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';

import { type GoogleRequest, GoogleStrategy } from './google.auth.strategy';

describe('GoogleStrategy verified email', () => {
  const config = { get: () => 'test-client' } as unknown as TwentyConfigService;
  const request = { query: { state: '{}' } } as unknown as GoogleRequest;

  it.each([
    ['person@gmail.com', true, undefined, true],
    ['person@example.com', true, 'example.com', true],
    ['person@example.com', true, undefined, false],
    ['person@example.com', false, 'example.com', false],
  ] as const)(
    'validates %s (verified %s, hosted domain %s)',
    async (email, verified, hd, accepted) => {
      const profile = {
        emails: [{ value: email, verified }],
        _json: { hd },
      } as Profile;
      const done = jest.fn();
      const result = new GoogleStrategy(config).validate(
        request,
        '',
        '',
        profile,
        done,
      );

      if (accepted) {
        await result;
        expect(done).toHaveBeenCalledWith(
          null,
          expect.objectContaining({ email }),
        );
      } else {
        await expect(result).rejects.toThrow();
        expect(done).not.toHaveBeenCalled();
      }
    },
  );
});
