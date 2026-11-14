// Когда можно привязывать способ входа к существующему аккаунту.
// Привязываем только подтверждённую почту или номер, совпадающие с аккаунтом:
// иначе чужой человек может занять чужой аккаунт.

export type ExistingAccount = {
  email?: string | null;
  phone?: string | null;
};

export type IncomingIdentity = {
  provider: string;
  email?: string | null;
  phone?: string | null;
  verified: boolean;
};

function sameEmail(a?: string | null, b?: string | null) {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

function samePhone(a?: string | null, b?: string | null) {
  return !!a && !!b && a.trim() === b.trim();
}

export function canLinkIdentity(
  existingAccount: ExistingAccount,
  incomingIdentity: IncomingIdentity
): boolean {
  if (incomingIdentity.verified !== true) return false;
  return (
    sameEmail(existingAccount.email, incomingIdentity.email) ||
    samePhone(existingAccount.phone, incomingIdentity.phone)
  );
}
