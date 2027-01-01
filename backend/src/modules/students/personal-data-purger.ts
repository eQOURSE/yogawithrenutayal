import type { ClientSession } from 'mongodb';

export interface PersonalDataPurger {
  readonly name: string;
  purge(accountId: string, session: ClientSession): Promise<void>;
}
