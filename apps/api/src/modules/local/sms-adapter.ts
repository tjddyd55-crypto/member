export type SmsSendInput = {
  localId: string;
  batchId: string;
  body: string;
  memberProfileIds: string[];
};

export interface SmsAdapter {
  readonly name: string;
  readonly enabled: boolean;
  send(input: SmsSendInput): Promise<void>;
}

class DisabledSmsAdapter implements SmsAdapter {
  readonly name = 'disabled';
  readonly enabled = false;

  async send(): Promise<void> {}
}

class MockSmsAdapter implements SmsAdapter {
  readonly name = 'mock';
  readonly enabled = true;

  async send(input: SmsSendInput): Promise<void> {
    void input;
  }
}

// TODO: 실제 SMS 업체 어댑터는 승인·계약 후 별도 구현

export function createSmsAdapter(): SmsAdapter {
  const provider = process.env.LOCAL_SMS_PROVIDER?.trim().toLowerCase();
  if (provider === 'mock') return new MockSmsAdapter();
  return new DisabledSmsAdapter();
}

let cachedAdapter: SmsAdapter | null = null;

export function getSmsAdapter(): SmsAdapter {
  if (!cachedAdapter) cachedAdapter = createSmsAdapter();
  return cachedAdapter;
}

export function resetSmsAdapterForTests(): void {
  cachedAdapter = null;
}

export function providerStatus(adapter: SmsAdapter): 'disabled' | 'mock' {
  return adapter.name === 'mock' ? 'mock' : 'disabled';
}