import { type CanActivate, Injectable } from '@nestjs/common';

import {
  AuthException,
  AuthExceptionCode,
} from 'src/engine/core-modules/auth/auth.exception';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';

@Injectable()
export class PasswordProviderEnabledGuard implements CanActivate {
  constructor(private readonly twentyConfigService: TwentyConfigService) {}

  canActivate(): boolean {
    if (!this.twentyConfigService.get('AUTH_PASSWORD_ENABLED')) {
      throw new AuthException(
        'Password authentication is disabled',
        AuthExceptionCode.USE_SSO_AUTH,
      );
    }

    return true;
  }
}
