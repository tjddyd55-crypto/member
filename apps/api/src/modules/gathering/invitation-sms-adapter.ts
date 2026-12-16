export type InvitationSmsSendInput = {
  invitationId: string;
  recipientIds: string[];
};

export interface InvitationSmsAdapter {
  readonly name: 'mock' | 'disabled';
  readonly enabled: boolean;
  send(input: InvitationSmsSendInput): Promise<void>;
}

class DisabledInvitationSmsAdapter implements InvitationSmsAdapter {
  readonly name = 'disabled';
  readonly enabled = false;

  async send(): Promise<void> {}
}

class MockInvitationSmsAdapter implements InvitationSmsAdapter {
  readonly name = 'mock';
  readonly enabled = true;

  async send(input: InvitationSmsSendInput): Promise<void> {
    void input;
  }
}

export function createInvitationSmsAdapter(): InvitationSmsAdapter {
  const provider = process.env.INVITATION_SMS_PROVIDER?.trim().toLowerCase();
  if (provider === 'mock') return new MockInvitationSmsAdapter();
  return new DisabledInvitationSmsAdapter();
}

let cachedAdapter: InvitationSmsAdapter | null = null;

export function getInvitationSmsAdapter(): InvitationSmsAdapter {
  if (!cachedAdapter) cachedAdapter = createInvitationSmsAdapter();
  return cachedAdapter;
}

export function resetInvitationSmsAdapterForTests(): void {
  cachedAdapter = null;
}