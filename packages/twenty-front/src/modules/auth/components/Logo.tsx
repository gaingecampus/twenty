import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { type AppPath } from 'twenty-shared/types';
import { IconChevronLeft } from 'twenty-ui/icon';
import { UndecoratedLink } from 'twenty-ui/navigation';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { useRedirectToDefaultDomain } from '@/domain-manager/hooks/useRedirectToDefaultDomain';
import { getAbsoluteImageUrl } from '~/utils/image/getAbsoluteImageUrl';

const StyledLogo = styled.img`
  display: block;
  height: ${themeCssVariables.spacing[12]};
  margin-block: ${themeCssVariables.spacing[4]};
  object-fit: contain;
  width: ${themeCssVariables.spacing[12]};
`;

type LogoProps = {
  primaryLogo?: string | null;
  to?: AppPath;
  onClick?: () => void;
  showBackLink?: boolean;
};

export const Logo = ({
  primaryLogo,
  to,
  onClick,
  showBackLink = false,
}: LogoProps) => {
  const { redirectToDefaultDomain } = useRedirectToDefaultDomain();
  const { t } = useLingui();
  const logoUrl = getAbsoluteImageUrl(primaryLogo);

  if (!to) {
    return logoUrl ? <StyledLogo src={logoUrl} alt="" /> : null;
  }

  if (!logoUrl && !showBackLink) {
    return null;
  }

  return (
    <UndecoratedLink
      aria-label={t`Go back`}
      to={to}
      onClick={() => {
        onClick?.();
        redirectToDefaultDomain({ pathname: to });
      }}
    >
      {logoUrl ? <StyledLogo src={logoUrl} alt="" /> : <IconChevronLeft />}
    </UndecoratedLink>
  );
};
