import { type Meta, type StoryObj } from '@storybook/react-vite';

import { AppPath } from 'twenty-shared/types';

import { Logo } from '@/auth/components/Logo';
import {
  AVATAR_URL_MOCK,
  ComponentDecorator,
  RouterDecorator,
} from 'twenty-ui/testing';

const meta: Meta<typeof Logo> = {
  title: 'Modules/Auth/Logo',
  component: Logo,
  decorators: [ComponentDecorator, RouterDecorator],
};

export default meta;
type Story = StoryObj<typeof Logo>;

export const WithWorkspaceLogo: Story = {
  args: { primaryLogo: AVATAR_URL_MOCK, to: AppPath.SignInUp },
};

export const WithoutWorkspaceLogo: Story = {
  args: { primaryLogo: null, to: AppPath.SignInUp },
};

export const BackToSignIn: Story = {
  args: { primaryLogo: null, to: AppPath.SignInUp, showBackLink: true },
};
